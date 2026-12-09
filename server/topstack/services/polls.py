"""Terminumfrage und Spieleabend (Phase 6, AP-2, ADR-0023).

Jedes Mitglied mit Spielrecht legt Umfragen an, schlägt Termine und Sets vor und stimmt ab.
Festlegen, Frist ändern und Absagen dürfen der Ersteller und die Admins der Gruppe. Beim
Festlegen entsteht ein Spieleabend; danach sagen Mitglieder über den gewählten Termin zu oder
ab. Die Regeln für den Vorschlag stehen in ``topstack.domain.poll``.
"""

from __future__ import annotations

import secrets
import uuid
from collections.abc import Callable
from dataclasses import dataclass, replace
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from topstack.db.models import (
    AppUser,
    GameNight,
    Membership,
    Player,
    PlayGroup,
    Poll,
    PollOption,
    PollSet,
    PollSetVote,
    PollVote,
    PollVoter,
    Tournament,
)
from topstack.domain import groups as group_rules
from topstack.domain import poll as rules
from topstack.domain.groups import Permission
from topstack.domain.poll import Answer
from topstack.domain.reminders import local
from topstack.services import groups, push
from topstack.services.groups import Access, Conflict, Forbidden, NotFound, now
from topstack.services.push import Message
from topstack.services.tokens import hash_token, new_token

__all__ = ["Conflict", "Forbidden", "NotFound"]


class Invalid(Exception):
    """Eingabe passt nicht (422)."""


class SimilarName(Conflict):
    """Gastname ähnelt einem Mitglied: erst nachfragen, ob es nicht doch das Mitglied ist."""

    def __init__(self, member: str) -> None:
        super().__init__(f"Bist du {member}? Dann melde dich an, sonst zählt deine Stimme doppelt.")
        self.member = member


@dataclass(frozen=True)
class NewOption:
    starts_at: datetime
    ends_at: datetime | None = None
    location: str | None = None


# ---------------------------------------------------------------------------
# Laden und Rechte
# ---------------------------------------------------------------------------


async def load_poll(db: AsyncSession, pid: uuid.UUID, user: AppUser) -> tuple[Poll, Access]:
    poll = await db.get(Poll, pid)
    if poll is None:
        raise NotFound
    return poll, (await groups.access(db, poll.group_id, user)).require(
        Permission.VIEW, write=False
    )


async def load_night(db: AsyncSession, nid: uuid.UUID, user: AppUser) -> tuple[GameNight, Access]:
    night = await db.get(GameNight, nid)
    if night is None:
        raise NotFound
    a = await groups.access(db, night.group_id, user)
    return night, a.require(Permission.VIEW, write=False)


def may_manage(a: Access, created_by: uuid.UUID | None, user: AppUser) -> bool:
    return not a.archived and (created_by == user.id or a.can(Permission.MANAGE))


def _require_manage(a: Access, created_by: uuid.UUID | None, user: AppUser) -> None:
    a.require(Permission.PLAY)
    if not may_manage(a, created_by, user):
        raise Forbidden


def status(poll: Poll, at: datetime | None = None) -> str:
    if poll.cancelled_at is not None:
        return "cancelled"
    if poll.chosen_option is not None:
        return "fixed"
    if poll.deadline is not None and poll.deadline <= (at or now()):
        return "closed"
    return "open"


def _require_open(poll: Poll) -> None:
    match status(poll):
        case "cancelled":
            raise Conflict("Die Umfrage ist abgesagt.")
        case "fixed":
            raise Conflict("Der Termin steht schon fest.")
        case "closed":
            raise Conflict("Die Abstimmung ist vorbei.")


def _check_option(o: NewOption) -> NewOption:
    if o.starts_at <= now():
        raise Invalid("Ein Termin muss in der Zukunft liegen.")
    if o.ends_at is not None and o.ends_at <= o.starts_at:
        raise Invalid("Das Ende muss nach dem Beginn liegen.")
    return NewOption(o.starts_at, o.ends_at, rules.clean(o.location, rules.MAX_LOCATION))


# ---------------------------------------------------------------------------
# Umfrage anlegen und ergänzen
# ---------------------------------------------------------------------------


