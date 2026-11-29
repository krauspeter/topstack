"""Kalenderdateien nach RFC 5545 (Phase 6, AP-5, ADR-0023), ohne Datenbank.

Ein Spieleabend wird ein VEVENT mit fester UID; Verschieben erhöht SEQUENCE, Absagen setzt
STATUS:CANCELLED. Zeiten stehen in UTC (``…Z``), damit kein VTIMEZONE nötig ist. Zeilen enden
mit CRLF und werden nach 75 Bytes gefaltet.
"""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

PRODID = "-//TopStack//Spieleabend//DE"
DEFAULT_LENGTH = timedelta(hours=4)
UID_DOMAIN = "topstack.win"


@dataclass(frozen=True)
class Event:
    uid: str
    starts_at: datetime
    ends_at: datetime | None
    summary: str
    location: str | None = None
    description: str | None = None
    url: str | None = None
    sequence: int = 0
    cancelled: bool = False


def stamp(at: datetime) -> str:
    return at.astimezone(UTC).strftime("%Y%m%dT%H%M%SZ")


def escape(text: str) -> str:
    """Textwerte: Backslash, Semikolon, Komma und Zeilenumbruch maskieren."""
    return (
        text.replace("\\", "\\\\")
        .replace(";", "\\;")
        .replace(",", "\\,")
        .replace("\r\n", "\\n")
        .replace("\n", "\\n")
    )


def fold(line: str) -> str:
    """Zeilen über 75 Bytes falten (Fortsetzung beginnt mit einem Leerzeichen)."""
    out: list[str] = []
    current = ""
    size = 0
    for ch in line:
        n = len(ch.encode())
        limit = 75 if not out else 74
        if size + n > limit:
            out.append(current)
            current, size = "", 0
        current += ch
        size += n
    out.append(current)
    return "\r\n ".join(out)


def _event(e: Event, now: datetime) -> list[str]:
    lines = [
        "BEGIN:VEVENT",
        f"UID:{e.uid}@{UID_DOMAIN}",
        f"DTSTAMP:{stamp(now)}",
        f"DTSTART:{stamp(e.starts_at)}",
        f"DTEND:{stamp(e.ends_at or e.starts_at + DEFAULT_LENGTH)}",
        f"SEQUENCE:{e.sequence}",
        f"SUMMARY:{escape(e.summary)}",
        f"STATUS:{'CANCELLED' if e.cancelled else 'CONFIRMED'}",
    ]
    if e.location:
        lines.append(f"LOCATION:{escape(e.location)}")
    if e.description:
        lines.append(f"DESCRIPTION:{escape(e.description)}")
    if e.url:
        lines.append(f"URL:{e.url}")
    lines.append("END:VEVENT")
    return lines


def calendar(events: list[Event], name: str, now: datetime) -> str:
    """Ganze .ics-Datei; ``name`` erscheint in Kalender-Apps als Name des Abos."""
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        f"PRODID:{PRODID}",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        f"X-WR-CALNAME:{escape(name)}",
        "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
        "X-PUBLISHED-TTL:PT1H",
    ]
    for e in events:
        lines.extend(_event(e, now))
    lines.append("END:VCALENDAR")
    return "".join(fold(line) + "\r\n" for line in lines)
