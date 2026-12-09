"""Excel-Vorlage für Altdaten (Phase 5, AP-4): erzeugen, vorbefüllen, als CSV ausgeben.

Die Blätter „Turniere“ und „Matches“ haben die Spalten der CSV-Vorlage, die die App erwartet
(server/topstack/domain/legacy.py), dazu die freiwillige Spalte „quelle“ (woher die Zeile
stammt; die App ignoriert sie). „Namen“, „Sets“ und „Offen“ halten fest, wie die Unterlagen
übertragen wurden. Beispiele stehen nur auf „Anleitung“, damit sie nie mit importiert werden.

Auf dem PC im Repo (Git Bash)::

    # leere Vorlage nach docs/vorlagen/altdaten-vorlage.xlsx
    uv run --no-project --with openpyxl python scripts/altdaten.py vorlage

    # Vorlage aus CSV-Dateien füllen (z. B. nach dem Übertragen durch Claude)
    uv run --no-project --with openpyxl python scripts/altdaten.py vorlage \
        --turniere altdaten/turniere.csv --matches altdaten/matches.csv \
        --zuordnung altdaten/zuordnung.csv altdaten/altdaten.xlsx

    # ausgefüllte Vorlage als turniere.csv und matches.csv zum Hochladen
    uv run --no-project --with openpyxl python scripts/altdaten.py csv altdaten/altdaten.xlsx altdaten/
"""

import argparse
import csv
import sys
from pathlib import Path

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.worksheet import Worksheet

DEFAULT_OUT = Path(__file__).resolve().parent.parent / "docs" / "vorlagen" / "altdaten-vorlage.xlsx"
FONT = "Arial"
HEAD_FILL = PatternFill("solid", fgColor="1E1E28")
INPUT_FILL = PatternFill("solid", fgColor="FFF6D5")  # hellgelb: hier eintragen
EXAMPLE_FILL = PatternFill("solid", fgColor="EEEEEE")
THIN = Side(style="thin", color="BBBBBB")
ROWS = 3000  # so weit reichen Formatierung und Prüfregeln

TURNIERE = [
    ("turnier_id", 16, "Eindeutiger Schlüssel je Turnier, am besten Datum plus Nummer: 2016-03-12-1"),
    ("datum", 13, "Tag als JJJJ-MM-TT, z. B. 2016-03-12 (das Feld ist Text, Excel stellt es nicht um)"),
    ("set", 12, "Kürzel oder Name des Drafts, z. B. SOI oder Cube; leer oder ? wird UNK (unbekannt)"),
    ("spieler", 22, "Name wie in der Gruppe; dieselbe Person immer gleich schreiben (siehe Blatt „Namen“)"),
    ("platz", 8, "Endplatz 1 bis 99; geteilter Platz: beide dieselbe Zahl"),
    ("turnierart", 12, "Freiwillig: leer = Draft, „Sealed“ = Sealed, „Cube“ = Draft mit einem Cube (Cube-Name in „set“)"),
    ("quelle", 28, "Freiwillig: woher die Zeile stammt, z. B. „2016, Zeile 4“; wird nicht importiert"),
]
MATCHES = [
    ("turnier_id", 16, "Gleicher Schlüssel wie auf „Turniere“"),
    ("runde", 8, "Runde 1 bis 50"),
    ("spieler_a", 22, "Name wie auf „Turniere“"),
    ("spieler_b", 22, "Name wie auf „Turniere“"),
    ("spiele_a", 10, "Gewonnene Spiele von Spieler A, 0 bis 9"),
    ("spiele_b", 10, "Gewonnene Spiele von Spieler B, 0 bis 9"),
    ("quelle", 28, "Freiwillig: woher die Zeile stammt; wird nicht importiert"),
]
NAMEN = [
    ("schreibweise", 22, "So steht der Name in den Unterlagen"),
    ("name", 22, "So heißt die Person in TopStack"),
    ("bemerkung", 40, "Warum, falls nicht offensichtlich"),
]
SETS = [
    ("in_den_unterlagen", 28, "So steht das Set in den Unterlagen"),
    ("set", 12, "Kürzel für TopStack"),
]
OFFEN = [
    ("frage", 60, "Was sich aus den Unterlagen nicht klären ließ"),
    ("entscheidung", 40, "Was Peter entschieden hat"),
]
EXAMPLE_T = [
    ("2016-03-12-1", "2016-03-12", "SOI", "Anna", 1, "", "2016, Zeile 4"),
    ("2016-03-12-1", "2016-03-12", "SOI", "Ben", 2, "", "2016, Zeile 4"),
    ("2016-03-12-1", "2016-03-12", "SOI", "Chris", 3, "", "2016, Zeile 4"),
    ("2016-04-09-1", "2016-04-09", "SOI", "Anna", 2, "Sealed", "2016, Zeile 9"),
    ("2016-04-09-1", "2016-04-09", "SOI", "Ben", 1, "Sealed", "2016, Zeile 9"),
]
EXAMPLE_M = [
    ("2016-03-12-1", 1, "Anna", "Ben", 2, 1, ""),
    ("2016-03-12-1", 2, "Anna", "Chris", 2, 0, ""),
    ("2016-03-12-1", 3, "Ben", "Chris", 1, 1, ""),
]
TEXT_COLUMNS = {"turnier_id", "datum", "set", "spieler", "spieler_a", "spieler_b", "turnierart", "quelle"}


