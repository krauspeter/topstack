"""Turnier vorbereiten (UC-03 bis UC-07): starten, einladen, Gäste, Auslosung, Farben.

Rechte und erlaubte Übergänge kommen aus ``topstack.domain.tournament`` (ADR-0013).
Zustandswechsel sperren die Turnierzeile mit ``SELECT … FOR UPDATE``.
"""

import random
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from topstack.config import settings
from topstack.db.models import (
    PLAYER_KINDS,
    AppUser,
    Expense,
    GameNight,
    Invitation,
    Membership,
    Player,
    PlayGroup,
    Season,
    Tournament,
    TournamentEntry,
)
from topstack.db.repo import groups as group_repo
from topstack.domain.groups import (
    TOURNAMENT_RULES,
    Permission,
    effective_rules,
    tournament_overrides,
)
from topstack.domain.seating import draw_seats
from topstack.domain.tournament import (
    BOOSTERS_DEFAULT,
    BUILD_MINUTES_DEFAULT,
    Action,
    Actor,
    Forbidden,
    Format,
    Status,
    Variant,
    WrongStatus,
    check,
)
from topstack.services import groups as group_svc
from topstack.services.tokens import hash_token, new_token

GUEST_LINK_HOURS = 12
INVITABLE_KINDS = ("member", "reserved")
FOR_OTHERS_KINDS = ("guest", "reserved")  # Spieler ohne eigenes Handy-Konto


class NotFound(Exception):
    pass


class Conflict(Exception):
    pass


__all__ = ["Conflict", "Forbidden", "NotFound", "WrongStatus"]


def now() -> datetime:
    return datetime.now(UTC)


@dataclass(frozen=True)
class TournamentRules:
    """Regeln, die in einem Turnier gelten: Gruppenregeln plus Abweichungen (Phase 5, AP-3)."""

    games_to_win: int
    starting_life: int
    match_time_limit_min: int | None
    match_points_win: int
    match_points_draw: int
    match_points_loss: int
    placement_bonus: list[int]
    extra_turns: int
    custom: tuple[str, ...] = ()  # was vom Gruppenstandard abweicht


async def rules_for(db: AsyncSession, t: Tournament) -> TournamentRules:
    group = group_svc.rules_dict(await group_repo.get_rules(db, t.group_id))
    overrides = (t.settings or {}).get("rules") or {}
    eff = effective_rules(group, overrides)
    return TournamentRules(
        games_to_win=eff["games_to_win"],
        starting_life=eff["starting_life"],
        match_time_limit_min=eff["match_time_limit_min"],
        match_points_win=eff["match_points_win"],
        match_points_draw=eff["match_points_draw"],
        match_points_loss=eff["match_points_loss"],
        placement_bonus=list(eff["placement_bonus"]),
        extra_turns=eff["extra_turns"],
        custom=tuple(k for k in TOURNAMENT_RULES if k in overrides),
    )


@dataclass
class Context:
    tournament: Tournament
    membership: Membership
    my_player: Player | None
    my_entry: TournamentEntry | None

    @property
    def status(self) -> Status:
        return Status(self.tournament.status)

    @property
    def format(self) -> Format:
        """Turnierart (ADR-0025); alte Turniere sind Draft."""
        return Format(self.tournament.format or Format.DRAFT)

    @property
    def actor(self) -> Actor:
        return Actor(
            is_starter=self.my_player is not None
            and self.tournament.started_by == self.my_player.id,
            is_admin=self.membership.role == "admin",
            is_participant=self.my_entry is not None and self.my_entry.status == "accepted",
            is_member=self.membership.role != "viewer",
        )


async def group_access(
    db: AsyncSession,
    group_id: uuid.UUID,
    user: AppUser,
    permission: Permission = Permission.VIEW,
    *,
    write: bool = False,
) -> group_svc.Access:
    """Gemeinsame Rechteprüfung (ADR-0018) mit den Fehlern dieses Dienstes."""
    try:
        return (await group_svc.access(db, group_id, user)).require(permission, write=write)
    except group_svc.NotFound:
        raise NotFound from None
    except group_svc.Forbidden:
        raise Forbidden from None
    except group_svc.Conflict as exc:
        raise Conflict(str(exc)) from None


