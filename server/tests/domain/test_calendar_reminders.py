"""Kalender nach RFC 5545 und Erinnerungszeiten (TC-191, TC-192, TC-198)."""

from datetime import UTC, datetime, timedelta

from topstack.domain import calendar as cal
from topstack.domain import reminders as rem

NOW = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)


def event(**extra) -> cal.Event:
    base = dict(
        uid="night-1",
        starts_at=datetime(2026, 12, 12, 18, 0, tzinfo=UTC),
        ends_at=None,
        summary="Draft-Runde: Spieleabend, Set MKM",
        location="bei Ben; Hinterhof, 2. Stock",
        description="Zu- und Absagen in TopStack",
        url="https://topstack.win/termine/abend/1",
    )
    base.update(extra)
    return cal.Event(**base)


def test_calendar_structure_and_escaping():  # TC-191
    text = cal.calendar([event()], "TopStack", NOW)
    assert text.startswith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:")
    assert text.endswith("END:VCALENDAR\r\n")
    assert "\r\n" in text and "\n" not in text.replace("\r\n", "")
    assert "UID:night-1@topstack.win\r\n" in text
    assert "DTSTART:20261212T180000Z\r\n" in text
    assert "DTEND:20261212T220000Z\r\n" in text  # ohne Ende vier Stunden
    assert "DTSTAMP:20261201T120000Z\r\n" in text
    assert "LOCATION:bei Ben\\; Hinterhof\\, 2. Stock\r\n" in text
    assert "STATUS:CONFIRMED" in text and "SEQUENCE:0" in text


def test_cancelled_and_sequence():  # TC-191
    text = cal.calendar([event(cancelled=True, sequence=3)], "TopStack", NOW)
    assert "STATUS:CANCELLED" in text and "SEQUENCE:3" in text


def test_long_lines_are_folded():
    text = cal.calendar([event(description="Ä" * 100)], "TopStack", NOW)
    for line in text.split("\r\n"):
        assert len(line.encode()) <= 75
    unfolded = text.replace("\r\n ", "")
    assert "DESCRIPTION:" + "Ä" * 100 in unfolded


def test_eve_reminder_at_18_german_time():  # TC-192
    start = datetime(2026, 12, 12, 18, 0, tzinfo=UTC)  # Sa 19 Uhr Winterzeit
    assert rem.eve_at(start) == datetime(2026, 12, 11, 17, 0, tzinfo=UTC)
    summer = datetime(2027, 7, 3, 17, 0, tzinfo=UTC)  # Sa 19 Uhr Sommerzeit
    assert rem.eve_at(summer) == datetime(2027, 7, 2, 16, 0, tzinfo=UTC)
    assert not rem.eve_due(start, None, datetime(2026, 12, 11, 16, 59, tzinfo=UTC))
    assert rem.eve_due(start, None, datetime(2026, 12, 11, 17, 0, tzinfo=UTC))
    assert not rem.eve_due(start, NOW, datetime(2026, 12, 11, 17, 5, tzinfo=UTC))  # schon erinnert
    assert not rem.eve_due(start, None, start)  # Abend läuft schon


def test_vote_reminder_every_24h_not_at_night():  # TC-198
    created = datetime(2026, 12, 1, 9, 0, tzinfo=UTC)  # 10 Uhr deutsche Zeit
    assert rem.next_vote_reminder(created, None) == created + timedelta(hours=24)
    late = datetime(2026, 12, 1, 22, 30, tzinfo=UTC)  # 23:30 deutsche Zeit
    assert rem.next_vote_reminder(late, None) == datetime(2026, 12, 3, 7, 0, tzinfo=UTC)
    early = datetime(2026, 12, 1, 5, 0, tzinfo=UTC)  # 6 Uhr deutsche Zeit
    assert rem.next_vote_reminder(early, None) == datetime(2026, 12, 2, 7, 0, tzinfo=UTC)
    last = datetime(2026, 12, 2, 7, 0, tzinfo=UTC)
    assert rem.next_vote_reminder(created, last) == datetime(2026, 12, 3, 7, 0, tzinfo=UTC)
    assert not rem.vote_due(created, None, created + timedelta(hours=23))
    assert rem.vote_due(created, None, created + timedelta(hours=24))
