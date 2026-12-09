"""Turnierart im API (Phase 7, AP-1, ADR-0025): TC-204 und TC-205."""

import pytest

from tests.api.helpers import is_problem
from tests.api.test_tournaments import admin_group, start
from topstack.db.models import Tournament

pytestmark = pytest.mark.usefixtures("client")


async def create(client, group, **body):
    return await client.post(
        f"/api/v1/groups/{group.id}/tournaments", json={"set_code": "DSK", **body}
    )


async def test_old_tournaments_are_draft(client, session):  # TC-204
    group, _, _ = await admin_group(client, session)
    session.add(Tournament(group_id=group.id, set_code="SOI", imported=True, status="finished"))
    await session.flush()
    listed = (await client.get(f"/api/v1/groups/{group.id}/tournaments")).json()
    assert [(t["format"], t["variant"]) for t in listed] == [("draft", None)]
    t = (await client.get(f"/api/v1/tournaments/{listed[0]['id']}")).json()
    assert (t["format"], t["variant"]) == ("draft", None)
    assert t["settings"] == {"boosters": None, "build_minutes": None, "build_started_at": None}


async def test_start_without_format_is_draft(client, session):
    group, _, _ = await admin_group(client, session)
    t = (await start(client, group)).json()
    assert (t["format"], t["variant"]) == ("draft", None)
    assert "start_build" not in t["actions"]


async def test_start_sealed(client, session):  # TC-205
    group, _, _ = await admin_group(client, session)
    r = await create(client, group, format="sealed")
    assert r.status_code == 201, r.text
    t = r.json()
    assert (t["format"], t["variant"], t["status"]) == ("sealed", None, "setup")
    assert t["settings"] == {"boosters": 6, "build_minutes": 45, "build_started_at": None}
    assert t["actions"] == ["invite", "respond", "start_build", "cancel"]


async def test_sealed_rejects_seating_and_draft(client, session):  # TC-205
    group, _, _ = await admin_group(client, session)
    t = (await create(client, group, format="sealed")).json()
    assert is_problem(await client.post(f"/api/v1/tournaments/{t['id']}/seating"), 409)
    assert is_problem(await client.post(f"/api/v1/tournaments/{t['id']}/draft"), 409)
    again = (await client.get(f"/api/v1/tournaments/{t['id']}")).json()
    assert again["status"] == "setup"


async def test_building_status_is_shown(client, session):
    """Status ``building`` kommt im API an (den Endpunkt dafür baut AP-2)."""
    group, _, _ = await admin_group(client, session)
    t = (await create(client, group, format="sealed")).json()
    stored = await session.get(Tournament, t["id"])
    stored.status = "building"
    stored.settings = {"build_minutes": 30, "build_started_at": "2026-12-09T19:00:00+00:00"}
    await session.flush()
    out = (await client.get(f"/api/v1/tournaments/{t['id']}")).json()
    assert out["status"] == "building"
    assert out["settings"]["build_minutes"] == 30
    assert out["settings"]["build_started_at"].startswith("2026-12-09T19:00:00")
    assert "start_round" in out["actions"]
    assert "seat" not in out["actions"]


async def test_cube_is_a_draft_variant(client, session):
    group, _, _ = await admin_group(client, session)
    t = (await create(client, group, set_code="Vintage Cube", variant="cube")).json()
    assert (t["format"], t["variant"], t["set_code"]) == ("draft", "cube", "Vintage Cube")
    assert "seat" in t["actions"]


@pytest.mark.parametrize(
    "body", [{"format": "sealed", "variant": "cube"}, {"format": "commander"}, {"variant": "x"}]
)
async def test_invalid_format_rejected(client, session, body):
    group, _, _ = await admin_group(client, session)
    assert is_problem(await create(client, group, **body), 422)
