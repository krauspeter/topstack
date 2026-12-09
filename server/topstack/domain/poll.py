"""Terminumfrage (Phase 6, AP-2, ADR-0023), ohne Datenbank.

Jeder Termin bekommt Ja, Vielleicht oder Nein. Die App schlägt den Termin mit der höchsten
Punktzahl vor: Ja zählt 1, Vielleicht 0,5. Bei Gleichstand gewinnt der frühere Termin. Hat der
Vorschlag weniger als vier Zusagen (Ja), warnt die App beim Festlegen. Für die Set-Frage
gewinnt das Set mit den meisten Stimmen, bei Gleichstand das zuerst vorgeschlagene.
"""

from collections import Counter
from collections.abc import Hashable, Iterable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from enum import StrEnum

from topstack.domain.spectator import berlin_offset

MAX_OPTIONS = 10
MIN_YES = 4
MAX_TITLE = 80
MAX_NOTE = 500
MAX_LOCATION = 80
MAX_SET = 40
MAX_SETS = 10


class Answer(StrEnum):
    YES = "yes"
    MAYBE = "maybe"
    NO = "no"


WEIGHT: dict[Answer, float] = {Answer.YES: 1.0, Answer.MAYBE: 0.5, Answer.NO: 0.0}


@dataclass(frozen=True)
class Tally:
    yes: int = 0
    maybe: int = 0
    no: int = 0

    @property
    def score(self) -> float:
        return self.yes * WEIGHT[Answer.YES] + self.maybe * WEIGHT[Answer.MAYBE]


def tally(answers: Iterable[str]) -> Tally:
    c = Counter(Answer(a) for a in answers)
    return Tally(yes=c[Answer.YES], maybe=c[Answer.MAYBE], no=c[Answer.NO])


def best_option[K: Hashable](
    options: Mapping[K, datetime], answers: Mapping[K, Iterable[str]]
) -> K | None:
    """Vorschlag der App: höchste Punktzahl, bei Gleichstand der frühere Termin.

    Ohne eine einzige Zusage (Ja oder Vielleicht) gibt es keinen Vorschlag.
    """
    scored = [(tally(answers.get(k, ())).score, starts, k) for k, starts in options.items()]
    scored = [s for s in scored if s[0] > 0]
    if not scored:
        return None
    return min(scored, key=lambda s: (-s[0], s[1]))[2]


def too_few(yes: int) -> bool:
    """Warnung beim Festlegen: weniger als vier Zusagen."""
    return yes < MIN_YES


def can_add_option(count: int) -> bool:
    return count < MAX_OPTIONS


def best_set[K: Hashable](sets: Mapping[K, datetime], votes: Iterable[K]) -> K | None:
    """Set mit den meisten Stimmen, bei Gleichstand das zuerst vorgeschlagene."""
    counts = Counter(v for v in votes if v in sets)
    if not counts:
        return None
    return min(counts, key=lambda k: (-counts[k], sets[k]))


def clean(text: str | None, limit: int) -> str | None:
    """Freitext kürzen und Leerzeichen trimmen; leer wird None."""
    if text is None:
        return None
    t = " ".join(text.split())
    return t[:limit] or None


def _letters(name: str) -> str:
    return "".join(ch for ch in name.casefold() if ch.isalnum())


def _first_word(name: str) -> str:
    word = ""
    for ch in name.casefold():
        if not ch.isalnum():
            if word:
                break
            continue
        word += ch
    return word


def similar_member(guest: str, members: Iterable[str]) -> str | None:
    """Mitglied, für das sich ein Gast vermutlich hält (Gast-Stimme doppelt, 04.12.2026).

    Gleich gilt, wenn ein Name mit dem anderen beginnt (ab drei Zeichen, ohne Groß- und
    Kleinschreibung, Punkte und Leerzeichen) oder das erste Wort übereinstimmt: „Benni“
    passt zu „bennikr“, „Dani“ zu „daniela.schmitt“ und „Ben K“ zu „Ben“.
    """
    g, g_word = _letters(guest), _first_word(guest)
    if len(g) < 3:
        return None
    for name in members:
        m = _letters(name)
        if len(m) < 3:
            continue
        if m.startswith(g) or g.startswith(m) or (len(g_word) >= 3 and g_word == _first_word(name)):
            return name
    return None


WEEKDAYS = ("Mo", "Di", "Mi", "Do", "Fr", "Sa", "So")


def when(at: datetime) -> str:
    """Termin für Push und Teilen-Text in deutscher Zeit: „Sa 27.12. · 19:00“."""
    local = at.astimezone(UTC) + berlin_offset(at)
    return f"{WEEKDAYS[local.weekday()]} {local:%d.%m.} · {local:%H:%M}"


# Ein Abend ohne Ende gilt vier Stunden lang, auch im Kalender (``domain/calendar.py``)
DEFAULT_LENGTH = timedelta(hours=4)


def ends(starts_at: datetime, ends_at: datetime | None) -> datetime:
    return ends_at or starts_at + DEFAULT_LENGTH


def _day(at: datetime) -> int:
    """Tag in deutscher Zeit als fortlaufende Zahl."""
    return (at.astimezone(UTC) + berlin_offset(at)).toordinal()


def night_is_on(starts_at: datetime, ends_at: datetime | None, now: datetime) -> bool:
    """Ist der Abend heute oder läuft er noch (nach Mitternacht)?"""
    return _day(starts_at) == _day(now) or starts_at <= now < ends(starts_at, ends_at)


def can_prepare(starts_at: datetime, ends_at: datetime | None, now: datetime) -> bool:
    """Turnier vorbereiten: vom Vortag bis zum Ende des Abends (AP-6).

    Früher nicht, weil eine Gruppe nur ein offenes Turnier haben kann.
    """
    return night_is_on(starts_at, ends_at, now) or _day(starts_at) - _day(now) == 1


def night_kind(set_code: str | None, format: str | None) -> str:
    """Set und Turnierart für Kalender und Erinnerung (Phase 7, AP-5).

    Draft ist der Normalfall und wird nicht genannt: „Set DSK“. Beim Sealed steht die Art vorn:
    „Sealed DSK“ oder nur „Sealed“. Ohne beides leer.
    """
    if format == "sealed":
        return f"Sealed {set_code}" if set_code else "Sealed"
    return f"Set {set_code}" if set_code else ""
