"""Sealed und Cube im Server (Phase 7, AP-2, ADR-0025): TC-206 bis TC-209."""

import uuid
from datetime import datetime, timedelta

import pytest

from tests.api.helpers import is_problem
from tests.api.test_push import outbox as outbox_fixture
from tests.api.test_push import subscribe, to
from tests.api.test_rounds import play_all
from tests.api.test_tournaments import admin_group, as_user
from tests.db.factories import make_member
from topstack import live
from topstack.db.models import AppUser, Tournament
from topstack.services import push, reminders

pytestmark = pytest.mark.usefixtures("client")
outbox = outbox_fixture  # Fixture aus test_push wiederverwenden


async def create(client, group, **body):
    return await client.post(
        f"/api/v1/groups/{group.id}/tournaments", json={"set_code": "DSK", **body}
    )


async def user_of(session, player) -> AppUser:
    return await session.get(AppUser, player.app_user_id)


async def sealed_with_players(client, session, names=("Ben", "Chris", "Dora")):
    """Ben (Mitglied, kein Admin) startet ein Sealed; die anderen sagen zu."""
    group, peter, _ = await admin_group(client, session)
    players = [await make_member(session, group, name=n) for n in names]
    starter = await user_of(session, players[0])
    await as_user(client, session, starter)
    t = (await create(client, group, format="sealed")).json()
    await client.post(
        f"/api/v1/tournaments/{t['id']}/entries",
        json={"player_ids": [str(p.id) for p in players[1:]]},
    )
    for p in players[1:]:
        await as_user(client, session, await user_of(session, p))
        r = await client.put(f"/api/v1/tournaments/{t['id']}/entries/me", json={"accept": True})
        assert r.status_code == 200, r.text
    await as_user(client, session, starter)
    return group, peter, players, t


# ---------------------------------------------------------------------------
# TC-206: Sealed starten
# ---------------------------------------------------------------------------


async def test_member_starts_sealed(client, session):  # TC-206
    group, _, _ = await admin_group(client, session)
    ben = await make_member(session, group, name="Ben")
    await as_user(client, session, await user_of(session, ben))
    r = await create(client, group, format="sealed", boosters=6)
    assert r.status_code == 201, r.text
    t = r.json()
    assert (t["format"], t["set_code"], t["status"]) == ("sealed", "DSK", "setup")
    assert t["settings"] == {"boosters": 6, "build_minutes": 45, "build_started_at": None}
    assert "start_build" in t["actions"]
    assert "seat" not in t["actions"] and "start_draft" not in t["actions"]


async def test_sealed_custom_boosters_and_timer(client, session):  # TC-206
    group, _, _ = await admin_group(client, session)
    t = (await create(client, group, format="sealed", boosters=4, build_minutes=30)).json()
    assert t["settings"]["boosters"] == 4 and t["settings"]["build_minutes"] == 30


@pytest.mark.parametrize(
    "body",
    [
        {"format": "sealed", "boosters": 3},
        {"format": "sealed", "boosters": 9},
        {"format": "sealed", "build_minutes": 0},
        {"format": "sealed", "build_minutes": 121},
        {"format": "draft", "boosters": 6},  # Booster nur beim Sealed
        {"format": "sealed", "set_code": ""},  # Set ist Pflicht
    ],
)
async def test_sealed_invalid_settings(client, session, body):  # TC-206
    group, _, _ = await admin_group(client, session)
    assert is_problem(await create(client, group, **body), 422)
    listed = (await client.get(f"/api/v1/groups/{group.id}/tournaments")).json()
    assert listed == []


async def test_viewer_cannot_start_sealed(client, session):  # TC-206, S9
    group, _, _ = await admin_group(client, session)
    vera = await make_member(session, group, role="viewer", name="Vera")
    await as_user(client, session, await user_of(session, vera))
    assert is_problem(await create(client, group, format="sealed"), 403)


# ---------------------------------------------------------------------------
# TC-207: Deckbau-Timer
# ---------------------------------------------------------------------------


