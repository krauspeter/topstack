"""Erinnerungen per Push (Phase 6, AP-5, T3 und T12), als Hintergrundschleife in der API.

Alle 5 Minuten: Spieleabende, deren Vortag 18 Uhr erreicht ist, offene Umfragen, deren
24-Stunden-Takt fällig ist, und Sealed-Turniere, deren Deckbau-Timer abgelaufen ist
(Phase 7). Zeitstempel am Abend, an der Umfrage bzw. in ``tournament.settings`` verhindern
doppeltes Senden; Zeilen werden mit ``FOR UPDATE SKIP LOCKED`` geholt. Ruhe im Match gilt wie
immer, weil alles über ``push.send`` geht.
"""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from topstack.db.models import GameNight, Poll, PollVote, PollVoter, Tournament
from topstack.domain import poll as poll_rules
from topstack.domain import reminders as rules
from topstack.domain.tournament import Status, build_over
from topstack.services import expenses, notify, polls
from topstack.services.groups import now
from topstack.services.push import Message

log = logging.getLogger("topstack.reminders")

LOOP_SECONDS = 300


@dataclass
class Sent:
    nights: int = 0
    polls: int = 0
    expenses: int = 0
    builds: int = 0


async def reminder_loop() -> None:
    from topstack.db.session import get_sessionmaker

    while True:
        try:
            async with get_sessionmaker()() as db:
                sent = await run(db)
                await db.commit()
            if sent.nights or sent.polls or sent.expenses or sent.builds:
                log.info(
                    "Erinnerungen: %s Abende, %s Umfragen, %s Abrechnungen, %s Deckbau-Enden",
                    sent.nights,
                    sent.polls,
                    sent.expenses,
                    sent.builds,
                )
        except Exception:  # Datenbank kurz weg o. Ä.: beim nächsten Durchlauf
            log.exception("Erinnerungen nicht verschickt")
        await asyncio.sleep(LOOP_SECONDS)


async def run(db: AsyncSession, *, at: datetime | None = None) -> Sent:
    at = at or now()
    sent = Sent()
    nights = await db.scalars(
        select(GameNight)
        .where(
            GameNight.status == "planned",
            GameNight.reminded_at.is_(None),
            GameNight.starts_at > at,
            GameNight.starts_at < at + timedelta(days=2),
        )
        .with_for_update(skip_locked=True)
    )
    for night in list(nights):
        if rules.eve_due(night.starts_at, night.reminded_at, at):
            await _remind_night(db, night, at)
            sent.nights += 1
    open_polls = await db.scalars(
        select(Poll)
        .where(
            Poll.chosen_option.is_(None),
            Poll.cancelled_at.is_(None),
            or_(Poll.deadline.is_(None), Poll.deadline > at),
        )
        .with_for_update(skip_locked=True)
    )
    for poll in list(open_polls):
        if rules.vote_due(poll.created_at, poll.last_reminder_at, at):
            await _remind_vote(db, poll, at)
            sent.polls += 1
    settled = await db.scalars(
        select(GameNight)
        .where(
            GameNight.expenses_reminded_at.is_(None),
            GameNight.starts_at < at,
            GameNight.starts_at > at - timedelta(days=rules.EXPENSE_DAYS + 2),
        )
        .with_for_update(skip_locked=True)
    )
    for night in list(settled):
        changed = await expenses.last_change(db, night)
        if rules.expenses_due(night.starts_at, changed, at) and await expenses.remind(
            db, night, at
        ):
            sent.expenses += 1
    sent.builds = await _builds_over(db, at)
    await db.flush()
    return sent


async def _builds_over(db: AsyncSession, at: datetime) -> int:
    """Sealed: Deckbau-Timer abgelaufen → einmal Push an alle Teilnehmer (ADR-0025).

    ``settings.build_end_notified_at`` verhindert doppeltes Senden, auch nach einem Neustart.
    Wird Runde 1 vorher gestartet, ist der Status nicht mehr ``building`` und es kommt nichts.
    """
    building = await db.scalars(
        select(Tournament)
        .where(Tournament.status == Status.BUILDING)
        .with_for_update(skip_locked=True)
    )
    count = 0
    for t in list(building):
        if not build_over(t.settings, at):
            continue
        t.settings = {**(t.settings or {}), "build_end_notified_at": at.isoformat()}
        await db.flush()
        await notify.build_over(db, t)
        count += 1
    return count


async def _attending(db: AsyncSession, night: GameNight) -> list:
    """Konten mit Ja oder Vielleicht; ein Abend ohne Umfrage erinnert alle Mitspieler."""
    poll = await db.get(Poll, night.poll_id) if night.poll_id else None
    if poll is None or poll.chosen_option is None:
        return await polls.players(db, night.group_id)
    rows = await db.scalars(
        select(PollVoter.app_user_id)
        .join(PollVote, PollVote.voter_id == PollVoter.id)
        .where(
            PollVote.option_id == poll.chosen_option,
            PollVote.answer.in_(("yes", "maybe")),
            PollVoter.app_user_id.is_not(None),
        )
    )
    return list(rows)


async def _remind_night(db: AsyncSession, night: GameNight, at: datetime) -> None:
    night.reminded_at = at
    same_day = rules.local(night.starts_at).date() == rules.local(at).date()
    where = f" · {night.location}" if night.location else ""
    kind = poll_rules.night_kind(night.set_code, night.format)
    kind = f" · {kind}" if kind else ""
    msg = Message(
        title="Heute ist Spieleabend" if same_day else "Morgen ist Spieleabend",
        body=f"{poll_rules.when(night.starts_at)}{where}{kind}",
        url=f"/termine/abend/{night.id}",
        tag=f"night:{night.id}:reminder",
    )
    users = await _attending(db, night)
    await polls.send(db, night.group_id, "night_reminder", msg, users)


async def _remind_vote(db: AsyncSession, poll: Poll, at: datetime) -> None:
    poll.last_reminder_at = at
    voted = set(
        await db.scalars(
            select(PollVoter.app_user_id)
            .join(PollVote, PollVote.voter_id == PollVoter.id)
            .where(PollVoter.poll_id == poll.id, PollVoter.app_user_id.is_not(None))
        )
    )
    missing = [u for u in await polls.players(db, poll.group_id) if u not in voted]
    msg = Message(
        title="Noch nicht abgestimmt",
        body=f"{poll.title}: stimm ab, wann du kannst.",
        url=f"/termine/umfrage/{poll.id}",
        tag=f"poll:{poll.id}:reminder",
    )
    await polls.send(db, poll.group_id, "vote_reminder", msg, missing)
