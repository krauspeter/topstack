"""Terminumfrage und Spieleabend (Phase 6, AP-2, UC-21, ADR-0023)."""

import html
import json
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import APIRouter, Header, Request, Response, status
from fastapi.responses import HTMLResponse

from topstack.api.deps import CurrentUser, Db
from topstack.api.problems import problem
from topstack.api.schemas import (
    AttendanceBody,
    GameNightOut,
    GameNightPatch,
    GuestVoteBody,
    GuestVoteOut,
    NightTournament,
    PollCreate,
    PollFix,
    PollOptionIn,
    PollOptionOut,
    PollOut,
    PollPatch,
    PollSetIn,
    PollSetOut,
    PollShareLink,
    PollVoteBody,
    PollVoterOut,
    PublicPollOut,
)
from topstack.config import settings
from topstack.db.models import AppUser, PlayGroup
from topstack.domain.poll import Answer
from topstack.services import auth, groups, nights
from topstack.services import polls as svc

router = APIRouter(tags=["Termine"])
# Kurzer Link /u/<code> außerhalb von /api/v1 (siehe Caddyfile), mit Link-Vorschau (T11)
share_router = APIRouter(tags=["Termine"])


@asynccontextmanager
async def errors(what: str = "Umfrage") -> AsyncIterator[None]:
    try:
        yield
    except svc.NotFound:
        raise problem(404, f"{what} nicht gefunden.") from None
    except svc.Forbidden:
        raise problem(403, "Das dürfen nur der Ersteller und die Admins der Gruppe.") from None
    except svc.SimilarName as exc:
        raise problem(409, str(exc), code="similar_member", names=[exc.member]) from None
    except svc.Conflict as exc:
        raise problem(409, str(exc)) from None
    except svc.Invalid as exc:
        raise problem(422, str(exc)) from None


def _poll_out(v: svc.PollView) -> PollOut:
    p = v.poll
    return PollOut(
        id=p.id,
        group_id=p.group_id,
        title=p.title,
        note=p.note,
        deadline=p.deadline,
        ask_set=p.ask_set,
        status=v.status,  # type: ignore[arg-type]
        created_by=v.created_by,
        created_at=p.created_at,
        can_vote=v.can_vote,
        can_manage=v.can_manage,
        options=[
            PollOptionOut(
                id=o.option.id,
                starts_at=o.option.starts_at,
                ends_at=o.option.ends_at,
                location=o.option.location,
                proposed_by=o.proposed_by,
                yes=o.tally.yes,
                maybe=o.tally.maybe,
                no=o.tally.no,
                score=o.tally.score,
                my_answer=o.my_answer,  # type: ignore[arg-type]
            )
            for o in v.options
        ],
        voters=[
            PollVoterOut(
                id=x.id,
                name=x.name,
                is_guest=x.is_guest,
                is_me=x.is_me,
                answers=x.answers,  # type: ignore[arg-type]
                set_id=x.set_id,
            )
            for x in v.voters
        ],
        sets=[PollSetOut(id=s.id, name=s.name, votes=s.votes, mine=s.mine) for s in v.sets],
        missing=v.missing,
        suggestion=v.suggestion,
        too_few=v.too_few,
        best_set=v.best_set,
        chosen_option=p.chosen_option,
        game_night_id=v.game_night_id,
    )


async def _night_out(db: Db, v: svc.NightView) -> GameNightOut:
    n = v.night
    return GameNightOut(
        id=n.id,
        group_id=n.group_id,
        poll_id=n.poll_id,
        starts_at=n.starts_at,
        ends_at=n.ends_at,
        location=n.location,
        set_code=n.set_code,
        format=n.format,  # type: ignore[arg-type]
        status=v.status,  # type: ignore[arg-type]
        created_by=v.created_by,
        can_manage=v.can_manage,
        can_answer=v.can_answer,
        yes=v.yes,
        maybe=v.maybe,
        no=v.no,
        my_answer=v.my_answer,  # type: ignore[arg-type]
        guests=v.guests,
        can_prepare=v.can_prepare,
        tournaments=[
            NightTournament(
                id=t.id,
                set_code=t.set_code,
                status=t.status,
                format=t.format,  # type: ignore[arg-type]
                variant=t.variant,  # type: ignore[arg-type]
            )
            for t in await nights.of_night(db, n)
        ],
    )


