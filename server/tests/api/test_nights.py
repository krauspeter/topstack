"""Turnier aus dem Spieleabend (Phase 6, AP-6), Testfall TC-193."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from tests.api.helpers import is_problem
from tests.api.test_calendar import fixed_night
from tests.api.test_polls import member, new_poll
from tests.api.test_push import outbox as outbox_fixture
from tests.api.test_push import subscribe, to
from tests.api.test_tournaments import admin_group, as_user, start
from topstack.db.models import GameNight, Player
from topstack.domain import poll as rules
from topstack.domain.reminders import local
from topstack.services import push
from topstack.services.groups import now

outbox = outbox_fixture  # Fixture aus test_push wiederverwenden
pytestmark = pytest.mark.usefixtures("client")


async def tonight(session, night: dict) -> GameNight:
    """Den Abend auf „läuft gerade“ legen, unabhängig von der Uhrzeit des Testlaufs."""
    stored = await session.get(GameNight, uuid.UUID(night["id"]))
    stored.starts_at = now() - timedelta(minutes=10)
    await session.commit()
    return stored


async def prepare(client, night, set_code="MKM"):
    url = f"/api/v1/game-nights/{night['id']}/tournament"
    return await client.post(url, json={"set_code": set_code})


async def test_takes_over_answers_and_guests(client, session, outbox):  # TC-193
    group, peter, _ = await admin_group(client, session)
    users = {n: await member(client, session, group, n) for n in ("Anna", "Ben", "Chris", "Dana")}
    await subscribe(client, session, users["Ben"], "ben")
    await as_user(client, session, peter)
    poll, night = await fixed_night(client, group)
    url = f"/api/v1/game-nights/{night['id']}"
    for name, answer in (("Anna", "yes"), ("Ben", "maybe"), ("Chris", "no")):  # Dana: keine Antwort
        await as_user(client, session, users[name])
        await client.put(f"{url}/attendance", json={"answer": answer})
    # Gäste haben vor dem Festlegen abgestimmt; hier direkt über eine zweite Umfrage nicht nötig
    from topstack.db.models import PollVote, PollVoter

    option = uuid.UUID(poll["options"][0]["id"])
    for name, answer in (("Gustav", "yes"), ("Gerda", "maybe")):
        voter = PollVoter(poll_id=uuid.UUID(poll["id"]), guest_name=name)
        session.add(voter)
        await session.flush()
        session.add(PollVote(option_id=option, voter_id=voter.id, answer=answer))
    stored = await tonight(session, night)
    stored.location = "bei Ben"
    await session.commit()
    await push.drain()
    outbox.clear()

    await as_user(client, session, peter)
    seen = (await client.get(url)).json()
    assert seen["can_prepare"] and seen["guests"] == ["Gustav", "Gerda"]
    assert seen["tournaments"] == []
    r = await prepare(client, night)
    assert r.status_code == 201, r.text
    t = r.json()
    entries = {e["display_name"]: (e["status"], e["kind"]) for e in t["entries"]}
    assert entries == {
        "Peter": ("accepted", "member"),
        "Anna": ("accepted", "member"),
        "Ben": ("invited", "member"),
        "Gustav": ("accepted", "guest"),
    }
    assert t["game_night_id"] == night["id"] and t["location"] == "bei Ben"
    assert t["set_code"] == "MKM"
    await push.drain()
    assert [m["title"] for m in to(outbox, "ben")] == ["Einladung zum Draft"]
    after = (await client.get(url)).json()["tournaments"]
    assert [(x["id"], x["status"]) for x in after] == [(t["id"], "setup")]
    # Nur ein offenes Turnier
    assert is_problem(await prepare(client, night), 409)


async def test_guest_with_member_name_stays_apart(client, session):
    group, _, _ = await admin_group(client, session)
    poll, night = await fixed_night(client, group)
    from topstack.db.models import PollVote, PollVoter

    voter = PollVoter(poll_id=uuid.UUID(poll["id"]), guest_name="peter")
    session.add(voter)
    await session.flush()
    option = uuid.UUID(poll["options"][0]["id"])
    session.add(PollVote(option_id=option, voter_id=voter.id, answer="yes"))
    await tonight(session, night)
    names = [e["display_name"] for e in (await prepare(client, night)).json()["entries"]]
    assert sorted(names) == ["Peter", "peter (Gast)"]


async def test_prepare_rights_and_time(client, session):  # TC-193
    group, peter, _ = await admin_group(client, session)
    vera = await member(client, session, group, "Vera", role="viewer")
    poll, night = await fixed_night(client, group)
    url = f"/api/v1/game-nights/{night['id']}"
    # In sieben Tagen: zu früh
    assert (await client.get(url)).json()["can_prepare"] is False
    assert is_problem(await prepare(client, night), 409)
    # Morgen: geht, das Turnier trägt den Tag des Abends
    stored = await session.get(GameNight, uuid.UUID(night["id"]))
    stored.starts_at = now() + timedelta(days=1)
    await session.commit()
    await as_user(client, session, vera)
    assert (await client.get(url)).json()["can_prepare"] is False
    assert is_problem(await prepare(client, night), 403)
    await as_user(client, session, peter)
    assert is_problem(await prepare(client, night, "x"), 422)
    t = (await prepare(client, night)).json()
    assert t["held_on"] == local(stored.starts_at).date().isoformat()
    # Verschieben nimmt das vorbereitete Turnier mit
    later = now() + timedelta(days=3)
    await client.patch(url, json={"starts_at": later.isoformat(), "location": "bei Anna"})
    moved = (await client.get(f"/api/v1/tournaments/{t['id']}")).json()
    assert moved["held_on"] == local(later).date().isoformat()
    assert moved["location"] == "bei Anna"
    # Abgesagt: nichts mehr vorzubereiten
    await client.delete(url)
    assert is_problem(await prepare(client, night), 409)
    assert poll


async def test_plain_start_creates_own_night(client, session):  # T5
    group, _, _ = await admin_group(client, session)
    t = (await start(client, group)).json()
    nights = (await client.get(f"/api/v1/groups/{group.id}/game-nights")).json()
    assert [n["id"] for n in nights] == [t["game_night_id"]]
    own = nights[0]
    assert own["poll_id"] is None and own["status"] == "planned" and not own["can_answer"]
    assert own["tournaments"][0]["id"] == t["id"]
    # Abbrechen und löschen nimmt den selbst angelegten Abend mit
    await client.post(f"/api/v1/tournaments/{t['id']}/cancel")
    assert (await client.delete(f"/api/v1/tournaments/{t['id']}")).status_code == 204
    assert (await client.get(f"/api/v1/groups/{group.id}/game-nights")).json() == []


async def test_plain_start_joins_todays_night(client, session):  # T5
    group, _, _ = await admin_group(client, session)
    _, night = await fixed_night(client, group)
    await tonight(session, night)
    t = (await start(client, group)).json()
    assert t["game_night_id"] == night["id"]
    # Ein Abend aus einer Umfrage bleibt, auch wenn das Turnier gelöscht wird
    await client.post(f"/api/v1/tournaments/{t['id']}/cancel")
    await client.delete(f"/api/v1/tournaments/{t['id']}")
    assert (await client.get(f"/api/v1/game-nights/{night['id']}")).status_code == 200
    assert list(await session.scalars(select(Player).where(Player.kind == "guest"))) == []


async def test_spectators_do_not_see_the_night(client, session):
    group, _, _ = await admin_group(client, session)
    t = (await start(client, group)).json()
    link = (await client.post(f"/api/v1/tournaments/{t['id']}/spectator-link")).json()
    client.cookies.clear()
    seen = (await client.get(f"/api/v1/spectate/{link['token']}")).json()
    assert seen["game_night_id"] is None


def test_when_a_night_is_on():
    start_at = datetime(2026, 12, 12, 18, 0, tzinfo=UTC)  # Sa 19 Uhr
    assert rules.night_is_on(start_at, None, datetime(2026, 12, 12, 8, 0, tzinfo=UTC))
    assert not rules.night_is_on(start_at, None, datetime(2026, 12, 11, 20, 0, tzinfo=UTC))
    late_end = datetime(2026, 12, 13, 1, 0, tzinfo=UTC)
    assert rules.night_is_on(start_at, late_end, datetime(2026, 12, 13, 0, 30, tzinfo=UTC))
    assert not rules.night_is_on(start_at, late_end, datetime(2026, 12, 13, 8, 0, tzinfo=UTC))
    assert rules.can_prepare(start_at, None, datetime(2026, 12, 11, 8, 0, tzinfo=UTC))
    assert not rules.can_prepare(start_at, None, datetime(2026, 12, 10, 20, 0, tzinfo=UTC))
    assert not rules.can_prepare(start_at, None, datetime(2026, 12, 13, 8, 0, tzinfo=UTC))


async def test_sealed_night_prepares_sealed(client, session):  # TC-213
    group, _, _ = await admin_group(client, session)
    poll = (await new_poll(client, group)).json()
    option = poll["options"][0]["id"]
    r = await client.post(
        f"/api/v1/polls/{poll['id']}/fix",
        json={"option_id": option, "set_code": "DSK", "format": "sealed"},
    )
    assert r.status_code == 201, r.text
    night = r.json()
    assert night["format"] == "sealed" and night["set_code"] == "DSK"
    url = f"/api/v1/game-nights/{night['id']}"
    # Unbekannte Turnierart und Cube gibt es am Abend nicht
    assert is_problem(await client.patch(url, json={"format": "cube"}), 422)
    await tonight(session, night)
    # Ohne Angabe übernimmt das Turnier die Turnierart des Abends, mit Standard-Boostern
    t = (await prepare(client, night, "DSK")).json()
    assert t["format"] == "sealed" and t["variant"] is None
    assert t["settings"]["boosters"] == 6 and t["settings"]["build_minutes"] == 45
    listed = (await client.get(url)).json()["tournaments"]
    assert [(x["format"], x["variant"]) for x in listed] == [("sealed", None)]
    await client.post(f"/api/v1/tournaments/{t['id']}/cancel")
    # Die App kann die Art beim Vorbereiten ändern; Booster gibt es dann nur beim Sealed
    r = await client.post(
        f"{url}/tournament", json={"set_code": "DSK", "format": "sealed", "boosters": 5}
    )
    assert r.status_code == 201, r.text
    assert r.json()["settings"]["boosters"] == 5
    await client.post(f"/api/v1/tournaments/{r.json()['id']}/cancel")
    r = await client.post(f"{url}/tournament", json={"set_code": "Peters Cube", "variant": "cube"})
    assert (r.json()["format"], r.json()["variant"]) == ("draft", "cube")
    await client.post(f"/api/v1/tournaments/{r.json()['id']}/cancel")
    # Zurück auf Draft: Abend ohne Turnierart, Turnier wieder Draft
    patched = (await client.patch(url, json={"format": None})).json()
    assert patched["format"] is None
    t = (await prepare(client, night, "DSK")).json()
    assert t["format"] == "draft" and t["settings"]["boosters"] is None


async def test_edit_night_format(client, session):  # TC-213
    group, _, _ = await admin_group(client, session)
    _, night = await fixed_night(client, group)
    assert night["format"] is None
    url = f"/api/v1/game-nights/{night['id']}"
    edited = (await client.patch(url, json={"format": "sealed"})).json()
    assert edited["format"] == "sealed"
    assert (await client.patch(url, json={"format": "draft"})).json()["format"] is None


async def test_plain_sealed_start_creates_sealed_night(client, session):  # T5, AP-5
    group, _, _ = await admin_group(client, session)
    r = await client.post(
        f"/api/v1/groups/{group.id}/tournaments", json={"set_code": "FDN", "format": "sealed"}
    )
    assert r.status_code == 201, r.text
    own = (await client.get(f"/api/v1/game-nights/{r.json()['game_night_id']}")).json()
    assert own["format"] == "sealed"


def test_night_kind():
    assert rules.night_kind(None, None) == ""
    assert rules.night_kind("DSK", None) == "Set DSK"
    assert rules.night_kind("DSK", "draft") == "Set DSK"
    assert rules.night_kind("DSK", "sealed") == "Sealed DSK"
    assert rules.night_kind(None, "sealed") == "Sealed"
