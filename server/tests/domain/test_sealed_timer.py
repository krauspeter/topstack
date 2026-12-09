"""Deckbau-Timer beim Sealed (Phase 7, AP-2): gültige Dauer und wann der Push fällig ist."""

from datetime import UTC, datetime, timedelta

import pytest

from topstack.domain.tournament import build_over, valid_build_minutes

START = datetime(2026, 12, 12, 19, 0, tzinfo=UTC)


@pytest.mark.parametrize(("minutes", "ok"), [(4, False), (5, True), (45, True), (120, True)])
def test_valid_build_minutes(minutes, ok):
    assert valid_build_minutes(minutes) is ok


def test_build_over_not_started():
    assert build_over({}, START) is False
    assert build_over(None, START) is False


def test_build_over_at_zero():
    s = {"build_started_at": START.isoformat(), "build_minutes": 30}
    assert build_over(s, START + timedelta(minutes=29, seconds=59)) is False
    assert build_over(s, START + timedelta(minutes=30)) is True
    assert build_over(s, START + timedelta(hours=3)) is True


def test_build_over_only_once():
    s = {
        "build_started_at": START.isoformat(),
        "build_end_notified_at": (START + timedelta(minutes=45)).isoformat(),
    }
    assert build_over(s, START + timedelta(hours=1)) is False
