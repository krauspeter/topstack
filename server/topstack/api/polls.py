"""Terminumfrage und Spieleabend (Phase 6, AP-2, UC-21, ADR-0023)."""

import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import APIRouter, status

from topstack.api.deps import CurrentUser, Db
from topstack.api.problems import problem
from topstack.api.schemas import (
    AttendanceBody,
    GameNightOut,
    GameNightPatch,
    PollCreate,
    PollFix,
    PollOptionIn,
    PollOptionOut,
    PollOut,
    PollPatch,
    PollSetIn,
    PollSetOut,
    PollVoteBody,
    PollVoterOut,
)
from topstack.domain.poll import Answer
from topstack.services import groups
from topstack.services import polls as svc

router = APIRouter(tags=["Termine"])


@asynccontextmanager
async def errors(what: str = "Umfrage") -> AsyncIterator[None]:
    try:
        yield
    except svc.NotFound:
        raise problem(404, f"{what} nicht gefunden.") from None
    except svc.Forbidden:
        raise problem(403, "Das dürfen nur der Ersteller und die Admins der Gruppe.") from None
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
        game_night_id=v.game_night_id,
    )


def _night_out(v: svc.NightView) -> GameNightOut:
    n = v.night
    return GameNightOut(
        id=n.id,
        group_id=n.group_id,
        poll_id=n.poll_id,
        starts_at=n.starts_at,
        ends_at=n.ends_at,
        location=n.location,
        set_code=n.set_code,
        status=v.status,  # type: ignore[arg-type]
        created_by=v.created_by,
        can_manage=v.can_manage,
        can_answer=v.can_answer,
        yes=v.yes,
        maybe=v.maybe,
        no=v.no,
        my_answer=v.my_answer,  # type: ignore[arg-type]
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
        night = await svc.fix(db, a, poll, user, body.option_id, body.set_code)
    await db.commit()
    return _night_out(await svc.night_view(db, a, night, user))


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
        return [_night_out(v) for v in await svc.nights_of_group(db, a, user)]


async def _night(db: Db, nid: uuid.UUID, user: CurrentUser) -> GameNightOut:
    night, a = await svc.load_night(db, nid, user)
    return _night_out(await svc.night_view(db, a, night, user))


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
    """Verschieben, Ort oder Set ändern (Ersteller oder Admins)."""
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
