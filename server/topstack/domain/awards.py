"""Awards eines Turniers aus Spielen, Ereignissen, Würfen und Farben (Phase 5, AP-9).

Reine Funktionen ohne Datenbank. Regeln und Grenzen nach dem Entwurf vom 29.11.2026 (V1, V6):
Gezählt wird, was der Life-Tracker aufgezeichnet hat; Ungeschlagen, Regenbogen und Purist
brauchen nur Ergebnisse und Farben. Bei Gleichstand bekommen alle Gleichen den Award, jeder
Spieler jeden Award höchstens einmal pro Turnier.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Hashable, Iterable
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

P = Hashable

# Reihenfolge = Anzeige in der Siegerehrung
KINDS: dict[str, str] = {
    "phoenix": "Phönix",
    "unbeaten": "Ungeschlagen",
    "tremble": "Zitterpartie",
    "blitz": "Blitzsieg",
    "marathon": "Marathon",
    "hammer": "Dampfhammer",
    "lucky": "Glückspilz",
    "unlucky": "Pechvogel",
    "rainbow": "Regenbogen",
    "purist": "Purist",
}

PHOENIX_MAX_LIFE = 5
BLITZ_MIN_SECONDS = 180
HAMMER_WINDOW_SECONDS = 5
MIN_ROLLS = 3
WUBRG = "WUBRG"


@dataclass(frozen=True)
class Life:
    """Eine wirksame Lebenspunkt-Änderung (rückgängig gemachte sind schon heraus)."""

    player: P
    delta: int
    at: datetime


@dataclass
class Game:
    a: P
    b: P
    winner: P | None
    starting_life: int = 20
    started_at: datetime | None = None
    ended_at: datetime | None = None
    lives: list[Life] = field(default_factory=list)
    rolls: list[tuple[P, int]] = field(default_factory=list)

    def other(self, p: P) -> P:
        return self.b if p == self.a else self.a

    @property
    def seconds(self) -> int | None:
        if self.started_at is None or self.ended_at is None:
            return None
        return int((self.ended_at - self.started_at).total_seconds())


@dataclass(frozen=True)
class MatchResult:
    a: P
    b: P
    games_a: int
    games_b: int


@dataclass(frozen=True)
class Entry:
    player: P
    colors: str | None
    final_place: int | None


@dataclass(frozen=True)
class Award:
    kind: str
    player: P
    details: dict[str, Any]


def _lives(g: Game, p: P) -> list[Life]:
    return sorted((x for x in g.lives if x.player == p), key=lambda x: x.at)


def _low_and_final(g: Game, p: P) -> tuple[int, int]:
    life = low = g.starting_life
    for x in _lives(g, p):
        life += x.delta
        low = min(low, life)
    return low, life


def _bursts(g: Game, p: P) -> list[int]:
    """Verluste von ``p`` je Schlag: Abzüge im Abstand von höchstens 5 Sekunden zählen zusammen."""
    out: list[int] = []
    current = 0
    last: datetime | None = None
    for x in _lives(g, p):
        close = last is not None and (x.at - last).total_seconds() <= HAMMER_WINDOW_SECONDS
        if x.delta < 0:
            if current and not close:
                out.append(current)
                current = 0
            current -= x.delta
            last = x.at
        else:
            if current:
                out.append(current)
            current, last = 0, None
    if current:
        out.append(current)
    return out


def _roll_duels(g: Game) -> tuple[P, P] | None:
    """Wer hat den W20 vor dem Spiel gewonnen? Gleichstand heißt neu würfeln."""
    current: dict[P, int] = {}
    for p, value in g.rolls:
        current[p] = value
        if g.a in current and g.b in current:
            if current[g.a] == current[g.b]:
                current.clear()
                continue
            winner = g.a if current[g.a] > current[g.b] else g.b
            return winner, g.other(winner)
    return None


def _colors(value: str | None) -> set[str]:
    return {c for c in (value or "").upper() if c in WUBRG}


def compute(
    games: Iterable[Game],
    matches: Iterable[MatchResult],
    entries: Iterable[Entry],
    off: Iterable[str] = (),
) -> list[Award]:
    games, matches, entries = list(games), list(matches), list(entries)
    disabled = set(off)
    found: dict[tuple[str, P], dict[str, Any]] = {}

    def give(kind: str, player: P, details: dict[str, Any], better=None) -> None:
        key = (kind, player)
        if key in found and (better is None or not better(details, found[key])):
            return
        found[key] = details

    # Phönix und Zitterpartie: je gewonnenem Spiel
    for g in games:
        if g.winner is None:
            continue
        low, final = _low_and_final(g, g.winner)
        if low <= PHOENIX_MAX_LIFE:
            give("phoenix", g.winner, {"low": low}, lambda new, old: new["low"] < old["low"])
        if final == 1:
            give("tremble", g.winner, {})

    # Blitzsieg: kürzestes gewonnenes Spiel ab 3 Minuten; Marathon: längstes Spiel
    won = [(g.seconds, g) for g in games if g.winner is not None and g.seconds is not None]
    won = [(s, g) for s, g in won if s >= BLITZ_MIN_SECONDS]
    if won:
        best = min(s for s, _ in won)
        for s, g in won:
            if s == best:
                give("blitz", g.winner, {"seconds": s, "against": g.other(g.winner)})
    timed = [(g.seconds, g) for g in games if g.seconds is not None]
    if timed:
        longest = max(s for s, _ in timed)
        for s, g in timed:
            if s == longest:
                give("marathon", g.a, {"seconds": s, "with": g.b})
                give("marathon", g.b, {"seconds": s, "with": g.a})

    # Dampfhammer: größter Verlust des Gegners auf einen Schlag
    hits: list[tuple[int, P, P]] = []
    for g in games:
        for victim in (g.a, g.b):
            for amount in _bursts(g, victim):
                hits.append((amount, g.other(victim), victim))
    if hits:
        top = max(h[0] for h in hits)
        for amount, dealer, victim in hits:
            if amount == top:
                give("hammer", dealer, {"amount": amount, "victim": victim})

    # Ungeschlagen: kein Match verloren, mindestens eins gespielt
    played: dict[P, int] = defaultdict(int)
    lost: dict[P, int] = defaultdict(int)
    for m in matches:
        played[m.a] += 1
        played[m.b] += 1
        if m.games_a < m.games_b:
            lost[m.a] += 1
        elif m.games_b < m.games_a:
            lost[m.b] += 1
    for p, n in played.items():
        if not lost[p]:
            give("unbeaten", p, {"matches": n})

    # Glückspilz und Pechvogel: alle W20-Duelle des Abends gewonnen bzw. verloren, ab 3
    rolls_won: dict[P, int] = defaultdict(int)
    rolls_lost: dict[P, int] = defaultdict(int)
    for g in games:
        duel = _roll_duels(g)
        if duel:
            rolls_won[duel[0]] += 1
            rolls_lost[duel[1]] += 1
    for p in set(rolls_won) | set(rolls_lost):
        total = rolls_won[p] + rolls_lost[p]
        if total >= MIN_ROLLS and not rolls_lost[p]:
            give("lucky", p, {"rolls": total})
        if total >= MIN_ROLLS and not rolls_won[p]:
            give("unlucky", p, {"rolls": total})

    # Farben: Regenbogen (4 oder 5 Farben unter den ersten drei), Purist (einfarbig gewonnen)
    for e in entries:
        colors = _colors(e.colors)
        if e.final_place is None:
            continue
        if len(colors) >= 4 and e.final_place <= 3:
            give("rainbow", e.player, {"colors": "".join(c for c in WUBRG if c in colors)})
        if len(colors) == 1 and e.final_place == 1:
            give("purist", e.player, {"colors": next(iter(colors))})

    order = list(KINDS)
    awards = [Award(k, p, d) for (k, p), d in found.items() if k not in disabled]
    return sorted(awards, key=lambda a: (order.index(a.kind), str(a.player)))


BEST_OF = 3
BEST_OF_MIN_PLAYED = 2


def best_of_last(
    tournaments: list[dict[P, int]], n: int = BEST_OF, min_played: int = BEST_OF_MIN_PLAYED
) -> tuple[list[P], dict[P, list[int]]]:
    """Bester Schnitt der Plätze über die letzten ``n`` Drafts (neueste zuerst übergeben).

    Gibt die Inhaber des Titels (bei Gleichstand alle) und die Plätze jedes Spielers zurück.
    """
    places: dict[P, list[int]] = defaultdict(list)
    for t in tournaments[:n]:
        for p, place in t.items():
            places[p].append(place)
    eligible = {p: v for p, v in places.items() if len(v) >= min_played}
    if not eligible:
        return [], dict(places)
    best = min(sum(v) / len(v) for v in eligible.values())
    winners = sorted((p for p, v in eligible.items() if sum(v) / len(v) == best), key=str)
    return winners, dict(places)