async def _member_context(
    db: AsyncSession, group_id: uuid.UUID, user: AppUser
) -> tuple[Membership, Player | None]:
    a = await group_access(db, group_id, user)
    return a.membership, a.player


async def load(
    db: AsyncSession, tournament_id: uuid.UUID, user: AppUser, *, lock: bool = False
) -> Context:
    """Turnier für einen Nutzer der Gruppe; Fremde bekommen ``NotFound``."""
    tournament = await db.get(
        Tournament, tournament_id, with_for_update=lock, populate_existing=lock
    )
    if tournament is None:
        raise NotFound
    membership, player = await _member_context(db, tournament.group_id, user)
    entry = (
        await db.get(TournamentEntry, (tournament.id, player.id)) if player is not None else None
    )
    return Context(tournament, membership, player, entry)


# ---------------------------------------------------------------------------
# Spieler der Gruppe
# ---------------------------------------------------------------------------


async def list_players(
    db: AsyncSession, group_id: uuid.UUID, user: AppUser, *, everyone: bool = False
) -> list[Player]:
    """Spieler der Gruppe; Zuschauer sehen keine Profile (ADR-0018).

    ``everyone`` (nur Admins, zum Zusammenführen): auch Gäste und Ehemalige.
    """
    await group_access(
        db, group_id, user, Permission.MANAGE if everyone else Permission.VIEW_PROFILES
    )
    kinds = PLAYER_KINDS if everyone else INVITABLE_KINDS
    stmt = (
        select(Player)
        .where(Player.group_id == group_id, Player.kind.in_(kinds))
        .order_by(func.lower(Player.display_name))
    )
    return list(await db.scalars(stmt))


async def create_reserved(
    db: AsyncSession, group_id: uuid.UUID, user: AppUser, display_name: str
) -> Player:
    """Vorgemerkter Spieler ohne Konto (ADR-0015), nur durch den Gruppen-Admin."""
    await group_access(db, group_id, user, Permission.MANAGE, write=True)
    taken = await db.scalar(
        select(func.count())
        .select_from(Player)
        .where(
            Player.group_id == group_id,
            Player.kind.in_(INVITABLE_KINDS),
            func.lower(Player.display_name) == display_name.lower(),
        )
    )
    if taken:
        raise Conflict("Diesen Namen gibt es in der Gruppe schon.")
    player = Player(group_id=group_id, kind="reserved", display_name=display_name)
    db.add(player)
    await db.flush()
    return player


async def reserved_player(db: AsyncSession, group_id: uuid.UUID, player_id: uuid.UUID) -> Player:
    player = await db.get(Player, player_id)
    if player is None or player.group_id != group_id:
        raise NotFound
    if player.kind != "reserved":
        raise Conflict("Dieser Spieler hat schon ein Konto.")
    return player


# ---------------------------------------------------------------------------
# Turnier starten und anzeigen
# ---------------------------------------------------------------------------


async def current_season(db: AsyncSession, group_id: uuid.UUID, day: date) -> Season | None:
    stmt = (
        select(Season)
        .where(
            Season.group_id == group_id,
            Season.starts_on <= day,
            or_(Season.ends_on.is_(None), Season.ends_on >= day),
            Season.archived_at.is_(None),
        )
        .order_by(Season.starts_on.desc())
        .limit(1)
    )
    return await db.scalar(stmt)


async def open_tournament(db: AsyncSession, group_id: uuid.UUID) -> Tournament | None:
    stmt = select(Tournament).where(
        Tournament.group_id == group_id,
        Tournament.status.notin_(("finished", "cancelled")),
        Tournament.imported.is_(False),
    )
    return await db.scalar(stmt)


