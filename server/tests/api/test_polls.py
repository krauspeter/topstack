"""Terminumfrage und Spieleabend (Phase 6, AP-2), Testfälle TC-185 bis TC-190 und TC-202."""

import uuid
from datetime import timedelta

import pytest

from tests.api.helpers import is_problem
from tests.api.test_push import outbox as outbox_fixture
from tests.api.test_push import subscribe, to
from tests.api.test_tournaments import admin_group, as_user
from tests.db.factories import make_group, make_member
from topstack.db.models import AppUser, Poll
from topstack.db.repo import groups
from topstack.services import push
from topstack.services.groups import now

outbox = outbox_fixture  # Fixture aus test_push wiederverwenden
pytestmark = pytest.mark.usefixtures("client")


def at(days: int, hour: int = 18) -> str:
    d = (now() + timedelta(days=days)).replace(hour=hour, minute=0, second=0, microsecond=0)
    return d.isoformat()


async def member(client, session, group, name: str, role: str = "member") -> AppUser:
    p = await make_member(session, group, role=role, name=name)
    return await session.get(AppUser, p.app_user_id)


async def new_poll(client, group, n: int = 3, **extra):
    body = {"title": "Draft im Dezember", "options": [{"starts_at": at(7 + i)} for i in range(n)]}
    body.update(extra)
    return await client.post(f"/api/v1/groups/{group.id}/polls", json=body)


async def vote(client, poll, answers: dict[int, str], set_id=None):
    ids = [o["id"] for o in poll["options"]]
    body = {"answers": {ids[i]: a for i, a in answers.items()}}
    if set_id:
        body["set_id"] = set_id
    return await client.put(f"/api/v1/polls/{poll['id']}/vote", json=body)


async def test_member_creates_poll_viewer_not(client, session):  # TC-185
    group, peter, _ = await admin_group(client, session)
    ben = await member(client, session, group, "Ben")
    vera = await member(client, session, group, "Vera", role="viewer")
    await as_user(client, session, ben)
    r = await new_poll(client, group, note="  bei   Anna  ", ask_set=True, sets=["DSK"])
    assert r.status_code == 201, r.text
    poll = r.json()
    assert poll["status"] == "open" and poll["created_by"] == "Ben" and poll["can_manage"]
    assert len(poll["options"]) == 3 and poll["note"] == "bei Anna"
    assert [s["name"] for s in poll["sets"]] == ["DSK"]
    assert poll["missing"] == ["Ben", "Peter"]  # Zuschauer zählen nicht
    # Peter (Admin) sieht und darf verwalten, Vera nur ansehen
    await as_user(client, session, peter)
    assert (await client.get(f"/api/v1/polls/{poll['id']}")).json()["can_manage"]
    await as_user(client, session, vera)
    seen = (await client.get(f"/api/v1/polls/{poll['id']}")).json()
    assert not seen["can_vote"] and not seen["can_manage"]
    assert is_problem(await new_poll(client, group), 403)
    assert is_problem(await vote(client, poll, {0: "yes"}), 403)
    lst = (await client.get(f"/api/v1/groups/{group.id}/polls")).json()
    assert [p["id"] for p in lst] == [poll["id"]]


async def test_limits(client, session):  # TC-185
    group, _, _ = await admin_group(client, session)
    assert is_problem(await new_poll(client, group, n=11), 422)
    past = {"title": "Gestern", "options": [{"starts_at": at(-1)}]}
    assert is_problem(await client.post(f"/api/v1/groups/{group.id}/polls", json=past), 422)
    double = {"title": "Doppelt", "options": [{"starts_at": at(3)}, {"starts_at": at(3)}]}
    assert is_problem(await client.post(f"/api/v1/groups/{group.id}/polls", json=double), 422)
    naive = {"title": "Ohne Zone", "options": [{"starts_at": "2030-01-01T18:00:00"}]}
    assert is_problem(await client.post(f"/api/v1/groups/{group.id}/polls", json=naive), 422)
    poll = (await new_poll(client, group, n=10)).json()
    extra = await client.post(f"/api/v1/polls/{poll['id']}/options", json={"starts_at": at(30)})
    assert is_problem(extra, 409)
    small = (await new_poll(client, group, n=1)).json()
    r = await client.post(
        f"/api/v1/polls/{small['id']}/options", json={"starts_at": at(30), "location": "bei Ben"}
    )
    assert r.status_code == 201, r.text
    added = r.json()["options"][-1]
    assert added["location"] == "bei Ben" and added["proposed_by"] == "Peter"


