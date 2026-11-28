"""Altdaten-CSV vor dem Hochladen prüfen, ohne Datenbank (Phase 5, AP-4).

Prüft mit derselben Logik wie die Vorschau in der App und zeigt zusätzlich alle Namen mit
Häufigkeit und ähnliche Schreibweisen (z. B. „Ben“ und „Benn“), die vermutlich dieselbe
Person sind. Auf dem PC im Ordner ``server``::

    .venv/Scripts/python.exe -m topstack.scripts.check_legacy ../altdaten/turniere.csv \
        ../altdaten/matches.csv

Die Matches-Datei ist optional. Rückgabe 0 ohne Fehler, sonst 1.
"""

import argparse
import difflib
import sys
from collections import Counter
from datetime import date
from pathlib import Path

from topstack.domain.legacy import Parsed, parse

#: Ab dieser Ähnlichkeit gelten zwei Namen als verdächtig ähnlich
SIMILAR = 0.8


def read(path: Path) -> str:
    """UTF-8 (auch mit BOM, wie Excel speichert), sonst Windows-1252."""
    raw = path.read_bytes()
    try:
        return raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        return raw.decode("cp1252")


def similar_names(names: list[str]) -> list[tuple[str, str]]:
    pairs = []
    for i, a in enumerate(names):
        for b in names[i + 1 :]:
            if (
                a.lower() == b.lower()
                or difflib.SequenceMatcher(None, a.lower(), b.lower()).ratio() >= SIMILAR
            ):
                pairs.append((a, b))
    return pairs


def report(parsed: Parsed) -> list[str]:
    lines: list[str] = []
    ts = sorted(parsed.tournaments, key=lambda t: (t.held_on, t.key))
    names = Counter(e.name for t in ts for e in t.entries)
    if ts:
        lines.append(
            f"{len(ts)} Turniere von {ts[0].held_on:%d.%m.%Y} bis {ts[-1].held_on:%d.%m.%Y}, "
            f"{len(names)} Spieler, {sum(len(t.matches) for t in ts)} Matches"
        )
    for t in ts:
        lines.append(
            f"  {t.key}  {t.held_on:%d.%m.%Y}  {t.set_code:6}  "
            f"{len(t.entries)} Spieler  {len(t.matches)} Matches"
        )
    if names:
        lines.append("Spieler (Turniere):")
        lines += [f"  {n}: {c}" for n, c in sorted(names.items(), key=lambda x: (-x[1], x[0]))]
    pairs = similar_names(sorted(names))
    if pairs:
        lines.append("Ähnliche Namen, bitte prüfen (gleiche Person?):")
        lines += [f"  {a}  ~  {b}" for a, b in pairs]
    if parsed.problems:
        lines.append(f"{len(parsed.problems)} Fehler:")
        for p in parsed.problems:
            where = f"{p.file}, Zeile {p.line}" if p.line else p.file
            lines.append(f"  {where}: {p.message}")
    else:
        lines.append("Keine Fehler. Die Dateien lassen sich in der App hochladen.")
    return lines


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Altdaten-CSV prüfen (ohne Datenbank).")
    parser.add_argument("turniere", type=Path)
    parser.add_argument("matches", type=Path, nargs="?")
    args = parser.parse_args(argv)
    parsed = parse(
        read(args.turniere), read(args.matches) if args.matches else None, today=date.today()
    )
    print("\n".join(report(parsed)))
    return 0 if parsed.ok else 1


if __name__ == "__main__":
    sys.exit(main())
