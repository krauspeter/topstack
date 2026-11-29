"""Arena mit Statistik (Phase 5, AP-11): Kurve, Duell-Bilanz, Ticker, Zeiten."""

import uuid

from tests.api.test_rounds import current_matches, report
from tests.api.test_tracker import Device, push, started, urls


async def test_running_match_has_curve_duel_and_ticker(client, session):  # TC-182
    _, _, t, m, _ = await started(client, session)
    _, events_url = urls(t, m)
    a, b = m["player_a_id"], m["player_b_id"]
    dev = Device("handy-1")
    game = uuid.uuid4()
    await push(
        client,
        events_url,
        dev.ev(game, "game_start", a),
        dev.ev(game, "life", a, delta=-16),
        dev.ev(game, "life", b, delta=-2),
    )
    view = (await client.get(f"/api/v1/tournaments/{t['id']}")).json()
    rnd = next(r for r in view["rounds"] if r["number"] == view["current_round"])
    assert rnd["started_at"] is not None
    live = next(x for x in current_matches(view) if x["id"] == m["id"])
    assert [p[1:] for p in live["curve"]] == [[20, 20], [4, 20], [4, 18]]
    assert live["curve"][0][0] == 0 and live["curve"][-1][0] >= live["curve"][1][0]
    assert live["duel"]["wins_a"] == 0 and live["duel"]["wins_b"] == 0
    assert live["duel"]["elo_a"] is not None
    phoenix = [x for x in view["ticker"] if x["kind"] == "phoenix"]
    assert phoenix == [
        {"kind": "phoenix", "names": [m["player_a"]], "details": {"life": 4}, "possible": True}
    ]


async def test_ticker_after_finished_match(client, session):  # TC-183
    _, _, t, m, _ = await started(client, session)
    other = next(x for x in current_matches(t) if x["id"] != m["id"])
    r = await report(client, t, other, 2, 0)
    assert r.status_code == 200, r.text
    view = r.json()
    unbeaten = next(x for x in view["ticker"] if x["kind"] == "unbeaten")
    assert other["player_a"] in unbeaten["names"] and other["player_b"] not in unbeaten["names"]
    # Spiegelbild: die Bilanz der erledigten Paarung zählt im Duell der nächsten Begegnung
    assert all(x["duel"] is not None for x in current_matches(view))
