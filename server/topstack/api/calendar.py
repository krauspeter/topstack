"""Kalender: .ics je Spieleabend und Abo-Kalender (Phase 6, AP-5, T2, ADR-0023)."""

import uuid
from datetime import datetime

from fastapi import APIRouter, Response, status
from pydantic import BaseModel

from topstack.api.deps import CurrentUser, Db
from topstack.api.polls import errors
from topstack.config import settings
from topstack.services import calendar as svc
from topstack.services import polls

router = APIRouter(tags=["Kalender"])

ICS = "text/calendar; charset=utf-8"


class CalendarState(BaseModel):
    active: bool
    created_at: datetime | None


class CalendarLink(BaseModel):
    """``url`` mit ``webcal://`` für Kalender-Apps, ``https_url`` zum Einfügen von Hand."""

    url: str
    https_url: str


def _ics(text: str, filename: str, *, download: bool = True) -> Response:
    headers = {"Cache-Control": "no-cache"}
    if download:
        headers["Content-Disposition"] = f'attachment; filename="{filename}"'
    return Response(text, media_type=ICS, headers=headers)


@router.get("/game-nights/{nid}/ics", response_class=Response)
async def night_ics(nid: uuid.UUID, user: CurrentUser, db: Db) -> Response:
    """Einzelner Termin zum Importieren."""
    async with errors("Spieleabend"):
        night, _ = await polls.load_night(db, nid, user)
    return _ics(await svc.night_ics(db, night), "spieleabend.ics")


@router.get("/public/polls/{code}/termin.ics", response_class=Response)
async def public_night_ics(code: str, db: Db) -> Response:
    """Für alle mit dem Umfrage-Link (AP-4): der festgelegte Termin als .ics."""
    async with errors("Termin"):
        poll = await polls.by_code(db, code)
        night = await svc.night_of_poll(db, poll.id)
    return _ics(await svc.night_ics(db, night), "spieleabend.ics")


@router.get("/me/calendar")
async def calendar_state(user: CurrentUser) -> CalendarState:
    return CalendarState(
        active=user.calendar_token_hash is not None, created_at=user.calendar_created_at
    )


@router.post("/me/calendar")
async def calendar_link(user: CurrentUser, db: Db) -> CalendarLink:
    """Neuer geheimer Abo-Link; ein alter funktioniert danach nicht mehr."""
    token = await svc.create_token(db, user)
    await db.commit()
    https = f"{settings.public_origin}/api/v1/calendar/{token}.ics"
    return CalendarLink(url=svc.webcal(https), https_url=https)


@router.delete("/me/calendar", status_code=status.HTTP_204_NO_CONTENT)
async def calendar_off(user: CurrentUser, db: Db) -> None:
    await svc.revoke(db, user)
    await db.commit()


@router.get("/calendar/{token}.ics", response_class=Response)
async def calendar_feed(token: str, db: Db) -> Response:
    """Abo-Kalender ohne Anmeldung; das Geheimnis steht im Pfad."""
    async with errors("Kalender"):
        user = await svc.user_by_token(db, token)
    return _ics(await svc.feed(db, user), "topstack.ics", download=False)
