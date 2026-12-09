"""Rangliste, Statistik und Duelle nach Turnierart (Phase 7, AP-4, TC-211, TC-212)."""

import pytest

from tests.api.helpers import is_problem
from tests.api.test_leaderboard import rows, two_tournaments
from topstack.db.models import Tournament

pytestmark = pytest.mark.usefixtures("client")


async def mixed(client, session):
    """T1 als Cube-Draft (zählt als Draft), T2 als Sealed."""
    group, peter, t1, t2, ids = await two_tournaments(client, session)
    before = (await client.get(f"/api/v1/groups/{group.id}/leaderboard")).json()
    stats_before = (
        await client.get(f"/api/v1/groups/{group.id}/players/{ids['Peter']}/stats")
    ).json()
    first = await session.get(Tournament, t1["id"])
    second = await session.get(Tournament, t2["id"])
    first.variant = "cube"
    second.format = "sealed"
    await session.commit()
    return group, ids, before, stats_before


def by_id(row):
    return row["player_id"]


async def test_no_chips_without_sealed(client, session):  # TC-211
    group, *_ = await two_tournaments(client, session)
    body = (await client.get(f"/api/v1/groups/{group.id}/leaderboard")).json()
    assert body["has_sealed"] is False


async def test_filter_leaderboard(client, session):  # TC-211
    group, ids, before, _ = await mixed(client, session)
    url = f"/api/v1/groups/{group.id}/leaderboard"

    # Ohne Filter und mit „all“ alles wie bisher, nur mit dem Hinweis auf Sealed
    for params in ({}, {"format": "all"}):
        body = (await client.get(url, params=params)).json()
        assert body["has_sealed"] is True
        assert body["tournaments"] == before["tournaments"] == 2
        # Gleichstand (Peter und Chris auf Rang 1) hat keine feste Reihenfolge
        assert sorted(body["rows"], key=by_id) == sorted(before["rows"], key=by_id)

    # Sealed: nur T2 (Chris 5, Ben 3, Peter 1)
    sealed = (await client.get(url, params={"format": "sealed"})).json()
    assert sealed["tournaments"] == 1
    assert [r[:2] for r in rows(sealed)] == [("Chris", 1), ("Ben", 2), ("Peter", 3)]
    assert [r[4] for r in rows(sealed)] == [5, 3, 1]

    # Draft: nur T1, Cube zählt als Draft
    draft = (await client.get(url, params={"format": "draft"})).json()
    assert draft["tournaments"] == 1
    assert rows(draft)[0] == ("Peter", 1, 1, 1, 7, 12)

    # Die Elo-Spalte bleibt das Gesamt-Elo (S4)
    elo = {r["player_id"]: r["elo"] for r in before["rows"]}
    assert all(r["elo"] == elo[r["player_id"]] for r in sealed["rows"] + draft["rows"])

    assert is_problem(await client.get(url, params={"format": "commander"}), 422)


async def test_stats_by_format(client, session):  # TC-211, TC-212
    group, ids, _, before = await mixed(client, session)
    url = f"/api/v1/groups/{group.id}/players/{ids['Peter']}/stats"

    s = (await client.get(url)).json()
    # Gesamt-Elo bleibt gleich wie vor der Turnierart
    assert (s["elo"], s["elo_matches"]) == (before["elo"], before["elo_matches"])
    assert before["elo_by_format"] == [{"format": "draft", "elo": before["elo"], "matches": 5}]
    # T1: 3 Matches gegen Mitspieler (Gina ist Gast), T2: 2 Niederlagen
    by = {e["format"]: e for e in s["elo_by_format"]}
    assert [e["format"] for e in s["elo_by_format"]] == ["draft", "sealed"]
    assert (by["draft"]["matches"], by["sealed"]["matches"]) == (3, 2)
    assert by["draft"]["elo"] > 1000 > by["sealed"]["elo"]
    assert s["elo_matches"] == 5

    # Farben und Bilanz nur aus der gewählten Art; „Alle“ ist die Gesamtsicht
    sealed = (await client.get(url, params={"format": "sealed"})).json()
    assert sealed["tournaments"] == 1
    assert sealed["matches"] == {"wins": 0, "draws": 0, "losses": 2}
    assert sealed["colors"] == [] and sealed["with_colors"] == []
    assert sealed["elo"] == s["elo"]  # das Gesamt-Elo hängt nicht am Filter
    draft = (await client.get(url, params={"format": "draft"})).json()
    assert draft["colors"] == [{"key": "G", "count": 1}] == s["colors"]
    assert draft["matches"] == {"wins": 4, "draws": 0, "losses": 0}


async def test_duels_by_format(client, session):  # TC-211
    group, ids, _, _ = await mixed(client, session)
    peter, chris = ids["Peter"], ids["Chris"]
    url = f"/api/v1/groups/{group.id}/head-to-head/{peter}/{chris}"

    def wdl(d):
        return (d["wins"], d["draws"], d["losses"])

    assert wdl((await client.get(url)).json()) == (1, 0, 1)
    assert wdl((await client.get(url, params={"format": "draft"})).json()) == (1, 0, 0)
    assert wdl((await client.get(url, params={"format": "sealed"})).json()) == (0, 0, 1)

    table = (
        await client.get(f"/api/v1/groups/{group.id}/head-to-head", params={"format": "sealed"})
    ).json()
    names = {p["display_name"] for p in table["players"]}
    assert names == {"Peter", "Ben", "Chris"}  # Dora spielte kein Sealed