async def create(
    db: AsyncSession,
    a: Access,
    user: AppUser,
    *,
    title: str,
    options: list[NewOption],
    note: str | None = None,
    deadline: datetime | None = None,
    ask_set: bool = False,
    sets: list[str] = (),  # type: ignore[assignment]
) -> Poll:
    a.require(Permission.PLAY)
    name = rules.clean(title, rules.MAX_TITLE)
    if name is None:
        raise Invalid("Die Umfrage braucht einen Titel.")
    if not options:
        raise Invalid("Die Umfrage braucht mindestens einen Termin.")
    if len(options) > rules.MAX_OPTIONS:
        raise Invalid(f"Höchstens {rules.MAX_OPTIONS} Termine.")
    if deadline is not None and deadline <= now():
        raise Invalid("Die Frist muss in der Zukunft liegen.")
    checked = [_check_option(o) for o in options]
    if len({o.starts_at for o in checked}) < len(checked):
        raise Invalid("Ein Termin steht doppelt in der Umfrage.")
    poll = Poll(
        group_id=a.group.id,
        created_by=user.id,
        title=name,
        note=rules.clean(note, rules.MAX_NOTE),
        deadline=deadline,
        ask_set=ask_set or bool(sets),
    )
    db.add(poll)
    await db.flush()
    for o in checked:
        db.add(
            PollOption(
                poll_id=poll.id,
                starts_at=o.starts_at,
                ends_at=o.ends_at,
                location=o.location,
                proposed_by=user.id,
            )
        )
    for s in sets:
        await _add_set(db, poll, s)
    await db.flush()
    await _push_members(
        db,
        a,
        user,
        "poll_new",
        Message(
            title="Neue Terminumfrage",
            body=f"{await _name(db, a.group.id, user.id)} fragt: {name}. Stimm ab, wann du kannst.",
            url=f"/termine/umfrage/{poll.id}",
            tag=f"poll:{poll.id}",
        ),
    )
    return poll


async def add_option(db: AsyncSession, a: Access, poll: Poll, user: AppUser, o: NewOption) -> None:
    a.require(Permission.PLAY)
    _require_open(poll)
    existing = list(await db.scalars(select(PollOption).where(PollOption.poll_id == poll.id)))
    if not rules.can_add_option(len(existing)):
        raise Conflict(f"Die Umfrage hat schon {rules.MAX_OPTIONS} Termine.")
    o = _check_option(o)
    if any(e.starts_at == o.starts_at for e in existing):
        raise Conflict("Diesen Termin gibt es schon.")
    db.add(
        PollOption(
            poll_id=poll.id,
            starts_at=o.starts_at,
            ends_at=o.ends_at,
            location=o.location,
            proposed_by=user.id,
        )
    )
    await db.flush()


async def _add_set(db: AsyncSession, poll: Poll, name: str) -> PollSet:
    clean = rules.clean(name, rules.MAX_SET)
    if clean is None:
        raise Invalid("Der Set-Vorschlag braucht einen Namen.")
    sets = list(await db.scalars(select(PollSet).where(PollSet.poll_id == poll.id)))
    same = next((s for s in sets if s.name.lower() == clean.lower()), None)
    if same is not None:
        return same
    if len(sets) >= rules.MAX_SETS:
        raise Conflict(f"Höchstens {rules.MAX_SETS} Set-Vorschläge.")
    s = PollSet(poll_id=poll.id, name=clean)
    db.add(s)
    await db.flush()
    return s


async def add_set(db: AsyncSession, a: Access, poll: Poll, name: str) -> PollSet:
    a.require(Permission.PLAY)
    _require_open(poll)
    if not poll.ask_set:
        raise Conflict("Diese Umfrage fragt nicht nach dem Set.")
    return await _add_set(db, poll, name)


async def edit(
    db: AsyncSession,
    a: Access,
    poll: Poll,
    user: AppUser,
    changes: dict[str, object],
) -> None:
    """Titel, Notiz und Frist ändern; eine neue Frist öffnet eine beendete Abstimmung wieder."""
    _require_manage(a, poll.created_by, user)
    if poll.cancelled_at is not None or poll.chosen_option is not None:
        raise Conflict("Die Umfrage ist schon abgeschlossen.")
    if "title" in changes:
        title = rules.clean(changes["title"], rules.MAX_TITLE)  # type: ignore[arg-type]
        if title is None:
            raise Invalid("Die Umfrage braucht einen Titel.")
        poll.title = title
    if "note" in changes:
        poll.note = rules.clean(changes["note"], rules.MAX_NOTE)  # type: ignore[arg-type]
    if "deadline" in changes:
        deadline = changes["deadline"]
        if deadline is not None and deadline <= now():  # type: ignore[operator]
            raise Invalid("Die Frist muss in der Zukunft liegen.")
        poll.deadline = deadline  # type: ignore[assignment]
    await db.flush()


