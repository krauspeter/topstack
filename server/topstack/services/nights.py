"""Turnier und Spieleabend verknüpfen (Phase 6, AP-6, T4/T5, ADR-0023).

„Turnier vorbereiten“ am Spieleabend übernimmt die Zusagen: Wer Ja gesagt hat, ist dabei (auch
Gäste), wer Vielleicht gesagt hat, wird eingeladen; Gäste mit Vielleicht kommen nicht mit, sie
könnten eine Einladung nicht beantworten. Ein Turnier, das ohne diesen Weg startet, hängt sich
an den Spieleabend von heute oder legt selbst einen an.
"""

from __future__ import annotations

import uuid
from datetime import timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from topstack.db.models import AppUser, GameNight, Player, Tournament, TournamentEntry
from topstack.domain import poll as rules
from topstack.domain.reminders import local
from topstack.domain.tournament import Format, Variant
from topstack.services import polls, tournaments
from topstack.services.groups import Access, Conflict, now


async def attach(db: AsyncSession, t: Tournament, user: AppUser) -> GameNight:
    """Turnier an den Spieleabend von heute hängen; gibt es keinen, entsteht einer (T5)."""
    at = now()
    rows = await db.scalars(
        select(GameNight)
        .where(
            GameNight.group_id == t.group_id,
            GameNight.status == "planned",
            GameNight.starts_at > at - timedelta(days=2),
            GameNight.starts_at < at + timedelta(days=2),
        )
        .order_by(GameNight.starts_at)
    )
    today = [n for n in rows if rules.night_is_on(n.starts_at, n.ends_at, at)]
    if today:
        night = min(today, key=lambda n: abs(n.starts_at - at))
    else:
        night = GameNight(
            group_id=t.group_id,
            starts_at=at.replace(second=0, microsecond=0),
            location=t.location,
            set_code=t.set_code,
            format="sealed" if t.format == "sealed" else None,
            created_by=user.id,
        )
        db.add(night)
        await db.flush()
    t.game_night_id = night.id
    await db.flush()
    return night


async def prepare(
    db: AsyncSession,
    a: Access,
    night: GameNight,
    user: AppUser,
    *,
    set_code: str,
    overrides: dict[str, Any] | None = None,
    format: Format | None = None,
    variant: Variant | None = None,
    boosters: int | None = None,
    build_minutes: int | None = None,
) -> tuple[Tournament, list[uuid.UUID]]:
    """Turnier aus dem Spieleabend; liefert auch die eingeladenen Spieler für den Push.

    Ohne ``format`` übernimmt das Turnier die Turnierart des Abends, ohne die gilt Draft
    (Phase 7, AP-5, S7). Beim Sealed gelten ohne Angabe 6 Booster und 45 Minuten Deckbau.
    """
    if night.status == "cancelled":
        raise Conflict("Der Spieleabend ist abgesagt.")
    if not rules.can_prepare(night.starts_at, night.ends_at, now()):
        raise Conflict("Ein Turnier lässt sich ab dem Vortag bis zum Ende des Abends vorbereiten.")
    t = await tournaments.start(
        db,
        night.group_id,
        user,
        set_code=set_code,
        location=night.location,
        rules=overrides,
        held_on=local(night.starts_at).date(),
        format=format or Format(night.format or Format.DRAFT),
        variant=variant,
        boosters=boosters,
        build_minutes=build_minutes,
    )
    t.game_night_id = night.id
    players = {
        p.app_user_id: p
        for p in await db.scalars(
            select(Player).where(Player.group_id == night.group_id, Player.kind == "member")
        )
    }
    allowed = set(await polls.players(db, night.group_id))
    taken = {p.display_name.lower() for p in players.values()}
    invited: list[uuid.UUID] = []
    for voter, answer in await polls.attendance(db, night):
        if voter.guest_name is not None:
            if answer != "yes":
                continue
            name = voter.guest_name
            if name.lower() in taken:  # ein Mitglied heißt inzwischen genauso
                name = f"{name} (Gast)"
            taken.add(name.lower())
            player = Player(group_id=night.group_id, kind="guest", display_name=name)
            db.add(player)
            await db.flush()
        else:
            found = players.get(voter.app_user_id) if voter.app_user_id in allowed else None
            if answer == "no" or found is None or found.id == t.started_by:
                continue
            player = found
        status = "accepted" if answer == "yes" else "invited"
        db.add(TournamentEntry(tournament_id=t.id, player_id=player.id, status=status))
        if status == "invited":
            invited.append(player.id)
    await db.flush()
    return t, invited


async def of_night(db: AsyncSession, night: GameNight) -> list[Tournament]:
    """Turniere des Abends, älteste zuerst."""
    rows = await db.scalars(
        select(Tournament)
        .where(Tournament.game_night_id == night.id)
        .order_by(Tournament.created_at)
    )
    return list(rows)
