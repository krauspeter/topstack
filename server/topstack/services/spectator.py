"""Zuschauer-Link (Phase 5, AP-7): anlegen, sperren, einlösen.

Ein Link je Turnier zur Zeit: Wer ihn öffnet, während einer gilt, bekommt denselben.
Anlegen dürfen Mitglieder (keine Zuschauer der Gruppe), sperren Ersteller und Admins.
"""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from topstack.db.models import AppUser, SpectatorLink, Tournament
from topstack.domain import spectator as rules
from topstack.domain.tournament import Status
from topstack.services import tournaments as svc
from topstack.services.tokens import new_token


class Gone(Exception):
    """Link abgelaufen oder gesperrt."""


async def active(db: AsyncSession, tid: uuid.UUID) -> SpectatorLink | None:
    return await db.scalar(
        select(SpectatorLink)
        .where(
            SpectatorLink.tournament_id == tid,
            SpectatorLink.revoked_at.is_(None),
            SpectatorLink.expires_at > svc.now(),
        )
        .order_by(SpectatorLink.created_at.desc())
        .limit(1)
    )


async def create(db: AsyncSession, ctx: svc.Context, user: AppUser) -> SpectatorLink:
    if not ctx.actor.is_member:
        raise svc.Forbidden
    if ctx.status in (Status.FINISHED, Status.CANCELLED):
        raise svc.WrongStatus("Das Turnier ist schon vorbei.")
    link = await active(db, ctx.tournament.id)
    if link is not None:
        return link
    link = SpectatorLink(
        tournament_id=ctx.tournament.id,
        token=new_token(),
        created_by=user.id,
        expires_at=rules.expires_at(svc.now()),
    )
    db.add(link)
    await db.flush()
    return link


def may_revoke(ctx: svc.Context, link: SpectatorLink, user: AppUser) -> bool:
    return link.created_by == user.id or ctx.actor.is_admin


async def revoke(db: AsyncSession, ctx: svc.Context, user: AppUser) -> None:
    link = await active(db, ctx.tournament.id)
    if link is None:
        raise svc.NotFound
    if not may_revoke(ctx, link, user):
        raise svc.Forbidden
    link.revoked_at = svc.now()
    await db.flush()


async def resolve(db: AsyncSession, token: str) -> Tournament:
    """Turnier zum Token; ``NotFound`` für Unbekanntes, ``Gone`` für Abgelaufenes."""
    link = await db.scalar(select(SpectatorLink).where(SpectatorLink.token == token))
    if link is None:
        raise svc.NotFound
    if link.revoked_at is not None or link.expires_at <= svc.now():
        raise Gone
    tournament = await db.get(Tournament, link.tournament_id)
    if tournament is None:
        raise svc.NotFound
    return tournament