def _option(o: PollOptionIn) -> svc.NewOption:
    return svc.NewOption(o.starts_at, o.ends_at, o.location)


async def _poll(db: Db, pid: uuid.UUID, user: CurrentUser) -> PollOut:
    poll, a = await svc.load_poll(db, pid, user)
    return _poll_out(await svc.view(db, a, poll, user))


# ---------------------------------------------------------------------------
# Umfragen
# ---------------------------------------------------------------------------


@router.get("/groups/{gid}/polls")
async def list_polls(gid: uuid.UUID, user: CurrentUser, db: Db) -> list[PollOut]:
    """Offene Umfragen zuerst, dann die letzten abgeschlossenen."""
    async with errors("Gruppe"):
        a = await groups.access(db, gid, user)
        return [_poll_out(v) for v in await svc.of_group(db, a, user)]


@router.get("/me/polls")
async def my_polls(user: CurrentUser, db: Db) -> list[PollOut]:
    """Umfragen aller eigenen Gruppen (T20); die App sortiert und filtert."""
    async with errors():
        return [
            _poll_out(v)
            for a in await svc.all_access(db, user)
            for v in await svc.of_group(db, a, user)
        ]


@router.post("/groups/{gid}/polls", status_code=status.HTTP_201_CREATED)
async def create_poll(gid: uuid.UUID, body: PollCreate, user: CurrentUser, db: Db) -> PollOut:
    async with errors("Gruppe"):
        a = await groups.access(db, gid, user)
        poll = await svc.create(
            db,
            a,
            user,
            title=body.title,
            note=body.note,
            deadline=body.deadline,
            ask_set=body.ask_set,
            options=[_option(o) for o in body.options],
            sets=body.sets,
        )
    await db.commit()
    return await _poll(db, poll.id, user)


@router.get("/polls/{pid}")
async def get_poll(pid: uuid.UUID, user: CurrentUser, db: Db) -> PollOut:
    async with errors():
        return await _poll(db, pid, user)


@router.patch("/polls/{pid}")
async def patch_poll(pid: uuid.UUID, body: PollPatch, user: CurrentUser, db: Db) -> PollOut:
    async with errors():
        poll, a = await svc.load_poll(db, pid, user)
        await svc.edit(db, a, poll, user, body.model_dump(exclude_unset=True))
    await db.commit()
    return await _poll(db, pid, user)


@router.post("/polls/{pid}/options", status_code=status.HTTP_201_CREATED)
async def add_option(pid: uuid.UUID, body: PollOptionIn, user: CurrentUser, db: Db) -> PollOut:
    async with errors():
        poll, a = await svc.load_poll(db, pid, user)
        await svc.add_option(db, a, poll, user, _option(body))
    await db.commit()
    return await _poll(db, pid, user)


@router.post("/polls/{pid}/sets", status_code=status.HTTP_201_CREATED)
async def add_set(pid: uuid.UUID, body: PollSetIn, user: CurrentUser, db: Db) -> PollOut:
    async with errors():
        poll, a = await svc.load_poll(db, pid, user)
        await svc.add_set(db, a, poll, body.name)
    await db.commit()
    return await _poll(db, pid, user)


@router.put("/polls/{pid}/vote")
async def vote(pid: uuid.UUID, body: PollVoteBody, user: CurrentUser, db: Db) -> PollOut:
    """Eigene Stimmen setzen oder ändern; nicht genannte Termine bleiben, wie sie sind."""
    async with errors():
        poll, a = await svc.load_poll(db, pid, user)
        answers = {k: Answer(v) for k, v in body.answers.items()}
        await svc.vote(db, a, poll, user, answers, body.set_id)
    await db.commit()
    return await _poll(db, pid, user)


@router.post("/polls/{pid}/fix", status_code=status.HTTP_201_CREATED)
async def fix(pid: uuid.UUID, body: PollFix, user: CurrentUser, db: Db) -> GameNightOut:
    """Termin festlegen: Der Spieleabend entsteht, alle bekommen einen Push."""
    async with errors():
        poll, a = await svc.load_poll(db, pid, user)
        night = await svc.fix(db, a, poll, user, body.option_id, body.set_code, body.format)
    await db.commit()
    return await _night_out(db, await svc.night_view(db, a, night, user))