async def test_vote_change_and_everyone_sees(client, session):  # TC-186
    group, peter, _ = await admin_group(client, session)
    ben = await member(client, session, group, "Ben")
    poll = (await new_poll(client, group)).json()
    r = await vote(client, poll, {0: "yes", 1: "maybe", 2: "no"})
    assert r.status_code == 200, r.text
    await as_user(client, session, ben)
    await vote(client, poll, {0: "no"})
    await vote(client, poll, {0: "yes", 1: "yes"})  # Stimme ändern
    body = (await client.get(f"/api/v1/polls/{poll['id']}")).json()
    first, second, third = body["options"]
    assert (first["yes"], second["yes"], second["maybe"], third["no"]) == (2, 1, 1, 1)
    assert first["my_answer"] == "yes" and third["my_answer"] is None
    by_name = {v["name"]: v for v in body["voters"]}
    assert by_name["Peter"]["answers"][third["id"]] == "no" and by_name["Ben"]["is_me"]
    assert body["missing"] == []
    # Fremde Termine gibt es nicht
    bad = {"answers": {"00000000-0000-0000-0000-000000000001": "yes"}}
    assert is_problem(await client.put(f"/api/v1/polls/{poll['id']}/vote", json=bad), 422)
    assert peter.id


async def test_suggestion_and_warning(client, session):  # TC-187
    group, _, _ = await admin_group(client, session)
    others = [await member(client, session, group, n) for n in ("Anna", "Ben", "Chris")]
    poll = (await new_poll(client, group)).json()
    assert poll["suggestion"] is None and poll["too_few"]
    await vote(client, poll, {0: "yes", 1: "yes", 2: "maybe"})
    for u, answers in zip(
        others,
        [{0: "maybe", 1: "yes"}, {0: "maybe", 1: "maybe"}, {0: "yes", 2: "yes"}],
        strict=True,
    ):
        await as_user(client, session, u)
        await vote(client, poll, answers)
    body = (await client.get(f"/api/v1/polls/{poll['id']}")).json()
    # Termin 1: 2 Ja + 2 Vielleicht = 3, Termin 2: 2 Ja + 1 Vielleicht = 2,5
    assert [o["score"] for o in body["options"]] == [3.0, 2.5, 1.5]
    assert body["suggestion"] == body["options"][0]["id"] and body["too_few"]
    # Vierte Zusage nimmt die Warnung weg
    await as_user(client, session, others[1])
    body = (await vote(client, poll, {0: "yes"})).json()
    assert body["suggestion"] == body["options"][0]["id"]
    assert body["options"][0]["yes"] == 3 and body["too_few"]
    dana = await member(client, session, group, "Dana")
    await as_user(client, session, dana)
    body = (await vote(client, poll, {0: "yes"})).json()
    assert not body["too_few"]


