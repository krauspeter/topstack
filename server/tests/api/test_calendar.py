"""Kalender und Erinnerungen (Phase 6, AP-5), Testfälle TC-191, TC-192 und TC-198."""

import uuid
from datetime import timedelta

import pytest
from sqlalchemy import select

from tests.api.helpers import is_problem
from tests.api.test_polls import at, member, new_poll, vote
from tests.api.test_push import outbox as outbox_fixture
from tests.api.test_push import subscribe, to
from tests.api.test_tournaments import admin_group, as_user
from topstack.db.models import GameNight, HeldPush, Poll
from topstack.services import push, reminders
from topstack.services.groups import now

outbox = outbox_fixture  # Fixture aus test_push wiederverwenden
pytestmark = pytest.mark.usefixtures("client")


async def fixed_night(client, group, **extra):
    poll = (await new_poll(client, group, **extra)).json()
    await vote(client, poll, {0: "yes"})
    option = poll["options"][0]["id"]
    r = await client.post(f"/api/v1/polls/{poll['id']}/fix", json={"option_id": option})
    assert r.status_code == 201, r.text
    return poll, r.json()


def unfold(text: str) -> str:
    return text.replace("\r\n ", "")


def feed_path(link: dict) -> str:
    return "/api/v1/calendar/" + link["https_url"].rsplit("/", 1)[1]


async def test_night_ics_and_public_link(client, session):  # TC-191
    group, _, _ = await admin_group(client, session)
    poll, night = await fixed_night(client, group)
    r = await client.get(f"/api/v1/game-nights/{night['id']}/ics")
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/calendar")
    assert "attachment" in r.headers["content-disposition"]
    text = unfold(r.text)
    assert text.startswith("BEGIN:VCALENDAR\r\n") and text.endswith("END:VCALENDAR\r\n")
    assert f"UID:game-night-{night['id']}@topstack.win" in text
    assert "SUMMARY:Draft-Runde: Draft im Dezember" in text
    assert "SEQUENCE:0" in text
    # Über den Link für alle, ohne Anmeldung
    code = (await client.post(f"/api/v1/polls/{poll['id']}/share-link")).json()["code"]
    client.cookies.clear()
    pub = await client.get(f"/api/v1/public/polls/{code}/termin.ics")
    assert pub.status_code == 200 and f"game-night-{night['id']}" in pub.text
    assert is_problem(await client.get(f"/api/v1/game-nights/{night['id']}/ics"), 401)


async def test_public_ics_needs_fixed_date(client, session):
    group, _, _ = await admin_group(client, session)
    poll = (await new_poll(client, group)).json()
    code = (await client.post(f"/api/v1/polls/{poll['id']}/share-link")).json()["code"]
    assert is_problem(await client.get(f"/api/v1/public/polls/{code}/termin.ics"), 404)


async def test_subscription_shows_changes(client, session):  # TC-191
    group, _, _ = await admin_group(client, session)
    _, night = await fixed_night(client, group)
    assert (await client.get("/api/v1/me/calendar")).json()["active"] is False
    link = (await client.post("/api/v1/me/calendar")).json()
    assert link["url"].startswith("webcal://") and link["https_url"].endswith(".ics")
    path = feed_path(link)
    feed = unfold((await client.get(path)).text)
    assert "X-WR-CALNAME:TopStack Spieleabende" in feed and "STATUS:CONFIRMED" in feed
    # Verschieben: neue Zeit, höhere SEQUENCE
    await client.patch(f"/api/v1/game-nights/{night['id']}", json={"starts_at": at(9, 20)})
    assert "SEQUENCE:1" in unfold((await client.get(path)).text)
    # Absagen bleibt sichtbar, als abgesagt
    await client.delete(f"/api/v1/game-nights/{night['id']}")
    feed = (await client.get(path)).text
    assert "STATUS:CANCELLED" in feed and "SEQUENCE:2" in feed
    # Neuer Link: der alte ist tot
    fresh = (await client.post("/api/v1/me/calendar")).json()
    assert is_problem(await client.get(path), 404)
    assert (await client.get(feed_path(fresh))).status_code == 200
    assert (await client.delete("/api/v1/me/calendar")).status_code == 204
    assert (await client.get("/api/v1/me/calendar")).json()["active"] is False