async def test_start_build(client, session, monkeypatch):  # TC-207
    reasons: list[str] = []

    async def changed(tid, reason):
        reasons.append(reason)

    monkeypatch.setattr(live, "tournament_changed", changed)
    group, _, players, t = await sealed_with_players(client, session)
    before = datetime.now().astimezone()
    r = await client.post(f"/api/v1/tournaments/{t['id']}/build")
    assert r.status_code == 200, r.text
    t = r.json()
    assert t["status"] == "building"
    started = datetime.fromisoformat(t["settings"]["build_started_at"])
    assert started >= before - timedelta(seconds=5)
    assert "build_started" in reasons
    assert "start_round" in t["actions"] and "report_colors" in t["actions"]
    assert "start_build" not in t["actions"]
    # zweimal starten geht nicht
    assert is_problem(await client.post(f"/api/v1/tournaments/{t['id']}/build"), 409)
    # Anmeldung ist zu
    assert is_problem(await client.post(f"/api/v1/tournaments/{t['id']}/guest-link"), 409)


async def test_only_starter_starts_build(client, session):  # TC-207
    group, peter, players, t = await sealed_with_players(client, session)
    await as_user(client, session, await user_of(session, players[1]))  # Chris, Teilnehmer
    assert is_problem(await client.post(f"/api/v1/tournaments/{t['id']}/build"), 403)
    await as_user(client, session, peter)  # Admin, aber nicht Starter (wie beim Draft-Start)
    assert is_problem(await client.post(f"/api/v1/tournaments/{t['id']}/build"), 403)


async def test_build_needs_two_players(client, session):  # TC-207
    group, _, _ = await admin_group(client, session)
    t = (await create(client, group, format="sealed")).json()
    r = await client.post(f"/api/v1/tournaments/{t['id']}/build")
    assert is_problem(r, 409)


async def test_build_on_draft_is_409(client, session):  # TC-205
    group, _, _ = await admin_group(client, session)
    t = (await create(client, group)).json()
    assert is_problem(await client.post(f"/api/v1/tournaments/{t['id']}/build"), 409)


async def test_push_once_when_build_time_is_over(client, session, outbox):  # TC-207
    group, peter, players, t = await sealed_with_players(client, session)
    for p, name in zip(players, ("ben", "chris", "dora"), strict=True):
        await subscribe(client, session, await user_of(session, p), name)
    await subscribe(client, session, peter, "peter")  # spielt nicht mit
    await as_user(client, session, await user_of(session, players[0]))
    t = (await client.post(f"/api/v1/tournaments/{t['id']}/build")).json()
    await push.drain()
    outbox.clear()

    stored = await session.get(Tournament, uuid.UUID(t["id"]))
    started = datetime.fromisoformat(stored.settings["build_started_at"])
    end = started + timedelta(minutes=45)
    assert (await reminders.run(session, at=end - timedelta(minutes=1))).builds == 0
    sent = await reminders.run(session, at=end + timedelta(minutes=2))
    await session.commit()
    await push.drain()
    assert sent.builds == 1
    for name in ("ben", "chris", "dora"):
        assert [m["title"] for m in to(outbox, name)] == ["Deckbau-Zeit ist um"]
        assert to(outbox, name)[0]["url"] == f"/turnier/{t['id']}"
    assert to(outbox, "peter") == []
    # Genau einmal, auch bei weiteren Durchläufen
    assert (await reminders.run(session, at=end + timedelta(minutes=7))).builds == 0


async def test_no_build_push_after_round_one(client, session, outbox):  # TC-207
    group, _, players, t = await sealed_with_players(client, session)
    await subscribe(client, session, await user_of(session, players[1]), "chris")
    await as_user(client, session, await user_of(session, players[0]))
    t = (await client.post(f"/api/v1/tournaments/{t['id']}/build")).json()
    r = await client.post(f"/api/v1/tournaments/{t['id']}/rounds/next", json={"confirm": True})
    assert r.status_code == 200, r.text
    later = datetime.now().astimezone() + timedelta(hours=1)
    assert (await reminders.run(session, at=later)).builds == 0


async def test_build_push_can_be_switched_off(client, session, outbox):  # TC-207
    group, _, players, t = await sealed_with_players(client, session)
    await subscribe(client, session, await user_of(session, players[1]), "chris")
    r = await client.put("/api/v1/me/notifications/build_over", json={"enabled": False})
    assert r.status_code == 200, r.text
    await as_user(client, session, await user_of(session, players[0]))
    t = (await client.post(f"/api/v1/tournaments/{t['id']}/build")).json()
    later = datetime.now().astimezone() + timedelta(hours=1)
    assert (await reminders.run(session, at=later)).builds == 1
    await session.commit()
    await push.drain()
    assert to(outbox, "chris") == []


