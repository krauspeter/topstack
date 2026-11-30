"""Wann Erinnerungen fällig sind (Phase 6, AP-5, T3 und T12), ohne Datenbank.

- Spieleabend: am Vortag um 18 Uhr deutscher Zeit an alle mit Ja oder Vielleicht, genau einmal.
  Wird der Abend erst nach 18 Uhr am Vortag festgelegt, geht die Erinnerung gleich raus, solange
  der Abend noch nicht begonnen hat.
- Abstimmen: alle 24 Stunden nach dem Anlegen an Mitglieder ohne Stimme; fällt der Zeitpunkt
  zwischen 22 und 8 Uhr, geht sie um 8 Uhr raus.
"""

from datetime import UTC, date, datetime, time, timedelta

from topstack.domain.spectator import berlin_offset

EVE_HOUR = 18
VOTE_EVERY = timedelta(hours=24)
QUIET_FROM = 22
QUIET_UNTIL = 8


def _berlin(local_day: date, hour: int) -> datetime:
    """UTC-Zeitpunkt für ``hour`` Uhr deutscher Zeit an diesem Tag."""
    naive = datetime.combine(local_day, time(hour), UTC)
    return naive - berlin_offset(naive - timedelta(hours=1))


def local(at: datetime) -> datetime:
    """Deutsche Ortszeit als naive Uhrzeit (für Tag und Stunde)."""
    return (at.astimezone(UTC) + berlin_offset(at)).replace(tzinfo=None)


def eve_at(starts_at: datetime) -> datetime:
    """18 Uhr deutscher Zeit am Tag vor dem Spieleabend."""
    day = local(starts_at).date() - timedelta(days=1)
    return _berlin(day, EVE_HOUR)


def eve_due(starts_at: datetime, reminded_at: datetime | None, now: datetime) -> bool:
    return reminded_at is None and eve_at(starts_at) <= now < starts_at


def out_of_quiet(at: datetime) -> datetime:
    """Zwischen 22 und 8 Uhr deutscher Zeit auf 8 Uhr verschieben."""
    t = local(at)
    if t.hour >= QUIET_FROM:
        return _berlin(t.date() + timedelta(days=1), QUIET_UNTIL)
    if t.hour < QUIET_UNTIL:
        return _berlin(t.date(), QUIET_UNTIL)
    return at


def next_vote_reminder(created_at: datetime, last: datetime | None) -> datetime:
    return out_of_quiet((last or created_at) + VOTE_EVERY)


def vote_due(created_at: datetime, last: datetime | None, now: datetime) -> bool:
    return next_vote_reminder(created_at, last) <= now


EXPENSE_HOUR = 12
EXPENSE_QUIET = timedelta(hours=1)
EXPENSE_DAYS = 7


def expenses_due(starts_at: datetime, last_change: datetime | None, now: datetime) -> bool:
    """Offene Beträge (T25): ab 12 Uhr am Tag nach dem Abend, einmal.

    Wird erst später eingetragen, wartet die Erinnerung, bis eine Stunde lang nichts mehr
    dazukam; nachts ruht sie, und nach einer Woche entfällt sie.
    """
    if last_change is None or now < last_change + EXPENSE_QUIET:
        return False
    day = local(starts_at).date()
    first = _berlin(day + timedelta(days=1), EXPENSE_HOUR)
    last = _berlin(day + timedelta(days=1 + EXPENSE_DAYS), EXPENSE_HOUR)
    return first <= now < last and out_of_quiet(now) == now