async def test_subscription_only_own_groups(client, session):
    group, _, _ = await admin_group(client, session)
    await fixed_night(client, group)
    await admin_group(client, session)  # jemand anderes in einer anderen Gruppe
    link = (await client.post("/api/v1/me/calendar")).json()
    assert "VEVENT" not in (await client.get(feed_path(link))).text


async def test_eve_reminder_once_to_yes_and_maybe(client, session, outbox):  # TC-192
    group, peter, _ = await admin_group(client, session)
    ben = await member(client, session, group, "Ben")
    chris = await member(client, session, group, "Chris")
    for u, n in ((peter, "peter"), (ben, "ben"), (chris, "chris")):
        await subscribe(client, session, u, n)
    await as_user(client, session, peter)
    _, night = await fixed_night(client, group)
    await as_user(client, session, ben)
    await client.put(f"/api/v1/game-nights/{night['id']}/attendance", json={"answer": "maybe"})
    await as_user(client, session, chris)
    await client.put(f"/api/v1/game-nights/{night['id']}/attendance", json={"answer": "no"})
    await push.drain()
    outbox.clear()

    stored = await session.get(GameNight, uuid.UUID(night["id"]))
    eve = stored.starts_at - timedelta(hours=20)
    assert (await reminders.run(session, at=stored.starts_at - timedelta(days=3))).nights == 0
    sent = await reminders.run(session, at=eve)
    await session.commit()
    await push.drain()
    assert sent.nights == 1
    assert [m["title"] for m in to(outbox, "peter")] == ["Morgen ist Spieleabend"]
    assert len(to(outbox, "ben")) == 1 and to(outbox, "chris") == []
    # Genau einmal
    assert (await reminders.run(session, at=eve + timedelta(minutes=5))).nights == 0


async def test_no_eve_reminder_after_cancel(client, session, outbox):  # TC-192
    group, peter, _ = await admin_group(client, session)
    await subscribe(client, session, peter, "peter")
    _, night = await fixed_night(client, group)
    await client.delete(f"/api/v1/game-nights/{night['id']}")
    stored = await session.get(GameNight, uuid.UUID(night["id"]))
    assert (await reminders.run(session, at=stored.starts_at - timedelta(hours=2))).nights == 0


async def test_vote_reminder_every_24h_until_voted(client, session, outbox):  # TC-198
    group, peter, _ = await admin_group(client, session)
    ben = await member(client, session, group, "Ben")
    await subscribe(client, session, ben, "ben")
    await subscribe(client, session, peter, "peter")
    await as_user(client, session, peter)
    poll = (await new_poll(client, group)).json()
    await vote(client, poll, {0: "yes"})
    await push.drain()
    outbox.clear()
    stored = await session.get(Poll, uuid.UUID(poll["id"]))
    # Fester Zeitpunkt mittags (deutsche Zeit), damit die Nachtruhe den Test nicht verschiebt
    stored.created_at = now().replace(hour=11, minute=0, second=0) - timedelta(days=2)
    await session.commit()
    first = stored.created_at + timedelta(hours=24)
    assert (await reminders.run(session, at=first - timedelta(minutes=1))).polls == 0
    assert (await reminders.run(session, at=first)).polls == 1
    await session.commit()
    await push.drain()
    assert [m["title"] for m in to(outbox, "ben")] == ["Noch nicht abgestimmt"]
    assert to(outbox, "peter") == []  # hat abgestimmt
    assert (await reminders.run(session, at=first + timedelta(hours=1))).polls == 0
    # Nach der Stimme keine Erinnerung mehr an Ben
    await as_user(client, session, ben)
    await vote(client, poll, {1: "maybe"})
    await reminders.run(session, at=first + timedelta(hours=24))
    await session.commit()
    await push.drain()
    assert len(to(outbox, "ben")) == 1


async def test_reminder_waits_during_match(client, session, outbox, monkeypatch):  # TC-192
    group, peter, _ = await admin_group(client, session)
    await subscribe(client, session, peter, "peter")
    _, night = await fixed_night(client, group)

    async def everyone_busy(db, users):
        return set(users)

    monkeypatch.setattr(push, "busy", everyone_busy)
    stored = await session.get(GameNight, uuid.UUID(night["id"]))
    await reminders.run(session, at=stored.starts_at - timedelta(hours=20))
    await session.commit()
    await push.drain()
    assert to(outbox, "peter") == []
    held = (await session.scalars(select(HeldPush))).all()
    assert any(h.event == "night_reminder" for h in held)
