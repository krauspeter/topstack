"""Superuser-Werkzeug für den Betreiber des Heimservers (Phase 4, vor AP-8).

Keine eigene Rolle in der App: Wer per SSH auf den Heimserver kommt, darf aufräumen. Aufruf
über ``infra/ops/admin.sh``, das vor jedem ``--apply`` ein Backup macht::

    infra/ops/admin.sh players                       Spieler je Gruppe
    infra/ops/admin.sh tournaments                   Turniere je Gruppe
    infra/ops/admin.sh delete-player Ben             zeigt, was passieren würde
    infra/ops/admin.sh delete-player Ben --apply     löscht (vorher Backup)
    infra/ops/admin.sh delete-tournament 3f2a --apply
    infra/ops/admin.sh invite-link Andreas           persönlicher Link (ADR-0015)
    infra/ops/admin.sh seasons                       Saisons mit Zeitraum
    infra/ops/admin.sh season-start "Saison 2027" 2026-12-01 --apply
    infra/ops/admin.sh finish-tournament 3f2a --apply   hängendes Turnier abschließen
    infra/ops/admin.sh deploy-lock on|off|status     (nur im Wrapper, ohne Container)

Spieler und Turniere lassen sich über den Namen bzw. Set-Code oder den Anfang der ID angeben
(die ersten Zeichen aus ``players`` / ``tournaments``). Bei mehreren Treffern nennt das Skript
alle und ändert nichts; ``--group`` grenzt auf eine Gruppe ein.

Gelöscht werden nur Spieler ohne Konto (vorgemerkt oder Gast). Steht der Spieler in einem
Turnier, verweigert das Skript das Löschen und nennt die Turniere.
"""

import argparse
import asyncio
import sys
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date

from sqlalchemy import Text, cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from topstack.config import settings
from topstack.db.models import (
    Award,
    Match,
    Membership,
    Player,
    PlayGroup,
    Season,
    Tournament,
    TournamentEntry,
)
from topstack.db.session import get_sessionmaker
from topstack.domain.tournament import Actor
from topstack.services import awards, invitations, players, rounds
from topstack.services import tournaments as svc

KIND = {"member": "Mitglied", "reserved": "ohne Konto", "guest": "Gast", "former": "ehemalig"}


class Refused(Exception):
    """Das Skript ändert nichts; die Meldung sagt, warum."""


@dataclass
class Result:
    lines: list[str]
    changed: bool = False


def short(i: uuid.UUID) -> str:
    return str(i)[:8]


async def _group(db: AsyncSession, name: str | None) -> PlayGroup | None:
    if name is None:
        return None
    group = await db.scalar(select(PlayGroup).where(func.lower(PlayGroup.name) == name.lower()))
    if group is None:
        raise Refused(f"Keine Gruppe „{name}“.")
    return group


def _pick[T](found: Sequence[T], what: str, ref: str, describe) -> T:
    if not found:
        raise Refused(f"Kein {what} „{ref}“.")
    if len(found) > 1:
        lines = "\n".join(f"  {describe(x)}" for x in found)
        raise Refused(f"„{ref}“ passt auf mehrere, bitte die ID nehmen:\n{lines}")
    return found[0]


def _id_starts(column, ref: str):
    """Anfang der ID, wie ``players`` und ``tournaments`` ihn zeigen."""
    return func.substr(cast(column, Text), 1, len(ref)) == ref.lower()


async def find_player(db: AsyncSession, ref: str, group: str | None = None) -> Player:
    g = await _group(db, group)
    stmt = select(Player).where(
        (func.lower(Player.display_name) == ref.lower()) | _id_starts(Player.id, ref)
    )
    if g is not None:
        stmt = stmt.where(Player.group_id == g.id)
    found = list(await db.scalars(stmt.order_by(Player.created_at)))
    return _pick(
        found, "Spieler", ref, lambda p: f"{short(p.id)}  {p.display_name} ({KIND[p.kind]})"
    )


async def find_tournament(db: AsyncSession, ref: str, group: str | None = None) -> Tournament:
    g = await _group(db, group)
    stmt = select(Tournament).where(
        (func.lower(Tournament.set_code) == ref.lower()) | _id_starts(Tournament.id, ref)
    )
    if g is not None:
        stmt = stmt.where(Tournament.group_id == g.id)
    found = list(await db.scalars(stmt))
    return _pick(
        found,
        "Turnier",
        ref,
        lambda t: f"{short(t.id)}  {t.held_on:%d.%m.%Y} {t.set_code.upper()} {t.status}",
    )


