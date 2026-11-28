"""Ablauf des Zuschauer-Links (Phase 5, AP-7)."""

from datetime import UTC, datetime

from topstack.domain.spectator import berlin_offset, expires_at


def utc(*args: int) -> datetime:
    return datetime(*args, tzinfo=UTC)


def test_offset_winter_and_summer():
    assert berlin_offset(utc(2026, 12, 27, 19)).total_seconds() == 3600
    assert berlin_offset(utc(2026, 7, 1, 19)).total_seconds() == 7200
    # Umstellung 2026: 29.03. und 25.10., jeweils 01:00 UTC
    assert berlin_offset(utc(2026, 3, 29, 0, 59)).total_seconds() == 3600
    assert berlin_offset(utc(2026, 3, 29, 1)).total_seconds() == 7200
    assert berlin_offset(utc(2026, 10, 25, 1)).total_seconds() == 3600


def test_evening_runs_until_six_next_morning():
    # Spieleabend 27.12., 20:00 MEZ → 28.12., 06:00 MEZ = 05:00 UTC
    assert expires_at(utc(2026, 12, 27, 19)) == utc(2026, 12, 28, 5)
    # Im Sommer: 06:00 MESZ = 04:00 UTC
    assert expires_at(utc(2026, 7, 1, 18)) == utc(2026, 7, 2, 4)


def test_after_midnight_same_morning():
    # 01:30 MEZ → noch derselbe Morgen
    assert expires_at(utc(2026, 12, 28, 0, 30)) == utc(2026, 12, 28, 5)
    # genau 06:00 → nächster Morgen
    assert expires_at(utc(2026, 12, 28, 5)) == utc(2026, 12, 29, 5)


def test_night_of_clock_change():
    # Abend vor der Sommerzeit (28.03.2026, 22:00 MEZ) → 29.03., 06:00 MESZ = 04:00 UTC
    assert expires_at(utc(2026, 3, 28, 21)) == utc(2026, 3, 29, 4)
    # Abend vor der Winterzeit (24.10.2026, 22:00 MESZ) → 25.10., 06:00 MEZ = 05:00 UTC
    assert expires_at(utc(2026, 10, 24, 20)) == utc(2026, 10, 25, 5)
