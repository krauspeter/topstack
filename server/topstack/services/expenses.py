"""Ausgaben eines Spieleabends (Phase 6, AP-8, T5 bis T8, T22 bis T25).

Jedes Mitglied mit Spielrecht trägt Posten ein und stellt ein, wer wie viel zahlt. Bezahlt hat
ein Mitglied, ein Spieler ohne Konto oder ein Gast. Abgehakte Überweisungen sind eigene
Zahlungen; ändert sich danach ein Posten, rechnet sich nur der Rest neu.

Personen heißen nach außen ``p:<Spieler-ID>`` oder ``g:<Gastname>``. Die Zeile in
``expense_person`` entsteht erst, wenn jemand in einem Posten vorkommt.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from topstack.db.models import (
    AppUser,
    Expense,
    ExpensePerson,
    ExpenseShare,
    GameNight,
    Player,
    Settlement,
    Tournament,
    TournamentEntry,
)
from topstack.domain import expenses as rules
from topstack.domain import poll as poll_rules
from topstack.domain.expenses import Kind, Split, Transfer
from topstack.domain.groups import Permission
from topstack.services import polls
from topstack.services.groups import Access, Conflict, Forbidden, NotFound, now
from topstack.services.push import Message

MAX_GUEST = 40
MAX_EXPENSES = 100
FORMER = "Ehemaliger Spieler"


@dataclass(frozen=True)
class Person:
    key: str
    name: str
    is_guest: bool
    attending: bool  # Vorauswahl: Turnier des Abends, sonst Zusagen
    user_id: uuid.UUID | None = None


@dataclass(frozen=True)
class NewExpense:
    payer: str
    kind: Kind
    amount_cents: int
    note: str | None
    split: Split
    values: dict[str, int | None]


@dataclass
class ExpenseView:
    expense: Expense
    payer: str
    shares: list[tuple[str, int | None, int]]  # Person, Eingabe, Cent
    created_by: str | None
    can_edit: bool


@dataclass
class TransferView:
    from_: str
    to: str
    amount: int
    can_settle: bool
    paypal_url: str | None


@dataclass
class SettlementView:
    settlement: Settlement
    from_: str
    to: str
    can_undo: bool


@dataclass
class Overview:
    night: GameNight
    people: list[Person]
    me: str | None
    expenses: list[ExpenseView]
    balances: dict[str, int]
    transfers: list[TransferView]
    settlements: list[SettlementView]
    total: int
    can_add: bool


# ---------------------------------------------------------------------------
# Personen
# ---------------------------------------------------------------------------


def player_key(pid: uuid.UUID) -> str:
    return f"p:{pid}"


def guest_key(name: str) -> str:
    return f"g:{name}"


async def _rows(db: AsyncSession, night: GameNight) -> list[ExpensePerson]:
    return list(
        await db.scalars(
            select(ExpensePerson)
            .where(ExpensePerson.game_night_id == night.id)
            .order_by(ExpensePerson.id)
        )
    )


def _key(row: ExpensePerson) -> str:
    if row.player_id is not None:
        return player_key(row.player_id)
    # Spieler gelöscht und kein Name: eindeutig bleibt die Zeile selbst
    return guest_key(row.guest_name) if row.guest_name else f"x:{row.id}"


async def people(db: AsyncSession, night: GameNight) -> dict[str, Person]:
    """Alle, die in Frage kommen: Spieler der Gruppe, Gäste des Abends, schon Beteiligte."""
    players = list(
        await db.scalars(
            select(Player).where(
                Player.group_id == night.group_id, Player.kind.in_(("member", "reserved"))
            )
        )
    )
    allowed = set(await polls.players(db, night.group_id))
    by_user = {p.app_user_id: p for p in players if p.app_user_id is not None}

    # Wer war da? Teilnehmer der Turniere des Abends, sonst die Zusagen
    entries = await db.execute(
        select(Player)
        .join(TournamentEntry, TournamentEntry.player_id == Player.id)
        .join(Tournament, Tournament.id == TournamentEntry.tournament_id)
        .where(
            Tournament.game_night_id == night.id,
            Tournament.status != "cancelled",
            TournamentEntry.status == "accepted",
        )
    )
    entered = [p for (p,) in entries.all()]
    guests: dict[str, bool] = {}  # Gast → vorausgewählt
    attending: set[uuid.UUID] = {p.id for p in entered if p.kind != "guest"}
    for p in entered:
        if p.kind == "guest":
            guests[p.display_name] = True
    for voter, answer in await polls.attendance(db, night):
        yes = answer == "yes" and not entered
        if voter.guest_name is not None:
            if answer != "no" and not _has(guests, voter.guest_name):
                guests[voter.guest_name] = yes
        elif yes and voter.app_user_id in by_user:
            attending.add(by_user[voter.app_user_id].id)

    out: dict[str, Person] = {}
    for p in players:
        if p.kind == "member" and p.app_user_id not in allowed:
            continue  # Zuschauer
        key = player_key(p.id)
        out[key] = Person(key, p.display_name, False, p.id in attending, p.app_user_id)
    for name, there in guests.items():
        out[guest_key(name)] = Person(guest_key(name), name, True, there)
    for row in await _rows(db, night):
        key = _key(row)
        if key in out:
            continue
        if row.player_id is not None:
            p = await db.get(Player, row.player_id)
            name = p.display_name if p else FORMER
            out[key] = Person(key, name, False, False, p.app_user_id if p else None)
        else:
            out[key] = Person(key, row.guest_name or FORMER, True, False)
    return dict(sorted(out.items(), key=lambda kv: (kv[1].is_guest, kv[1].name.lower())))


def _has(guests: dict[str, bool], name: str) -> bool:
    return name.lower() in {g.lower() for g in guests}


async def _row(
    db: AsyncSession, night: GameNight, known: dict[str, Person], key: str
) -> ExpensePerson:
    """Zeile zu einer Person, bei Bedarf neu. Ein neuer Gast braucht nur einen Namen."""
    rows = {_key(r): r for r in await _rows(db, night)}
    if key not in known and key.startswith("g:"):
        name = poll_rules.clean(key[2:], MAX_GUEST)
        if name is None:
            raise rules.Invalid("Der Gast braucht einen Namen.")
        # Gleicher Name wie eine bekannte Person: dann ist sie gemeint
        same = next((p for p in known.values() if p.name.lower() == name.lower()), None)
        key = same.key if same else guest_key(name)
    if key in rows:
        return rows[key]
    if key.startswith("p:"):
        if key not in known:
            raise rules.Invalid("Diese Person gehört nicht zur Gruppe.")
        row = ExpensePerson(game_night_id=night.id, player_id=uuid.UUID(key[2:]))
    elif key.startswith("g:"):
        row = ExpensePerson(game_night_id=night.id, guest_name=key[2:])
    else:
        raise rules.Invalid("Diese Person gibt es nicht.")
    db.add(row)
    await db.flush()
    return row


# ---------------------------------------------------------------------------
# Laden und Rechte
# ---------------------------------------------------------------------------


async def load_night(
    db: AsyncSession, nid: uuid.UUID, user: AppUser, *, lock: bool = False
) -> tuple[GameNight, Access]:
    """Ausgaben sehen nur Mitglieder mit Spielrecht, keine Zuschauer."""
    night, a = await polls.load_night(db, nid, user)
    a.require(Permission.PLAY, write=lock)
    if lock:
        await db.refresh(night, with_for_update=True)
    return night, a


async def load_expense(
    db: AsyncSession, eid: uuid.UUID, user: AppUser
) -> tuple[Expense, GameNight, Access]:
    expense = await db.get(Expense, eid)
    if expense is None:
        raise NotFound
    night, a = await load_night(db, expense.game_night_id, user, lock=True)
    return expense, night, a


def _may_edit(a: Access, e: Expense, payer: Person | None, user: AppUser) -> bool:
    if a.archived:
        return False
    return (
        e.created_by == user.id
        or (payer is not None and payer.user_id == user.id)
        or a.can(Permission.MANAGE)
    )


def _may_settle(
    a: Access, night: GameNight, one: Person | None, two: Person | None, user: AppUser
) -> bool:
    """Zahler oder Empfänger; hat einer kein Konto, auch Ersteller des Abends und Admins (T24)."""
    if a.archived:
        return False
    accounts = [p.user_id if p else None for p in (one, two)]
    if user.id in accounts:
        return True
    return None in accounts and (night.created_by == user.id or a.can(Permission.MANAGE))


# ---------------------------------------------------------------------------
# Übersicht
# ---------------------------------------------------------------------------


@dataclass
class _Ledger:
    """Alles Gespeicherte eines Abends, Personen als Schlüssel."""

    keys: dict[uuid.UUID, str]
    expenses: list[Expense]
    shares: dict[uuid.UUID, list[ExpenseShare]]
    settlements: list[Settlement]

    def balances(self) -> dict[str, int]:
        return rules.balances(
            [(self.keys[e.payer_id], e.amount_cents) for e in self.expenses],
            [
                (self.keys[s.person_id], s.amount_cents)
                for rows in self.shares.values()
                for s in rows
            ],
            [
                Transfer(self.keys[s.from_id], self.keys[s.to_id], s.amount_cents)
                for s in self.settlements
            ],
        )


async def _ledger(db: AsyncSession, night: GameNight) -> _Ledger:
    expenses = list(
        await db.scalars(
            select(Expense)
            .where(Expense.game_night_id == night.id)
            .order_by(Expense.position, Expense.created_at)
        )
    )
    shares: dict[uuid.UUID, list[ExpenseShare]] = {e.id: [] for e in expenses}
    if expenses:
        for s in await db.scalars(select(ExpenseShare).where(ExpenseShare.expense_id.in_(shares))):
            shares[s.expense_id].append(s)
    settlements = list(
        await db.scalars(
            select(Settlement)
            .where(Settlement.game_night_id == night.id)
            .order_by(Settlement.created_at)
        )
    )
    return _Ledger({r.id: _key(r) for r in await _rows(db, night)}, expenses, shares, settlements)


async def overview(db: AsyncSession, a: Access, night: GameNight, user: AppUser) -> Overview:
    known = await people(db, night)
    ledger = await _ledger(db, night)
    saldo = ledger.balances()
    who = await polls.names(db, night.group_id)
    moves = rules.transfers(saldo)
    paypal: dict[str, str] = {}
    receivers = {known[t.to].user_id: t.to for t in moves if known[t.to].user_id is not None}
    if receivers:
        for u in await db.scalars(select(AppUser).where(AppUser.id.in_(receivers))):
            if u.paypal_name:
                paypal[receivers[u.id]] = u.paypal_name
    return Overview(
        night=night,
        people=list(known.values()),
        me=next((p.key for p in known.values() if p.user_id == user.id), None),
        expenses=[
            ExpenseView(
                e,
                ledger.keys[e.payer_id],
                [
                    (ledger.keys[s.person_id], s.value, s.amount_cents)
                    for s in sorted(ledger.shares[e.id], key=lambda s: ledger.keys[s.person_id])
                ],
                who.get(e.created_by) if e.created_by else None,
                _may_edit(a, e, known.get(ledger.keys[e.payer_id]), user),
            )
            for e in ledger.expenses
        ],
        balances={k: v for k, v in saldo.items()},
        transfers=[
            TransferView(
                t.from_,
                t.to,
                t.amount,
                _may_settle(a, night, known.get(t.from_), known.get(t.to), user),
                # Den PayPal.me-Namen sieht nur, wer selbst zahlen muss
                rules.paypal_url(paypal[t.to], t.amount)
                if t.to in paypal and known[t.from_].user_id == user.id
                else None,
            )
            for t in moves
        ],
        settlements=[
            SettlementView(
                s,
                ledger.keys[s.from_id],
                ledger.keys[s.to_id],
                _may_settle(
                    a,
                    night,
                    known.get(ledger.keys[s.from_id]),
                    known.get(ledger.keys[s.to_id]),
                    user,
                ),
            )
            for s in ledger.settlements
        ],
        total=sum(e.amount_cents for e in ledger.expenses),
        can_add=not a.archived,
    )


# ---------------------------------------------------------------------------
# Posten
# ---------------------------------------------------------------------------


async def _apply(db: AsyncSession, night: GameNight, e: Expense, new: NewExpense) -> None:
    known = await people(db, night)
    payer = await _row(db, night, known, new.payer)
    rows: dict[str, tuple[uuid.UUID, int | None]] = {}
    for key, value in new.values.items():
        row = await _row(db, night, known, key)
        if str(row.id) in rows:
            raise rules.Invalid("Eine Person steht doppelt in der Aufteilung.")
        rows[str(row.id)] = (row.id, None if new.split is Split.EQUAL else value)
    parts = rules.divide(
        new.amount_cents, new.split, {k: v for k, (_, v) in rows.items()}, e.position
    )
    e.payer_id = payer.id
    e.kind = new.kind.value
    e.amount_cents = new.amount_cents
    e.note = poll_rules.clean(new.note, rules.MAX_NOTE)
    e.split = new.split.value
    e.updated_at = now()
    db.add(e)
    await db.flush()
    await db.execute(delete(ExpenseShare).where(ExpenseShare.expense_id == e.id))
    for key, (person_id, value) in rows.items():
        db.add(
            ExpenseShare(expense_id=e.id, person_id=person_id, value=value, amount_cents=parts[key])
        )
    await db.flush()


async def add(db: AsyncSession, night: GameNight, user: AppUser, new: NewExpense) -> Expense:
    count, last = (
        await db.execute(
            select(func.count(), func.max(Expense.position)).where(
                Expense.game_night_id == night.id
            )
        )
    ).one()
    if count >= MAX_EXPENSES:
        raise Conflict(f"Höchstens {MAX_EXPENSES} Posten je Abend.")
    e = Expense(game_night_id=night.id, position=(last or 0) + 1, created_by=user.id)
    await _apply(db, night, e, new)
    return e


async def _check_edit(
    db: AsyncSession, a: Access, night: GameNight, e: Expense, user: AppUser
) -> None:
    known = await people(db, night)
    row = await db.get(ExpensePerson, e.payer_id)
    payer = known.get(_key(row)) if row else None
    if not _may_edit(a, e, payer, user):
        raise Forbidden


async def change(
    db: AsyncSession, a: Access, night: GameNight, e: Expense, user: AppUser, new: NewExpense
) -> None:
    await _check_edit(db, a, night, e, user)
    await _apply(db, night, e, new)


async def remove(db: AsyncSession, a: Access, night: GameNight, e: Expense, user: AppUser) -> None:
    await _check_edit(db, a, night, e, user)
    await db.delete(e)
    await db.flush()


# ---------------------------------------------------------------------------
# Überweisungen abhaken
# ---------------------------------------------------------------------------


async def settle(
    db: AsyncSession,
    a: Access,
    night: GameNight,
    user: AppUser,
    from_: str,
    to: str,
    amount: int,
) -> None:
    """Vorgeschlagene Überweisung abhaken; hat sich der Betrag geändert, 409."""
    known = await people(db, night)
    ledger = await _ledger(db, night)
    if Transfer(from_, to, amount) not in rules.transfers(ledger.balances()):
        raise Conflict("Die Beträge haben sich geändert. Bitte neu ansehen.")
    if not _may_settle(a, night, known.get(from_), known.get(to), user):
        raise Forbidden
    ids = {k: i for i, k in ledger.keys.items()}
    db.add(
        Settlement(
            game_night_id=night.id,
            from_id=ids[from_],
            to_id=ids[to],
            amount_cents=amount,
            marked_by=user.id,
        )
    )
    await db.flush()
    # Die jeweils andere Seite erfährt davon
    for me, other in ((known[from_], known[to]), (known[to], known[from_])):
        if me.user_id != user.id and me.user_id is not None:
            verb = "hat bezahlt" if me.key == to else "hat das Geld bekommen"
            msg = Message(
                title="Ausgaben",
                body=f"{other.name} {verb}: {rules.euro(amount)}",
                url=f"/termine/abend/{night.id}/ausgaben",
                tag=f"night:{night.id}:settled",
            )
            await polls.send(db, night.group_id, "expense_settled", msg, [me.user_id])


async def load_settlement(
    db: AsyncSession, sid: uuid.UUID, user: AppUser
) -> tuple[Settlement, GameNight, Access]:
    s = await db.get(Settlement, sid)
    if s is None:
        raise NotFound
    night, a = await load_night(db, s.game_night_id, user, lock=True)
    return s, night, a


async def undo(db: AsyncSession, a: Access, night: GameNight, s: Settlement, user: AppUser) -> None:
    known = await people(db, night)
    keys = {r.id: _key(r) for r in await _rows(db, night)}
    if not _may_settle(a, night, known.get(keys[s.from_id]), known.get(keys[s.to_id]), user):
        raise Forbidden
    await db.delete(s)
    await db.flush()


# ---------------------------------------------------------------------------
# Erinnerung am nächsten Tag (T25)
# ---------------------------------------------------------------------------


async def last_change(db: AsyncSession, night: GameNight) -> datetime | None:
    return await db.scalar(
        select(func.max(Expense.updated_at)).where(Expense.game_night_id == night.id)
    )


async def remind(db: AsyncSession, night: GameNight, at: datetime) -> int:
    """„Du schuldest Ben 12,50 €“ an alle mit offenem Betrag; liefert, wie viele es sind."""
    known = await people(db, night)
    open_: dict[uuid.UUID, list[Transfer]] = {}
    for t in rules.transfers((await _ledger(db, night)).balances()):
        user_id = known[t.from_].user_id
        if user_id is not None:
            open_.setdefault(user_id, []).append(t)
    if not open_:
        return 0
    night.expenses_reminded_at = at
    for user_id, moves in open_.items():
        parts = [f"{known[t.to].name} {rules.euro(t.amount)}" for t in moves]
        msg = Message(
            title="Ausgaben vom Spieleabend",
            body="Du schuldest " + " und ".join(parts),
            url=f"/termine/abend/{night.id}/ausgaben",
            tag=f"night:{night.id}:expenses",
        )
        await polls.send(db, night.group_id, "expense_reminder", msg, [user_id])
    return len(open_)


async def has_any(db: AsyncSession, night: GameNight) -> bool:
    return bool(
        await db.scalar(
            select(func.count()).select_from(Expense).where(Expense.game_night_id == night.id)
        )
    )


async def forget_player(db: AsyncSession, src: Player, dst: Player) -> None:
    """Vor dem Zusammenführen: Waren beide am selben Abend beteiligt, behält die alte Zeile
    den Namen und löst sich vom Spieler; sonst zieht sie mit um."""
    both = select(ExpensePerson.game_night_id).where(ExpensePerson.player_id == dst.id)
    for row in await db.scalars(
        select(ExpensePerson).where(
            ExpensePerson.player_id == src.id, ExpensePerson.game_night_id.in_(both)
        )
    ):
        row.player_id = None
        row.guest_name = f"{src.display_name} (vorher)"
    await db.flush()