# ---------------------------------------------------------------------------
# Abstimmen
# ---------------------------------------------------------------------------


async def _voter(db: AsyncSession, poll: Poll, user: AppUser) -> PollVoter:
    voter = await db.scalar(
        select(PollVoter).where(PollVoter.poll_id == poll.id, PollVoter.app_user_id == user.id)
    )
    if voter is None:
        voter = PollVoter(poll_id=poll.id, app_user_id=user.id)
        db.add(voter)
        await db.flush()
    return voter


async def _set_answer(
    db: AsyncSession, option_id: uuid.UUID, voter: PollVoter, answer: str
) -> str | None:
    """Antwort speichern; liefert die vorherige."""
    vote = await db.get(PollVote, (option_id, voter.id))
    before = vote.answer if vote else None
    if vote is None:
        db.add(PollVote(option_id=option_id, voter_id=voter.id, answer=answer))
    else:
        vote.answer = answer
    return before


async def vote(
    db: AsyncSession,
    a: Access,
    poll: Poll,
    user: AppUser,
    answers: dict[uuid.UUID, Answer],
    set_id: uuid.UUID | None = None,
) -> None:
    a.require(Permission.PLAY)
    _require_open(poll)
    options = {
        o.id for o in await db.scalars(select(PollOption).where(PollOption.poll_id == poll.id))
    }
    if not set(answers) <= options:
        raise Invalid("Diesen Termin gibt es in der Umfrage nicht.")
    voter = await _voter(db, poll, user)
    for option_id, answer in answers.items():
        await _set_answer(db, option_id, voter, answer.value)
    if set_id is not None:
        await _set_set_vote(db, poll, voter, set_id)
    await db.flush()


async def _set_set_vote(db: AsyncSession, poll: Poll, voter: PollVoter, set_id: uuid.UUID) -> None:
    chosen = await db.get(PollSet, set_id)
    if chosen is None or chosen.poll_id != poll.id:
        raise Invalid("Diesen Set-Vorschlag gibt es nicht.")
    existing = await db.get(PollSetVote, (poll.id, voter.id))
    if existing is None:
        db.add(PollSetVote(poll_id=poll.id, voter_id=voter.id, set_id=set_id))
    else:
        existing.set_id = set_id


# ---------------------------------------------------------------------------
# Auswerten
# ---------------------------------------------------------------------------


@dataclass
class OptionView:
    option: PollOption
    proposed_by: str | None
    tally: rules.Tally
    my_answer: str | None


@dataclass
class VoterView:
    id: uuid.UUID
    name: str
    is_guest: bool
    is_me: bool
    answers: dict[uuid.UUID, str]
    set_id: uuid.UUID | None


@dataclass
class SetView:
    id: uuid.UUID
    name: str
    votes: int
    mine: bool


@dataclass
class PollView:
    poll: Poll
    status: str
    created_by: str | None
    can_vote: bool
    can_manage: bool
    options: list[OptionView]
    voters: list[VoterView]
    sets: list[SetView]
    missing: list[str]
    suggestion: uuid.UUID | None
    too_few: bool
    best_set: uuid.UUID | None
    game_night_id: uuid.UUID | None = None


async def names(db: AsyncSession, gid: uuid.UUID) -> dict[uuid.UUID, str]:
    """Konto → Anzeigename in der Gruppe (Spielername, sonst Kontoname)."""
    out = {
        u: n
        for u, n in (
            await db.execute(
                select(Membership.app_user_id, AppUser.display_name)
                .join(AppUser, AppUser.id == Membership.app_user_id)
                .where(Membership.group_id == gid)
            )
        ).all()
    }
    for u, n in (
        await db.execute(
            select(Player.app_user_id, Player.display_name).where(
                Player.group_id == gid, Player.app_user_id.is_not(None)
            )
        )
    ).all():
        out[u] = n
    return out


async def _name(db: AsyncSession, gid: uuid.UUID, user_id: uuid.UUID) -> str:
    return (await names(db, gid)).get(user_id, "Jemand")


async def players(db: AsyncSession, gid: uuid.UUID) -> list[uuid.UUID]:
    """Konten der Gruppe mit Spielrecht (keine Zuschauer)."""
    rows = await db.scalars(select(Membership).where(Membership.group_id == gid))
    return [m.app_user_id for m in rows if group_rules.allows(m.role, Permission.PLAY)]


