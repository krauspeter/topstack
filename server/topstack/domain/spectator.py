"""Zuschauer-Link (Phase 5, AP-7): bis wann er gilt.

Ohne Zeitzonen-Datenbank: Deutschland hat MEZ (UTC+1) und von letztem Sonntag im März
bis letztem Sonntag im Oktober jeweils 01:00 UTC die MESZ (UTC+2).
"""

from datetime import UTC, date, datetime, time, timedelta

#: Bis 6 Uhr am nächsten Morgen (deutsche Zeit), wie die Abstimmung nach dem Turnier
EXPIRES_HOUR = 6


def _last_sunday(year: int, month: int) -> date:
    first_next = date(year + (month == 12), month % 12 + 1, 1)
    last = first_next - timedelta(days=1)
    return last - timedelta(days=(last.weekday() + 1) % 7)


def berlin_offset(at: datetime) -> timedelta:
    """Abstand der deutschen Zeit zu UTC an diesem Zeitpunkt."""
    utc = at.astimezone(UTC)
    start = datetime.combine(_last_sunday(utc.year, 3), time(1), UTC)
    end = datetime.combine(_last_sunday(utc.year, 10), time(1), UTC)
    return timedelta(hours=2 if start <= utc < end else 1)


def expires_at(now: datetime) -> datetime:
    """Nächstes 6 Uhr deutscher Zeit nach ``now`` (um 2 Uhr nachts also noch am selben Morgen)."""
    local = now.astimezone(UTC) + berlin_offset(now)
    day = local.date() if local.time() < time(EXPIRES_HOUR) else local.date() + timedelta(days=1)
    target = datetime.combine(day, time(EXPIRES_HOUR), UTC)
    # Die Zeitumstellung ist um 01:00 UTC, um 6 Uhr gilt also schon der neue Abstand
    return target - berlin_offset(target)