@router.delete("/polls/{pid}/voters/{vid}")
async def remove_guest(pid: uuid.UUID, vid: uuid.UUID, user: CurrentUser, db: Db) -> PollOut:
    """Stimme eines Gasts löschen (Ersteller und Admins), z. B. wenn sie doppelt ist."""
    async with errors("Gast"):
        poll, a = await svc.load_poll(db, pid, user)
        await svc.remove_guest(db, a, poll, user, vid)
    await db.commit()
    return await _poll(db, pid, user)


@router.delete("/polls/{pid}", status_code=status.HTTP_204_NO_CONTENT)
async def cancel_poll(pid: uuid.UUID, user: CurrentUser, db: Db) -> None:
    async with errors():
        poll, a = await svc.load_poll(db, pid, user)
        await svc.cancel(db, a, poll, user)
    await db.commit()


# ---------------------------------------------------------------------------
# Spieleabende
# ---------------------------------------------------------------------------


@router.get("/groups/{gid}/game-nights")
async def list_nights(gid: uuid.UUID, user: CurrentUser, db: Db) -> list[GameNightOut]:
    """Kommende Abende zuerst (früheste oben), danach vergangene und abgesagte."""
    async with errors("Gruppe"):
        a = await groups.access(db, gid, user)
        return [await _night_out(db, v) for v in await svc.nights_of_group(db, a, user)]


@router.get("/me/game-nights")
async def my_nights(user: CurrentUser, db: Db) -> list[GameNightOut]:
    """Spieleabende aller eigenen Gruppen (T20); die App sortiert und filtert."""
    async with errors("Spieleabend"):
        return [
            await _night_out(db, v)
            for a in await svc.all_access(db, user)
            for v in await svc.nights_of_group(db, a, user)
        ]


async def _night(db: Db, nid: uuid.UUID, user: CurrentUser) -> GameNightOut:
    night, a = await svc.load_night(db, nid, user)
    return await _night_out(db, await svc.night_view(db, a, night, user))


@router.get("/game-nights/{nid}")
async def get_night(nid: uuid.UUID, user: CurrentUser, db: Db) -> GameNightOut:
    async with errors("Spieleabend"):
        return await _night(db, nid, user)


@router.put("/game-nights/{nid}/attendance")
async def attend(nid: uuid.UUID, body: AttendanceBody, user: CurrentUser, db: Db) -> GameNightOut:
    """Zu- oder Absage nach dem Festlegen."""
    async with errors("Spieleabend"):
        night, a = await svc.load_night(db, nid, user)
        await svc.attend(db, a, night, user, Answer(body.answer))
    await db.commit()
    return await _night(db, nid, user)


@router.patch("/game-nights/{nid}")
async def patch_night(
    nid: uuid.UUID, body: GameNightPatch, user: CurrentUser, db: Db
) -> GameNightOut:
    """Verschieben, Ort, Set oder Turnierart ändern (Ersteller oder Admins)."""
    async with errors("Spieleabend"):
        night, a = await svc.load_night(db, nid, user)
        await svc.edit_night(db, a, night, user, body.model_dump(exclude_unset=True))
    await db.commit()
    return await _night(db, nid, user)


@router.delete("/game-nights/{nid}", status_code=status.HTTP_204_NO_CONTENT)
async def cancel_night(nid: uuid.UUID, user: CurrentUser, db: Db) -> None:
    async with errors("Spieleabend"):
        night, a = await svc.load_night(db, nid, user)
        await svc.cancel_night(db, a, night, user)
    await db.commit()


# ---------------------------------------------------------------------------
# Link für alle, Gäste und Link-Vorschau (AP-4)
# ---------------------------------------------------------------------------

GuestToken = Annotated[str | None, Header(alias="X-Gast-Token", max_length=100)]


def share_url(code: str) -> str:
    return f"{settings.public_origin}/u/{code}"