async def view(db: AsyncSession, a: Access, poll: Poll, user: AppUser) -> PollView:
    """Sicht eines Mitglieds."""
    return await _build(
        db,
        poll,
        is_me=lambda v: v.app_user_id == user.id,
        can_vote=a.can(Permission.PLAY) and not a.archived,
        can_manage=may_manage(a, poll.created_by, user) and a.can(Permission.PLAY),
        with_missing=True,
    )


async def guest_view(db: AsyncSession, poll: Poll, voter_id: uuid.UUID | None) -> PollView:
    """Sicht über den Link für alle (AP-4): ohne Verwalten und ohne „wer fehlt noch“."""
    return await _build(
        db,
        poll,
        is_me=lambda v: v.id == voter_id,
        can_vote=True,
        can_manage=False,
        with_missing=False,
    )


async def _build(
    db: AsyncSession,
    poll: Poll,
    *,
    is_me: Callable[[PollVoter], bool],
    can_vote: bool,
    can_manage: bool,
    with_missing: bool,
) -> PollView:
    who = await names(db, poll.group_id)
    options = list(
        await db.scalars(
            select(PollOption).where(PollOption.poll_id == poll.id).order_by(PollOption.starts_at)
        )
    )
    voters = list(
        await db.scalars(
            select(PollVoter).where(PollVoter.poll_id == poll.id).order_by(PollVoter.created_at)
        )
    )
    votes = (
        list(
            await db.scalars(
                select(PollVote).where(PollVote.option_id.in_([o.id for o in options]))
            )
        )
        if options
        else []
    )
    sets = list(
        await db.scalars(
            select(PollSet).where(PollSet.poll_id == poll.id).order_by(PollSet.created_at)
        )
    )
    set_votes = {
        v.voter_id: v.set_id
        for v in await db.scalars(select(PollSetVote).where(PollSetVote.poll_id == poll.id))
    }
    by_option: dict[uuid.UUID, list[str]] = {o.id: [] for o in options}
    by_voter: dict[uuid.UUID, dict[uuid.UUID, str]] = {v.id: {} for v in voters}
    for v in votes:
        by_option[v.option_id].append(v.answer)
        by_voter[v.voter_id][v.option_id] = v.answer
    me = next((v for v in voters if is_me(v)), None)
    mine = by_voter.get(me.id, {}) if me else {}
    state = status(poll)
    suggestion = rules.best_option({o.id: o.starts_at for o in options}, by_option)
    yes = rules.tally(by_option[suggestion]).yes if suggestion else 0
    voted_users = {v.app_user_id for v in voters if by_voter[v.id]}
    night = await db.scalar(select(GameNight.id).where(GameNight.poll_id == poll.id))
    return PollView(
        poll=poll,
        status=state,
        created_by=who.get(poll.created_by) if poll.created_by else None,
        can_vote=state == "open" and can_vote,
        can_manage=can_manage,
        options=[
            OptionView(
                o,
                who.get(o.proposed_by) if o.proposed_by else None,
                rules.tally(by_option[o.id]),
                mine.get(o.id),
            )
            for o in options
        ],
        voters=[
            VoterView(
                v.id,
                v.guest_name or who.get(v.app_user_id, "Ehemaliges Mitglied"),  # type: ignore[arg-type]
                v.guest_name is not None,
                is_me(v),
                by_voter[v.id],
                set_votes.get(v.id),
            )
            for v in voters
        ],
        sets=[
            SetView(
                s.id,
                s.name,
                sum(1 for x in set_votes.values() if x == s.id),
                me is not None and set_votes.get(me.id) == s.id,
            )
            for s in sets
        ],
        missing=sorted(
            (who.get(u, "?") for u in await players(db, poll.group_id) if u not in voted_users),
            key=str.lower,
        )
        if with_missing
        else [],
        suggestion=suggestion,
        too_few=rules.too_few(yes),
        best_set=rules.best_set({s.id: s.created_at for s in sets}, set_votes.values()),
        game_night_id=night,
    )


async def all_access(db: AsyncSession, user: AppUser) -> list[Access]:
    """Zugang zu allen eigenen Gruppen, für „Termine“ über alle Gruppen (T20)."""
    ids = await db.scalars(
        select(Membership.group_id)
        .join(PlayGroup, PlayGroup.id == Membership.group_id)
        .where(Membership.app_user_id == user.id, PlayGroup.deleted_at.is_(None))
    )
    return [await groups.access(db, gid, user) for gid in list(ids)]