async def _player_tournaments(db: AsyncSession, player_id: uuid.UUID) -> list[Tournament]:
    return list(
        await db.scalars(
            select(Tournament)
            .join(TournamentEntry, TournamentEntry.tournament_id == Tournament.id)
            .where(TournamentEntry.player_id == player_id)
            .order_by(Tournament.held_on)
        )
    )


def _t_line(t: Tournament) -> str:
    return f"{short(t.id)}  {t.held_on:%d.%m.%Y}  {t.set_code.upper():5} {t.status}"


async def list_players(db: AsyncSession, group: str | None = None) -> Result:
    g = await _group(db, group)
    counts = (
        select(TournamentEntry.player_id, func.count().label("n"))
        .group_by(TournamentEntry.player_id)
        .subquery()
    )
    stmt = (
        select(PlayGroup.name, Player, func.coalesce(counts.c.n, 0))
        .join(Player, Player.group_id == PlayGroup.id)
        .outerjoin(counts, counts.c.player_id == Player.id)
        .order_by(PlayGroup.name, Player.kind, func.lower(Player.display_name))
    )
    if g is not None:
        stmt = stmt.where(PlayGroup.id == g.id)
    lines, last = [], None
    for name, p, n in (await db.execute(stmt)).all():
        if name != last:
            lines.append(f"Gruppe {name}")
            last = name
        used = f"{n} Turnier" if n == 1 else f"{n} Turniere"
        lines.append(f"  {short(p.id)}  {p.display_name:20} {KIND[p.kind]:11} {used}")
    return Result(lines or ["Keine Spieler."])


async def list_tournaments(db: AsyncSession, group: str | None = None) -> Result:
    g = await _group(db, group)
    players = (
        select(func.count())
        .select_from(TournamentEntry)
        .where(TournamentEntry.tournament_id == Tournament.id, TournamentEntry.status == "accepted")
        .scalar_subquery()
    )
    stmt = (
        select(PlayGroup.name, Tournament, players)
        .join(Tournament, Tournament.group_id == PlayGroup.id)
        .order_by(PlayGroup.name, Tournament.held_on.desc(), Tournament.created_at.desc())
    )
    if g is not None:
        stmt = stmt.where(PlayGroup.id == g.id)
    lines, last = [], None
    for name, t, n in (await db.execute(stmt)).all():
        if name != last:
            lines.append(f"Gruppe {name}")
            last = name
        lines.append(f"  {_t_line(t)}  {n} Spieler")
    return Result(lines or ["Keine Turniere."])


async def delete_player(db: AsyncSession, ref: str, *, group: str | None, apply: bool) -> Result:
    p = await find_player(db, ref, group)
    if p.kind == "member":
        raise Refused(f"{p.display_name} hat ein Konto. Mitglieder löscht das Skript nicht.")
    used = await _player_tournaments(db, p.id)
    if used:
        lines = "\n".join(f"  {_t_line(t)}" for t in used)
        raise Refused(
            f"{p.display_name} steht in {len(used)} Turnier(en) und bleibt. Erst die Turniere "
            f"löschen, falls es Testturniere sind:\n{lines}"
        )
    what = f"Spieler {p.display_name} ({KIND[p.kind]}, {short(p.id)})"
    if not apply:
        return Result([f"Würde löschen: {what}", "Mit --apply ausführen."])
    await db.delete(p)  # offene persönliche Einladungslinks verschwinden per CASCADE mit
    await db.flush()
    return Result([f"Gelöscht: {what}"], changed=True)


async def merge_player(
    db: AsyncSession, source: str, target: str, *, group: str | None, apply: bool
) -> Result:
    """Spieler ohne Konto in einen anderen Spieler derselben Gruppe übernehmen (Phase 5, AP-2)."""
    s = await find_player(db, source, group)
    t = await find_player(db, target, group)
    if s.group_id != t.group_id:
        raise Refused("Beide Spieler müssen in derselben Gruppe sein (--group hilft).")
    try:
        p = await players.plan(db, s.group_id, s.id, t.id)
    except players.MergeRefused as exc:
        raise Refused(str(exc)) from None
    what = (
        f"{s.display_name} ({KIND[s.kind]}, {short(s.id)}) → {t.display_name} "
        f"({KIND[t.kind]}, {short(t.id)}): {p.tournaments} Turnier(e), {p.matches} Match(es)"
    )
    if not apply:
        return Result([f"Würde zusammenführen: {what}", "Mit --apply ausführen."])
    await players.merge(db, p)
    return Result([f"Zusammengeführt: {what}"], changed=True)


