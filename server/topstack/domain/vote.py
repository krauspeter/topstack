"""Abstimmung „Spieler des Abends“ (Phase 5, AP-9), ohne Datenbank.

Jeder Teilnehmer mit Konto hat eine Stimme, nicht für sich selbst. Die Abstimmung endet um
6 Uhr deutscher Zeit am Morgen nach dem Turnierende oder sobald alle abgestimmt haben. Wer die
meisten Stimmen hat, bekommt den Award; bei Gleichstand alle mit den meisten Stimmen.
"""

from collections import Counter
from collections.abc import Hashable, Iterable
from datetime import datetime

from topstack.domain.spectator import expires_at

KIND = "player_of_the_night"


def closes_at(finished_at: datetime) -> datetime:
    return expires_at(finished_at)


def is_open(finished_at: datetime | None, now: datetime, eligible: int, voted: int) -> bool:
    if finished_at is None or eligible == 0:
        return False
    return now < closes_at(finished_at) and voted < eligible


def winners[P: Hashable](votes: Iterable[P]) -> tuple[list[P], int]:
    """Gewinner und ihre Stimmenzahl; ohne Stimmen niemand."""
    counts = Counter(votes)
    if not counts:
        return [], 0
    top = max(counts.values())
    return sorted((p for p, n in counts.items() if n == top), key=str), top
