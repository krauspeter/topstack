"""Kalender: .ics je Spieleabend und persönlicher Abo-Kalender (Phase 6, AP-5, ADR-0023).

Der Abo-Link enthält ein Geheimnis; gespeichert wird nur sein Hash (wie bei Sitzungen). Wer
den Link hat, sieht Termine, Orte und Sets der Gruppen dieses Kontos, aber keine Namen.
"""

from __future__ import annotations

import uuid
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from topstack.config import settings
from topstack.db.models import AppUser, GameNight, Membership, PlayGroup, Poll
from topstack.domain import calendar as ics
from topstack.domain.poll import night_kind
from topstack.services.groups import NotFound, now
from topstack.services.tokens import hash_token, new_token

PAST_DAYS = 60


def app_url(night: GameNight) -> str:
    return f"{settings.public_origin}/termine/abend/{night.id}"


def webcal(url: str) -> str:
    return "webcal://" + url.split("://", 1)[1]


def event(night: GameNight, group_name: str, title: str | None = None) -> ics.Event:
    what = title or "Spieleabend"
    kind = night_kind(night.set_code, night.format)
    summary = f"{group_name}: {what}" + (f" · {kind}" if kind else "")
    return ics.Event(
        uid=f"game-night-{night.id}",
        starts_at=night.starts_at,
        ends_at=night.ends_at,
        summary=summary,
        location=night.location,
        description=f"Zu- und Absagen in TopStack: {app_url(night)}",
        url=app_url(night),
        sequence=night.sequence,
        cancelled=night.status == "cancelled",
    )


async def _title(db: AsyncSession, night: GameNight) -> str | None:
    if night.poll_id is None:
        return None
    poll = await db.get(Poll, night.poll_id)
    return poll.title if poll else None


async def night_ics(db: AsyncSession, night: GameNight) -> str:
    group = await db.get(PlayGroup, night.group_id)
    name = group.name if group else "TopStack"
    return ics.calendar([event(night, name, await _title(db, night))], name, now())


async def feed(db: AsyncSession, user: AppUser) -> str:
    """Alle Spieleabende der eigenen Gruppen ab 60 Tagen zurück, abgesagte als CANCELLED."""
    rows = await db.execute(
        select(GameNight, PlayGroup.name)
        .join(PlayGroup, PlayGroup.id == GameNight.group_id)
        .join(Membership, Membership.group_id == GameNight.group_id)
        .where(
            Membership.app_user_id == user.id,
            PlayGroup.deleted_at.is_(None),
            GameNight.starts_at >= now() - timedelta(days=PAST_DAYS),
        )
        .order_by(GameNight.starts_at)
    )
    events = [event(n, name, await _title(db, n)) for n, name in rows.all()]
    return ics.calendar(events, "TopStack Spieleabende", now())


async def create_token(db: AsyncSession, user: AppUser) -> str:
    """Neuen Abo-Link erzeugen; ein alter hört damit auf zu funktionieren."""
    token = new_token()
    user.calendar_token_hash = hash_token(token)
    user.calendar_created_at = now()
    await db.flush()
    return token


async def revoke(db: AsyncSession, user: AppUser) -> None:
    user.calendar_token_hash = None
    user.calendar_created_at = None
    await db.flush()


async def user_by_token(db: AsyncSession, token: str) -> AppUser:
    user = await db.scalar(select(AppUser).where(AppUser.calendar_token_hash == hash_token(token)))
    if user is None or user.deleted_at is not None:
        raise NotFound
    return user


async def night_of_poll(db: AsyncSession, poll_id: uuid.UUID) -> GameNight:
    night = await db.scalar(select(GameNight).where(GameNight.poll_id == poll_id))
    if night is None:
        raise NotFound
    return night