async def start(
    db: AsyncSession,
    group_id: uuid.UUID,
    user: AppUser,
    *,
    set_code: str,
    location: str | None,
    rules: dict[str, Any] | None = None,
    held_on: date | None = None,
    format: Format = Format.DRAFT,
    variant: Variant | None = None,
    boosters: int | None = None,
    build_minutes: int | None = None,
) -> Tournament:
    """UC-03: jedes Mitglied darf starten; nur ein offenes Turnier pro Gruppe.

    ``held_on``: Tag des Spieleabends statt heute (Phase 6, AP-6).
    Fehlt die Saison für den Tag, beginnt hier die nächste (ADR-0018). ``rules``: Matchformat,
    Zeitlimit, Startleben und Punkte für dieses Turnier (AP-3); gespeichert wird nur, was von
    den Gruppenregeln abweicht. ``format``/``variant``: Turnierart, ohne Angabe Draft;
    Cube nur als Variante des Drafts (ADR-0025). ``boosters``/``build_minutes``: nur beim
    Sealed, gespeichert in ``settings`` mit Standardwerten 6 und 45 (AP-2).
    """
    a = await group_access(db, group_id, user, Permission.PLAY, write=True)
    player = a.player
    if player is None:
        raise Forbidden
    if await open_tournament(db, group_id) is not None:
        raise Conflict("In der Gruppe läuft schon ein Turnier.")
    day = held_on or date.today()
    season = await group_svc.ensure_season(db, a.group, day)
    overrides = {}
    if rules:
        group_rules = group_svc.rules_dict(await group_repo.get_rules(db, group_id))
        overrides = tournament_overrides(group_rules, rules)
    t_settings: dict[str, Any] = {"rules": overrides} if overrides else {}
    if format is Format.SEALED:
        t_settings["boosters"] = boosters or BOOSTERS_DEFAULT
        t_settings["build_minutes"] = build_minutes or BUILD_MINUTES_DEFAULT
    tournament = Tournament(
        settings=t_settings,
        group_id=group_id,
        season_id=season.id if season else None,
        set_code=set_code,
        format=str(format),
        variant=str(variant) if variant else None,
        started_by=player.id,
        held_on=day,
        location=location,
    )
    try:
        async with db.begin_nested():
            db.add(tournament)
            await db.flush()
    except IntegrityError:
        raise Conflict("In der Gruppe läuft schon ein Turnier.") from None
    db.add(TournamentEntry(tournament_id=tournament.id, player_id=player.id, status="accepted"))
    await db.flush()
    return tournament


async def entries_with_players(
    db: AsyncSession, tournament_id: uuid.UUID
) -> list[tuple[TournamentEntry, Player]]:
    stmt = (
        select(TournamentEntry, Player)
        .join(Player, Player.id == TournamentEntry.player_id)
        .where(TournamentEntry.tournament_id == tournament_id, TournamentEntry.status != "removed")
        .order_by(TournamentEntry.seat_no.nulls_last(), func.lower(Player.display_name))
    )
    return [(e, p) for e, p in (await db.execute(stmt)).all()]


async def group_name(db: AsyncSession, group_id: uuid.UUID) -> str:
    group = await db.get(PlayGroup, group_id)
    return group.name if group else ""


# ---------------------------------------------------------------------------
# Einladen, zusagen, entfernen (UC-04)
# ---------------------------------------------------------------------------


async def invite(db: AsyncSession, ctx: Context, player_ids: list[uuid.UUID]) -> None:
    """Mitglieder bekommen eine Einladung, vorgemerkte Spieler sind sofort dabei (ADR-0015)."""
    check(Action.INVITE, ctx.status, ctx.actor)
    t = ctx.tournament
    for pid in dict.fromkeys(player_ids):
        player = await db.get(Player, pid)
        if player is None or player.group_id != t.group_id or player.kind not in INVITABLE_KINDS:
            raise NotFound
        status = "accepted" if player.kind == "reserved" else "invited"
        entry = await db.get(TournamentEntry, (t.id, pid))
        if entry is None:
            db.add(TournamentEntry(tournament_id=t.id, player_id=pid, status=status))
        elif entry.status in ("declined", "removed"):
            entry.status = status
    await db.flush()


async def respond(db: AsyncSession, ctx: Context, accept: bool) -> None:
    if ctx.my_entry is None or ctx.my_entry.status == "removed":
        raise Forbidden
    if ctx.status != Status.SETUP:
        raise WrongStatus("Die Anmeldung ist geschlossen.")
    if ctx.my_player is not None and ctx.tournament.started_by == ctx.my_player.id and not accept:
        raise Conflict("Wer das Turnier startet, spielt mit.")
    ctx.my_entry.status = "accepted" if accept else "declined"
    await db.flush()


