"""Ausgaben eines Spieleabends (Phase 6, AP-8, UC-27, F-27)."""

import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import APIRouter, status

from topstack.api.deps import CurrentUser, Db
from topstack.api.problems import problem
from topstack.api.schemas import (
    ExpenseIn,
    ExpenseOut,
    ExpensePersonOut,
    ExpenseShareOut,
    ExpensesOut,
    SettlementIn,
    SettlementOut,
    TransferOut,
)
from topstack.domain.expenses import Invalid, Kind, Split
from topstack.services import expenses as svc
from topstack.services import groups

router = APIRouter(tags=["Ausgaben"])


@asynccontextmanager
async def errors(what: str = "Spieleabend") -> AsyncIterator[None]:
    try:
        yield
    except groups.NotFound:
        raise problem(404, f"{what} nicht gefunden.") from None
    except groups.Forbidden:
        raise problem(403, "Dafür fehlt dir die Berechtigung.") from None
    except groups.Conflict as exc:
        raise problem(409, str(exc)) from None
    except Invalid as exc:
        raise problem(422, str(exc)) from None


def _out(o: svc.Overview) -> ExpensesOut:
    return ExpensesOut(
        game_night_id=o.night.id,
        me=o.me,
        can_add=o.can_add,
        total_cents=o.total,
        people=[
            ExpensePersonOut(
                key=p.key,
                name=p.name,
                is_guest=p.is_guest,
                attending=p.attending,
                balance_cents=o.balances.get(p.key, 0),
            )
            for p in o.people
        ],
        expenses=[
            ExpenseOut(
                id=v.expense.id,
                payer=v.payer,
                kind=v.expense.kind,  # type: ignore[arg-type]
                amount_cents=v.expense.amount_cents,
                note=v.expense.note,
                split=v.expense.split,  # type: ignore[arg-type]
                shares=[
                    ExpenseShareOut(person=k, value=value, amount_cents=cents)
                    for k, value, cents in v.shares
                ],
                created_by=v.created_by,
                created_at=v.expense.created_at,
                can_edit=v.can_edit,
            )
            for v in o.expenses
        ],
        transfers=[
            TransferOut(
                from_person=t.from_,
                to_person=t.to,
                amount_cents=t.amount,
                can_settle=t.can_settle,
                paypal_url=t.paypal_url,
            )
            for t in o.transfers
        ],
        settlements=[
            SettlementOut(
                id=s.settlement.id,
                from_person=s.from_,
                to_person=s.to,
                amount_cents=s.settlement.amount_cents,
                created_at=s.settlement.created_at,
                can_undo=s.can_undo,
            )
            for s in o.settlements
        ],
    )


def _new(body: ExpenseIn) -> svc.NewExpense:
    values = {s.person: s.value for s in body.shares}
    if len(values) < len(body.shares):
        raise Invalid("Eine Person steht doppelt in der Aufteilung.")
    return svc.NewExpense(
        payer=body.payer,
        kind=Kind(body.kind),
        amount_cents=body.amount_cents,
        note=body.note,
        split=Split(body.split),
        values=values,
    )


async def _overview(db: Db, nid: uuid.UUID, user: CurrentUser) -> ExpensesOut:
    night, a = await svc.load_night(db, nid, user)
    return _out(await svc.overview(db, a, night, user))


@router.get("/game-nights/{nid}/expenses")
async def list_expenses(nid: uuid.UUID, user: CurrentUser, db: Db) -> ExpensesOut:
    """Posten, Salden und wer wem wie viel schuldet; Zuschauer der Gruppe sehen das nicht."""
    async with errors():
        return await _overview(db, nid, user)


@router.post("/game-nights/{nid}/expenses", status_code=status.HTTP_201_CREATED)
async def add_expense(nid: uuid.UUID, body: ExpenseIn, user: CurrentUser, db: Db) -> ExpensesOut:
    async with errors():
        night, _ = await svc.load_night(db, nid, user, lock=True)
        await svc.add(db, night, user, _new(body))
    await db.commit()
    return await _overview(db, nid, user)


@router.put("/expenses/{eid}")
async def change_expense(eid: uuid.UUID, body: ExpenseIn, user: CurrentUser, db: Db) -> ExpensesOut:
    """Ändern darf, wer eingetragen oder bezahlt hat, und jeder Admin."""
    async with errors("Posten"):
        expense, night, a = await svc.load_expense(db, eid, user)
        await svc.change(db, a, night, expense, user, _new(body))
    await db.commit()
    return await _overview(db, night.id, user)


@router.delete("/expenses/{eid}")
async def delete_expense(eid: uuid.UUID, user: CurrentUser, db: Db) -> ExpensesOut:
    async with errors("Posten"):
        expense, night, a = await svc.load_expense(db, eid, user)
        await svc.remove(db, a, night, expense, user)
    await db.commit()
    return await _overview(db, night.id, user)


@router.post("/game-nights/{nid}/settlements", status_code=status.HTTP_201_CREATED)
async def settle(nid: uuid.UUID, body: SettlementIn, user: CurrentUser, db: Db) -> ExpensesOut:
    """Vorgeschlagene Überweisung als bezahlt abhaken."""
    async with errors():
        night, a = await svc.load_night(db, nid, user, lock=True)
        await svc.settle(db, a, night, user, body.from_person, body.to_person, body.amount_cents)
    await db.commit()
    return await _overview(db, nid, user)


@router.delete("/settlements/{sid}")
async def undo_settlement(sid: uuid.UUID, user: CurrentUser, db: Db) -> ExpensesOut:
    async with errors("Überweisung"):
        s, night, a = await svc.load_settlement(db, sid, user)
        await svc.undo(db, a, night, s, user)
    await db.commit()
    return await _overview(db, night.id, user)