async def test_fix_push_and_later_cancel(client, session, outbox):  # TC-188
    group, peter, _ = await admin_group(client, session)
    ben = await member(client, session, group, "Ben")
    chris = await member(client, session, group, "Chris")
    for u, name in ((ben, "ben"), (chris, "chris"), (peter, "peter")):
        await subscribe(client, session, u, name)
    await as_user(client, session, ben)
    poll = (await new_poll(client, group)).json()
    await push.drain()
    assert [m["title"] for m in to(outbox, "peter")] == ["Neue Terminumfrage"]
    assert to(outbox, "ben") == []
    await vote(client, poll, {1: "yes"})
    # Chris darf nicht festlegen
    await as_user(client, session, chris)
    await vote(client, poll, {1: "yes"})
    option = poll["options"][1]["id"]
    fix = f"/api/v1/polls/{poll['id']}/fix"
    assert is_problem(await client.post(fix, json={"option_id": option}), 403)
    # Ersteller legt fest
    await as_user(client, session, ben)
    r = await client.post(fix, json={"option_id": option})
    assert r.status_code == 201, r.text
    night = r.json()
    assert night["status"] == "planned" and night["yes"] == ["Ben", "Chris"]
    assert night["can_manage"] and night["can_answer"]
    await push.drain()
    assert to(outbox, "chris")[-1]["title"] == "Spieleabend steht fest"
    assert to(outbox, "chris")[-1]["url"] == f"/termine/abend/{night['id']}"
    assert is_problem(await client.post(fix, json={"option_id": option}), 409)
    assert is_problem(await vote(client, poll, {0: "yes"}), 409)
    assert (await client.get(f"/api/v1/polls/{poll['id']}")).json()["game_night_id"] == night["id"]

    # Chris sagt später ab: Ben (Ersteller) bekommt einen Push
    await as_user(client, session, chris)
    att = f"/api/v1/game-nights/{night['id']}/attendance"
    r = await client.put(att, json={"answer": "no"})
    assert r.status_code == 200, r.text
    assert r.json()["no"] == ["Chris"] and r.json()["my_answer"] == "no"
    await push.drain()
    assert to(outbox, "ben")[-1]["body"].startswith("Chris sagt ab")
    # Peter sagt neu zu
    await as_user(client, session, peter)
    assert (await client.put(att, json={"answer": "yes"})).json()["yes"] == ["Ben", "Peter"]
    lst = (await client.get(f"/api/v1/groups/{group.id}/game-nights")).json()
    assert [n["id"] for n in lst] == [night["id"]]


async def test_move_and_cancel_night(client, session, outbox):  # TC-188
    group, peter, _ = await admin_group(client, session)
    ben = await member(client, session, group, "Ben")
    await subscribe(client, session, ben, "ben")
    await as_user(client, session, peter)
    poll = (await new_poll(client, group)).json()
    fixed = await client.post(
        f"/api/v1/polls/{poll['id']}/fix", json={"option_id": poll["options"][0]["id"]}
    )
    night = fixed.json()
    url = f"/api/v1/game-nights/{night['id']}"
    # Ben ist kein Ersteller und kein Admin
    await as_user(client, session, ben)
    assert is_problem(await client.patch(url, json={"location": "bei Ben"}), 403)
    await as_user(client, session, peter)
    r = await client.patch(url, json={"starts_at": at(20, 19), "location": "bei Anna"})
    assert r.status_code == 200, r.text
    assert r.json()["location"] == "bei Anna"
    assert is_problem(await client.patch(url, json={"ends_at": at(19)}), 422)
    assert (await client.delete(url)).status_code == 204
    assert (await client.get(url)).json()["status"] == "cancelled"
    await push.drain()
    titles = [m["title"] for m in to(outbox, "ben")]
    assert titles[-2:] == ["Spieleabend verschoben", "Spieleabend abgesagt"]
    assert "bei Anna" in to(outbox, "ben")[-1]["body"]
    att = await client.put(f"{url}/attendance", json={"answer": "yes"})
    assert is_problem(att, 409)


async def test_cancel_poll_and_deadline(client, session):
    group, _, _ = await admin_group(client, session)
    poll = (await new_poll(client, group)).json()
    url = f"/api/v1/polls/{poll['id']}"
    assert is_problem(await client.patch(url, json={"deadline": at(-1)}), 422)
    # Frist am geladenen Objekt setzen, damit kein veralteter Stand im Cache bleibt
    stored = await session.get(Poll, uuid.UUID(poll["id"]))
    stored.deadline = now() - timedelta(minutes=1)
    await session.commit()
    assert (await client.get(url)).json()["status"] == "closed"
    assert is_problem(await vote(client, poll, {0: "yes"}), 409)
    # Neue Frist öffnet wieder
    r = await client.patch(url, json={"deadline": at(2)})
    assert r.json()["status"] == "open"
    assert (await client.delete(url)).status_code == 204
    assert (await client.get(url)).json()["status"] == "cancelled"
    assert is_problem(await vote(client, poll, {0: "yes"}), 409)