async def of_group(db: AsyncSession, a: Access, user: AppUser) -> list[PollView]:
    """Offene Umfragen zuerst, dann die letzten abgeschlossenen; höchstens 20."""
    polls = list(
        await db.scalars(
            select(Poll)
            .where(Poll.group_id == a.group.id)
            .order_by(Poll.created_at.desc())
            .limit(20)
        )
    )
    views = [await view(db, a, p, user) for p in polls]
    return sorted(views, key=lambda v: v.status not in ("open", "closed"))


# ---------------------------------------------------------------------------
# Festlegen und absagen
# ---------------------------------------------------------------------------


def night_format(value: str | None) -> str | None:
    """Turnierart des Abends speichern: Draft ist der Normalfall und bleibt leer (ADR-0025)."""
    return None if value in (None, "draft") else value


async def fix(
    db: AsyncSession,
    a: Access,
    poll: Poll,
    user: AppUser,
    option_id: uuid.UUID,
    set_name: str | None = None,
    format: str | None = None,
) -> GameNight:
    _require_manage(a, poll.created_by, user)
    if poll.cancelled_at is not None:
        raise Conflict("Die Umfrage ist abgesagt.")
    if poll.chosen_option is not None:
        raise Conflict("Der Termin steht schon fest.")
    option = await db.get(PollOption, option_id)
    if option is None or option.poll_id != poll.id:
        raise Invalid("Diesen Termin gibt es in der Umfrage nicht.")
    if set_name is None and poll.ask_set:
        v = await view(db, a, poll, user)
        set_name = next((s.name for s in v.sets if s.id == v.best_set), None)
    poll.chosen_option = option.id
    poll.closed_at = now()
    night = GameNight(
        group_id=poll.group_id,
        poll_id=poll.id,
        starts_at=option.starts_at,
        ends_at=option.ends_at,
        location=option.location,
        set_code=rules.clean(set_name, rules.MAX_SET),
        format=night_format(format),
        created_by=poll.created_by or user.id,
    )
    db.add(night)
    await db.flush()
    await _push_members(db, a, user, "night_fixed", _night_message("Spieleabend steht fest", night))
    return night


async def cancel(db: AsyncSession, a: Access, poll: Poll, user: AppUser) -> None:
    """Offene Umfrage absagen; ein festgelegter Abend wird über den Spieleabend abgesagt."""
    _require_manage(a, poll.created_by, user)
    if poll.chosen_option is not None:
        raise Conflict("Der Termin steht schon fest. Sag stattdessen den Spieleabend ab.")
    if poll.cancelled_at is None:
        poll.cancelled_at = now()
        poll.closed_at = poll.cancelled_at
        await db.flush()


# ---------------------------------------------------------------------------
# Spieleabend
# ---------------------------------------------------------------------------


@dataclass
class NightView:
    night: GameNight
    status: str
    created_by: str | None
    can_manage: bool
    can_answer: bool
    yes: list[str]
    maybe: list[str]
    no: list[str]
    my_answer: str | None
    guests: list[str]  # Gäste unter den Zu- und Absagen
    can_prepare: bool


def night_status(night: GameNight, at: datetime | None = None) -> str:
    if night.status == "cancelled":
        return "cancelled"
    end = rules.ends(night.starts_at, night.ends_at)
    return "past" if end <= (at or now()) else "planned"


async def attendance(db: AsyncSession, night: GameNight) -> list[tuple[PollVoter, str]]:
    poll = await db.get(Poll, night.poll_id) if night.poll_id else None
    if poll is None or poll.chosen_option is None:
        return []
    rows = await db.execute(
        select(PollVoter, PollVote.answer)
        .join(PollVote, PollVote.voter_id == PollVoter.id)
        .where(PollVote.option_id == poll.chosen_option)
        .order_by(PollVoter.created_at)
    )
    return [(v, ans) for v, ans in rows.all()]


