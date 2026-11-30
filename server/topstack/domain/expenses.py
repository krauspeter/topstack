"""Ausgaben eines Spieleabends (Phase 6, AP-8, T6/T7/T22, ADR-0023), ohne Datenbank.

Alle Beträge sind ganze Cent. Ein Posten wird aufgeteilt: gleich, nach festen Beträgen, nach
Anteilen oder nach Prozent (in Hundertstel Prozent, 10000 = 100 %). Was beim Teilen übrig
bleibt, geht Cent für Cent an die größten Bruchteile; bei Gleichstand reihum, beim nächsten
Posten ab der nächsten Person. Daraus folgen Salden je Person und ein Vorschlag mit möglichst
wenigen Überweisungen.
"""

import re
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from enum import StrEnum

MAX_AMOUNT = 1_000_000  # 10.000 €
MAX_PEOPLE = 30
MAX_NOTE = 80
FULL_PERCENT = 10_000
# Bis hierhin exakt (alle Teilmengen), darüber nur noch gierig; Spielgruppen sind kleiner
EXACT_LIMIT = 12

PAYPAL = re.compile(r"[A-Za-z0-9]{1,20}")


class Kind(StrEnum):
    BOOSTER = "booster"
    FOOD = "food"
    DRINKS = "drinks"
    OTHER = "other"


class Split(StrEnum):
    EQUAL = "equal"
    EXACT = "exact"
    SHARES = "shares"
    PERCENT = "percent"


class Invalid(Exception):
    """Aufteilung passt nicht zum Betrag."""


@dataclass(frozen=True)
class Transfer:
    from_: str
    to: str
    amount: int


def by_weight(amount: int, weights: Mapping[str, int], offset: int = 0) -> dict[str, int]:
    """Betrag nach Gewichten teilen; die Summe stimmt immer auf den Cent."""
    total = sum(weights.values())
    if total <= 0:
        raise Invalid("Mindestens eine Person muss mitzahlen.")
    people = sorted(weights)
    out = {p: amount * weights[p] // total for p in people}
    rest = amount - sum(out.values())
    start = offset % len(people)
    rotated = people[start:] + people[:start]
    # sorted ist stabil: bei gleichem Bruchteil zählt die rotierte Reihenfolge
    order = sorted(rotated, key=lambda p: -(amount * weights[p] % total))
    for p in order[:rest]:
        out[p] += 1
    return out


def euro(cents: int) -> str:
    """„12,50 €“"""
    return f"{cents // 100},{cents % 100:02d} €"


def divide(
    amount: int, split: Split, values: Mapping[str, int | None], offset: int = 0
) -> dict[str, int]:
    """Anteil je Person in Cent. ``values`` je nach Aufteilung: Cent, Anteile oder Prozent."""
    if not 0 < amount <= MAX_AMOUNT:
        raise Invalid("Der Betrag muss zwischen 0,01 € und 10.000 € liegen.")
    if not values:
        raise Invalid("Mindestens eine Person muss mitzahlen.")
    if len(values) > MAX_PEOPLE:
        raise Invalid(f"Höchstens {MAX_PEOPLE} Personen.")
    if split is Split.EQUAL:
        return by_weight(amount, dict.fromkeys(values, 1), offset)
    given = {p: v for p, v in values.items() if v is not None}
    if len(given) < len(values) or any(v < 0 for v in given.values()):
        raise Invalid("Für jede Person braucht es einen Wert.")
    total = sum(given.values())
    if split is Split.EXACT:
        if total != amount:
            diff = amount - total
            word = "fehlen" if diff > 0 else "sind zu viel"
            raise Invalid(f"Die Beträge ergeben nicht die Summe: {euro(abs(diff))} {word}.")
        return given
    if split is Split.PERCENT and total != FULL_PERCENT:
        raise Invalid("Die Prozente müssen zusammen 100 ergeben.")
    if split is Split.SHARES and max(given.values()) > 1000:
        raise Invalid("Höchstens 1000 Anteile je Person.")
    return by_weight(amount, given, offset)


def balances(
    paid: Iterable[tuple[str, int]],
    owed: Iterable[tuple[str, int]],
    settled: Iterable[Transfer],
) -> dict[str, int]:
    """Saldo je Person: positiv bekommt Geld, negativ schuldet. Die Summe ist immer 0."""
    out: dict[str, int] = {}
    for p, cents in paid:
        out[p] = out.get(p, 0) + cents
    for p, cents in owed:
        out[p] = out.get(p, 0) - cents
    for t in settled:
        out[t.from_] = out.get(t.from_, 0) + t.amount
        out[t.to] = out.get(t.to, 0) - t.amount
    return out


def _groups(people: list[str], saldo: Mapping[str, int]) -> list[list[str]]:
    """Möglichst viele Gruppen, die sich untereinander ausgleichen.

    Eine Gruppe aus n Personen braucht höchstens n - 1 Überweisungen; je mehr Gruppen, desto
    weniger Überweisungen insgesamt.
    """
    n = len(people)
    if n > EXACT_LIMIT:
        return [people]
    full = (1 << n) - 1
    total = [0] * (full + 1)
    best = [0] * (full + 1)
    last = [0] * (full + 1)
    for mask in range(1, full + 1):
        low = mask & -mask
        total[mask] = total[mask ^ low] + saldo[people[low.bit_length() - 1]]
        choice, value = 0, -1
        for i in range(n):
            if mask >> i & 1 and best[mask ^ (1 << i)] > value:
                choice, value = i, best[mask ^ (1 << i)]
        best[mask] = value + (total[mask] == 0)
        last[mask] = choice
    out: list[list[str]] = []
    current: list[str] = []
    mask = full
    while mask:
        i = last[mask]
        current.append(people[i])
        mask ^= 1 << i
        if total[mask] == 0:
            out.append(sorted(current))
            current = []
    return out


def transfers(saldo: Mapping[str, int]) -> list[Transfer]:
    """Möglichst wenige Überweisungen, die alle Salden ausgleichen."""
    people = sorted(p for p, cents in saldo.items() if cents)
    out: list[Transfer] = []
    for group in _groups(people, saldo):
        rest = {p: saldo[p] for p in group}
        while any(rest.values()):
            debtor = min(group, key=lambda p: (rest[p], p))
            creditor = min(group, key=lambda p: (-rest[p], p))
            amount = min(-rest[debtor], rest[creditor])
            if amount <= 0:  # Salden gleichen sich nicht aus, kann bei Summe 0 nicht passieren
                break
            rest[debtor] += amount
            rest[creditor] -= amount
            out.append(Transfer(debtor, creditor, amount))
    return sorted(out, key=lambda t: (t.from_, t.to))


def paypal_name(value: str | None) -> str | None:
    """PayPal.me-Name aus Name, „@Name“ oder Link; leer wird ``None`` (T8)."""
    text = (value or "").strip()
    text = re.sub(r"^https?://", "", text, flags=re.IGNORECASE)
    text = re.sub(r"^(www\.)?paypal\.me/", "", text, flags=re.IGNORECASE).strip("@/ ")
    if not text:
        return None
    if not PAYPAL.fullmatch(text):
        raise Invalid("Der PayPal.me-Name besteht aus höchstens 20 Buchstaben und Ziffern.")
    return text


def paypal_url(name: str, cents: int) -> str:
    return f"https://paypal.me/{name}/{cents // 100}.{cents % 100:02d}EUR"