async def test_set_question(client, session):  # TC-189
    group, peter, _ = await admin_group(client, session)
    ben = await member(client, session, group, "Ben")
    chris = await member(client, session, group, "Chris")
    poll = (await new_poll(client, group, ask_set=True, sets=["DSK", "MKM"])).json()
    dsk, mkm = (s["id"] for s in poll["sets"])
    await vote(client, poll, {0: "yes"}, set_id=dsk)
    await as_user(client, session, ben)
    r = await client.post(f"/api/v1/polls/{poll['id']}/sets", json={"name": " otj "})
    assert r.status_code == 201, r.text
    otj = r.json()["sets"][-1]
    assert otj["name"] == "otj"
    again = await client.post(f"/api/v1/polls/{poll['id']}/sets", json={"name": "OTJ"})
    assert len(again.json()["sets"]) == 3  # gleicher Name, kein zweiter Eintrag
    await vote(client, poll, {0: "yes"}, set_id=mkm)
    await as_user(client, session, chris)
    body = (await vote(client, poll, {0: "yes"}, set_id=mkm)).json()
    assert body["best_set"] == mkm
    assert [s["votes"] for s in body["sets"]] == [1, 2, 0] and body["sets"][1]["mine"]
    # Nur der Ersteller (Peter) legt fest; das beste Set wandert in den Spieleabend
    fix = f"/api/v1/polls/{poll['id']}/fix"
    assert is_problem(await client.post(fix, json={"option_id": poll["options"][0]["id"]}), 403)
    await as_user(client, session, peter)
    night = (await client.post(fix, json={"option_id": poll["options"][0]["id"]})).json()
    assert night["set_code"] == "MKM"


async def test_poll_without_set_question_refuses_sets(client, session):
    group, _, _ = await admin_group(client, session)
    poll = (await new_poll(client, group)).json()
    assert is_problem(
        await client.post(f"/api/v1/polls/{poll['id']}/sets", json={"name": "DSK"}), 409
    )
    assert is_problem(await client.get("/api/v1/polls/00000000-0000-0000-0000-000000000001"), 404)


# ---------------------------------------------------------------------------
# Link für alle und Gäste (AP-4, TC-190, TC-199)
# ---------------------------------------------------------------------------


async def shared(client, group):
    poll = (await new_poll(client, group, ask_set=True, sets=["DSK"])).json()
    r = await client.post(f"/api/v1/polls/{poll['id']}/share-link")
    assert r.status_code == 200, r.text
    link = r.json()
    assert link["url"].endswith(f"/u/{link['code']}") and len(link["code"]) == 8
    again = await client.post(f"/api/v1/polls/{poll['id']}/share-link")
    assert again.json()["code"] == link["code"]
    return poll, link["code"]


async def test_guest_votes_with_name(client, session):  # TC-190
    group, _, _ = await admin_group(client, session)
    poll, code = await shared(client, group)
    await vote(client, poll, {0: "yes"})
    # Als Mitglied: nur die eigene Umfrage
    member = (await client.get(f"/api/v1/public/polls/{code}")).json()
    assert member["member_poll_id"] == poll["id"] and member["poll"] is None

    client.cookies.clear()
    view = (await client.get(f"/api/v1/public/polls/{code.upper()}")).json()
    assert view["group_name"] == "Draft-Runde" and view["member_poll_id"] is None
    body = view["poll"]
    assert body["can_vote"] and not body["can_manage"] and body["missing"] == []
    assert [v["name"] for v in body["voters"]] == ["Peter"]

    url = f"/api/v1/public/polls/{code}/vote"
    ids = [o["id"] for o in poll["options"]]
    assert is_problem(await client.put(url, json={"answers": {ids[0]: "yes"}}), 422)
    dsk = body["sets"][0]["id"]
    r = await client.put(
        url, json={"name": " Gustav ", "answers": {ids[0]: "maybe"}, "set_id": dsk}
    )
    assert r.status_code == 200, r.text
    token = r.json()["token"]
    assert token and r.json()["poll"]["options"][0]["my_answer"] == "maybe"
    # Gleiches Gerät ändert die Stimme, ohne neuen Namen
    r = await client.put(url, json={"answers": {ids[0]: "yes"}}, headers={"X-Gast-Token": token})
    assert r.json()["token"] is None
    mine = [v for v in r.json()["poll"]["voters"] if v["is_me"]]
    assert mine[0]["name"] == "Gustav" and mine[0]["answers"][ids[0]] == "yes"
    seen = (
        await client.get(f"/api/v1/public/polls/{code}", headers={"X-Gast-Token": token})
    ).json()
    assert seen["poll"]["options"][0]["my_answer"] == "yes"
    # Namen doppelt: anderer Gast oder Mitglied
    assert is_problem(await client.put(url, json={"name": "gustav", "answers": {}}), 409)
    assert is_problem(await client.put(url, json={"name": "PETER", "answers": {}}), 409)