async def delete_tournament(
    db: AsyncSession, ref: str, *, group: str | None, apply: bool
) -> Result:
    t = await find_tournament(db, ref, group)
    note = []
    if t.status == "finished":
        note.append("Achtung: abgeschlossen. Ergebnisse und Ranglistenpunkte verschwinden mit.")
    guests = await db.scalar(
        select(func.count())
        .select_from(TournamentEntry)
        .join(Player, Player.id == TournamentEntry.player_id)
        .where(TournamentEntry.tournament_id == t.id, Player.kind == "guest")
    )
    if guests:
        note.append(f"{guests} Gäste, die nur hier mitgespielt haben, werden mit gelöscht.")
    what = f"Turnier {_t_line(t)}"
    if not apply:
        return Result([f"Würde löschen: {what}", *note, "Mit --apply ausführen."])
    await svc.purge(db, t)
    return Result([f"Gelöscht: {what}", *note], changed=True)


async def invite_link(db: AsyncSession, ref: str, *, group: str | None, days: int | None) -> Result:
    p = await find_player(db, ref, group)
    if p.kind != "reserved":
        raise Refused(
            f"{p.display_name} ist {KIND[p.kind]}; Links gibt es nur für Spieler ohne Konto."
        )
    admin = await db.scalar(
        select(Membership.app_user_id).where(
            Membership.group_id == p.group_id, Membership.role == "admin"
        )
    )
    token, inv = await invitations.create(
        db, group_id=p.group_id, created_by=admin, days=days, player_id=p.id
    )
    return Result(
        [
            f"Persönlicher Link für {p.display_name} (einmal nutzbar, gültig bis "
            f"{inv.expires_at:%d.%m.%Y}):",
            f"{settings.public_origin}/einladung/{token}",
            "Wer ihn öffnet und sich anmeldet, übernimmt den Spieler samt Ergebnissen.",
        ],
        changed=True,
    )


async def _season(db: AsyncSession, ref: str, group: str | None) -> Season:
    g = await _group(db, group)
    stmt = select(Season).where(
        (func.lower(Season.name) == ref.lower()) | _id_starts(Season.id, ref)
    )
    if g is not None:
        stmt = stmt.where(Season.group_id == g.id)
    found = list(await db.scalars(stmt))
    return _pick(found, "Saison", ref, lambda x: f"{short(x.id)}  {x.name}")


def _span(s: Season) -> str:
    end = f"{s.ends_on:%d.%m.%Y}" if s.ends_on else "offen"
    return f"{s.starts_on:%d.%m.%Y} bis {end}"


async def list_seasons(db: AsyncSession, group: str | None = None) -> Result:
    g = await _group(db, group)
    count = (
        select(func.count())
        .select_from(Tournament)
        .where(Tournament.season_id == Season.id)
        .scalar_subquery()
    )
    stmt = (
        select(PlayGroup.name, Season, count)
        .join(Season, Season.group_id == PlayGroup.id)
        .order_by(PlayGroup.name, Season.starts_on)
    )
    if g is not None:
        stmt = stmt.where(PlayGroup.id == g.id)
    lines, last = [], None
    for name, s, n in (await db.execute(stmt)).all():
        if name != last:
            lines.append(f"Gruppe {name}")
            last = name
        lines.append(f"  {short(s.id)}  {s.name:16} {_span(s):26} {n} Turniere")
    return Result(lines or ["Keine Saisons."])


async def season_start(
    db: AsyncSession, ref: str, start: date, *, group: str | None, apply: bool
) -> Result:
    """Beginn einer Saison verschieben, z. B. damit ein Abend im Dezember schon zählt.

    Turniere ohne Saison, die im neuen Zeitraum liegen, kommen mit in die Saison; die
    Rangliste mit Saisonfilter zeigt sie danach.
    """
    s = await _season(db, ref, group)
    if s.ends_on is not None and start > s.ends_on:
        raise Refused(f"{s.name} endet am {s.ends_on:%d.%m.%Y}; der Beginn muss davor liegen.")
    others = list(
        await db.scalars(
            select(Season).where(
                Season.group_id == s.group_id, Season.id != s.id, Season.archived_at.is_(None)
            )
        )
    )
    end = s.ends_on or date.max
    clash = [o for o in others if o.starts_on <= end and (o.ends_on or date.max) >= start]
    if clash:
        names = ", ".join(f"{o.name} ({_span(o)})" for o in clash)
        raise Refused(f"Der neue Zeitraum überschneidet sich mit {names}.")
    loose = list(
        await db.scalars(
            select(Tournament).where(
                Tournament.group_id == s.group_id,
                Tournament.season_id.is_(None),
                Tournament.held_on >= start,
                Tournament.held_on <= end,
            )
        )
    )
    what = f"{s.name}: Beginn {s.starts_on:%d.%m.%Y} → {start:%d.%m.%Y}"
    moved = [f"  {_t_line(t)}" for t in loose]
    note = [f"{len(loose)} Turnier(e) ohne Saison kommen dazu:", *moved] if loose else []
    if not apply:
        return Result([f"Würde ändern: {what}", *note, "Mit --apply ausführen."])
    s.starts_on = start
    for t in loose:
        t.season_id = s.id
    await db.flush()
    return Result([f"Geändert: {what}", *note], changed=True)


