"""Ausgaben eines Spieleabends (Phase 6, AP-8), Testfälle TC-194 bis TC-196."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from tests.api.helpers import is_problem
from tests.api.test_calendar import fixed_night
from tests.api.test_nights import tonight
from tests.api.test_polls import member
from tests.api.test_push import outbox as outbox_fixture
from tests.api.test_push import subscribe, to
from tests.api.test_tournaments import admin_group, as_user, start
from topstack.db.models import Expense, ExpensePerson, GameNight, Player, PollVote, PollVoter
from topstack.domain import reminders as rules
from topstack.services import players, push, reminders

outbox = outbox_fixture  # Fixture aus test_push wiederverwenden
pytestmark = pytest.mark.usefixtures("client")


async def evening(client, session, *names: str):
    """Gruppe mit Peter (Admin) und Mitgliedern, die alle zugesagt haben; Peter ist angemeldet."""
    group, peter, _ = await admin_group(client, session)
    users = {n: await member(client, session, group, n) for n in names}
    poll, night = await fixed_night(client, group)
    for user in users.values():
        await as_user(client, session, user)
        await client.put(f"/api/v1/game-nights/{night['id']}/attendance", json={"answer": "yes"})
    await as_user(client, session, peter)
    return group, {"Peter": peter, **users}, poll, night


async def guest(session, poll, name: str, answer: str = "yes"):
    voter = PollVoter(poll_id=uuid.UUID(poll["id"]), guest_name=name)
    session.add(voter)
    await session.flush()
    option = uuid.UUID(poll["options"][0]["id"])
    session.add(PollVote(option_id=option, voter_id=voter.id, answer=answer))
    await session.commit()


async def get(client, night) -> dict:
    r = await client.get(f"/api/v1/game-nights/{night['id']}/expenses")
    assert r.status_code == 200, r.text
    return r.json()


def keys(out: dict) -> dict[str, str]:
    return {p["name"]: p["key"] for p in out["people"]}


async def add(client, night, payer, cents, people, split="equal", values=None, **extra):
    k = keys(await get(client, night))
    shares = [
        {"person": k.get(n, n), **({"value": values[i]} if values else {})}
        for i, n in enumerate(people)
    ]
    body = {"payer": k.get(payer, payer), "kind": "food", "amount_cents": cents, "split": split}
    body |= {"shares": shares, **extra}
    return await client.post(f"/api/v1/game-nights/{night['id']}/expenses", json=body)


def saldo(out: dict) -> dict[str, int]:
    return {p["name"]: p["balance_cents"] for p in out["people"] if p["balance_cents"]}


def moves(out: dict) -> list[tuple[str, str, int]]:
    names = {p["key"]: p["name"] for p in out["people"]}
    return [
        (names[t["from_person"]], names[t["to_person"]], t["amount_cents"])
        for t in out["transfers"]
    ]


async def test_boosters_for_all_pizza_for_three(client, session):  # TC-194
    _, _, poll, night = await evening(client, session, "Anna", "Ben")
    await guest(session, poll, "Gustav")
    await guest(session, poll, "Gerda", "maybe")
    empty = await get(client, night)
    assert {p["name"] for p in empty["people"] if p["attending"]} == {
        "Anna",
        "Ben",
        "Gustav",
        "Peter",
    }
    assert "Gerda" in keys(empty) and empty["total_cents"] == 0 and empty["can_add"]
    everyone = ["Peter", "Anna", "Ben", "Gustav"]
    r = await add(client, night, "Peter", 5001, everyone, kind="booster", note="  12  Booster ")
    assert r.status_code == 201, r.text
    e = r.json()["expenses"][0]
    assert sorted(s["amount_cents"] for s in e["shares"]) == [1250, 1250, 1250, 1251]
    assert e["note"] == "12 Booster" and e["kind"] == "booster" and e["created_by"] == "Peter"
    r = await add(client, night, "Gustav", 3000, ["Peter", "Anna", "Gustav"])
    out = r.json()
    assert out["total_cents"] == 8001 and sum(saldo(out).values()) == 0
    assert len(moves(out)) <= 3
    assert out["me"] == keys(out)["Peter"]


async def test_individual_amounts_like_splitwise(client, session):  # TC-194
    _, _, _, night = await evening(client, session, "Anna", "Ben")
    trio = ["Peter", "Anna", "Ben"]
    out = (await add(client, night, "Peter", 1000, trio, "exact", [200, 300, 500])).json()
    assert saldo(out) == {"Peter": 800, "Anna": -300, "Ben": -500}
    out = (await add(client, night, "Anna", 900, trio, "shares", [2, 1, 0])).json()
    by_name = {s["person"]: s for s in out["expenses"][1]["shares"]}
    assert by_name[keys(out)["Peter"]]["amount_cents"] == 600
    assert by_name[keys(out)["Peter"]]["value"] == 2
    out = (await add(client, night, "Ben", 1000, trio, "percent", [5000, 2500, 2500])).json()
    assert out["expenses"][2]["split"] == "percent" and sum(saldo(out).values()) == 0
    # Falsche Summen sagen, was fehlt
    r = await add(client, night, "Peter", 1000, trio, "exact", [200, 300, 400])
    assert is_problem(r, 422) and "1,00 € fehlen" in r.json()["detail"]
    assert is_problem(await add(client, night, "Peter", 1000, trio, "percent", [1, 2, 3]), 422)
    assert is_problem(await add(client, night, "Peter", 0, trio), 422)
    assert is_problem(await add(client, night, "Peter", 100, ["Anna", "Anna"]), 422)
    assert len((await get(client, night))["expenses"]) == 3


async def test_four_people_three_payers(client, session):  # TC-195
    _, _, _, night = await evening(client, session, "Anna", "Ben", "Chris")
    everyone = ["Peter", "Anna", "Ben", "Chris"]
    for payer, cents in (("Peter", 8000), ("Anna", 2350), ("Ben", 1199)):
        out = (await add(client, night, payer, cents, everyone)).json()
    assert len(moves(out)) <= 3
    rest = saldo(out)
    for a, b, cents in moves(out):
        rest[a] = rest.get(a, 0) + cents
        rest[b] = rest.get(b, 0) - cents
    assert not any(rest.values())


async def test_new_guest_by_name_and_foreign_player(client, session):
    _, _, _, night = await evening(client, session, "Anna")
    out = (await add(client, night, "Peter", 1000, ["Peter", "g:  Heidi "])).json()
    assert saldo(out) == {"Peter": 500, "Heidi": -500}
    # Gleicher Name meint dieselbe Person, auch bei Mitgliedern
    out = (await add(client, night, "g:heidi", 1000, ["g:ANNA", "g:Heidi"])).json()
    assert saldo(out)["Anna"] == -500 and len([p for p in out["people"] if p["is_guest"]]) == 1
    r = await add(client, night, f"p:{uuid.uuid4()}", 100, ["Peter"])
    assert is_problem(r, 422)
    assert is_problem(await add(client, night, "g: ", 100, ["Peter"]), 422)
    assert is_problem(await add(client, night, "quatsch", 100, ["Peter"]), 422)


async def test_tournament_decides_who_was_there(client, session):
    group, users, poll, night = await evening(client, session, "Anna", "Ben")
    await guest(session, poll, "Gustav")
    await tonight(session, night)
    t = (await start(client, group)).json()  # nur Peter ist dabei
    out = await get(client, night)
    assert {p["name"] for p in out["people"] if p["attending"]} == {"Peter"}
    assert t["game_night_id"] == night["id"] and "Gustav" in keys(out) and users


async def test_rights(client, session):
    group, users, _, night = await evening(client, session, "Anna", "Ben")
    vera = await member(client, session, group, "Vera", role="viewer")
    await as_user(client, session, users["Anna"])
    out = (await add(client, night, "Ben", 900, ["Peter", "Anna", "Ben"])).json()
    e = out["expenses"][0]
    k = keys(out)
    body = {"payer": k["Ben"], "kind": "drinks", "amount_cents": 600, "split": "equal"}
    body["shares"] = [{"person": k[n]} for n in ("Anna", "Ben")]
    url = f"/api/v1/expenses/{e['id']}"
    # Wer bezahlt hat, darf ändern, auch wenn Anna eingetragen hat
    await as_user(client, session, users["Ben"])
    r = await client.put(url, json=body)
    assert r.status_code == 200, r.text
    assert saldo(r.json()) == {"Anna": -300, "Ben": 300}
    assert r.json()["expenses"][0]["can_edit"]
    # Unbeteiligtes Mitglied nicht
    chris = await member(client, session, group, "Chris")
    await as_user(client, session, chris)
    assert not (await get(client, night))["expenses"][0]["can_edit"]
    assert is_problem(await client.put(url, json=body), 403)
    assert is_problem(await client.delete(url), 403)
    # Zuschauer sehen keine Ausgaben
    await as_user(client, session, vera)
    nid = night["id"]
    assert is_problem(await client.get(f"/api/v1/game-nights/{nid}/expenses"), 403)
    # Admin darf löschen
    await as_user(client, session, users["Peter"])
    r = await client.delete(url)
    assert r.status_code == 200 and r.json()["expenses"] == [] and saldo(r.json()) == {}
    assert is_problem(await client.delete(url), 404)


async def test_settle_undo_and_paypal(client, session, outbox):  # TC-196
    _, users, _, night = await evening(client, session, "Anna", "Ben")
    for n in ("Anna", "Peter"):
        await subscribe(client, session, users[n], n.lower())
    await as_user(client, session, users["Peter"])
    r = await client.patch("/api/v1/me", json={"paypal_name": "https://paypal.me/PeterK"})
    assert r.json()["paypal_name"] == "PeterK"
    assert is_problem(await client.patch("/api/v1/me", json={"paypal_name": "a b"}), 422)
    out = (await add(client, night, "Peter", 3000, ["Peter", "Anna", "Ben"])).json()
    assert moves(out) == [("Anna", "Peter", 1000), ("Ben", "Peter", 1000)] or moves(out) == [
        ("Ben", "Peter", 1000),
        ("Anna", "Peter", 1000),
    ]
    # Den PayPal.me-Link bekommt nur, wer selbst zahlen muss
    assert {t["paypal_url"] for t in out["transfers"]} == {None}
    await as_user(client, session, users["Anna"])
    links = {t["from_person"]: t["paypal_url"] for t in (await get(client, night))["transfers"]}
    assert links[keys(out)["Anna"]] == "https://paypal.me/PeterK/10.00EUR"
    assert links[keys(out)["Ben"]] is None
    await as_user(client, session, users["Peter"])
    k = keys(out)
    body = {"from_person": k["Anna"], "to_person": k["Peter"], "amount_cents": 1000}
    url = f"/api/v1/game-nights/{night['id']}/settlements"
    # Ben hat mit Annas Überweisung nichts zu tun
    await push.drain()
    outbox.clear()
    await as_user(client, session, users["Ben"])
    assert is_problem(await client.post(url, json=body), 403)
    # Anna hakt ab, Peter erfährt davon; zweimal geht nicht
    await as_user(client, session, users["Anna"])
    r = await client.post(url, json=body)
    assert r.status_code == 201, r.text
    assert saldo(r.json()) == {"Peter": 1000, "Ben": -1000}
    assert is_problem(await client.post(url, json=body), 409)
    await push.drain()
    assert [m["body"] for m in to(outbox, "peter")] == ["Anna hat bezahlt: 10,00 €"]
    assert to(outbox, "anna") == []
    # Ein neuer Posten danach rechnet nur den Rest neu
    out = (await add(client, night, "Anna", 600, ["Anna", "Ben"])).json()
    assert saldo(out) == {"Peter": 1000, "Anna": 300, "Ben": -1300}
    # Rückgängig durch Peter
    await as_user(client, session, users["Peter"])
    s = out["settlements"][0]
    r = await client.delete(f"/api/v1/settlements/{s['id']}")
    assert r.status_code == 200 and r.json()["settlements"] == []
    assert saldo(r.json()) == {"Peter": 2000, "Anna": -700, "Ben": -1300}
    # PayPal-Namen wieder entfernen
    assert (await client.patch("/api/v1/me", json={"paypal_name": ""})).json()[
        "paypal_name"
    ] is None
    assert (await client.patch("/api/v1/me", json={"favorite_colors": "U"})).status_code == 200


async def test_guest_transfers_by_creator_and_admin(client, session):
    group, users, poll, night = await evening(client, session, "Anna", "Ben")
    await guest(session, poll, "Gustav")
    await as_user(client, session, users["Anna"])
    out = (await add(client, night, "Anna", 1000, ["Anna", "Gustav"])).json()
    k = keys(out)
    body = {"from_person": k["Gustav"], "to_person": k["Anna"], "amount_cents": 500}
    url = f"/api/v1/game-nights/{night['id']}/settlements"
    await as_user(client, session, users["Ben"])
    assert is_problem(await client.post(url, json=body), 403)
    await as_user(client, session, users["Peter"])  # Ersteller des Abends und Admin
    assert (await get(client, night))["transfers"][0]["can_settle"]
    assert (await client.post(url, json=body)).status_code == 201
    assert group.id


async def test_next_day_reminder_once(client, session, outbox):  # T25
    _, users, _, night = await evening(client, session, "Anna", "Ben")
    for n in ("Anna", "Peter"):
        await subscribe(client, session, users[n], n.lower())
    await as_user(client, session, users["Peter"])
    await add(client, night, "Peter", 3000, ["Peter", "Anna", "Ben"])
    stored = await session.get(GameNight, uuid.UUID(night["id"]))
    stored.starts_at = datetime(2026, 12, 12, 18, 0, tzinfo=UTC)  # Sa 19 Uhr
    expense = (await session.scalars(select(Expense))).one()
    expense.updated_at = datetime(2026, 12, 12, 22, 0, tzinfo=UTC)
    await session.commit()
    await push.drain()
    outbox.clear()
    noon = datetime(2026, 12, 13, 11, 0, tzinfo=UTC)  # So 12 Uhr
    assert (await reminders.run(session, at=noon - timedelta(minutes=1))).expenses == 0
    assert (await reminders.run(session, at=noon)).expenses == 1
    await session.commit()
    await push.drain()
    assert [m["body"] for m in to(outbox, "anna")] == ["Du schuldest Peter 10,00 €"]
    assert to(outbox, "peter") == []
    assert (await reminders.run(session, at=noon + timedelta(hours=1))).expenses == 0


def test_reminder_waits_until_entries_rest():
    start_at = datetime(2026, 12, 12, 18, 0, tzinfo=UTC)
    noon = datetime(2026, 12, 13, 11, 0, tzinfo=UTC)
    assert not rules.expenses_due(start_at, None, noon)
    assert not rules.expenses_due(start_at, noon - timedelta(minutes=30), noon)
    late = datetime(2026, 12, 14, 20, 30, tzinfo=UTC)  # Mo 21:30 eingetragen
    assert not rules.expenses_due(start_at, late, late + timedelta(hours=1))  # 22:30, Nachtruhe
    assert rules.expenses_due(start_at, late, datetime(2026, 12, 15, 7, 0, tzinfo=UTC))
    assert not rules.expenses_due(start_at, noon, noon + timedelta(days=8))


async def test_own_night_with_expenses_survives_its_tournament(client, session):
    group, _, _ = await admin_group(client, session)
    t = (await start(client, group)).json()
    night = {"id": t["game_night_id"]}
    assert (await add(client, night, "Peter", 1000, ["Peter", "g:Gustav"])).status_code == 201
    await client.post(f"/api/v1/tournaments/{t['id']}/cancel")
    assert (await client.delete(f"/api/v1/tournaments/{t['id']}")).status_code == 204
    assert saldo(await get(client, night)) == {"Peter": 500, "Gustav": -500}


async def test_merging_players_keeps_the_sums(client, session):
    group, _, _ = await admin_group(client, session, reserved=("Ben", "Benni"))
    t = (await start(client, group)).json()
    night = {"id": t["game_night_id"]}
    await add(client, night, "Peter", 900, ["Peter", "Ben", "Benni"])
    ben, benni = [
        (await session.scalars(select(Player).where(Player.display_name == n))).one()
        for n in ("Ben", "Benni")
    ]
    await players.merge(session, await players.plan(session, group.id, benni.id, ben.id))
    await session.commit()
    out = await get(client, night)
    assert saldo(out) == {"Peter": 600, "Ben": -300, "Benni (vorher)": -300}
    # Nur einer beteiligt: die Zeile zieht um
    other = Player(group_id=group.id, kind="reserved", display_name="Bennu")
    session.add(other)
    await session.flush()
    await session.execute(
        ExpensePerson.__table__.delete().where(ExpensePerson.guest_name == "Benni (vorher)")
    )
    await players.merge(session, await players.plan(session, group.id, ben.id, other.id))
    await session.commit()
    session.expire_all()
    assert saldo(await get(client, night))["Bennu"] == -300
