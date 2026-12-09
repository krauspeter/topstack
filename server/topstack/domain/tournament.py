"""Zustände eines Turniers und wer was darf (ADR-0013), ohne Datenbank.

Die Dienste fragen hier, ob eine Aktion im aktuellen Status und für die Rolle des
Nutzers erlaubt ist. Die Datenbank-Schicht führt sie dann aus.
"""

from dataclasses import dataclass
from datetime import datetime, timedelta
from enum import StrEnum
from typing import Any


class Format(StrEnum):
    """Turnierart (ADR-0025). Cube ist keine eigene Art, sondern ``variant`` beim Draft."""

    DRAFT = "draft"
    SEALED = "sealed"
    COMMANDER = "commander"  # seit v1.0 im Enum, noch nicht benutzt (v2.1)


class Variant(StrEnum):
    CUBE = "cube"


class Status(StrEnum):
    SETUP = "setup"
    BUILDING = "building"  # Deckbau beim Sealed (ADR-0025)
    SEATED = "seated"
    DRAFTING = "drafting"
    RUNNING = "running"
    PAUSED = "paused"
    FINISHED = "finished"
    CANCELLED = "cancelled"


class Action(StrEnum):
    INVITE = "invite"  # Mitglieder einladen, Gästelink, Teilnehmer entfernen
    RESPOND = "respond"  # eigene Einladung zusagen oder absagen
    SEAT = "seat"  # Plätze auslosen oder neu auslosen
    START_DRAFT = "start_draft"
    START_BUILD = "start_build"  # Deckbau starten (nur Sealed, ADR-0025)
    REPORT_COLORS = "report_colors"
    CANCEL = "cancel"
    DELETE = "delete"  # abgebrochene Turniere; abgeschlossene nur durch den Admin
    START_ROUND = "start_round"  # Runde 1 starten, erzeugt den Spielplan
    NEXT_ROUND = "next_round"
    REPORT_RESULT = "report_result"
    PAUSE = "pause"
    RESUME = "resume"
    FINISH = "finish"
    REQUEST_CANCEL = "request_cancel"  # Abbruch per Abstimmung beantragen
    VOTE_CANCEL = "vote_cancel"


class Forbidden(Exception):
    """Rolle reicht nicht (403)."""


class WrongStatus(Exception):
    """Aktion passt nicht zum Status (409)."""


@dataclass(frozen=True)
class Actor:
    """Wer handelt: Turnierstarter, Gruppen-Admin, Teilnehmer, Mitglied der Gruppe."""

    is_starter: bool = False
    is_admin: bool = False
    is_participant: bool = False
    is_member: bool = False


OPEN = {
    Status.SETUP,
    Status.BUILDING,
    Status.SEATED,
    Status.DRAFTING,
    Status.RUNNING,
    Status.PAUSED,
}
BEFORE_ROUND_1 = {Status.SETUP, Status.BUILDING, Status.SEATED, Status.DRAFTING}

ALLOWED_STATUS: dict[Action, set[Status]] = {
    Action.INVITE: {Status.SETUP},
    Action.RESPOND: {Status.SETUP},
    Action.SEAT: {Status.SETUP, Status.SEATED},
    Action.START_DRAFT: {Status.SEATED},
    Action.START_BUILD: {Status.SETUP},
    # Farben kommen beim Deckbau, also erst nach Draftbeginn (geändert am 20.11.2026)
    Action.REPORT_COLORS: {Status.DRAFTING, Status.BUILDING, Status.RUNNING},
    Action.CANCEL: OPEN,
    Action.DELETE: {Status.CANCELLED, Status.FINISHED},
    Action.START_ROUND: {Status.DRAFTING, Status.BUILDING},
    Action.NEXT_ROUND: {Status.RUNNING},
    Action.REPORT_RESULT: {Status.RUNNING, Status.PAUSED},
    Action.PAUSE: {Status.RUNNING},
    Action.RESUME: {Status.PAUSED},
    Action.FINISH: {Status.RUNNING, Status.PAUSED},
    Action.REQUEST_CANCEL: {Status.RUNNING, Status.PAUSED},
    Action.VOTE_CANCEL: {Status.RUNNING, Status.PAUSED},
}