async def night_view(db: AsyncSession, a: Access, night: GameNight, user: AppUser) -> NightView:
    who = await names(db, night.group_id)
    rows = await attendance(db, night)
    lists: dict[str, list[str]] = {x.value: [] for x in Answer}
    mine = None
    for voter, ans in rows:
        lists[ans].append(voter.guest_name or who.get(voter.app_user_id, "?"))  # type: ignore[arg-type]
        if voter.app_user_id == user.id:
            mine = ans
    state = night_status(night)
    return NightView(
        night=night,
        status=state,
        created_by=who.get(night.created_by) if night.created_by else None,
        can_manage=may_manage(a, night.created_by, user) and a.can(Permission.PLAY),
        can_answer=state == "planned"
        and night.poll_id is not None
        and a.can(Permission.PLAY)
        and not a.archived,
        yes=lists["yes"],
        maybe=lists["maybe"],
        no=lists["no"],
        my_answer=mine,
        guests=[v.guest_name for v, _ in rows if v.guest_name is not None],
        can_prepare=night.status == "planned"
        and rules.can_prepare(night.starts_at, night.ends_at, now())
        and a.can(Permission.PLAY)
        and a.player is not None
        and not a.archived,
    )


async def nights_of_group(db: AsyncSession, a: Access, user: AppUser) -> list[NightView]:
    """Kommende Abende (früheste zuerst), danach die letzten vergangenen oder abgesagten."""
    rows = list(
        await db.scalars(
            select(GameNight)
            .where(GameNight.group_id == a.group.id)
            .order_by(GameNight.starts_at.desc())
            .limit(30)
        )
    )
    views = [await night_view(db, a, n, user) for n in rows]
    upcoming = sorted((v for v in views if v.status == "planned"), key=lambda v: v.night.starts_at)
    return upcoming + [v for v in views if v.status != "planned"]


async def attend(
    db: AsyncSession, a: Access, night: GameNight, user: AppUser, answer: Answer
) -> None:
    """Zu- oder Absage nach dem Festlegen; der Ersteller erfährt davon per Push."""
    a.require(Permission.PLAY)
    if night_status(night) != "planned":
        raise Conflict("Der Spieleabend ist vorbei oder abgesagt.")
    poll = await db.get(Poll, night.poll_id) if night.poll_id else None
    if poll is None or poll.chosen_option is None:
        raise Conflict("Zu- und Absagen gibt es nur bei Abenden aus einer Umfrage.")
    voter = await _voter(db, poll, user)
    before = await _set_answer(db, poll.chosen_option, voter, answer.value)
    await db.flush()
    if before == answer.value or night.created_by in (None, user.id):
        return
    name = await _name(db, night.group_id, user.id)
    text = {
        Answer.YES: f"{name} kommt",
        Answer.MAYBE: f"{name} kommt vielleicht",
        Answer.NO: f"{name} sagt ab",
    }[answer]
    msg = Message(
        title="Zu- und Absagen",
        body=f"{text}: {rules.when(night.starts_at)}",
        url=f"/termine/abend/{night.id}",
        tag=f"night:{night.id}:attendance",
    )
    await send(db, night.group_id, "attendance", msg, [night.created_by])


async def edit_night(
    db: AsyncSession, a: Access, night: GameNight, user: AppUser, changes: dict[str, object]
) -> None:
    """Verschieben, Ort, Set oder Turnierart ändern. Bei neuem Termin oder Ort geht ein Push an
    alle; ein schon vorbereitetes Turnier behält seine Turnierart."""
    _require_manage(a, night.created_by, user)
    if night.status == "cancelled":
        raise Conflict("Der Spieleabend ist abgesagt.")
    before = (night.starts_at, night.location)
    starts = changes.get("starts_at", night.starts_at)
    ends = changes.get("ends_at", night.ends_at)
    if "starts_at" in changes and starts <= now():  # type: ignore[operator]
        raise Invalid("Ein Termin muss in der Zukunft liegen.")
    if ends is not None and ends <= starts:  # type: ignore[operator]
        raise Invalid("Das Ende muss nach dem Beginn liegen.")
    night.starts_at = starts  # type: ignore[assignment]
    night.ends_at = ends  # type: ignore[assignment]
    if "location" in changes:
        night.location = rules.clean(changes["location"], rules.MAX_LOCATION)  # type: ignore[arg-type]
    if "set_code" in changes:
        night.set_code = rules.clean(changes["set_code"], rules.MAX_SET)  # type: ignore[arg-type]
    if "format" in changes:
        night.format = night_format(changes["format"])  # type: ignore[arg-type]
    night.reminded_at = None if night.starts_at != before[0] else night.reminded_at
    if (night.starts_at, night.location) != before:
        # Ein vorbereitetes, noch nicht ausgelostes Turnier zieht mit um (AP-6)
        for t in await db.scalars(
            select(Tournament).where(
                Tournament.game_night_id == night.id, Tournament.status == "setup"
            )
        ):
            t.held_on = local(night.starts_at).date()
            t.location = night.location
    night.sequence += 1  # Kalender erkennen die .ics als Update (AP-5)
    await db.flush()
    if (night.starts_at, night.location) != before:
        title = (
            "Spieleabend verschoben" if night.starts_at != before[0] else "Spieleabend: neuer Ort"
        )
        await _push_members(db, a, user, "night_changed", _night_message(title, night))


