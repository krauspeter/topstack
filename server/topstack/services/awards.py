"""Awards eines Turniers berechnen, speichern und lesen (Phase 5, AP-9).

Berechnet wird beim Turnierabschluss aus den Spielen des Life-Trackers, den Ergebnissen und
den Farben (``domain/awards.py``); gespeichert in ``award``. Neu rechnen (z. B. nach einer
Korrektur) ersetzt die Awards des Turniers.
"""

import uuid
from dataclasses import dataclass
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from topstack.db.models import (
    Award,
    Game,
    GameEvent,
    GroupRules,
    Match,
    Player,
    Round,
    Tournament,
    TournamentEntry,
)
from topstack.domain import awards as rules

#: Werte in ``details``, die Spieler-IDs sind; die Ausgabe ersetzt sie durch Namen
PLAYER_DETAILS = ("against", "victim", "with")


@dataclass(frozen=True)
class AwardView:
    kind: str
    player_id: uuid.UUID
    details: dict[str, Any]


async def _games(db: AsyncSession, matches: list[Match]) -> list[rules.Game]:
    by_id = {m.id: m for m in matches}
    if not by_id:
        return []
    games = list(await db.scalars(select(Game).where(Game.match_id.in_(by_id))))
    if not games:
        return []
    events = list(
        await db.scalars(
            select(GameEvent)
            .where(GameEvent.game_id.in_([g.id for g in games]))
            .order_by(GameEvent.client_ts, GameEvent.seq)
        )
    )
    undone = {e.undo_of for e in events if e.type == "undo"}
    out = []
    for g in games:
        m = by_id[g.match_id]
        mine = [e for e in events if e.game_id == g.id]
        out.append(
            rules.Game(
                a=m.player_a_id,
                b=m.player_b_id,
                winner=g.winner_player_id,
                starting_life=g.starting_life,
                started_at=g.started_at,
                ended_at=g.ended_at,
                lives=[
                    rules.Life(e.player_id, e.delta or 0, e.client_ts)
                    for e in mine
                    if e.type == "life" and e.id not in undone and e.player_id is not None
                ],
                rolls=[
                    (e.player_id, e.value)
                    for e in mine
                    if e.type == "die_roll" and e.player_id is not None and e.value is not None
                ],
            )
        )
    return out


async def compute(db: AsyncSession, t: Tournament) -> list[rules.Award]:
    """Awards des Turniers berechnen, ohne zu speichern."""
    matches = list(
        await db.scalars(
            select(Match)
            .join(Round, Round.id == Match.round_id)
            .where(Round.tournament_id == t.id, Match.status == "finished")
        )
    )
    entries = list(
        await db.scalars(
            select(TournamentEntry).where(
                TournamentEntry.tournament_id == t.id, TournamentEntry.status == "accepted"
            )
        )
    )
    group_rules = await db.get(GroupRules, t.group_id)
    return rules.compute(
        await _games(db, matches),
        [rules.MatchResult(m.player_a_id, m.player_b_id, m.games_a, m.games_b) for m in matches],
        [rules.Entry(e.player_id, e.colors, e.final_place) for e in entries],
        off=group_rules.awards_off if group_rules else (),
    )


async def award(db: AsyncSession, t: Tournament) -> list[Award]:
    """Awards des Turniers neu berechnen und speichern (beim Abschluss)."""
    found = await compute(db, t)
    await db.execute(
        delete(Award).where(Award.tournament_id == t.id, Award.kind.in_(list(rules.KINDS)))
    )
    rows = [
        Award(
            group_id=t.group_id,
            tournament_id=t.id,
            player_id=a.player,
            kind=a.kind,
            details={k: str(v) if isinstance(v, uuid.UUID) else v for k, v in a.details.items()},
        )
        for a in found
    ]
    db.add_all(rows)
    await db.flush()
    return rows


