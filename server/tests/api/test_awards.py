"""Awards im Turnier (Phase 5, AP-9): berechnet beim Abschluss, je Gruppe abschaltbar."""

import uuid

from tests.api.helpers import is_problem
from tests.api.test_rounds import play_all, running
from tests.api.test_tracker import Device, push, started, urls


async def finish(client, t):
    t = await play_all(client, t)
    t = (await client.post(f"/api/v1/tournaments/{t['id']}/tiebreak-roll")).json()
    r = await client.post(f"/api/v1/tournaments/{t['id']}/finish")
    assert r.status_code == 200, r.text
    return r.json()


def winner_of(t):
    return next(s for s in t["standings"] if s["final_place"] == 1)


async def test_awards_from_results_and_colors(client, session):  # TC-175
    _, _, t = await running(client, session)
    assert t["awards"] == []
    t = await finish(client, t)
    kinds = {(a["kind"], a["player_id"]) for a in t["awards"]}
    # Alle haben „G“ gemeldet: Der Sieger hat einfarbig gewonnen
    assert ("purist", winner_of(t)["player_id"]) in kinds
    unbeaten = [a for a in t["awards"] if a["kind"] == "unbeaten"]
    assert unbeaten and all(a["display_name"] for a in unbeaten)
    assert all(
        s["losses"] == 0
        for s in t["standings"]
        if s["player_id"] in {a["player_id"] for a in unbeaten}
    )


async def test_awards_from_the_tracker(client, session):  # TC-176
    _, _, t, m, _ = await started(client, session)
    _, events_url = urls(t, m)
    a, b = m["player_a_id"], m["player_b_id"]
    dev = Device("handy-1")
    for _ in range(2):
        game = uuid.uuid4()
        evs = [dev.ev(game, "game_start", a), dev.ev(game, "life", a, delta=-16)]
        evs += [dev.ev(game, "life", b, delta=-7) for _ in range(3)]
        evs.append(dev.ev(game, "game_end", a, reason="life_zero"))
        await push(client, events_url, *evs)
    t = (await client.get(f"/api/v1/tournaments/{t['id']}")).json()
    t = await finish(client, t)
    got = {a_["kind"]: a_ for a_ in t["awards"] if a_["player_id"] == a}
    assert got["phoenix"]["details"] == {"low": 4}
    # Drei Abzüge von je 7 innerhalb weniger Sekunden: ein Schlag von 21
    assert got["hammer"]["details"]["amount"] == 21
    assert got["hammer"]["details"]["victim"] == m["player_b"]


async def test_admin_switches_awards_off(client, session):  # TC-177
    group, _, t = await running(client, session)
    r = await client.put(f"/api/v1/groups/{group.id}/awards", json={"off": ["purist", "unbeaten"]})
    assert r.status_code == 200, r.text
    assert r.json()["awards_off"] == ["purist", "unbeaten"]
    assert is_problem(
        await client.put(f"/api/v1/groups/{group.id}/awards", json={"off": ["gibtsnicht"]}), 422
    )
    t = await finish(client, t)
    assert {a["kind"] for a in t["awards"]} & {"purist", "unbeaten"} == set()


async def test_player_stats_count_awards_and_best_of_three(client, session):  # TC-180
    group, _, t = await running(client, session)
    t = await finish(client, t)
    winner = winner_of(t)["player_id"]
    stats = (await client.get(f"/api/v1/groups/{group.id}/players/{winner}/stats")).json()
    counts = {c["key"]: c["count"] for c in stats["awards"]}
    assert counts.get("purist") == 1
    # Nur ein Turnier: „Bester der letzten 3“ braucht mindestens 2 der letzten 3
    assert stats["best_of_last_3"] is None


async def test_admin_recomputes_awards(client, session):  # TC-181
    from topstack.scripts import admin

    group, _, t = await running(client, session)
    t = await finish(client, t)
    before = {(a["kind"], a["player_id"]) for a in t["awards"]}
    await client.put(f"/api/v1/groups/{group.id}/awards", json={"off": ["purist"]})
    dry = await admin.recompute_awards(session, t["id"][:8], group=None, apply=False)
    assert not dry.changed and "Würde neu berechnen" in dry.lines[0]
    assert not any("purist" in line for line in dry.lines[dry.lines.index("Neu:") :])
    view = (await client.get(f"/api/v1/tournaments/{t['id']}")).json()
    assert {(a["kind"], a["player_id"]) for a in view["awards"]} == before  # Vorschau ändert nichts
    done = await admin.recompute_awards(session, t["id"][:8], group=None, apply=True)
    assert done.changed
    await session.commit()
    view = (await client.get(f"/api/v1/tournaments/{t['id']}")).json()
    assert all(a["kind"] != "purist" for a in view["awards"])