NEXT_STATUS: dict[Action, Status] = {
    Action.SEAT: Status.SEATED,
    Action.START_DRAFT: Status.DRAFTING,
    Action.START_BUILD: Status.BUILDING,
    Action.CANCEL: Status.CANCELLED,
    Action.START_ROUND: Status.RUNNING,
    Action.PAUSE: Status.PAUSED,
    Action.RESUME: Status.RUNNING,
    Action.FINISH: Status.FINISHED,
}

STATUS_TEXT = {
    Status.SETUP: "Das Turnier ist noch in der Anmeldung.",
    Status.BUILDING: "Der Deckbau läuft schon.",
    Status.SEATED: "Die Plätze sind schon ausgelost.",
    Status.DRAFTING: "Der Draft läuft schon.",
    Status.RUNNING: "Das Turnier läuft schon.",
    Status.PAUSED: "Das Turnier ist pausiert.",
    Status.FINISHED: "Das Turnier ist beendet.",
    Status.CANCELLED: "Das Turnier wurde abgebrochen.",
}


def role_allows(action: Action, status: Status, actor: Actor) -> bool:
    match action:
        case Action.INVITE | Action.SEAT | Action.START_DRAFT | Action.START_BUILD:
            return actor.is_starter
        case Action.RESPOND | Action.REPORT_COLORS:
            return actor.is_participant
        case Action.DELETE:
            # Fehlerhafte abgeschlossene Turniere entfernt nur der Admin (20.11.2026)
            if status is Status.FINISHED:
                return actor.is_admin
            return actor.is_starter or actor.is_admin
        case Action.REQUEST_CANCEL:
            return actor.is_starter or actor.is_admin
        case (
            Action.START_ROUND
            | Action.NEXT_ROUND
            | Action.PAUSE
            | Action.RESUME
            | Action.FINISH
            | Action.VOTE_CANCEL
        ):
            return actor.is_participant
        case Action.REPORT_RESULT:
            # eigene Matches; Starter und Admin auch für Gäste und Spieler ohne Konto
            return actor.is_participant or actor.is_starter or actor.is_admin
        case Action.CANCEL:
            # vor Runde 1 Starter oder Admin, danach nur der Admin direkt
            if status in BEFORE_ROUND_1:
                return actor.is_starter or actor.is_admin
            return actor.is_admin
    return False


# Aktionen, die es nur bei einer Turnierart gibt (ADR-0025). Alles andere gilt für alle.
DRAFT_ONLY = {Action.SEAT, Action.START_DRAFT}
SEALED_ONLY = {Action.START_BUILD}

FORMAT_TEXT = {
    Format.DRAFT: "Beim Draft gibt es keinen eigenen Deckbau-Schritt.",
    Format.SEALED: "Beim Sealed gibt es keine Draftplätze und keinen Draft.",
}


def format_allows(action: Action, fmt: Format) -> bool:
    """Gibt es die Aktion bei dieser Turnierart? Commander folgt vorerst dem Draft."""
    if fmt is Format.SEALED:
        return action not in DRAFT_ONLY
    return action not in SEALED_ONLY


def status_allows(action: Action, status: Status, fmt: Format = Format.DRAFT) -> bool:
    return format_allows(action, fmt) and status in ALLOWED_STATUS[action]


def check(action: Action, status: Status, actor: Actor, fmt: Format = Format.DRAFT) -> None:
    """Wirft ``Forbidden`` oder ``WrongStatus``, wenn die Aktion nicht erlaubt ist.

    ``fmt``: Turnierart; ohne Angabe Draft, damit alte Aufrufer gleich bleiben.
    """
    if not role_allows(action, status, actor):
        raise Forbidden(action)
    if not format_allows(action, fmt):
        raise WrongStatus(FORMAT_TEXT.get(fmt, STATUS_TEXT[status]))
    if status not in ALLOWED_STATUS[action]:
        raise WrongStatus(STATUS_TEXT[status])