def font(**kw) -> Font:
    return Font(name=FONT, **kw)


def head(ws: Worksheet, columns) -> None:
    for i, (name, width, _) in enumerate(columns, start=1):
        c = ws.cell(row=1, column=i, value=name)
        c.font = font(bold=True, color="E8C26A")
        c.fill = HEAD_FILL
        c.alignment = Alignment(horizontal="left")
        ws.column_dimensions[c.column_letter].width = width
    ws.freeze_panes = "A2"


def data_sheet(wb: Workbook, title: str, columns, validations, rows: list[list] | None = None, size: int = ROWS) -> None:
    ws = wb.create_sheet(title)
    head(ws, columns)
    rows = rows or []
    last = max(size, len(rows) + 1)
    for r in range(2, last + 1):
        values = rows[r - 2] if r - 2 < len(rows) else None
        for i, (name, _, _) in enumerate(columns, start=1):
            cell = ws.cell(row=r, column=i)
            cell.fill = INPUT_FILL
            cell.font = font()
            cell.border = Border(bottom=THIN)
            if name in TEXT_COLUMNS:
                cell.number_format = "@"  # Text: Excel macht aus 2016-03-12 sonst ein Datum
            if values is not None and i <= len(values) and values[i - 1] not in (None, ""):
                v = values[i - 1]
                cell.value = int(v) if name not in TEXT_COLUMNS and str(v).isdigit() else v
    ws.auto_filter.ref = f"A1:{ws.cell(row=1, column=len(columns)).column_letter}{last}"
    for col, low, high, label in validations:
        dv = DataValidation(
            type="whole",
            operator="between",
            formula1=str(low),
            formula2=str(high),
            allow_blank=True,
            showErrorMessage=True,
            errorTitle="Ungültige Zahl",
            error=f"{label}: ganze Zahl von {low} bis {high}.",
        )
        dv.add(f"{col}2:{col}{last}")
        ws.add_data_validation(dv)


def guide(wb: Workbook) -> None:
    ws = wb.active
    ws.title = "Anleitung"
    ws.column_dimensions["A"].width = 18
    for letter in "BCDEFG":
        ws.column_dimensions[letter].width = 18
    row = 1

    def line(text: str, **kw) -> None:
        nonlocal row
        ws.cell(row=row, column=1, value=text).font = font(**kw)
        row += 1

    line("TopStack: Vorlage für Altdaten", bold=True, size=14)
    line("Nur die hellgelben Felder ausfüllen, Spaltennamen nicht ändern. Pflicht ist das Blatt „Turniere“.")
    line("„Matches“ ist freiwillig; ohne Matches zählen nur die Plätze (Rangliste ja, Duelle nein, Elo nie).")
    line("„Namen“, „Sets“ und „Offen“ halten fest, wie die Unterlagen übertragen wurden; sie werden nicht importiert.")
    row += 1
    for title, cols in (
        ("Blatt „Turniere“: eine Zeile pro Spieler und Turnier", TURNIERE),
        ("Blatt „Matches“: eine Zeile pro Match", MATCHES),
        ("Blatt „Namen“: Schreibweisen zusammenführen", NAMEN),
        ("Blatt „Sets“: Set-Namen auf Kürzel bringen", SETS),
        ("Blatt „Offen“: Fragen an Peter", OFFEN),
    ):
        line(title, bold=True)
        for name, _, hint in cols:
            ws.cell(row=row, column=1, value=name).font = font(bold=True)
            ws.cell(row=row, column=2, value=hint).font = font()
            row += 1
        row += 1

    def example(title: str, header, rows) -> None:
        nonlocal row
        line(title, bold=True)
        for i, h in enumerate(header, start=1):
            c = ws.cell(row=row, column=i, value=h)
            c.font = font(bold=True, color="E8C26A")
            c.fill = HEAD_FILL
        row += 1
        for values in rows:
            for i, v in enumerate(values, start=1):
                c = ws.cell(row=row, column=i, value=v)
                c.font = font(italic=True, color="555555")
                c.fill = EXAMPLE_FILL
            row += 1
        row += 1

    example("Beispiel „Turniere“ (erfunden, nicht mit importieren)", [c[0] for c in TURNIERE], EXAMPLE_T)
    example("Beispiel „Matches“ (erfunden, nicht mit importieren)", [c[0] for c in MATCHES], EXAMPLE_M)

    line("So kommt es in TopStack", bold=True)
    for s in (
        "1. Unordentliche Unterlagen in den Ordner altdaten/ im Repo legen (bleibt auf dem PC, kommt nie zu GitHub).",
        "2. In Claude Code /altdaten eingeben: Claude überträgt alles in diese Vorlage, fragt bei Unklarem nach und prüft das Ergebnis.",
        "3. Oder von Hand ausfüllen und mit „python scripts/altdaten.py csv <Vorlage> altdaten/“ als CSV ausgeben.",
        "4. In der App: Gruppe → Verwalten → Altdaten → turniere.csv und matches.csv wählen → Vorschau → Übernehmen. Erst Beta, dann Produktion.",
    ):
        line(s)


