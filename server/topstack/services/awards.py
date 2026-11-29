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


async def award(db: AsyncSession, t: Tournament) -> list[Award]:
    """Awards des Turniers neu berechnen und speichern (beim Abschluss)."""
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
    found = rules.compute(
        await _games(db, matches),
        [rules.MatchResult(m.player_a_id, m.player_b_id, m.games_a, m.games_b) for m in matches],
        [rules.Entry(e.player_id, e.colors, e.final_place) for e in entries],
        off=group_rules.awards_off if group_rules else (),
    )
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