async def of_tournament(db: AsyncSession, tid: uuid.UUID) -> list[AwardView]:
    """Awards in der Reihenfolge der Siegerehrung; Spieler-IDs in ``details`` werden Namen."""
    rows = list(await db.scalars(select(Award).where(Award.tournament_id == tid)))
    if not rows:
        return []
    ids = {r.player_id for r in rows}
    for r in rows:
        for key in PLAYER_DETAILS:
            if key in r.details:
                ids.add(uuid.UUID(str(r.details[key])))
    names = {
        p.id: p.display_name for p in await db.scalars(select(Player).where(Player.id.in_(ids)))
    }
    order = [*rules.KINDS, "player_of_the_night"]

    def view(r: Award) -> AwardView:
        details = dict(r.details)
        for key in PLAYER_DETAILS:
            if key in details:
                details[key] = names.get(uuid.UUID(str(details[key])), "?")
        return AwardView(r.kind, r.player_id, details)

    rows.sort(
        key=lambda r: (order.index(r.kind) if r.kind in order else 99, names.get(r.player_id, ""))
    )
    return [view(r) for r in rows]


async def counts(db: AsyncSession, player_id: uuid.UUID) -> dict[str, int]:
    """Wie oft ein Spieler welchen Award bekommen hat (alle Turniere seiner Gruppe)."""
    out: dict[str, int] = {}
    for kind in await db.scalars(select(Award.kind).where(Award.player_id == player_id)):
        out[kind] = out.get(kind, 0) + 1
    return out


@dataclass(frozen=True)
class BestOfThree:
    holders: list[uuid.UUID]
    places: dict[uuid.UUID, list[int]]


async def best_of_three(db: AsyncSession, group_id: uuid.UUID) -> BestOfThree:
    """„Bester der letzten 3 Drafts“ der Gruppe, aus den drei neuesten beendeten Turnieren."""
    latest = list(
        await db.scalars(
            select(Tournament.id)
            .where(Tournament.group_id == group_id, Tournament.status == "finished")
            .order_by(Tournament.held_on.desc(), Tournament.finished_at.desc().nulls_last())
            .limit(rules.BEST_OF)
        )
    )
    rows = await db.execute(
        select(
            TournamentEntry.tournament_id, TournamentEntry.player_id, TournamentEntry.final_place
        ).where(
            TournamentEntry.tournament_id.in_(latest),
            TournamentEntry.final_place.is_not(None),
        )
    )
    by_t: dict[uuid.UUID, dict[uuid.UUID, int]] = {t: {} for t in latest}
    for tid, pid, place in rows.all():
        by_t[tid][pid] = place
    holders, places = rules.best_of_last([by_t[t] for t in latest])
    return BestOfThree(holders, places)


#: Was der Ticker während des Turniers zeigt; Farben-Awards gibt es erst mit den Endplätzen
TICKER_KINDS = ("phoenix", "tremble", "blitz", "marathon", "hammer", "unbeaten", "lucky", "unlucky")


@dataclass(frozen=True)
class TickerItem:
    kind: str
    players: list[uuid.UUID]
    details: dict[str, Any]
    possible: bool = False


async def ticker(
    db: AsyncSession, t: Tournament, live: dict[uuid.UUID, tuple[int, int]]
) -> list[TickerItem]:
    """Award-Ticker (AP-11): was bisher feststeht, dazu „Phönix möglich“ im laufenden Spiel.

    ``live`` ist je laufendem Match der Stand (Leben A, Leben B).
    """
    matches = list(
        await db.scalars(
            select(Match).join(Round, Round.id == Match.round_id).where(Round.tournament_id == t.id)
        )
    )
    group_rules = await db.get(GroupRules, t.group_id)
    off = set(group_rules.awards_off) if group_rules else set()
    found = rules.compute(
        await _games(db, matches),
        [
            rules.MatchResult(m.player_a_id, m.player_b_id, m.games_a, m.games_b)
            for m in matches
            if m.status == "finished"
        ],
        [],
        off=off,
    )
    items: list[TickerItem] = []
    if "phoenix" not in off:
        low = [
            (p, value)
            for m in matches
            if m.id in live
            for p, value in ((m.player_a_id, live[m.id][0]), (m.player_b_id, live[m.id][1]))
            if 0 < value <= rules.PHOENIX_MAX_LIFE
        ]
        for p, value in sorted(low, key=lambda x: x[1]):
            items.append(TickerItem("phoenix", [p], {"life": value}, possible=True))
    for kind in TICKER_KINDS:
        hits = [a for a in found if a.kind == kind]
        if hits:
            details = {k: v for k, v in hits[0].details.items() if not isinstance(v, uuid.UUID)}
            items.append(TickerItem(kind, [a.player for a in hits], details))
    return items
