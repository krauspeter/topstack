"""Zustände je Turnierart und Fachfunktionen für Sealed (Phase 7, AP-1, ADR-0025)."""

from datetime import UTC, datetime, timedelta

import pytest

from topstack.domain.tournament import (
    BOOSTERS_DEFAULT,
    BUILD_MINUTES_DEFAULT,
    Action,
    Actor,
    Forbidden,
    Format,
    Status,
    WrongStatus,
    allowed_actions,
    build_minutes,
    build_remaining,
    check,
    next_status,
    valid_boosters,
)

STARTER = Actor(is_starter=True, is_participant=True, is_member=True)
ADMIN = Actor(is_admin=True, is_member=True)
PLAYER = Actor(is_participant=True, is_member=True)


def test_sealed_flow_setup_building_running():
    """TC-205: setup → building → running."""
    check(Action.START_BUILD, Status.SETUP, STARTER, Format.SEALED)
    status = next_status(Action.START_BUILD, Status.SETUP)
    assert status is Status.BUILDING
    check(Action.START_ROUND, status, PLAYER, Format.SEALED)
    assert next_status(Action.START_ROUND, status) is Status.RUNNING


@pytest.mark.parametrize("action", [Action.SEAT, Action.START_DRAFT])
@pytest.mark.parametrize("status", [Status.SETUP, Status.SEATED, Status.BUILDING])
def test_sealed_has_no_seats_and_no_draft(action, status):
    """TC-205: Auslosen und Draft starten bei Sealed abgelehnt (409)."""
    with pytest.raises(WrongStatus, match="Sealed"):
        check(action, status, STARTER, Format.SEALED)


@pytest.mark.parametrize("fmt", [Format.DRAFT, Format.COMMANDER])
def test_draft_has_no_build_step(fmt):
    with pytest.raises(WrongStatus):
        check(Action.START_BUILD, Status.SETUP, STARTER, fmt)


def test_draft_unchanged_without_format():
    """Alte Aufrufer ohne Turnierart verhalten sich wie bisher (Draft)."""
    check(Action.SEAT, Status.SETUP, STARTER)
    check(Action.START_DRAFT, Status.SEATED, STARTER)
    with pytest.raises(WrongStatus):
        check(Action.START_BUILD, Status.SETUP, STARTER)


def test_only_starter_starts_build():
    with pytest.raises(Forbidden):
        check(Action.START_BUILD, Status.SETUP, PLAYER, Format.SEALED)
    with pytest.raises(Forbidden):
        check(Action.START_BUILD, Status.SETUP, ADMIN, Format.SEALED)


@pytest.mark.parametrize("status", [Status.BUILDING, Status.RUNNING, Status.SEATED])
def test_start_build_only_from_setup(status):
    with pytest.raises(WrongStatus):
        check(Action.START_BUILD, status, STARTER, Format.SEALED)


def test_colors_during_build():
    check(Action.REPORT_COLORS, Status.BUILDING, PLAYER, Format.SEALED)
    with pytest.raises(WrongStatus):
        check(Action.REPORT_COLORS, Status.SETUP, PLAYER, Format.SEALED)


def test_cancel_during_build_like_before_round_one():
    check(Action.CANCEL, Status.BUILDING, STARTER, Format.SEALED)
    check(Action.CANCEL, Status.BUILDING, ADMIN, Format.SEALED)
    with pytest.raises(Forbidden):
        check(Action.CANCEL, Status.BUILDING, PLAYER, Format.SEALED)


def test_allowed_actions_per_format():
    sealed_setup = allowed_actions(Status.SETUP, STARTER, Format.SEALED)
    assert Action.START_BUILD in sealed_setup
    assert Action.SEAT not in sealed_setup
    draft_setup = allowed_actions(Status.SETUP, STARTER)
    assert Action.SEAT in draft_setup
    assert Action.START_BUILD not in draft_setup
    building = allowed_actions(Status.BUILDING, STARTER, Format.SEALED)
    assert {Action.START_ROUND, Action.REPORT_COLORS, Action.CANCEL} <= set(building)
    assert Action.START_DRAFT not in building


@pytest.mark.parametrize(
    ("boosters", "ok"), [(3, False), (4, True), (6, True), (8, True), (9, False)]
)
def test_valid_boosters(boosters, ok):
    assert valid_boosters(boosters) is ok
    assert valid_boosters(BOOSTERS_DEFAULT)


def test_build_minutes_default():
    assert build_minutes(None) == BUILD_MINUTES_DEFAULT == 45
    assert build_minutes({"build_minutes": 30}) == 30


def test_build_remaining():
    start = datetime(2026, 12, 9, 19, 0, tzinfo=UTC)
    assert build_remaining({}, start) is None
    settings = {"build_started_at": start.isoformat()}
    assert build_remaining(settings, start + timedelta(minutes=10)) == timedelta(minutes=35)
    assert build_remaining(settings, start + timedelta(hours=2)) == timedelta(0)
    short = {"build_started_at": start, "build_minutes": 20}
    assert build_remaining(short, start + timedelta(minutes=5)) == timedelta(minutes=15)