# ---------------------------------------------------------------------------
# TC-208: Farben vor Runde 1, ganzer Ablauf
# ---------------------------------------------------------------------------


async def test_sealed_from_registration_to_end(client, session):  # TC-208, Fertig-Kriterium
    group, _, players, t = await sealed_with_players(client, session)
    tid = t["id"]
    # Runde 1 geht erst nach dem Deckbau
    assert is_problem(await client.post(f"/api/v1/tournaments/{tid}/rounds/next", json={}), 409)
    t = (await client.post(f"/api/v1/tournaments/{tid}/build")).json()

    # Farben fehlen: Warnung wie beim Draft, mit Bestätigung startet die Runde trotzdem
    r = await client.post(f"/api/v1/tournaments/{tid}/rounds/next", json={})
    assert is_problem(r, 409) and r.json()["code"] == "missing_colors"
    assert sorted(r.json()["names"]) == ["Ben", "Chris", "Dora"]
    ben = next(e["player_id"] for e in t["entries"] if e["display_name"] == "Ben")
    r = await client.put(f"/api/v1/tournaments/{tid}/entries/{ben}/colors", json={"colors": "WU"})
    assert r.status_code == 200, r.text
    r = await client.post(f"/api/v1/tournaments/{tid}/rounds/next", json={"confirm": True})
    assert r.status_code == 200, r.text
    t = r.json()
    assert t["status"] == "running" and t["current_round"] == 1
    assert all(e["seat_no"] is None for e in t["entries"])  # keine Draftplätze

    # Nachtragen geht auch später
    await as_user(client, session, await user_of(session, players[1]))
    chris = next(e["player_id"] for e in t["entries"] if e["display_name"] == "Chris")
    r = await client.put(f"/api/v1/tournaments/{tid}/entries/{chris}/colors", json={"colors": "B"})
    assert r.status_code == 200, r.text

    # Jeder gegen jeden bis zum Ende
    await as_user(client, session, await user_of(session, players[0]))
    t = (await client.get(f"/api/v1/tournaments/{tid}")).json()
    t = await play_all(client, t)
    r = await client.post(f"/api/v1/tournaments/{tid}/finish")
    assert r.status_code == 200, r.text
    t = r.json()
    assert (t["status"], t["format"]) == ("finished", "sealed")
    matches = [m for rnd in t["rounds"] for m in rnd["matches"]]
    pairs = {frozenset((m["player_a_id"], m["player_b_id"])) for m in matches}
    assert len(pairs) == 3  # 3 Spieler: jeder gegen jeden


# ---------------------------------------------------------------------------
# TC-209: Cube
# ---------------------------------------------------------------------------


async def test_cube_runs_like_draft(client, session):  # TC-209
    group, peter, _ = await admin_group(client, session)
    ben = await make_member(session, group, name="Ben")
    r = await create(client, group, set_code="Peters Cube", variant="cube")
    assert r.status_code == 201, r.text
    t = r.json()
    assert (t["format"], t["variant"], t["set_code"]) == ("draft", "cube", "Peters Cube")
    assert t["settings"] == {"boosters": None, "build_minutes": None, "build_started_at": None}
    await client.post(f"/api/v1/tournaments/{t['id']}/entries", json={"player_ids": [str(ben.id)]})
    await as_user(client, session, await user_of(session, ben))
    await client.put(f"/api/v1/tournaments/{t['id']}/entries/me", json={"accept": True})
    await as_user(client, session, peter)
    assert (await client.post(f"/api/v1/tournaments/{t['id']}/seating")).status_code == 200
    t = (await client.post(f"/api/v1/tournaments/{t['id']}/draft")).json()
    assert t["status"] == "drafting"
    assert is_problem(await client.post(f"/api/v1/tournaments/{t['id']}/build"), 409)
    listed = (await client.get(f"/api/v1/groups/{group.id}/tournaments")).json()
    assert (listed[0]["format"], listed[0]["variant"]) == ("draft", "cube")


async def test_cube_only_as_draft(client, session):  # TC-209
    group, _, _ = await admin_group(client, session)
    r = await create(client, group, format="sealed", variant="cube")
    assert is_problem(r, 422)
