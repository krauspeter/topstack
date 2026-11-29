"""Abstimmung „Spieler des Abends“ speichern und auswerten (Phase 5, AP-9)."""

import uuid
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from topstack.db.models import Award, AwardVote, Player, Tournament, TournamentEntry
from topstack.domain import vote as rules
from topstack.domain.tournament import Status
from topstack.services import tournaments as svc


@dataclass(frozen=True)
class VoteState:
    open: bool
    closes_at: datetime
    eligible: int
    voted: int
    can_vote: bool
    my_vote: uuid.UUID | None


async def _entries(db: AsyncSession, tid: uuid.UUID) -> list[tuple[TournamentEntry, Player]]:
    rows = await db.execute(
        select(TournamentEntry, Player)
        .join(Player, Player.id == TournamentEntry.player_id)
        .where(TournamentEntry.tournament_id == tid, TournamentEntry.status == "accepted")
    )
    return [(e, p) for e, p in rows.all()]


async def _votes(db: AsyncSession, tid: uuid.UUID) -> list[AwardVote]:
    return list(await db.scalars(select(AwardVote).where(AwardVote.tournament_id == tid)))


async def _counts(db: AsyncSession, t: Tournament) -> tuple[set[uuid.UUID], list[AwardVote]]:
    voters = {p.id for _, p in await _entries(db, t.id) if p.app_user_id is not None}
    return voters, [v for v in await _votes(db, t.id) if v.voter_id in voters]


async def state(db: AsyncSession, t: Tournament, me: uuid.UUID | None) -> VoteState | None:
    if t.status != Status.FINISHED or t.finished_at is None or t.imported:
        return None
    voters, votes = await _counts(db, t)
    open_ = rules.is_open(t.finished_at, svc.now(), len(voters), len(votes))
    mine = next((v.candidate_id for v in votes if v.voter_id == me), None)
    return VoteState(
        open=open_,
        closes_at=rules.closes_at(t.finished_at),
        eligible=len(voters),
        voted=len(votes),
        can_vote=open_ and me in voters,
        my_vote=mine,
    )


async def settle(db: AsyncSession, t: Tournament) -> None:
    """Ist die Abstimmung vorbei, den Award „Spieler des Abends“ einmal vergeben."""
    if t.status != Status.FINISHED or t.finished_at is None or t.imported:
        return
    voters, votes = await _counts(db, t)
    if rules.is_open(t.finished_at, svc.now(), len(voters), len(votes)):
        return
    done = await db.scalar(
        select(Award.id).where(Award.tournament_id == t.id, Award.kind == rules.KIND).limit(1)
    )
    if done is not None:
        return
    winners, count = rules.winners(v.candidate_id for v in votes)
    for p in winners:
        db.add(
            Award(
                group_id=t.group_id,
                tournament_id=t.id,
                player_id=p,
                kind=rules.KIND,
                details={"votes": count},
            )
        )
    if winners:
        await db.commit()


async def cast(db: AsyncSession, ctx: svc.Context, candidate: uuid.UUID) -> None:
    t = ctx.tournament
    me = ctx.my_player
    current = await state(db, t, me.id if me else None)
    if current is None or not current.open:
        raise svc.WrongStatus("Die Abstimmung ist vorbei.")
    if me is None or not current.can_vote:
        raise svc.Forbidden
    if candidate == me.id:
        raise svc.Conflict("Für dich selbst kannst du nicht stimmen.")
    if candidate not in {p.id for _, p in await _entries(db, t.id)}:
        raise svc.Conflict("Diese Person hat nicht mitgespielt.")
    existing = await db.get(AwardVote, (t.id, me.id))
    if existing is None:
        db.add(AwardVote(tournament_id=t.id, voter_id=me.id, candidate_id=candidate))
    else:
        existing.candidate_id = candidate
        existing.voted_at = svc.now()
    await db.flush()