async def test_guest_link_after_fix_and_unknown(client, session):  # TC-190
    group, _, _ = await admin_group(client, session)
    poll, code = await shared(client, group)
    await client.post(
        f"/api/v1/polls/{poll['id']}/fix", json={"option_id": poll["options"][0]["id"]}
    )
    client.cookies.clear()
    body = (await client.get(f"/api/v1/public/polls/{code}")).json()["poll"]
    assert body["status"] == "fixed" and not body["can_vote"]
    r = await client.put(
        f"/api/v1/public/polls/{code}/vote", json={"name": "Gustav", "answers": {}}
    )
    assert is_problem(r, 409)
    assert is_problem(await client.get("/api/v1/public/polls/gibtsnix"), 404)


async def test_guest_similar_to_member_is_asked(client, session):  # TC-202
    group, peter, _ = await admin_group(client, session)
    await member(client, session, group, "bennikr")
    poll, code = await shared(client, group)
    client.cookies.clear()
    url = f"/api/v1/public/polls/{code}/vote"
    ids = [o["id"] for o in poll["options"]]
    r = await client.put(url, json={"name": "Benni", "answers": {ids[0]: "yes"}})
    assert is_problem(r, 409)
    assert r.json()["code"] == "similar_member" and r.json()["names"] == ["bennikr"]
    assert "Bist du bennikr?" in r.json()["detail"]
    # Bestätigt: Gast mit eigenem Namen
    r = await client.put(
        url, json={"name": "Benni", "answers": {ids[0]: "yes"}, "not_member": True}
    )
    assert r.status_code == 200, r.text
    # Ganz gleicher Name bleibt verboten, auch mit Bestätigung
    r = await client.put(url, json={"name": "BenniKR", "answers": {}, "not_member": True})
    assert is_problem(r, 409)


async def test_member_adopts_own_guest_vote(client, session):  # TC-202
    group, peter, _ = await admin_group(client, session)
    benni = await member(client, session, group, "bennikr")
    poll, code = await shared(client, group)
    ids = [o["id"] for o in poll["options"]]
    dsk = poll["sets"][0]["id"]
    client.cookies.clear()
    r = await client.put(
        f"/api/v1/public/polls/{code}/vote",
        json={
            "name": "Benni",
            "answers": {ids[0]: "maybe", ids[1]: "yes"},
            "set_id": dsk,
            "not_member": True,
        },
    )
    token = r.json()["token"]

    await as_user(client, session, benni)
    await vote(client, poll, {1: "no"})
    url = f"/api/v1/polls/{poll['id']}/adopt-guest"
    r = await client.post(url, headers={"X-Gast-Token": token})
    assert r.status_code == 200, r.text
    body = r.json()
    assert [v["name"] for v in body["voters"] if v["is_guest"]] == []
    mine = next(v for v in body["voters"] if v["is_me"])
    # Eigene Stimme gilt, fehlende kommen vom Gast
    assert mine["answers"] == {ids[0]: "maybe", ids[1]: "no"}
    assert mine["set_id"] == dsk
    # Nochmal oder ohne Token: nichts passiert
    again = await client.post(url, headers={"X-Gast-Token": token})
    assert again.status_code == 200 and again.json()["voters"] == body["voters"]
    assert (await client.post(url)).status_code == 200

    vera = await member(client, session, group, "Vera", role="viewer")
    await as_user(client, session, vera)
    assert is_problem(await client.post(url, headers={"X-Gast-Token": "x"}), 403)