def _delimiter(sample: str) -> str:
    """Trennzeichen aus der Kopfzeile: das häufigste von Komma, Semikolon, Tabulator."""
    first = sample.splitlines()[0] if sample else ""
    return max(",;	", key=first.count)


def by_header(path: Path | None, columns) -> list[list[str]]:
    """CSV-Zeilen in der Spaltenreihenfolge der Vorlage, egal wie die Datei sortiert ist."""
    if path is None:
        return []
    with path.open(encoding="utf-8-sig", newline="") as f:
        sample = f.read(2048)
        f.seek(0)
        reader = csv.DictReader(f, delimiter=_delimiter(sample))
        names = [c[0] for c in columns]
        return [
            [(row.get(n) or "").strip() for n in names]
            for row in reader
            if any((v or "").strip() for v in row.values() if isinstance(v, str))
        ]


def make(out: Path, turniere: Path | None, matches: Path | None, zuordnung: Path | None, offen: Path | None, sets: Path | None) -> None:
    wb = Workbook()
    guide(wb)
    data_sheet(wb, "Turniere", TURNIERE, [("E", 1, 99, "platz")], by_header(turniere, TURNIERE))
    data_sheet(
        wb,
        "Matches",
        MATCHES,
        [("B", 1, 50, "runde"), ("E", 0, 9, "spiele_a"), ("F", 0, 9, "spiele_b")],
        by_header(matches, MATCHES),
    )
    data_sheet(wb, "Namen", NAMEN, [], by_header(zuordnung, NAMEN), size=200)
    data_sheet(wb, "Sets", SETS, [], by_header(sets, SETS), size=200)
    data_sheet(wb, "Offen", OFFEN, [], by_header(offen, OFFEN), size=100)
    out.parent.mkdir(parents=True, exist_ok=True)
    wb.save(out)
    print(out)


def export(vorlage: Path, folder: Path) -> None:
    """Blätter „Turniere“ und „Matches“ als UTF-8-CSV mit Komma; leere Zeilen fallen weg."""
    wb = load_workbook(vorlage, data_only=True)
    folder.mkdir(parents=True, exist_ok=True)
    for sheet, columns, name in (("Turniere", TURNIERE, "turniere.csv"), ("Matches", MATCHES, "matches.csv")):
        ws = wb[sheet]
        header = [str(c.value or "").strip() for c in ws[1]]
        # Ältere Vorlagen haben noch keine Spalte „turnierart“: dann fehlt sie auch in der CSV
        wanted = [c[0] for c in columns if c[0] != "quelle" and c[0] in header]
        index = [header.index(n) for n in wanted]
        written = 0
        with (folder / name).open("w", encoding="utf-8", newline="") as f:
            w = csv.writer(f)
            w.writerow(wanted)
            for row in ws.iter_rows(min_row=2, values_only=True):
                values = ["" if row[i] is None else str(row[i]).strip() for i in index]
                if any(values):
                    w.writerow(values)
                    written += 1
        print(f"{folder / name}: {written} Zeilen")


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Excel-Vorlage für Altdaten.")
    sub = p.add_subparsers(dest="cmd", required=True)
    v = sub.add_parser("vorlage", help="Vorlage erzeugen, optional aus CSV-Dateien gefüllt")
    v.add_argument("ziel", type=Path, nargs="?", default=DEFAULT_OUT)
    v.add_argument("--turniere", type=Path)
    v.add_argument("--matches", type=Path)
    v.add_argument("--zuordnung", type=Path, help="CSV mit schreibweise,name,bemerkung")
    v.add_argument("--sets", type=Path, help="CSV mit in_den_unterlagen,set")
    v.add_argument("--offen", type=Path, help="CSV mit frage,entscheidung")
    c = sub.add_parser("csv", help="ausgefüllte Vorlage als turniere.csv und matches.csv")
    c.add_argument("vorlage", type=Path)
    c.add_argument("ordner", type=Path)
    args = p.parse_args(argv)
    if args.cmd == "vorlage":
        make(args.ziel, args.turniere, args.matches, args.zuordnung, args.offen, args.sets)
    else:
        export(args.vorlage, args.ordner)
    return 0


if __name__ == "__main__":
    sys.exit(main())