class _Operator(svc.Context):
    """Kontext für den Betreiber: darf alles, was das Turnier gerade zulässt."""

    @property
    def actor(self) -> Actor:
        return Actor(is_starter=True, is_admin=True, is_participant=True, is_member=True)


async def finish_tournament(
    db: AsyncSession, ref: str, *, group: str | None, apply: bool
) -> Result:
    """Ein hängendes Turnier abschließen, wenn offene Matches nicht mehr gespielt werden.

    Offene Matches (noch nicht begonnen oder abgebrochen mitten im Spiel) werden gestrichen und
    zählen nicht. Stehen danach Spieler nach allen Tiebreakern gleich, entscheidet wie in der
    App ein W20. Endplätze und Ranglistenpunkte wie beim normalen Abschluss.
    """
    t = await find_tournament(db, ref, group)
    if t.status not in ("running", "paused"):
        raise Refused(f"Turnier {_t_line(t)}: nur laufende oder pausierte Turniere.")
    names = dict(
        (
            await db.execute(
                select(Player.id, Player.display_name)
                .join(TournamentEntry, TournamentEntry.player_id == Player.id)
                .where(TournamentEntry.tournament_id == t.id)
            )
        ).all()
    )
    open_matches = list(
        await db.scalars(
            select(Match).where(Match.tournament_id == t.id, Match.status != "finished")
        )
    )
    played = await db.scalar(
        select(func.count())
        .select_from(Match)
        .where(Match.tournament_id == t.id, Match.status == "finished")
    )
    if not played:
        raise Refused(
            "Noch kein Match gespielt: Abschließen ergibt keine Wertung. "
            "Ein Turnier ohne Ergebnisse besser löschen (delete-tournament)."
        )
    dropped = [
        f"  {names.get(m.player_a_id, '?')} – {names.get(m.player_b_id, '?')}"
        + (" (lief gerade, Spielstand verfällt)" if m.status == "running" else "")
        for m in open_matches
    ]
    what = f"Turnier {_t_line(t)}"
    head = [f"{len(open_matches)} offene Match(es) werden gestrichen:", *dropped] if dropped else []
    if not apply:
        return Result([f"Würde abschließen: {what}", *head, "Mit --apply ausführen."])
    for m in open_matches:
        await db.delete(m)
    await db.flush()
    ctx = _Operator(t, None, None, None)  # type: ignore[arg-type]
    rolled = await rounds.roll_tiebreak(db, ctx)
    await rounds.finish(db, ctx)
    standings = [
        f"  {e.final_place}. {names.get(e.player_id, '?')} (+{e.ranking_points})"
        for e in sorted(
            await db.scalars(
                select(TournamentEntry).where(
                    TournamentEntry.tournament_id == t.id, TournamentEntry.final_place.is_not(None)
                )
            ),
            key=lambda e: e.final_place,
        )
    ]
    roll = ["Gleichstand per W20 entschieden."] if rolled else []
    return Result([f"Abgeschlossen: {what}", *head, *roll, "Endstand:", *standings], changed=True)