async def cancel_night(db: AsyncSession, a: Access, night: GameNight, user: AppUser) -> None:
    _require_manage(a, night.created_by, user)
    if night.status == "cancelled":
        return
    night.status = "cancelled"
    night.sequence += 1
    await db.flush()
    await _push_members(db, a, user, "night_changed", _night_message("Spieleabend abgesagt", night))


# ---------------------------------------------------------------------------
# Push
# ---------------------------------------------------------------------------


def _night_message(title: str, night: GameNight) -> Message:
    where = f" · {night.location}" if night.location else ""
    return Message(
        title=title,
        body=f"{rules.when(night.starts_at)}{where}",
        url=f"/termine/abend/{night.id}",
        tag=f"night:{night.id}",
    )


async def send(
    db: AsyncSession, gid: uuid.UUID, event: str, msg: Message, users: list[uuid.UUID]
) -> None:
    """Push an Konten; wer in mehreren Gruppen ist, sieht den Gruppennamen davor (T20)."""
    if not users:
        return
    group = await db.get(PlayGroup, gid)
    rows = await db.execute(
        select(Membership.app_user_id, func.count())
        .join(PlayGroup, PlayGroup.id == Membership.group_id)
        .where(Membership.app_user_id.in_(users), PlayGroup.deleted_at.is_(None))
        .group_by(Membership.app_user_id)
    )
    count = {u: n for u, n in rows.all()}
    named = replace(msg, body=f"{group.name}: {msg.body}") if group else msg
    await push.send(db, [(u, event, named if count.get(u, 0) > 1 else msg) for u in users])


async def _push_members(db: AsyncSession, a: Access, by: AppUser, event: str, msg: Message) -> None:
    """An alle Mitglieder mit Spielrecht außer dem Auslöser."""
    users = [u for u in await players(db, a.group.id) if u != by.id]
    await send(db, a.group.id, event, msg, users)


# ---------------------------------------------------------------------------
# Link für alle und Gäste (AP-4)
# ---------------------------------------------------------------------------

CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"  # ohne 0/o, 1/l/i
CODE_LENGTH = 8
MAX_GUEST_NAME = 40


async def share_code(db: AsyncSession, a: Access, poll: Poll) -> str:
    """Kurzer Code für ``/u/<code>``; einmal erzeugt, bleibt er gleich."""
    a.require(Permission.PLAY)
    if poll.share_code is None:
        poll.share_code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))
        await db.flush()
    return poll.share_code


async def by_code(db: AsyncSession, code: str) -> Poll:
    poll = await db.scalar(select(Poll).where(Poll.share_code == code.lower()))
    if poll is None:
        raise NotFound
    group = await db.get(PlayGroup, poll.group_id)
    if group is None or group.deleted_at is not None:
        raise NotFound
    return poll


async def guest_by_token(db: AsyncSession, poll: Poll, token: str | None) -> PollVoter | None:
    if not token:
        return None
    return await db.scalar(
        select(PollVoter).where(
            PollVoter.poll_id == poll.id, PollVoter.guest_token_hash == hash_token(token)
        )
    )


async def is_member(db: AsyncSession, poll: Poll, user: AppUser | None) -> bool:
    if user is None:
        return False
    try:
        await groups.access(db, poll.group_id, user)
    except NotFound:
        return False
    return True