async def test_creator_removes_guest(client, session):  # TC-202
    group, peter, _ = await admin_group(client, session)
    ben = await member(client, session, group, "Ben")
    poll, code = await shared(client, group)
    ids = [o["id"] for o in poll["options"]]
    await vote(client, poll, {0: "yes"})
    client.cookies.clear()
    await client.put(
        f"/api/v1/public/polls/{code}/vote", json={"name": "Gustav", "answers": {ids[0]: "yes"}}
    )
    await as_user(client, session, ben)
    view = (await client.get(f"/api/v1/polls/{poll['id']}")).json()
    gustav = next(v for v in view["voters"] if v["is_guest"])
    assert not view["can_manage"]
    url = f"/api/v1/polls/{poll['id']}/voters/{gustav['id']}"
    assert is_problem(await client.delete(url), 403)

    await as_user(client, session, peter)
    r = await client.delete(url)
    assert r.status_code == 200, r.text
    assert all(not v["is_guest"] for v in r.json()["voters"])
    assert r.json()["options"][0]["yes"] == 1
    assert is_problem(await client.delete(url), 404)
    # Mitglieder lassen sich so nicht löschen
    me = next(v for v in r.json()["voters"] if v["is_me"])
    assert is_problem(await client.delete(f"/api/v1/polls/{poll['id']}/voters/{me['id']}"), 404)


async def test_viewer_cannot_create_link(client, session):
    group, _, _ = await admin_group(client, session)
    poll = (await new_poll(client, group)).json()
    vera = await member(client, session, group, "Vera", role="viewer")
    await as_user(client, session, vera)
    assert is_problem(await client.post(f"/api/v1/polls/{poll['id']}/share-link"), 403)


async def test_preview_page_without_voter_names(client, session):  # TC-199
    group, _, _ = await admin_group(client, session)
    poll, code = await shared(client, group)
    await vote(client, poll, {0: "yes"})
    client.cookies.clear()
    r = await client.get(f"/u/{code}")
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/html")
    page = r.text
    assert '<meta property="og:title" content="Draft im Dezember">' in page
    assert 'property="og:image"' in page and "/og-termine.png" in page
    assert "Stimm ab, wann du kannst." in page and f"/umfrage/{code}" in page
    assert "Peter" not in page  # kein Name von Abstimmenden (T11)
    assert (await client.get("/u/gibtsnix")).status_code == 404


# ---------------------------------------------------------------------------
# Mehrere Gruppen (T20)
# ---------------------------------------------------------------------------


async def test_own_groups_together(client, session):  # TC-200
    first, peter, _ = await admin_group(client, session)
    a = (await new_poll(client, first, title="Draft")).json()
    second, _, _ = await admin_group(client, session)  # andere Gruppe, anderes Konto
    b = (await new_poll(client, second, title="Commander")).json()
    option = b["options"][0]["id"]
    await client.post(f"/api/v1/polls/{b['id']}/fix", json={"option_id": option})
    third, _, _ = await admin_group(client, session)  # hier ist Peter nicht dabei
    await new_poll(client, third, title="Fremd")

    await groups.add_member(session, group_id=second.id, user=peter)
    await session.commit()
    await as_user(client, session, peter)
    polls = (await client.get("/api/v1/me/polls")).json()
    assert {(p["title"], p["group_id"]) for p in polls} == {
        ("Draft", str(first.id)),
        ("Commander", str(second.id)),
    }
    nights = (await client.get("/api/v1/me/game-nights")).json()
    assert [n["group_id"] for n in nights] == [str(second.id)]
    assert a["group_id"] == str(first.id)
    client.cookies.clear()
    assert is_problem(await client.get("/api/v1/me/polls"), 401)


async def test_push_names_group_only_with_several(client, session, outbox):  # TC-200
    group, peter, _ = await admin_group(client, session)
    ben = await member(client, session, group, "Ben")
    chris = await member(client, session, group, "Chris")
    other = await make_group(session, "Commander-Kreis")
    await groups.add_member(session, group_id=other.id, user=ben)
    for u, n in ((ben, "ben"), (chris, "chris")):
        await subscribe(client, session, u, n)
    await as_user(client, session, peter)
    await new_poll(client, group)
    await push.drain()
    assert to(outbox, "ben")[0]["body"].startswith("Draft-Runde: Peter fragt")
    assert to(outbox, "chris")[0]["body"].startswith("Peter fragt")