@router.post("/polls/{pid}/share-link")
async def share_link(pid: uuid.UUID, user: CurrentUser, db: Db) -> PollShareLink:
    """Link für alle; wer ihn hat, sieht die Umfrage und stimmt als Gast mit Namen ab."""
    async with errors():
        poll, a = await svc.load_poll(db, pid, user)
        code = await svc.share_code(db, a, poll)
    await db.commit()
    return PollShareLink(code=code, url=share_url(code))


async def _optional_user(request: Request, db: Db) -> AppUser | None:
    token = request.cookies.get(auth.SESSION_COOKIE)
    resolved = await auth.resolve_session(db, token) if token else None
    return resolved.user if resolved else None


@router.get("/public/polls/{code}")
async def public_poll(
    code: str, request: Request, db: Db, response: Response, token: GuestToken = None
) -> PublicPollOut:
    """Ohne Anmeldung. Mitglieder der Gruppe werden in ihre Umfrage geschickt."""
    async with errors():
        poll = await svc.by_code(db, code)
    group = await db.get(PlayGroup, poll.group_id)
    assert group is not None
    response.headers["Cache-Control"] = "no-store"
    if await svc.is_member(db, poll, await _optional_user(request, db)):
        return PublicPollOut(poll=None, member_poll_id=poll.id, group_name=group.name)
    voter = await svc.guest_by_token(db, poll, token)
    view = await svc.guest_view(db, poll, voter.id if voter else None)
    return PublicPollOut(poll=_poll_out(view), member_poll_id=None, group_name=group.name)


@router.post("/polls/{pid}/adopt-guest")
async def adopt_guest(
    pid: uuid.UUID, user: CurrentUser, db: Db, token: GuestToken = None
) -> PollOut:
    """Wer als Gast abgestimmt und sich dann angemeldet hat: Gast-Stimme ins Konto übernehmen.

    Die App schickt den Gast-Token des Geräts. Ohne passenden Gast ändert sich nichts.
    """
    async with errors():
        poll, a = await svc.load_poll(db, pid, user)
        await svc.adopt_guest(db, a, poll, user, token)
    await db.commit()
    return await _poll(db, pid, user)


@router.put("/public/polls/{code}/vote")
async def guest_vote(
    code: str, body: GuestVoteBody, db: Db, token: GuestToken = None
) -> GuestVoteOut:
    """Gast stimmt ab. Beim ersten Mal kommt ein Token zurück, das die App auf dem Gerät hält."""
    async with errors():
        poll = await svc.by_code(db, code)
        answers = {k: Answer(v) for k, v in body.answers.items()}
        new, voter = await svc.guest_vote(
            db, poll, token, body.name, answers, body.set_id, body.not_member
        )
    await db.commit()
    return GuestVoteOut(token=new, poll=_poll_out(await svc.guest_view(db, poll, voter.id)))


PAGE = """<!doctype html>
<html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="description" content="{description}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="TopStack · {group}">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{description}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0; url={target}">
<style>body{{background:#121218;color:#f2f0ea;font-family:system-ui,sans-serif;padding:24px}}
a{{color:#e8c26a}}</style>
</head><body>
<p>{title}</p><p>{description}</p>
<p><a href="{target}">Zur Umfrage</a></p>
<script>location.replace({target_js});</script>
</body></html>
"""


@share_router.get("/u/{code}", response_class=HTMLResponse, include_in_schema=False)
async def share_page(code: str, db: Db) -> HTMLResponse:
    """Kleine Seite für Link-Vorschauen (WhatsApp & Co.); Menschen landen gleich in der App."""
    try:
        poll = await svc.by_code(db, code)
    except svc.NotFound:
        return HTMLResponse(
            '<!doctype html><meta charset="utf-8"><title>TopStack</title>'
            "<p>Diese Umfrage gibt es nicht mehr.</p>",
            status_code=404,
        )
    p = await svc.preview(db, poll)
    target = f"/umfrage/{poll.share_code}"
    esc = html.escape
    body = PAGE.format(
        title=esc(p.title),
        description=esc(p.description),
        group=esc(p.group),
        url=esc(share_url(poll.share_code or code)),
        image=esc(f"{settings.public_origin}/og-termine.png"),
        target=esc(target),
        target_js=json.dumps(target),
    )
    return HTMLResponse(body, headers={"Cache-Control": "no-cache"})
