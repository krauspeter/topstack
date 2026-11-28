"""Erfundene, absichtlich unordentliche Altdaten zum Üben (Phase 5, AP-4).

So oder so ähnlich könnten Altdaten aussehen, die über Jahre in Excel gesammelt wurden:
jedes Jahr ein anderer Aufbau, Daten mal als Datum, mal als Text, Namen mal so, mal so,
Set-Namen ausgeschrieben, Ergebnisse als „2:1“ in einer Zelle, Notizen statt Tabellen.
Alle Namen sind erfunden. Auf dem PC im Repo (Git Bash)::

    uv run --no-project --with openpyxl python scripts/make_altdaten_demo.py
"""

from datetime import date
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Font

OUT = Path(__file__).resolve().parent.parent / "docs" / "vorlagen" / "demo" / "altdaten-demo-unordentlich.xlsx"


def main() -> None:
    wb = Workbook()

    # 2016: ein Turnier pro Zeile, Plätze als Spalten, Datum als echtes Excel-Datum
    ws = wb.active
    ws.title = "2016"
    ws["A1"] = "Draft-Abende 2016"
    ws["A1"].font = Font(bold=True, size=14)
    ws.merge_cells("A1:H1")
    ws.append([])
    ws.append(["Datum", "Edition", "1.", "2.", "3.", "4.", "5.", "Bemerkung"])
    ws.append([date(2016, 3, 12), "Shadows over Innistrad", "Anna", "Benni", "Chris", "Dana", None, None])
    ws.append([date(2016, 5, 7), "SOI", "Chris", "Anna", "Dana K.", "Ben", "Eli", "Eli das erste Mal dabei"])
    ws.append([])
    ws.append([date(2016, 8, 20), "Eldritch Moon", "Dana", "Ben", "anna", None, None, None])
    ws.append([date(2016, 10, 15), "Kaladesh", "Ben", "Eli", "Chris", "Anna", "Dana", "Ben mit Pilotenkarte gewonnen :)"])
    ws.append(["Summe Abende:", 4])
    for col, width in zip("ABCDEFGH", (12, 24, 10, 10, 10, 10, 10, 34)):
        ws.column_dimensions[col].width = width
    for row in ws.iter_rows(min_row=4, max_col=1):
        for c in row:
            if isinstance(c.value, date):
                c.number_format = "DD.MM.YYYY"

    # 2017: eine Zeile pro Spieler, Datum als Text in deutscher Schreibweise, Platz mal Wort
    ws = wb.create_sheet("2017")
    ws.append(["Abend", "Set", "Wer", "Platz", "Punkte"])
    rows = [
        ("11.2.17", "Aether Revolt", "Anna", "Sieger", 9),
        ("11.2.17", "Aether Revolt", "Ben", "2.", 6),
        ("11.2.17", "Aether Revolt", "Greta", "3.", 3),
        ("11.2.17", "Aether Revolt", "Chris", "4.", 0),
        ("06.05.2017", "Amonkhet", "Eli", "1", 9),
        ("06.05.2017", "Amonkhet", "Dana", "2", 4),
        ("06.05.2017", "Amonkhet", "Chris", "geteilter 3.", 3),
        ("06.05.2017", "Amonkhet", "Ben ", "geteilter 3.", 3),
        ("06.05.2017", "Amonkhet", "Greta", "5", 0),
        ("26.8.2017", "?", "Ben", "1.", 9),
        ("26.8.2017", "?", "Anna", "2.", 6),
        ("26.8.2017", "?", "Finn", "3.", 3),
    ]
    for r in rows:
        ws.append(list(r))
    for col, width in zip("ABCDE", (12, 16, 10, 14, 8)):
        ws.column_dimensions[col].width = width

    # Matches 2017: Paarung und Ergebnis in je einer Zelle
    ws = wb.create_sheet("Matches 2017")
    ws.append(["Datum", "Runde", "Paarung", "Ergebnis"])
    for r in [
        ("11.2.17", "R1", "Anna - Ben", "2:1"),
        ("11.2.17", "R1", "Greta - Chris", "2:0"),
        ("11.2.17", "R2", "Anna - Greta", "2:0"),
        ("11.2.17", "R2", "Ben - Chris", "2:1"),
        ("11.2.17", "R3", "Anna - Chris", "2:0"),
        ("11.2.17", "R3", "Ben - Greta", "1:1"),
    ]:
        ws.append(list(r))
    for col, width in zip("ABCD", (12, 8, 18, 10)):
        ws.column_dimensions[col].width = width

    # Notizen: nur Text, ein Abend ohne vollständige Plätze
    ws = wb.create_sheet("Notizen")
    ws["A1"] = "Cube-Abend 24.12.2017 bei Finn: Finn gewonnen, dann Anna, Rest weiß keiner mehr (Ben, Eli waren dabei)"
    ws["A2"] = "Mai 2016: Ersatztermin ausgefallen"
    ws["A3"] = "Dana K. = Dana (Nachname nur, weil damals zwei Danas da waren)"
    ws.column_dimensions["A"].width = 100

    OUT.parent.mkdir(parents=True, exist_ok=True)
    wb.save(OUT)
    print(OUT)


if __name__ == "__main__":
    main()