def next_status(action: Action, status: Status) -> Status:
    return NEXT_STATUS.get(action, status)


def allowed_actions(status: Status, actor: Actor, fmt: Format = Format.DRAFT) -> list[Action]:
    """Für die App: welche Knöpfe sie anzeigen soll."""
    return [a for a in Action if role_allows(a, status, actor) and status_allows(a, status, fmt)]


BOOSTERS_MIN = 4
BOOSTERS_MAX = 8
BOOSTERS_DEFAULT = 6  # S5
BUILD_MINUTES_DEFAULT = 45  # Festlegung vom 22.11.2026


def valid_boosters(boosters: int) -> bool:
    """Booster pro Spieler beim Sealed: 4 bis 8 (S5)."""
    return BOOSTERS_MIN <= boosters <= BOOSTERS_MAX


BUILD_MINUTES_MIN = 5
BUILD_MINUTES_MAX = 120


def valid_build_minutes(minutes: int) -> bool:
    """Deckbau-Timer beim Sealed: 5 bis 120 Minuten (AP-2)."""
    return BUILD_MINUTES_MIN <= minutes <= BUILD_MINUTES_MAX


def build_over(settings: dict[str, Any] | None, now: datetime) -> bool:
    """Ist der Deckbau-Timer abgelaufen und noch kein Push dazu verschickt (AP-2)?"""
    if (settings or {}).get("build_end_notified_at"):
        return False
    left = build_remaining(settings, now)
    return left is not None and left <= timedelta(0)


def build_minutes(settings: dict[str, Any] | None) -> int:
    """Dauer des Deckbaus in Minuten; ohne Angabe 45."""
    return int((settings or {}).get("build_minutes") or BUILD_MINUTES_DEFAULT)


def build_remaining(settings: dict[str, Any] | None, now: datetime) -> timedelta | None:
    """Restzeit des Deckbaus aus ``settings`` (ADR-0025), nie negativ.

    ``None``, solange der Deckbau nicht gestartet ist. ``build_started_at`` ist ein
    ISO-Zeitstempel mit Zeitzone oder ein ``datetime``.
    """
    started = (settings or {}).get("build_started_at")
    if started is None:
        return None
    if isinstance(started, str):
        started = datetime.fromisoformat(started)
    left = started + timedelta(minutes=build_minutes(settings)) - now
    return max(left, timedelta(0))


def can_seat(accepted_players: int) -> bool:
    return accepted_players >= 2


def missing_colors(players: dict[str, str | None]) -> list[str]:
    """Teilnehmer ohne gemeldete Farben ("" = farblos zählt als gemeldet), sortiert.

    Beim Start von Runde 1 (AP-5) gibt es dann eine Warnung mit diesen Namen; mit
    Bestätigung startet die Runde trotzdem (Entscheidung vom 20.11.2026).
    """
    return sorted(name for name, colors in players.items() if colors is None)


GAMES_TO_WIN = 2  # Best-of-3


def valid_result(
    games_a: int, games_b: int, games_drawn: int = 0, games_to_win: int = GAMES_TO_WIN
) -> bool:
    """Gültiger Stand eines Best-of-(2n-1), auch nach Zeitablauf (z. B. 1:0 oder 1:1).

    Höchstens 2n-1 Spiele, niemand mehr als n Siege, nicht beide n (n = ``games_to_win``).
    """
    values = (games_a, games_b, games_drawn)
    if any(v < 0 for v in values):
        return False
    if games_a > games_to_win or games_b > games_to_win:
        return False
    if games_a == games_to_win and games_b == games_to_win:
        return False
    return sum(values) <= 2 * games_to_win - 1


def cancel_majority(confirmed: int, participants: int) -> bool:
    """Abbruch per Abstimmung gilt bei mehr als der Hälfte der Teilnehmer (ADR-0013)."""
    return participants > 0 and confirmed * 2 > participants
