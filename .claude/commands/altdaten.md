---
description: Altdaten übertragen (z. B. /altdaten oder /altdaten altdaten/sammlung.xlsx) – unordentliche Unterlagen in die Vorlage, prüfen, Fragen stellen
argument-hint: "[Datei in altdaten/]"
---

Übertrage die Altdaten der Spielgruppe in die Vorlage für den Import (Phase 5, AP-4, UC-19, UC-20, ADR-0019). Quelle: **$ARGUMENTS** (leer = alle Dateien in `altdaten/`, außer dem, was du dort selbst erzeugt hast).

**Datenschutz:** Die Unterlagen enthalten echte Namen. Sie bleiben in `altdaten/` (steht in `.gitignore`) und kommen nie in Commits, PRs, Issues oder Tests. Zitiere im Chat nur, was Peter zum Entscheiden braucht. Echte Namen nie in die Demo-Dateien unter `docs/vorlagen/demo/` übernehmen.

1. **Lesen.** Öffne jede Datei mit `uv run --no-project --with openpyxl --with pandas python` (Excel: alle Blätter, auch versteckte; CSV; Fotos von Papier liest du direkt). Beschreib Peter kurz, was du siehst: welche Blätter, welcher Aufbau je Blatt, welcher Zeitraum, ungefähr wie viele Turniere.
2. **Zuordnen, ohne zu raten.** Sammle in `altdaten/zuordnung.csv` (`schreibweise,name,bemerkung`), `altdaten/sets.csv` (`in_den_unterlagen,set`) und `altdaten/offen.csv` (`frage,entscheidung`):
   - **Namen:** Groß-/Kleinschreibung, Leerzeichen, Spitznamen, Kürzel mit Nachnamen. Was eindeutig ist (nur Schreibweise), führst du selbst zusammen; was eine Vermutung ist („Benni“ = „Ben“?), kommt nach `offen.csv`. Namen, die es in der Gruppe schon gibt, so schreiben wie in TopStack (Peter fragen oder `admin.sh players`).
   - **Sets:** ausgeschriebene Namen auf die offiziellen Kürzel (z. B. „Shadows over Innistrad“ → SOI). Bei Unsicherheit fragen; unbekannt bleibt leer (wird `UNK`). Eigene Formate wie „Cube“ bleiben als Name.
   - **Datum:** in JJJJ-MM-TT. Zweistellige Jahre (`11.2.17`) als 2017; Monat/Tag nie vertauschen (deutsche Schreibweise Tag.Monat.Jahr). Fehlt der Tag, fragen.
   - **Plätze:** „Sieger“, „1.“, „geteilter 3.“ → Zahl; geteilte Plätze bekommen dieselbe Zahl. Fehlen Plätze für einen Teil der Spieler, das Turnier **nicht** erfinden, sondern nach `offen.csv` (Vorschlag: weglassen oder nur mit den bekannten Plätzen, wenn Peter das will).
   - **Matches:** „Anna - Ben 2:1“ in `runde,spieler_a,spieler_b,spiele_a,spiele_b` zerlegen; „R1“ → 1. Matches nur zu Turnieren, die es auf „Turniere“ gibt.
   - **Weglassen:** Summen-, Titel-, Leer- und Notizzeilen, ausgefallene Termine. Was du weglässt, steht mit Grund in `offen.csv`, wenn es nicht offensichtlich ist.
3. **Fragen stellen.** Zeig Peter die offenen Punkte als kurze Multiple-Choice-Fragen (höchstens vier auf einmal) und trag seine Antworten in `offen.csv` unter `entscheidung` ein. Erst danach weiter.
4. **Schreiben.** `altdaten/turniere.csv` (`turnier_id,datum,set,spieler,platz,turnierart,quelle`; `turnierart` leer = Draft, sonst `Sealed` oder `Cube` mit dem Cube-Namen in `set`) und `altdaten/matches.csv` (`turnier_id,runde,spieler_a,spieler_b,spiele_a,spiele_b,quelle`), UTF-8 mit Komma. `turnier_id` = Datum plus laufende Nummer (`2016-03-12-1`); `quelle` = Blatt und Zeile der Unterlage, damit sich jede Zeile nachprüfen lässt. Am besten mit einem kleinen Python-Skript in deinem Scratchpad (nicht im Repo), das du bei neuen Antworten erneut laufen lässt.
5. **Prüfen.** Im Ordner `server`:
   `.venv/Scripts/python.exe -m topstack.scripts.check_legacy ../altdaten/turniere.csv ../altdaten/matches.csv`
   Das ist dieselbe Prüfung wie die Vorschau in der App. Fehler beheben, bis sie durchläuft. Die Liste „Ähnliche Namen“ mit Peter durchgehen, wenn dort noch Paare stehen, die nicht in `zuordnung.csv` geklärt sind. Stichprobe: drei Turniere mit der Quelle vergleichen.
6. **Vorlage füllen.** Im Repo:
   `uv run --no-project --with openpyxl python scripts/altdaten.py vorlage --turniere altdaten/turniere.csv --matches altdaten/matches.csv --zuordnung altdaten/zuordnung.csv --sets altdaten/sets.csv --offen altdaten/offen.csv altdaten/altdaten.xlsx`
   Schick Peter die Datei `altdaten/altdaten.xlsx` zum Durchsehen. Ändert er dort etwas, mit `python scripts/altdaten.py csv altdaten/altdaten.xlsx altdaten/` neu ausgeben und Schritt 5 wiederholen.
7. **Zusammenfassen** für Peter: Zeitraum, Anzahl Turniere, Spieler und Matches, was weggelassen wurde und warum, welche Ehemaligen neu entstehen. Dann der Weg in die App, Schritt für Schritt und mit Ort (PC/Heimserver):
   - Beta: Gruppe → Verwalten → Altdaten → `turniere.csv` und `matches.csv` wählen → Vorschau mit der Zusammenfassung vergleichen → Übernehmen → ewige Tabelle prüfen → Lauf zurücknehmen (Probe).
   - Produktion: dasselbe ohne Zurücknehmen; danach Ehemalige mit Konten zusammenführen (`infra/ops/admin.sh merge-player "<alt>" "<neu>"` auf dem Heimserver in `~/topstack`, erst ohne, dann mit `--apply`).
   - Plan `docs/phase5/README.md` (AP-4, „Altdaten (Peter)“) abhaken, sobald Peter es bestätigt.
