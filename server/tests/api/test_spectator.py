"""Zuschauer-Link (Phase 5, AP-7), Testfälle TC-155 und TC-156."""

import asyncio
import contextlib
from datetime import timedelta

from sqlalchemy import update

from tests.api.helpers import is_problem
from tests.api.test_live import FakeSocket
from tests.api.test_rounds import current_matches, report, running
from tests.api.test_tournaments import as_user
from tests.db.factories import make_member
from topstack.api.live import CLOSE_UNAUTHORIZED, serve
from topstack.db.models import AppUser, SpectatorLink
from topstack.services import tournaments as svc


def link_url(t) -> str:
    return f"/api/v1/tournaments/{t['id']}/spectator-link"


async def test_member_creates_one_link_and_anyone_watches(client, session):  # TC-155
    group, _, t = await running(client, session)
    assert (await client.get(link_url(t))).json() is None
    r = await client.post(link_url(t))
    assert r.status_code == 201, r.text
    link = r.json()
    assert link["url"].endswith(f"/zuschauen/{link['token']}") and link["can_revoke"]
    # Zweiter Aufruf liefert denselben Link, damit alle denselben QR-Code zeigen
    again = await client.post(link_url(t))
    assert again.status_code == 200 and again.json()["token"] == link["token"]
    assert (await client.get(link_url(t))).json()["token"] == link["token"]

    client.cookies.clear()
    view = await client.get(f"/api/v1/spectate/{link['token']}")
    assert view.status_code == 200, view.text
    body = view.json()
    assert body["id"] == t["id"] and body["actions"] == [] and body["my_player_id"] is None
    assert all(not e["is_me"] for e in body["entries"])
    assert all(not m["can_report"] and not m["mine"] for m in current_matches(body))
    assert view.headers["cache-control"] == "no-store"
    assert group.id


async def test_only_presets_no_photos(client, session):
    _, _, t = await running(client, session)
    png = "data:image/png;base64,iVBORw0KGgoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="
    assert (await client.put("/api/v1/me/avatar", json={"image": png})).status_code == 200
    token = (await client.post(link_url(t))).json()["token"]
    client.cookies.clear()
    body = (await client.get(f"/api/v1/spectate/{token}")).json()
    pics = [e["avatar"] for e in body["entries"]] + [s["avatar"] for s in body["standings"]]
    assert all(p is None or p.startswith("preset:") for p in pics)


async def test_expired_and_revoked(client, session):  # TC-155
    _, peter, t = await running(client, session)
    token = (await client.post(link_url(t))).json()["token"]
    await session.execute(
        update(SpectatorLink)
        .where(SpectatorLink.token == token)
        .values(expires_at=svc.now() - timedelta(minutes=1))
    )
    await session.commit()
    assert is_problem(await client.get(f"/api/v1/spectate/{token}"), 410)
    assert is_problem(await client.get("/api/v1/spectate/gibt-es-nicht"), 404)

    # Neuer Link, dann gesperrt
    fresh = (await client.post(link_url(t))).json()["token"]
    assert fresh != token
    assert (await client.delete(link_url(t))).status_code == 204
    assert is_problem(await client.get(f"/api/v1/spectate/{fresh}"), 410)
    assert (await client.get(link_url(t))).json() is None
    assert peter.id


async def test_rights(client, session):
    group, _, t = await running(client, session)
    await client.post(link_url(t))
    # Ein anderes Mitglied sieht den Link, darf ihn aber nicht sperren
    other = await make_member(session, group, name="Ben")
    user = await session.get(AppUser, other.app_user_id)
    await as_user(client, session, user)
    assert (await client.get(link_url(t))).json()["can_revoke"] is False
    assert is_problem(await client.delete(link_url(t)), 403)
    # Zuschauer der Gruppe bekommen keinen Link
    viewer = await make_member(session, group, role="viewer", name="Vera")
    await as_user(client, session, await session.get(AppUser, viewer.app_user_id))
    assert (await client.get(link_url(t))).json() is None
    assert is_problem(await client.post(link_url(t)), 403)


async def test_spectator_cannot_write(client, session):  # TC-156
    _, _, t = await running(client, session)
    token = (await client.post(link_url(t))).json()["token"]
    m = current_matches(t)[0]
    client.cookies.clear()
    client.cookies.set("zuschauer", token)
    assert (await report(client, t, m, 2, 0)).status_code == 401
    assert (await client.post(link_url(t))).status_code == 401
    assert (await client.get(f"/api/v1/tournaments/{t['id']}")).status_code == 401


async def test_spectator_live_over_websocket(client, session):  # TC-155
    _, _, t = await running(client, session)
    token = (await client.post(link_url(t))).json()["token"]

    @contextlib.asynccontextmanager
    async def scope():
        yield session

    sock = FakeSocket({})
    sock.query_params = {"zuschauer": token}
    task = asyncio.create_task(serve(sock, scope))
    try:
        await sock.inbox.put({"type": "subscribe", "topic": f"tournament:{t['id']}"})
        assert (await sock.expect("subscribed"))["topic"] == f"tournament:{t['id']}"
        # Fremde Turniere bleiben zu
        await sock.inbox.put({"type": "subscribe", "topic": "tournament:" + "0" * 32})
        assert (await sock.expect("error"))["type"] == "error"
        await report(client, t, current_matches(t)[0], 2, 0)
        assert (await sock.expect("tournament.updated"))["tournament_id"] == t["id"]
    finally:
        await sock.inbox.put(None)
        await asyncio.wait_for(task, 2)

    bad = FakeSocket({})
    bad.query_params = {"zuschauer": "falsch"}
    await serve(bad, scope)
    assert bad.closed == CLOSE_UNAUTHORIZED
