# Phase 7 – Sealed (v1.4)

Stand: 09.12.2026 · Status: **v1.4.0 veröffentlicht, Test-Sealed und Gate G7 offen** · Entscheidungen S1 bis S11 (Abschnitt 6)

Phase 7 bringt eine zweite Turnierart: Sealed. Jeder Spieler öffnet seine eigenen Booster (Standard 6), baut daraus ein Deck und spielt dann jeder gegen jeden wie beim Draft. Es gibt keine Draftplätze und keine Passrichtung. Dafür gibt es einen Deckbau-Timer. Dazu kommt Cube als Variante des Drafts, und Rangliste und Statistik lassen sich nach Turnierart filtern.

**Gate G7:** Ein Sealed-Turnier wurde komplett gespielt.

Weitere Unterlagen zu dieser Phase:

| Dokument | Inhalt |
| --- | --- |
| [Roadmap, Phase 7](../roadmap.md#phase-7--release-v14-sealed) | Inhalt, Festlegungen vom 22.11.2026, F-20, F-26, UC-26 |
| [ADR-0025](../adr/0025-turnierart.md) | Turnierart, Deckbau als eigener Status, Cube als Draft-Variante |
| [ADR-0013](../adr/0013-turnier-zustaende.md) | Turnier-Zustände und Rechte |
| [ADR-0023](../adr/0023-spieleabend.md) | Spieleabend, an dem das Turnier hängt |
| [ADR-0024](../adr/0024-design-spielbrett.md) | Design „Spielbrett“ für die neuen Ansichten |

---

## 1. Ziele und Umfang

Die Phase endet mit einem Release. Vorher kommt ein Release-Kandidat auf Beta (CLAUDE.md: größere Releases).

| Release | Inhalt | Gate |
| --- | --- | --- |
| **v1.4.0-rc.1** | Alles aus AP-1 bis AP-6, auf Beta mit einem Test-Sealed | – |
| **v1.4.0** | wie rc.1 plus Korrekturen | G7 |

### Im Umfang

- Turnierart beim Start wählen: Draft, Cube oder Sealed (UC-26). Set ist Pflicht, bei Cube steht dort der Cube-Name.
- Sealed: Booster pro Spieler 4 bis 8 (Standard 6), keine Draftplätze, keine Tischgrafik, Deckbau-Timer (Standard 45 min) mit Push bei 0.
- Paarung jeder gegen jeden wie beim Draft; Farben vor Runde 1 mit Warnung wie beim Draft.
- Jedes Mitglied darf ein Sealed-Turnier starten.
- Rangliste und Statistik mit Filter „Alle · Draft · Sealed“; Farbstatistik getrennt mit Gesamtsicht; Elo je Turnierart in der Statistik.
- Spieleabend mit optionaler Turnierart, „Turnier vorbereiten“ übernimmt sie.
- Altdaten-Vorlage mit optionaler Spalte „Turnierart“.

### Nicht im Umfang

- Prerelease-Variante, Team-Varianten, weitere Limited-Formate (Festlegung vom 22.11.2026).
- Schweizer System (kommt mit v1.5).
- Deckgröße oder Pool erfassen; die App fragt beides nicht ab.
- Set-Liste aus Scryfall (v2.1); Sets und Cube-Namen bleiben freier Text.

---

## 2. Was schon da ist

| Bereich | Stand |
| --- | --- |
| Datenmodell | `tournament.format` (Enum `draft`, `commander`) seit v1.0, nirgends ausgewertet; `tournament.settings` (JSONB) für Tracker-Zustand; `game_night` ohne Turnierart |
| Zustände | `setup → seated → drafting → running → finished` in `domain/tournament.py`; Farben ab `drafting` |
| Turnier-Ansicht | Draftplätze mit Tischgrafik und Booster-Umschalter (`SeatingView`), Rundentimer, Siegerehrung, Teilen-Bild, Zuschauer mit Tisch-Modus |
| Startseite | Kacheln „Draftplätze auslosen“ und „Draft-Turnier starten“ (Entwurf 3, T29) |
| Auswertung | Rangliste mit Filter Saison und Zeitraum (`services/leaderboard.Filter`), Gruppen-Elo über alle Turniere (`services/elo.group_elo`), Farbstatistik |
| Hintergrund | Schleife für Erinnerungen (`services/reminders.reminder_loop`) |
| Migrationen | bis `0017_expenses` |

---

## 3. Arbeitspakete

Jedes Arbeitspaket ist ein eigener Branch und mindestens ein Pull Request mit Auto-Merge (CLAUDE.md). Die Schätzungen sind Arbeitsstunden. Für Bildschirme gibt es vorher einen Entwurf als Artifact (ADR-0020).

```mermaid
flowchart LR
    AP0[AP-0<br/>Plan] --> AP1[AP-1<br/>Datenmodell & Zustände]
    AP1 --> AP2[AP-2<br/>Sealed: Server]
    AP2 --> AP3[AP-3<br/>Sealed & Cube: App]
    AP1 --> AP4[AP-4<br/>Filter, Elo, Farben]
    AP1 --> AP5[AP-5<br/>Spieleabend & Altdaten]
    AP3 & AP4 & AP5 --> AP6[AP-6<br/>Release v1.4.0-rc.1]
    AP6 --> AP7[AP-7<br/>Release v1.4.0 · G7]
```

Nach AP-1 laufen AP-2, AP-4 und AP-5 unabhängig voneinander.

### AP-0 · Plan (ca. 2 h) · Branch `docs/phase7-plan`

- [x] Fragen geklärt (09.12.2026), Entscheidungen S1 bis S10
- [x] Plan und ADR-0025
- [x] Backlog-Issues für Phase 7: `scripts/backlog.tsv` an den Versionsplan angepasst (v1.3 Design, v1.4 Sealed, v1.5 Constructed), Issues P7 AP-0 bis AP-7 im Meilenstein v1.4 (#267)

### AP-1 · Datenmodell und Zustände (ca. 6 h) · Branch `feat/p7-format`

- [x] Migration `0018_format`: Enum `tournament_format` + `sealed`, `tournament_status` + `building`; Spalten `tournament.variant` (Text, leer oder `cube`) und `game_night.format` (optional)
- [x] `domain/tournament.py`: Status `BUILDING`, Aktion `START_BUILD` (nur Sealed, aus `setup`); `START_ROUND` und `REPORT_COLORS` auch aus `building`; `SEAT` und `START_DRAFT` bei Sealed verboten
- [x] Fachlogik ohne Framework: gültige Booster-Zahl (4 bis 8), Restzeit des Deckbaus
- [x] API: `format`, `variant`, `settings.boosters`, `settings.build_minutes` in den Schemas; alte Clients ohne Angabe bekommen Draft
- [x] `docs/schema.sql`, `docs/datenmodell.md`, `docs/schnittstellen.md`
- [x] Unit-Tests der Zustände je Turnierart, Migrationstest (#261)

**Fertig, wenn:** Ein Sealed-Turnier lässt sich per API anlegen. Alle alten Turniere sind Draft, und kein bestehender Test bricht.

### AP-2 · Sealed: Server (ca. 6 h) · Branch `feat/p7-sealed-server`

- [x] Sealed anlegen mit Set und Booster-Zahl; jedes Mitglied darf (S9)
- [x] „Deckbau starten“ (`START_BUILD`): setzt `build_started_at`, Live-Nachricht an `tournament:<id>`
- [x] Push bei Ablauf des Deckbau-Timers an alle Teilnehmer, einmalig (Zeitstempel in `settings`), in der Erinnerungsschleife; Ruhe im Match gilt
- [x] Runde 1 aus `building` mit Farbwarnung wie beim Draft; Paarung jeder gegen jeden unverändert
- [x] Cube: Draft mit `variant = cube`, Cube-Name im Feld Set
- [x] API-Tests je Rolle: Mitglied startet Sealed, Zuschauer nicht; Draftplätze bei Sealed 409

**Fertig, wenn:** Ein Sealed-Turnier läuft per API von der Anmeldung bis zum Ende, und der Push kommt einmal.

### AP-3 · Sealed und Cube: App (ca. 10 h) · Branch `feat/p7-sealed-app`

- [x] Entwurf als Artifact (1–2 Varianten): Turnierart-Auswahl beim Start, Deckbau-Ansicht mit Countdown; Peter wählt (09.12.2026: Variante A)
- [x] Turnier starten: Auswahl Draft · Cube · Sealed; bei Sealed Booster-Stufen 4 bis 8 (Standard 6); bei Cube „Cube-Name“ statt „Set“
- [x] Sealed-Ablauf: kein Auslosen, keine Tischgrafik, Knopf „Deckbau starten“ (Gold, nur Starter), großer Countdown für alle, danach „Runde 1 starten“
- [x] Texte nach Turnierart: Badge „Deckbau läuft“, Titel „DSK-Sealed“ und „Cube: Name“, Startseiten-Karte, Teilen-Bild, Zuschauer und Tisch-Modus
- [x] Startseite: Kachel „Draft-Turnier starten“ wird zu „Turnier starten“; „Draftplätze auslosen“ bleibt
- [x] Unit-Tests für Texte und Countdown, E2E Sealed von Anmeldung bis Siegerehrung, Screenshots im PR (#265)

**Fertig, wenn:** Ein Sealed lässt sich in der App komplett spielen, ohne dass irgendwo „Draft“ falsch steht.

### AP-4 · Filter, Elo und Farben (ca. 8 h) · Branch `feat/p7-stats-format`

- [x] Server: Filter `format` (alle, draft, sealed) für Rangliste, Statistik, Duelle; Cube zählt als Draft
- [x] Elo je Turnierart in der Statistik eines Spielers (aus denselben Matches gerechnet), Gesamt-Elo bleibt vorne
- [x] Farbstatistik je Turnierart mit Gesamtsicht
- [x] App: Chips „Alle · Draft · Sealed“ neben der Saison, Standard „Alle“; nur sichtbar, wenn die Gruppe mindestens ein Sealed hat
- [x] API-Tests für Filter und Elo je Art, E2E für den Filter (#263)

**Fertig, wenn:** Rangliste und Statistik zeigen mit Filter nur die gewählte Art, ohne Filter alles wie bisher.

### AP-5 · Spieleabend und Altdaten (ca. 4 h) · Branch `feat/p7-night-format`

- [x] Spieleabend: optionale Turnierart beim Festlegen und im Abend, „Turnier vorbereiten“ übernimmt sie
- [x] Termine zeigen „Sealed-Abend“ statt nur des Sets
- [x] Altdaten-Vorlage (`docs/vorlagen/`) mit Spalte „Turnierart“ (leer = Draft), Import liest sie
- [x] Tests: Server, E2E für „Turnier vorbereiten“ mit Sealed (#264)

**Fertig, wenn:** Ein als Sealed geplanter Abend führt mit einem Tipp zu einem Sealed-Turnier.

### AP-6 · Release v1.4.0-rc.1 (ca. 1 h)

- [x] `bash scripts/release.sh 1.4.0-rc.1`, „Was ist neu“ für 1.4.0 (#266)
- [ ] Test-Sealed auf Beta mit der Testgruppe (verschoben am 09.12.2026, #274 im Meilenstein Backlog; S11)

### AP-7 · Release v1.4.0 und Gate G7 (ca. 2 h)

- [ ] Korrekturen aus dem Test auf Beta (nach dem Test-Sealed, als 1.4.x)
- [x] `bash scripts/release.sh 1.4.0`, veröffentlicht am 09.12.2026 um 19 Uhr ohne Test auf Beta (S11, #276)
- [ ] Gate G7: ein echtes Sealed-Turnier komplett gespielt; Roadmap und Plan auf „abgeschlossen“

**Summe:** ca. 39 h.

---

## 4. Testfälle

| ID | Fall | Erwartung | AP | Prio |
| --- | --- | --- | --- | --- |
| TC-204 | Alte Turniere | Nach der Migration sind alle bestehenden und importierten Turniere Draft, Rangliste unverändert | AP-1 | hoch |
| TC-205 | Zustände Sealed | `setup → building → running`; Auslosen und Draft starten bei Sealed abgelehnt (409) | AP-1 | hoch |
| TC-206 | Sealed starten | Mitglied startet Sealed mit Set und 6 Boostern; Booster außerhalb 4 bis 8 abgelehnt; Zuschauer darf nicht | AP-2 | hoch |
| TC-207 | Deckbau-Timer | Starter startet den Deckbau, alle sehen denselben Countdown; bei 0 genau ein Push an die Teilnehmer | AP-2 | hoch |
| TC-208 | Farben vor Runde 1 | Fehlen Farben beim Start von Runde 1, warnt die App wie beim Draft; Nachtragen geht später | AP-2 | mittel |
| TC-209 | Cube | Draft mit Cube-Name statt Set; Ablauf wie Draft; Titel „Cube: Name“; zählt in der Rangliste als Draft | AP-2 | mittel |
| TC-210 | Sealed in der App | Anmeldung bis Siegerehrung ohne Draftplätze und Tischgrafik; nirgends falsches „Draft“ | AP-3 | hoch |
| TC-211 | Filter Rangliste | „Sealed“ zeigt nur Sealed-Turniere, „Alle“ alles wie bisher; ohne Sealed in der Gruppe keine Chips | AP-4 | hoch |
| TC-212 | Elo je Art | Statistik zeigt Gesamt-Elo, Elo Draft und Elo Sealed; Gesamt bleibt gleich wie vorher | AP-4 | mittel |
| TC-213 | Sealed-Abend | Spieleabend mit Turnierart Sealed; „Turnier vorbereiten“ legt ein Sealed an | AP-5 | mittel |
| TC-214 | Altdaten mit Turnierart | Vorlage mit Spalte „Turnierart“; leer wird Draft, „Sealed“ wird Sealed | AP-5 | niedrig |

## 5. Zeitplan

Vorgezogen: Laut Roadmap war Mitte Mai bis Mitte Juni 2027 vorgesehen, gebaut wird jetzt direkt nach dem Plan (S10). Reihenfolge wie im Diagramm, im Tempo von Phase 6. Gate G7 am ersten Sealed-Abend der Gruppe.

---

## 6. Entscheidungen

Aus der Befragung vom 22.11.2026 (Roadmap) gelten weiter: 6 Booster als Standard, keine Prerelease-Variante, Set ist Pflicht, Deckbau-Timer standardmäßig 45 min, Deckgröße wird nicht abgefragt, jeder gegen jeden, Farbwarnung vor Runde 1, gemeinsame Limited-Rangliste mit gleichen Ranglistenpunkten, Farbstatistik getrennt mit Gesamtsicht, Cube als Draft-Variante.

Befragung vom 09.12.2026:

| Nr. | Frage | Entscheidung |
| --- | --- | --- |
| S1 | Ablauf beim Sealed | Neuer Status `building` (Deckbau) zwischen Anmeldung und Runde 1, nicht der Status `drafting` (ADR-0025) |
| S2 | Deckbau-Timer | Der Starter startet ihn, alle sehen den Countdown, bei 0 Push und Vibration; Runde 1 startet weiter von Hand |
| S3 | Cube | Kommt mit in Phase 7, als Variante des Drafts mit Cube-Name statt Set |
| S4 | Elo | Gesamt-Elo bleibt vorne (Rangliste, Startseite); die Statistik zeigt zusätzlich Elo Draft und Elo Sealed |
| S5 | Booster | 4 bis 8 pro Spieler, Standard 6 |
| S6 | Filter | Rangliste und Statistik mit „Alle · Draft · Sealed“, Standard „Alle“; Cube zählt als Draft |
| S7 | Spieleabend | Optional mit Turnierart; „Turnier vorbereiten“ übernimmt sie, ohne Angabe Draft |
| S8 | Datenmodell | `tournament.format` + `sealed`, `tournament.variant` für Cube, Einstellungen in `settings` (ADR-0025) |
| S9 | Wer darf Sealed starten | Jedes Mitglied, wie beim Draft (Festlegung vom 22.11.2026) |
| S10 | Zeitpunkt | Jetzt bauen statt im Mai 2027 |
| S11 | Release ohne Beta-Test | Am 09.12.2026: v1.4.0 erscheint am selben Tag um 19 Uhr. Test-Sealed auf Beta (#274) und die offenen Punkte aus Phase 5 wandern in den Meilenstein Backlog; Fehler aus dem ersten echten Sealed kommen als 1.4.x. Gate G7 bleibt offen bis dahin |

Festlegungen bei der Umsetzung von AP-2 (09.12.2026), Peter kann sie jederzeit ändern:

- Deckbau-Timer 5 bis 120 Minuten; Booster und Timer gibt es nur beim Sealed (sonst 422).
- „Deckbau starten“ darf nur der Starter, wie „Draftplätze auslosen“ und „Draft starten“; es braucht mindestens 2 Zusagen und schließt die Anmeldung.
- Der Push bei Ablauf ist ein eigenes Ereignis `build_over` („Deckbau-Zeit beim Sealed ist um“), im Profil abschaltbar. Wird Runde 1 vorher gestartet, kommt kein Push.

Festlegungen bei der Umsetzung von AP-3 (09.12.2026); Entwurf und Deckbau-Zeit hat Peter gewählt, den Rest kann er jederzeit ändern:

- Entwurf A: Turnierart als Segment-Leiste wie am Spieleabend, Countdown des Deckbaus im goldenen Ring.
- Die Deckbau-Zeit ist beim Start wählbar: 30, 45 oder 60 Minuten (Standard 45), auch bei „Turnier vorbereiten“.
- Titel: „DSK-Sealed“ und „Cube: Name“; der Draft bleibt beim Set-Namen. „Bester der letzten 3 Drafts“ heißt in der App jetzt „Bester der letzten 3 Turniere“, weil Sealed mitzählt; der Gäste-Link zeigt „Turnier DSK“ statt „Draft DSK“.

Festlegungen bei der Umsetzung von AP-5 (09.12.2026), Peter kann sie jederzeit ändern:

- Am Spieleabend gibt es nur Draft oder Sealed (`game_night.format`, Draft wird leer gespeichert). Cube wählt man erst beim „Turnier vorbereiten“; dort lässt sich die Art des Abends auch noch ändern, beim Sealed mit Booster-Zahl.
- Ändert man die Art des Abends, behält ein schon vorbereitetes Turnier seine Art.
- Ein Sealed ohne Spieleabend legt einen Sealed-Abend an. Kalender und Erinnerung nennen „Sealed DSK“ statt „Set DSK“.
- Altdaten: Spalte `turnierart` mit leer/Draft, Sealed, Cube; andere Werte sind ein Fehler mit Zeilennummer.

---

## 7. Definition of Done (für jedes Arbeitspaket)

- [ ] Akzeptanzkriterien erfüllt, Testfälle aus Abschnitt 4 bestanden
- [ ] Server-Änderungen mit Tests gegen echtes PostgreSQL, Rechte mit API-Tests je Rolle
- [ ] Neue Bildschirme mit Entwurf, Unit- und E2E-Test, Vorher/Nachher-Screenshots im PR
- [ ] Datenbankänderungen per Migration, `docs/schema.sql` und `docs/datenmodell.md` angepasst
- [ ] CI grün (`alles-gruen`), Auto-Merge an
- [ ] Eintrag im Changelog
- [ ] Auf Beta ausprobiert

## 8. Risiken

| Risiko | Folge | Gegenmaßnahme |
| --- | --- | --- |
| Enum-Werte in PostgreSQL lassen sich nicht in derselben Transaktion nutzen, in der sie angelegt werden | Migration bricht ab | `ALTER TYPE … ADD VALUE` in eigener Transaktion (autocommit-Block in Alembic), Migrationstest in der CI |
| Stellen, die „Draft“ fest annehmen, werden übersehen | Falsche Texte im Sealed | E2E-Test über den ganzen Sealed-Ablauf, Suche nach „Draft“ in `app/src` |
| Alte App-Versionen ohne Kenntnis von `building` | Turnier-Ansicht zeigt nichts Sinnvolles | Unbekannte Status als „läuft“ anzeigen; Update-Hinweis kommt ohnehin (ADR-0021) |
| Push bei Timer-Ende kommt doppelt oder gar nicht (Neustart des API-Prozesses) | Ärger oder verpasster Start | Zeitstempel in `settings`, Test; Countdown sichtbar auch ohne Push |
| Elo je Art bei wenigen Sealed-Matches wenig aussagekräftig | Verwirrung | Anzahl der Matches daneben zeigen, wie beim Gesamt-Elo |
