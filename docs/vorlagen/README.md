# Vorlagen für Altdaten (Phase 5, AP-4)

Alte Turniere kommen über zwei CSV-Dateien in TopStack (Gruppe → Verwalten → Altdaten). Damit unordentliche Unterlagen sauber dort ankommen, gibt es eine Excel-Vorlage, ein Werkzeug dazu und den Befehl `/altdaten` für Claude Code.

| Datei | Wozu |
| --- | --- |
| [`altdaten-vorlage.xlsx`](altdaten-vorlage.xlsx) | Leere Vorlage. Blätter „Turniere“ (Pflicht) und „Matches“ (freiwillig) mit genau den Spalten des Imports, dazu „Namen“, „Sets“ und „Offen“, die festhalten, wie übertragen wurde. Hellgelb = ausfüllen, Beispiele nur auf „Anleitung“ |
| [`demo/altdaten-demo-unordentlich.xlsx`](demo/altdaten-demo-unordentlich.xlsx) | Erfundene Unterlagen, absichtlich durcheinander: jedes Jahr ein anderer Aufbau, Daten als Datum und als Text („11.2.17“), Namen in mehreren Schreibweisen („Benni“, „anna“, „Dana K.“), ausgeschriebene Set-Namen, „Sieger“ und „geteilter 3.“ als Platz, Ergebnisse als „2:1“, ein Abend nur als Notiz |
| [`demo/altdaten-demo-uebertragen.xlsx`](demo/altdaten-demo-uebertragen.xlsx) | Dieselben Daten nach `/altdaten` in der Vorlage, mit Herkunft je Zeile (`quelle`), Namens- und Set-Zuordnung und den offenen Fragen samt (Demo-)Entscheidung |
| `demo/turniere.csv`, `demo/matches.csv` | Was hochgeladen wird; ein Server-Test importiert sie bei jedem Lauf der CI |
| `demo/zuordnung.csv`, `demo/sets.csv`, `demo/offen.csv` | Zwischenstände von `/altdaten`, aus denen die Blätter „Namen“, „Sets“ und „Offen“ entstehen |

## Ablauf mit echten Daten

1. Unterlagen (Excel, CSV, Fotos von Papier) in den Ordner `altdaten/` im Repo legen. Der Ordner steht in `.gitignore`: echte Namen kommen nie zu GitHub.
2. In Claude Code `/altdaten` eingeben. Claude liest alles, führt Schreibweisen zusammen, bringt Set-Namen auf Kürzel, fragt bei Unklarem nach (Multiple Choice) und schreibt `altdaten/turniere.csv`, `altdaten/matches.csv` und die ausgefüllte Vorlage `altdaten/altdaten.xlsx` zum Durchsehen.
3. Prüfen (PC, Git Bash, Ordner `server`), dieselbe Prüfung wie die Vorschau in der App, dazu eine Liste ähnlicher Namen:

   ```bash
   .venv/Scripts/python.exe -m topstack.scripts.check_legacy ../altdaten/turniere.csv ../altdaten/matches.csv
   ```

4. In der App erst auf Beta importieren, mit der Zusammenfassung vergleichen und probeweise zurücknehmen, dann in der Produktion. Danach Ehemalige mit Konten zusammenführen (`infra/ops/admin.sh merge-player`, Heimserver).

## Werkzeug

PC, Git Bash, im Repo (lädt `openpyxl` über `uv`, nichts wird dauerhaft installiert):

```bash
uv run --no-project --with openpyxl python scripts/altdaten.py vorlage                 # leere Vorlage neu erzeugen
uv run --no-project --with openpyxl python scripts/altdaten.py csv <Vorlage> altdaten/  # ausgefüllte Vorlage → CSV
uv run --no-project --with openpyxl python scripts/make_altdaten_demo.py               # Demo-Unterlagen neu erzeugen
```

Wer die Vorlage von Hand ausfüllt, braucht Claude nicht: Vorlage füllen, mit `csv` ausgeben, prüfen, hochladen.

## Turnierart (seit Phase 7)

Das Blatt „Turniere“ hat die freiwillige Spalte `turnierart` (Phase 7, AP-5, [ADR-0025](../adr/0025-turnierart.md)). Sie gilt für das ganze Turnier, also in jeder Zeile eines Turniers gleich:

| `turnierart` | Wird in TopStack | Was in `set` steht |
| --- | --- | --- |
| leer oder `Draft` | Draft | Set-Kürzel oder Name des Drafts |
| `Sealed` | Sealed | Set-Kürzel |
| `Cube` | Draft mit der Variante Cube (zählt in der Rangliste als Draft) | Name des Cubes, z. B. `Peters Cube` |

Groß- und Kleinschreibung ist egal. Andere Werte (z. B. „Prerelease“) lehnt die Prüfung mit Zeilennummer ab. Ältere CSV-Dateien und Vorlagen ohne die Spalte gehen weiter: Dann ist alles Draft. Die Vorschau in der App zeigt Sealed und Cube hinter dem Set.
