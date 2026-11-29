"""Spieler des Abends (Phase 5, AP-9), Testfälle TC-178 und TC-179."""

from datetime import timedelta

from sqlalchemy import update

from tests.api.helpers import is_problem
from tests.api.test_rounds import four_member_tournament, play_all
from tests.api.test_tournaments import as_user
from topstack.db.models import Tournament
from topstack.services import tournaments as svc


async def finished(client, session):
    group, peter, (t, users) = await four_member_tournament(client, session)
    t = await play_all(client, t)
    t = (await client.post(f"/api/v1/tournaments/{t['id']}/tiebreak-roll")).json()
    r = await client.post(f"/api/v1/tournaments/{t['id']}/finish")
    assert r.status_code == 200, r.text
    return group, peter, r.json(), users


def pid(t, name):
    return next(e["player_id"] for e in t["entries"] if e["display_name"] == name)


async def vote(client, t, name):
    return await client.put(f"/api/v1/tournaments/{t['id']}/vote", json={"player_id": pid(t, name)})


async def test_everyone_votes_then_award(client, session):  # TC-178
    _, peter, t, users = await finished(client, session)
    anna, ben, chris, dora = users
    assert t["vote"]["open"] and t["vote"]["eligible"] == 4 and t["vote"]["can_vote"]
    # Nicht für sich selbst
    assert is_problem(await vote(client, t, "Anna"), 409)
    r = await vote(client, t, "Dora")
    assert r.status_code == 200, r.text
    assert r.json()["vote"]["my_vote"] == pid(t, "Dora") and r.json()["vote"]["voted"] == 1
    # Stimme ändern geht
    r = await vote(client, t, "Ben")
    assert r.json()["vote"]["my_vote"] == pid(t, "Ben") and r.json()["vote"]["voted"] == 1
    # Kein Zwischenstand: noch kein Award
    assert all(a["kind"] != "player_of_the_night" for a in r.json()["awards"])
    for user, choice in ((ben, "Dora"), (chris, "Ben"), (dora, "Ben")):
        await as_user(client, session, user)
        assert (await vote(client, t, choice)).status_code == 200
    t = (await client.get(f"/api/v1/tournaments/{t['id']}")).json()
    assert t["vote"]["open"] is False and t["vote"]["voted"] == 4
    pots = [a for a in t["awards"] if a["kind"] == "player_of_the_night"]
    assert [(a["display_name"], a["details"]) for a in pots] == [("Ben", {"votes": 3})]
    # Vorbei: keine Stimme mehr
    assert is_problem(await vote(client, t, "Anna"), 409)
    # Admin ohne Teilnahme stimmt nicht mit
    await as_user(client, session, peter)
    t = (await client.get(f"/api/v1/tournaments/{t['id']}")).json()
    assert t["vote"]["can_vote"] is False


async def test_closes_at_six_with_tie(client, session):  # TC-179
    _, peter, t, users = await finished(client, session)
    anna, ben, *_ = users
    await as_user(client, session, anna)
    await vote(client, t, "Chris")
    await as_user(client, session, ben)
    await vote(client, t, "Dora")
    # Turnierende einen Tag zurücklegen: Abstimmung ist um 6 Uhr vorbei
    await session.execute(
        update(Tournament)
        .where(Tournament.id == t["id"])
        .values(finished_at=svc.now() - timedelta(days=1, hours=1))
    )
    await session.commit()
    t = (await client.get(f"/api/v1/tournaments/{t['id']}")).json()
    assert t["vote"]["open"] is False
    pots = sorted(a["display_name"] for a in t["awards"] if a["kind"] == "player_of_the_night")
    assert pots == ["Chris", "Dora"]
    # Nochmal laden vergibt nicht doppelt
    t = (await client.get(f"/api/v1/tournaments/{t['id']}")).json()
    assert len([a for a in t["awards"] if a["kind"] == "player_of_the_night"]) == 2
    assert peter