async def guest_vote(
    db: AsyncSession,
    poll: Poll,
    token: str | None,
    name: str | None,
    answers: dict[uuid.UUID, Answer],
    set_id: uuid.UUID | None = None,
    not_member: bool = False,
) -> tuple[str | None, PollVoter]:
    """Gast stimmt mit Namen ab; liefert beim ersten Mal den Token fürs Gerät.

    Ähnelt der Name einem Mitglied, fragt die App erst nach (``SimilarName``); mit
    ``not_member`` hat der Gast bestätigt, dass er nicht das Mitglied ist.
    """
    _require_open(poll)
    group = await db.get(PlayGroup, poll.group_id)
    if group is not None and group.archived_at is not None:
        raise Conflict("Die Gruppe ist archiviert.")
    voter = await guest_by_token(db, poll, token)
    new = None
    if voter is None:
        clean = rules.clean(name, MAX_GUEST_NAME)
        if clean is None:
            raise Invalid("Gib deinen Namen an, damit die anderen wissen, wer abstimmt.")
        members = list((await names(db, poll.group_id)).values())
        taken = {n.lower() for n in members}
        taken |= {
            g.lower()
            for g in await db.scalars(
                select(PollVoter.guest_name).where(
                    PollVoter.poll_id == poll.id, PollVoter.guest_name.is_not(None)
                )
            )
        }
        if clean.lower() in taken:
            raise Conflict(
                "Diesen Namen gibt es schon. Bist du Mitglied, melde dich an; sonst nimm "
                "z. B. deinen Namen mit Anfangsbuchstaben."
            )
        if not not_member and (like := rules.similar_member(clean, members)):
            raise SimilarName(like)
        new = new_token()
        voter = PollVoter(poll_id=poll.id, guest_name=clean, guest_token_hash=hash_token(new))
        db.add(voter)
        await db.flush()
    options = {
        o.id for o in await db.scalars(select(PollOption).where(PollOption.poll_id == poll.id))
    }
    if not set(answers) <= options:
        raise Invalid("Diesen Termin gibt es in der Umfrage nicht.")
    for option_id, answer in answers.items():
        await _set_answer(db, option_id, voter, answer.value)
    if set_id is not None:
        await _set_set_vote(db, poll, voter, set_id)
    await db.flush()
    return new, voter


async def remove_guest(
    db: AsyncSession, a: Access, poll: Poll, user: AppUser, voter_id: uuid.UUID
) -> None:
    """Ersteller und Admins löschen die Stimme eines Gasts, z. B. wenn sie doppelt ist."""
    _require_manage(a, poll.created_by, user)
    voter = await db.get(PollVoter, voter_id)
    if voter is None or voter.poll_id != poll.id or voter.guest_name is None:
        raise NotFound
    await db.delete(voter)
    await db.flush()


async def adopt_guest(
    db: AsyncSession, a: Access, poll: Poll, user: AppUser, token: str | None
) -> bool:
    """Gast-Stimme dieses Geräts ins eigene Konto übernehmen und die Gast-Zeile löschen.

    Hat das Mitglied zu einem Termin oder zum Set schon selbst abgestimmt, gilt seine eigene
    Stimme. Liefert ``False``, wenn es zum Token keinen Gast in dieser Umfrage gibt.
    """
    a.require(Permission.PLAY)
    guest = await guest_by_token(db, poll, token)
    if guest is None:
        return False
    voter = await _voter(db, poll, user)
    own = set(await db.scalars(select(PollVote.option_id).where(PollVote.voter_id == voter.id)))
    for v in list(await db.scalars(select(PollVote).where(PollVote.voter_id == guest.id))):
        if v.option_id not in own:
            db.add(PollVote(option_id=v.option_id, voter_id=voter.id, answer=v.answer))
    guest_set = await db.get(PollSetVote, (poll.id, guest.id))
    if guest_set is not None and await db.get(PollSetVote, (poll.id, voter.id)) is None:
        db.add(PollSetVote(poll_id=poll.id, voter_id=voter.id, set_id=guest_set.set_id))
    await db.flush()
    await db.delete(guest)
    await db.flush()
    return True


@dataclass(frozen=True)
class Preview:
    """Was die Link-Vorschau zeigt: nie Namen von Abstimmenden (T11)."""

    title: str
    description: str
    group: str


async def preview(db: AsyncSession, poll: Poll) -> Preview:
    group = await db.get(PlayGroup, poll.group_id)
    options = list(
        await db.scalars(
            select(PollOption).where(PollOption.poll_id == poll.id).order_by(PollOption.starts_at)
        )
    )
    state = status(poll)
    if state == "fixed":
        chosen = next((o for o in options if o.id == poll.chosen_option), None)
        text = f"Termin steht: {rules.when(chosen.starts_at)}" if chosen else "Termin steht fest."
    elif state == "cancelled":
        text = "Diese Umfrage ist abgesagt."
    else:
        dates = ", ".join(rules.when(o.starts_at) for o in options[:5])
        more = f" und {len(options) - 5} weitere" if len(options) > 5 else ""
        until = f" Abstimmen bis {rules.when(poll.deadline)}." if poll.deadline else ""
        text = f"Termine: {dates}{more}.{until} Stimm ab, wann du kannst."
    return Preview(title=poll.title, description=text, group=group.name if group else "TopStack")