async def remove(db: AsyncSession, ctx: Context, player_id: uuid.UUID) -> None:
    check(Action.INVITE, ctx.status, ctx.actor)
    if player_id == ctx.tournament.started_by:
        raise Conflict("Wer das Turnier startet, spielt mit.")
    entry = await db.get(TournamentEntry, (ctx.tournament.id, player_id))
    if entry is None or entry.status == "removed":
        raise NotFound
    entry.status = "removed"
    await db.flush()


# ---------------------------------------------------------------------------
# Gäste (UC-05)
# ---------------------------------------------------------------------------


async def create_guest_link(
    db: AsyncSession, ctx: Context, user: AppUser
) -> tuple[str, Invitation]:
    check(Action.INVITE, ctx.status, ctx.actor)
    token = new_token()
    invitation = Invitation(
        token_hash=hash_token(token),
        group_id=ctx.tournament.group_id,
        tournament_id=ctx.tournament.id,
        created_by=user.id,
        expires_at=now() + timedelta(hours=GUEST_LINK_HOURS),
    )
    db.add(invitation)
    await db.flush()
    return token, invitation


async def guest_invitation(db: AsyncSession, token: str) -> tuple[Invitation, Tournament]:
    invitation = await db.get(Invitation, hash_token(token))
    if invitation is None or invitation.tournament_id is None or invitation.expires_at <= now():
        raise NotFound
    tournament = await db.get(Tournament, invitation.tournament_id, with_for_update=True)
    if tournament is None:
        raise NotFound
    return invitation, tournament


async def join_as_guest(db: AsyncSession, token: str, display_name: str) -> Player:
    invitation, tournament = await guest_invitation(db, token)
    if tournament.status != Status.SETUP:
        raise WrongStatus("Die Anmeldung ist geschlossen.")
    names = {p.display_name.lower() for _, p in await entries_with_players(db, tournament.id)}
    if display_name.lower() in names:
        raise Conflict("Diesen Namen gibt es im Turnier schon. Bitte mit Nachnamen-Kürzel.")
    guest = Player(group_id=tournament.group_id, kind="guest", display_name=display_name)
    db.add(guest)
    await db.flush()
    db.add(TournamentEntry(tournament_id=tournament.id, player_id=guest.id, status="accepted"))
    invitation.uses += 1
    await db.flush()
    return guest


# ---------------------------------------------------------------------------
# Auslosung, Draft, Farben, Abbruch (UC-06, UC-07)
# ---------------------------------------------------------------------------


async def seat(db: AsyncSession, ctx: Context) -> None:
    """Lost alle Zugesagten auf Plätze 1..n und schließt die Anmeldung.

    Der Seed geht an alle Handys, damit sie dieselbe Animation abspielen.
    """
    check(Action.SEAT, ctx.status, ctx.actor, ctx.format)
    t = ctx.tournament
    rows = await entries_with_players(db, t.id)
    accepted = sorted(
        (e for e, _ in rows if e.status == "accepted"), key=lambda e: str(e.player_id)
    )
    if len(accepted) < 2:
        raise Conflict("Zum Auslosen braucht es mindestens 2 Zusagen.")
    seed = secrets.randbits(31)
    order = draw_seats(accepted, random.Random(seed))
    for entry in accepted:
        entry.seat_no = None
    await db.flush()  # alte Plätze freigeben (eindeutig pro Turnier)
    for seat_no, entry in enumerate(order, start=1):
        entry.seat_no = seat_no
    for entry, _ in rows:
        if entry.status == "invited":
            entry.status = "declined"  # Anmeldung ist zu
    previous = (t.settings or {}).get("seating") or {}
    t.settings = {
        **(t.settings or {}),
        "seating": {"seed": seed, "draw": previous.get("draw", 0) + 1},
    }
    t.status = Status.SEATED
    await db.flush()


async def start_draft(db: AsyncSession, ctx: Context) -> None:
    check(Action.START_DRAFT, ctx.status, ctx.actor, ctx.format)
    ctx.tournament.status = Status.DRAFTING
    await db.flush()