async def recompute_awards(db: AsyncSession, ref: str, *, group: str | None, apply: bool) -> Result:
    """Awards eines beendeten Turniers neu berechnen (Phase 5, AP-9), z. B. nach einer Korrektur.

    Ersetzt die berechneten Awards; „Spieler des Abends“ aus der Abstimmung bleibt.
    """
    t = await find_tournament(db, ref, group)
    if t.status != "finished":
        raise Refused(f"Turnier {_t_line(t)}: nur beendete Turniere haben Awards.")
    names = dict(
        (
            await db.execute(
                select(Player.id, Player.display_name)
                .join(TournamentEntry, TournamentEntry.player_id == Player.id)
                .where(TournamentEntry.tournament_id == t.id)
            )
        ).all()
    )
    before = sorted(
        f"  {a.kind}: {names.get(a.player_id, '?')}"
        for a in await db.scalars(select(Award).where(Award.tournament_id == t.id))
    )
    what = f"Turnier {_t_line(t)}"
    if not apply:
        found = await awards.compute(db, t)
        after = sorted(f"  {a.kind}: {names.get(a.player, '?')}" for a in found)
        return Result(
            [f"Würde neu berechnen: {what}", "Bisher:", *before, "Neu:", *after]
            + ["Mit --apply ausführen."]
        )
    rows = await awards.award(db, t)
    after = sorted(f"  {a.kind}: {names.get(a.player_id, '?')}" for a in rows)
    return Result([f"Neu berechnet: {what}", *after], changed=True)


def parse_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="topstack.scripts.admin", description=(__doc__ or "").split("\n")[0]
    )
    sub = parser.add_subparsers(dest="cmd", required=True)
    for cmd, help_ in (("players", "Spieler je Gruppe"), ("tournaments", "Turniere je Gruppe")):
        sub.add_parser(cmd, help=help_).add_argument("--group")
    for cmd, help_ in (
        ("delete-player", "Spieler ohne Konto löschen"),
        ("delete-tournament", "Turnier löschen, z. B. Testturniere"),
    ):
        p = sub.add_parser(cmd, help=help_)
        p.add_argument("ref", help="Name bzw. Set-Code oder Anfang der ID")
        p.add_argument("--group")
        p.add_argument("--apply", action="store_true", help="wirklich ändern")
    sub.add_parser("seasons", help="Saisons je Gruppe").add_argument("--group")
    p = sub.add_parser("season-start", help="Beginn einer Saison verschieben")
    p.add_argument("ref", help="Name der Saison oder Anfang der ID")
    p.add_argument("start", type=date.fromisoformat, help="neuer Beginn, JJJJ-MM-TT")
    p.add_argument("--group")
    p.add_argument("--apply", action="store_true", help="wirklich ändern")
    p = sub.add_parser("finish-tournament", help="hängendes Turnier abschließen")
    p.add_argument("ref", help="Set-Code oder Anfang der ID")
    p.add_argument("--group")
    p.add_argument("--apply", action="store_true", help="wirklich ändern")
    p = sub.add_parser("awards", help="Awards eines beendeten Turniers neu berechnen")
    p.add_argument("ref", help="Set-Code oder Anfang der ID")
    p.add_argument("--group")
    p.add_argument("--apply", action="store_true", help="wirklich ändern")
    p = sub.add_parser("merge-player", help="Spieler ohne Konto in einen anderen übernehmen")
    p.add_argument("source", help="Spieler, der aufgeht (Gast, vorgemerkt, ehemalig)")
    p.add_argument("target", help="Spieler, der bleibt")
    p.add_argument("--group")
    p.add_argument("--apply", action="store_true", help="wirklich ändern")
    p = sub.add_parser("invite-link", help="persönlicher Einladungslink (ADR-0015)")
    p.add_argument("ref")
    p.add_argument("--group")
    p.add_argument("--days", type=int)
    return parser.parse_args(argv)


async def run(db: AsyncSession, args: argparse.Namespace) -> Result:
    match args.cmd:
        case "players":
            return await list_players(db, args.group)
        case "tournaments":
            return await list_tournaments(db, args.group)
        case "delete-player":
            return await delete_player(db, args.ref, group=args.group, apply=args.apply)
        case "delete-tournament":
            return await delete_tournament(db, args.ref, group=args.group, apply=args.apply)
        case "seasons":
            return await list_seasons(db, args.group)
        case "season-start":
            return await season_start(db, args.ref, args.start, group=args.group, apply=args.apply)
        case "finish-tournament":
            return await finish_tournament(db, args.ref, group=args.group, apply=args.apply)
        case "awards":
            return await recompute_awards(db, args.ref, group=args.group, apply=args.apply)
        case "merge-player":
            return await merge_player(
                db, args.source, args.target, group=args.group, apply=args.apply
            )
        case _:
            return await invite_link(db, args.ref, group=args.group, days=args.days)


async def amain(args: argparse.Namespace) -> int:
    async with get_sessionmaker()() as db:
        try:
            result = await run(db, args)
        except Refused as exc:
            print(exc, file=sys.stderr)
            return 1
        if result.changed:
            await db.commit()
        print("\n".join(result.lines))
        return 0


def main() -> int:
    return asyncio.run(amain(parse_args()))


if __name__ == "__main__":
    sys.exit(main())
