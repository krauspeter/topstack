"""Zuschauer-Link (Phase 5, AP-7): öffentliche, nur lesende Live-Ansicht eines Turniers.

Mitglieder holen oder erzeugen den Link, Ersteller und Admins sperren ihn. ``/spectate/{token}``
liefert ohne Anmeldung denselben Stand wie für Mitglieder, aber ohne Knöpfe, ohne „ich“ und
ohne hochgeladene Fotos (nur Wesen aus der Vorauswahl).
"""

import uuid

from fastapi import APIRouter, Response, status

from topstack.api.deps import CurrentUser, Db
from topstack.api.problems import problem
from topstack.api.schemas import SpectatorLinkOut, TournamentOut
from topstack.api.tournaments import errors, tournament_out
from topstack.config import settings
from topstack.db.models import AppUser, Membership, SpectatorLink
from topstack.services import spectator
from topstack.services import tournaments as svc

router = APIRouter(tags=["Zuschauer"])

PRESET = "preset:"


def _out(ctx: svc.Context, link: SpectatorLink, user: AppUser) -> SpectatorLinkOut:
    return SpectatorLinkOut(
        token=link.token,
        url=f"{settings.public_origin}/zuschauen/{link.token}",
        expires_at=link.expires_at,
        can_revoke=spectator.may_revoke(ctx, link, user),
    )


@router.get("/tournaments/{tid}/spectator-link")
async def get_link(tid: uuid.UUID, user: CurrentUser, db: Db) -> SpectatorLinkOut | None:
    """Der gültige Link oder ``null``; Zuschauer der Gruppe bekommen keinen."""
    async with errors():
        ctx = await svc.load(db, tid, user)
    link = await spectator.active(db, tid)
    if link is None or not ctx.actor.is_member:
        return None
    return _out(ctx, link, user)


@router.post("/tournaments/{tid}/spectator-link")
async def create_link(
    tid: uuid.UUID, user: CurrentUser, db: Db, response: Response
) -> SpectatorLinkOut:
    async with errors():
        ctx = await svc.load(db, tid, user)
        before = await spectator.active(db, tid)
        link = await spectator.create(db, ctx, user)
    await db.commit()
    response.status_code = status.HTTP_200_OK if before else status.HTTP_201_CREATED
    return _out(ctx, link, user)


@router.delete("/tournaments/{tid}/spectator-link", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_link(tid: uuid.UUID, user: CurrentUser, db: Db) -> None:
    async with errors():
        await spectator.revoke(db, await svc.load(db, tid, user), user)
    await db.commit()


@router.get("/spectate/{token}")
async def spectate(token: str, db: Db, response: Response) -> TournamentOut:
    """Öffentlich: Stand des Turniers für Zuschauer ohne Konto."""
    try:
        async with errors():
            tournament = await spectator.resolve(db, token)
    except spectator.Gone:
        raise problem(
            410, "Dieser Zuschauer-Link ist abgelaufen. Frag am Tisch nach einem neuen."
        ) from None
    # Ein Zuschauer ohne Rechte: keine Aktionen, kein „ich“, kein nächster Gegner
    viewer = Membership(group_id=tournament.group_id, app_user_id=uuid.UUID(int=0), role="viewer")
    out = await tournament_out(db, svc.Context(tournament, viewer, None, None))
    response.headers["Cache-Control"] = "no-store"
    return _public(out)


def _pic(ref: str | None) -> str | None:
    """Nur Wesen aus der Vorauswahl; hochgeladene Fotos bleiben für Angemeldete."""
    return ref if ref and ref.startswith(PRESET) else None


def _public(out: TournamentOut) -> TournamentOut:
    return out.model_copy(
        update={
            "actions": [],
            "game_night_id": None,
            "my_player_id": None,
            "suggestion": None,
            "cancel_vote": None,
            "vote": None,
            "next_opponent": None,
            "entries": [
                e.model_copy(update={"is_me": False, "avatar": _pic(e.avatar)}) for e in out.entries
            ],
            "standings": [s.model_copy(update={"avatar": _pic(s.avatar)}) for s in out.standings],
            "awards": [a.model_copy(update={"avatar": _pic(a.avatar)}) for a in out.awards],
            "rounds": [
                r.model_copy(
                    update={
                        "matches": [
                            m.model_copy(
                                update={
                                    "mine": False,
                                    "can_report": False,
                                    "avatar_a": _pic(m.avatar_a),
                                    "avatar_b": _pic(m.avatar_b),
                                }
                            )
                            for m in r.matches
                        ]
                    }
                )
                for r in out.rounds
            ],
        }
    )