async def start_build(db: AsyncSession, ctx: Context) -> None:
    """Sealed: Deckbau starten (ADR-0025). Schließt die Anmeldung und startet den Timer.

    Nur der Starter, nur aus der Anmeldung. Offene Einladungen gelten als abgesagt, wie beim
    Auslosen. Der Startzeitpunkt steht in ``settings.build_started_at``; daraus rechnen alle
    Handys denselben Countdown, und die Erinnerungsschleife schickt bei 0 den Push.
    """
    check(Action.START_BUILD, ctx.status, ctx.actor, ctx.format)
    t = ctx.tournament
    rows = await entries_with_players(db, t.id)
    if sum(1 for e, _ in rows if e.status == "accepted") < 2:
        raise Conflict("Zum Deckbau braucht es mindestens 2 Zusagen.")
    for entry, _ in rows:
        if entry.status == "invited":
            entry.status = "declined"  # Anmeldung ist zu
    t.settings = {**(t.settings or {}), "build_started_at": now().isoformat()}
    t.status = Status.BUILDING
    await db.flush()


async def report_colors(db: AsyncSession, ctx: Context, player_id: uuid.UUID, colors: str) -> None:
    """UC-07: jeder für sich; für Gäste und vorgemerkte Spieler auch Starter oder Admin."""
    t = ctx.tournament
    entry = await db.get(TournamentEntry, (t.id, player_id))
    if entry is None or entry.status != "accepted":
        raise NotFound
    own = ctx.my_player is not None and ctx.my_player.id == player_id
    if own:
        check(Action.REPORT_COLORS, ctx.status, ctx.actor)
    else:
        target = await db.get(Player, player_id)
        helper = ctx.actor.is_starter or ctx.actor.is_admin
        if target is None or target.kind not in FOR_OTHERS_KINDS or not helper:
            raise Forbidden
        check(Action.REPORT_COLORS, ctx.status, Actor(is_participant=True))
    entry.colors = colors
    await db.flush()


async def cancel(db: AsyncSession, ctx: Context) -> None:
    check(Action.CANCEL, ctx.status, ctx.actor)
    ctx.tournament.status = Status.CANCELLED
    ctx.tournament.cancel_requested_by = None
    ctx.tournament.cancel_requested_at = None
    await db.flush()


async def delete(db: AsyncSession, ctx: Context) -> None:
    """Turnier endgültig löschen, samt Gästen, die nur hier mitgespielt haben.

    Abgebrochene Turniere: Starter oder Admin. Abgeschlossene (z. B. fehlerhaft erfasste):
    nur der Admin; Ergebnisse, Spiele, Lebenspunkte und Ranglistenpunkte verschwinden mit.
    """
    check(Action.DELETE, ctx.status, ctx.actor)
    await purge(db, ctx.tournament)


async def purge(db: AsyncSession, tournament: Tournament) -> None:
    """Löscht ein Turnier ohne Rechteprüfung (für delete und das Admin-Skript)."""
    guests = list(
        await db.scalars(
            select(Player)
            .join(TournamentEntry, TournamentEntry.player_id == Player.id)
            .where(TournamentEntry.tournament_id == tournament.id, Player.kind == "guest")
        )
    )
    night_id = tournament.game_night_id
    await db.delete(tournament)  # Einträge, Runden, Matches, Gästelinks per CASCADE
    await db.flush()
    for guest in guests:
        await db.delete(guest)
    await db.flush()
    await _drop_own_night(db, night_id)


async def _drop_own_night(db: AsyncSession, night_id: uuid.UUID | None) -> None:
    """Einen Spieleabend, den das Turnier selbst angelegt hat, mit ihm löschen (Phase 6, AP-6)."""
    night = await db.get(GameNight, night_id) if night_id else None
    if night is None or night.poll_id is not None:
        return
    others = await db.scalar(
        select(func.count()).select_from(Tournament).where(Tournament.game_night_id == night.id)
    )
    spent = await db.scalar(
        select(func.count()).select_from(Expense).where(Expense.game_night_id == night.id)
    )
    if not others and not spent:  # Ausgaben bleiben erhalten (AP-8)
        await db.delete(night)
        await db.flush()


def public_url(path: str) -> str:
    return f"{settings.public_origin}{path}"
