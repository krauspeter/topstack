# Phase 6 – Terminumfrage & Ausgaben (v1.2)

Stand: 30.11.2026 · Status: **Terminumfrage fertig (v1.2.0), Ausgaben offen (v1.2.1)** · Entscheidungen T1 bis T29 (Abschnitt 6)

Phase 6 bringt die Planung eines Spieleabends in die App: Termine vorschlagen, abstimmen, festlegen, in den Kalender übernehmen, rechtzeitig erinnern und daraus direkt ein Turnier vorbereiten. Danach teilen die Spieler die Ausgaben des Abends: Booster, Essen, Trinken. Nebenbei bekommt die App die untere Tab-Leiste aus ADR-0020.

**Gate G6:** Ein echter Spieleabend wurde per Terminumfrage geplant, und seine Ausgaben wurden in der App verteilt.

Weitere Unterlagen zu dieser Phase:

| Dokument | Inhalt |
| --- | --- |
| [Roadmap, Phase 6](../roadmap.md#phase-6--release-v12-terminumfrage--ausgaben) | Inhalt, UC-21, UC-27, F-27 |
| [ADR-0023](../adr/0023-spieleabend.md) | Spieleabend als eigene Einheit, Umfrage, Abo-Kalender, Ausgaben |
| [ADR-0020](../adr/0020-frontend-design.md) | Frontend-Design, darunter die untere Tab-Leiste |
| [ADR-0015](../adr/0015-spieler-ohne-konto.md) | Spieler ohne Konto und Gäste |

---

## 1. Ziele und Umfang

Die Phase endet mit zwei Releases (T10):

| Release | Inhalt | Gate |
| --- | --- | --- |
| **v1.2.0** | Untere Tab-Leiste, Terminumfrage mit Gästen per Link, Set-Frage, Festlegen, Abo-Kalender und .ics, Erinnerungen, Turnier aus dem Termin | – |
| **v1.2.1** | Ausgaben am Spieleabend, Verteilung, wenige Überweisungen, PayPal.me-Link, Abhaken | G6 |

### Im Umfang

- Terminumfrage (UC-21) wie in der Roadmap: höchstens 10 Vorschläge, eigene Termine ergänzen, Ja/Vielleicht/Nein für alle sichtbar, Frist optional, App schlägt den besten Termin vor, Warnung unter 4 Zusagen, Set als zweite Frage, Zu- und Absagen auch nach dem Festlegen, Turnier aus dem Termin.
- Ausgaben (F-27, UC-27): Posten mit Betrag, Booster gleich auf alle, übrige auf ausgewählte, wer schuldet wem, Bezahltes abhaken.
- Untere Tab-Leiste (ADR-0020, F19): Start, Termine, Turnier, Rangliste, Profil.

### Nicht im Umfang

- Wiederkehrende Spieleabende (Roadmap: später).
- Bezahlen in der App; nur ein PayPal.me-Link (T8).
- Set-Liste aus Scryfall (v2.1), Sets bleiben freier Text.

---

## 2. Was schon da ist

| Bereich | Stand |
| --- | --- |
| Datenmodell | `poll`, `poll_option`, `poll_vote` seit v1.0 im Schema, nie benutzt; Stimmen nur mit Konto, keine Gäste, kein Ort, keine Frist, keine Set-Frage |
| Hintergrundaufgaben | Schleifen im API-Prozess (`groups.purge_loop`, Feedback-Wiederholung); dasselbe Muster für Erinnerungen |
| Push | Ereignisse je Nutzer abschaltbar, Ruhe im Match (AP-13 Phase 5) hält Nachrichten im Match zurück |
| Turniere | Start mit Set und Teilnehmern; Gäste per Link; Spieler ohne Konto |
| Navigation | Startseite mit Knöpfen, keine Tab-Leiste |
| Migrationen | bis `0012_award_vote` |

---

## 3. Arbeitspakete

Jedes Arbeitspaket ist ein eigener Branch und mindestens ein Pull Request mit Auto-Merge (CLAUDE.md). Die Schätzungen sind Arbeitsstunden. Bildschirme bekommen vorher einen Entwurf als Artifact (ADR-0020).

```mermaid
flowchart LR
    AP0[AP-0<br/>Plan] --> AP1[AP-1<br/>Tab-Leiste]
    AP0 --> AP2[AP-2<br/>Umfrage: Server]
    AP1 & AP2 --> AP3[AP-3<br/>Umfrage: App]
    AP3 --> AP4[AP-4<br/>Gäste per Link]
    AP3 --> AP5[AP-5<br/>Kalender & Erinnerung]
    AP3 --> AP6[AP-6<br/>Turnier aus Termin]
    AP4 & AP5 & AP6 --> AP7[AP-7<br/>Release v1.2.0]
    AP7 --> AP8[AP-8<br/>Ausgaben: Server]
    AP8 --> AP9[AP-9<br/>Ausgaben: App]
    AP9 --> AP10[AP-10<br/>Release v1.2.1 · G6]
```

AP-1 und AP-2 laufen unabhängig. Die Ausgaben hängen am Spieleabend, den AP-2 einführt (ADR-0023).

### AP-0 · Plan (ca. 2 h) · Branch `docs/phase6-plan`

- [x] Fragen geklärt (29.11.2026), Entscheidungen T1 bis T10
- [x] Plan und ADR-0023
- [ ] Backlog-Issues für Phase 6 (nach Anpassung von `scripts/backlog.tsv`)

### AP-1 · Untere Tab-Leiste (ca. 5 h) · Branch `feat/p6-tabbar`

- [x] Entwurf als Artifact, Peter wählt: A „Fünf gleiche Reiter“ (29.11.2026)
- [x] Reiter Start, Termine, Turnier, Rangliste, Profil (#229); offen: Punkt an „Termine“ bei offener Umfrage ohne eigene Stimme (mit AP-3)
- [x] Im Life-Tracker, Tisch-Modus und Zuschauer-Link keine Leiste, ohne Anmeldung auch nicht; Sicherheitsabstand unten (iPhone) (#229)
- [x] Startseite entschlackt: Knöpfe „Rangliste“ und „Turnier“ fallen weg (#229); die „Zurück“-Knöpfe der Seiten bleiben vorerst
- [x] E2E: Navigation per Leiste, Leiste fehlt beim Freien Match und ohne Anmeldung (TC-184) (#229)

**Fertig, wenn:** Alle Hauptbereiche sind mit einem Tipp erreichbar, und der Tracker bleibt ohne Leiste.

### AP-2 · Terminumfrage: Server (ca. 8 h) · Branch `feat/p6-poll-server`

- [x] Migration: `game_night` (Spieleabend: Gruppe, Termin, Ort, Set, Status), `poll` um Frist, Notiz, Set-Frage, Ersteller-Spieler erweitert; `poll_option` mit Ende, Ort, vorgeschlagen von; `poll_vote` auch für Gäste (Name statt Konto); Set-Vorschläge und -Stimmen
- [x] Fachlogik ohne Framework (`domain/poll.py`): bester Termin (Ja zählt 1, Vielleicht 0,5, bei Gleichstand früher), Warnung unter 4 Zusagen, höchstens 10 Vorschläge
- [x] API: anlegen (jedes Mitglied), Vorschlag ergänzen, abstimmen, Frist, festlegen (Ersteller oder Admin), verschieben, absagen, Zu-/Absage nach dem Festlegen
- [x] Push: neue Umfrage, festgelegt, verschoben, abgesagt; neue Ereignisse in den Einstellungen abschaltbar
- [x] Tests: Rechte je Rolle, bester Termin, Grenzen, Absage nach dem Festlegen

Umgesetzt in #230 (29.11.2026). Zu- und Absagen nach dem Festlegen sind die Stimmen auf dem gewählten Termin; „verschoben“ und „abgesagt“ teilen sich das Push-Ereignis `night_changed`.

**Fertig, wenn:** Eine Umfrage läuft per API vom Anlegen bis zum festgelegten Spieleabend.

### AP-3 · Terminumfrage: App (ca. 8 h) · Branch `feat/p6-poll-app`

- [x] Entwurf als Artifact, Peter wählt
- [x] Reiter „Termine“: offene Umfragen, nächster Spieleabend, vergangene
- [x] Umfrage anlegen (Termine mit Datum, Wochentag, Startzeit, Ende optional, Ort, Frist, Set-Frage)
- [x] Abstimmen als Raster wie bekannte Terminplaner; wer wie gestimmt hat; Vorschlag ergänzen
- [x] Festlegen mit Vorschlag der App und Warnung unter 4 Zusagen; danach Zu- und Absage
- [x] Unit-Tests der Logik, E2E vom Anlegen bis zum Festlegen

Umgesetzt in #231. Entwurf A „Raster“ gewählt am 29.11.2026 (Übersicht, Anlegen und Festlegen wie im Entwurf). Dazu der Punkt am Reiter „Termine“, solange eine offene Umfrage auf die eigene Stimme wartet.

### AP-4 · Gäste per Link und WhatsApp (ca. 6 h) · Branch `feat/p6-poll-guests`

- [x] Link zur Umfrage (wie Gäste-Link im Turnier), Gäste stimmen mit Namen ab, ohne Konto
- [x] Kommt ein Gast zum Turnier, wird er dort als Gast übernommen (T4) → mit AP-6 („Turnier aus Termin“)
- [x] „In WhatsApp teilen“ an der Umfrage: öffnet WhatsApp (bzw. das Teilen-Menü) mit fertigem Text und Link, z. B. „Nächster Draftabend: bitte bis Freitag abstimmen“ (T11)
- [x] Link-Vorschau: kurze Adresse der Umfrage liefert für Vorschau-Abrufe eine kleine Seite mit Open-Graph-Angaben (Titel, Termine, Frist, Bild) und leitet Menschen in die App weiter; kein Name eines Abstimmenden in der Vorschau (T11)
- [x] „Erinnerung in WhatsApp teilen“: fertiger Text mit den Terminen und wer noch fehlt (nur Vornamen bzw. Anzeigenamen), für Gäste ohne Push (T12)
- [x] Nach dem Festlegen „Termin in WhatsApp teilen“ (mit Link zur Umfrage; der Link zur .ics kommt mit AP-5)
- [x] Tests: Gast stimmt ab, Name doppelt, Link abgelaufen; Vorschau-Seite mit Open-Graph-Angaben; Teilen-Text

Umgesetzt in #232 (29.11.2026), Entscheidungen T13 bis T16. Migration 0014 (`poll.share_code`, `poll_voter.guest_token_hash`); Caddy leitet `/u/*` an die API, die eine kleine Seite mit Open-Graph-Angaben liefert und Menschen nach `/umfrage/<code>` in die App schickt. Auf Beta können Gäste wegen Cloudflare Access vor `/api` nicht abstimmen; in der Produktion schon.

### AP-5 · Kalender und Erinnerung (ca. 5 h) · Branch `feat/p6-calendar`

- [x] .ics je Spieleabend (mit Ort, Set, Link zur App)
- [x] Persönlicher Abo-Kalender (geheimer Link je Konto, `webcal://`), zeigt alle festgelegten Abende der eigenen Gruppen; Link im Profil neu erzeugen
- [x] Erinnerung per Push am Vortag um 18 Uhr an alle mit Ja oder Vielleicht (T3), über eine Hintergrundschleife wie `purge_loop`, gegen doppeltes Senden gesichert
- [x] Abstimm-Erinnerung (T12): alle 24 Stunden nach dem Anlegen ein Push an Mitglieder der Gruppe, die noch nicht abgestimmt haben, bis sie abstimmen oder die Umfrage festgelegt, abgesagt oder abgelaufen ist; nicht zwischen 22 und 8 Uhr (dann um 8 Uhr); einzeln abschaltbar wie die anderen Ereignisse
- [x] Tests: .ics gültig (RFC 5545), Abo enthält Änderungen, Erinnerung genau einmal, Ruhe im Match bleibt

Umgesetzt in #233 (29.11.2026). Migration 0015 (`app_user.calendar_token_hash`, `calendar_created_at`, `game_night.sequence`). Den Abo-Link gibt es nur direkt nach dem Erzeugen, weil der Server nur den Hash speichert; „Neuen Abo-Link erzeugen“ macht den alten ungültig. Die Erinnerungsschleife läuft alle 5 Minuten in der API (`services/reminders.py`); neue Push-Ereignisse `night_reminder` und `vote_reminder`, einzeln abschaltbar. Der WhatsApp-Text zum Termin enthält jetzt den .ics-Link. Auf Beta sind Abo und .ics für Kalender-Apps wegen Cloudflare Access vor `/api` nicht erreichbar.

### AP-6 · Turnier aus dem Termin (ca. 3 h) · Branch `feat/p6-night-tournament`

- [x] Am Spieleabend „Turnier vorbereiten“: Set und Teilnehmer (Zusagen, Gäste) übernommen
- [x] Turnier und Spieleabend sind verknüpft; ein Turnier ohne Umfrage legt seinen Spieleabend selbst an (T5)
- [x] Tests: Teilnehmer übernommen, Gäste als Gäste

Umgesetzt in #234 (30.11.2026), Migration 0016 (`tournament.game_night_id`). Vorgaben von Claude, änderbar (T17 bis T19). Dabei behoben: Ein Abend ohne Endzeit galt ab seiner Startminute als vorbei; jetzt gelten vier Stunden, wie im Kalender.

### AP-7 · Release v1.2.0 (ca. 1 h)

- [x] `v1.2.0-rc.1` auf Beta (Release-PR #236, 30.11.2026)
- [x] „Was ist neu“, Release `v1.2.0` (Release-PR #238, für den 30.11.2026 um 19 Uhr geplant)
- [ ] Eine echte Umfrage für den nächsten Draftabend, mit Gästen, WhatsApp-Vorschau, Abo-Kalender und Erinnerungen: in der Produktion mit den Mitspielern statt auf Beta (Entscheidung T21)

### AP-8 · Ausgaben: Server (ca. 6 h) · Branch `feat/p6-expenses-server`

- [x] Migration: `expense` (Spieleabend, bezahlt von, Art Booster/Essen/Trinken/Sonstiges, Betrag in Cent, Notiz), `expense_share` (wer mitzahlt), `settlement` (Überweisung abgehakt)
- [x] Fachlogik (`domain/expenses.py`): Booster gleich auf alle Teilnehmer des Abends, übrige auf ausgewählte; Cent-genau, Rest geht reihum; Salden je Abend und Vorschlag mit möglichst wenigen Überweisungen (T7)
- [x] PayPal.me-Name im Profil (optional, T8)
- [x] API: Posten anlegen, ändern, löschen (Ersteller oder Admin), Übersicht, Überweisung abhaken (Empfänger oder Zahler)
- [x] Tests: Rundung, wenige Überweisungen, Rechte

Umgesetzt in #239 (30.11.2026), Migration 0017, Entscheidungen T22 bis T25. `expense_person` steht für eine Person am Abend, weil Turnier-Gäste mit dem Turnier verschwinden, ihre Ausgaben aber bleiben sollen. Ein selbst angelegter Abend mit Ausgaben bleibt, auch wenn sein Turnier gelöscht wird.

### AP-9 · Ausgaben: App (ca. 6 h) · Branch `feat/p6-expenses-app`

- [x] Entwurf als Artifact, Peter wählt
- [x] Am Spieleabend: Posten eintragen, wer schuldet wem, abhaken; offene Beträge je Person in der Übersicht
- [x] PayPal.me-Link mit Betrag, wenn der Empfänger einen Namen hinterlegt hat
- [x] E2E: Posten eintragen, Verteilung, Abhaken

Umgesetzt in #240. Entwurf A „Eigene Seite“ gewählt am 30.11.2026: Karte am Spieleabend, eigene Seite unter `/termine/abend/<id>/ausgaben`. Den PayPal.me-Link bekommt nur, wer selbst zahlen muss. Die Vorschau beim Eintragen kann um einen Cent je Person abweichen, weil der Rest reihum geht; verbindlich rechnet der Server.

### AP-10 · Release v1.2.1 und Gate G6 (ca. 1 h)

- [x] Tour durch die App vor dem Release (T26, #243)
- [x] „Was ist neu“, Release `v1.2.1` (Release-PR #244, 03.12.2026)
- [ ] Abnahme G6: echter Spieleabend per Umfrage geplant, Ausgaben verteilt
- [ ] Roadmap und Plan auf „abgeschlossen“

---

## 4. Testfälle

| ID | Fall | Erwartung | AP | Prio |
| --- | --- | --- | --- | --- |
| TC-184 | Tab-Leiste | Alle fünf Bereiche erreichbar; im Life-Tracker keine Leiste | AP-1 | hoch |
| TC-185 | Umfrage anlegen | Mitglied legt Umfrage mit 3 Terminen an, Zuschauer der Gruppe nicht; höchstens 10 Termine | AP-2 | hoch |
| TC-186 | Abstimmen | Ja/Vielleicht/Nein je Termin, alle sehen, wer wie gestimmt hat; Stimme ändern | AP-2, AP-3 | hoch |
| TC-187 | Bester Termin | App schlägt den Termin mit den meisten Ja (Vielleicht halb) vor; Warnung unter 4 Zusagen | AP-2 | hoch |
| TC-188 | Festlegen und Absagen | Ersteller legt fest, Push an alle; spätere Absage geht als Push an den Ersteller | AP-2 | hoch |
| TC-189 | Set-Frage | Set-Vorschläge ergänzen und abstimmen, Ergebnis am Spieleabend | AP-2, AP-3 | mittel |
| TC-190 | Gast stimmt ab | Gast öffnet den Link, stimmt mit Namen ab; abgelaufener Link zeigt Hinweis | AP-4 | hoch |
| TC-191 | .ics und Abo | .ics importierbar; Abo-Kalender zeigt Verschiebung nach dem nächsten Abruf | AP-5 | hoch |
| TC-192 | Erinnerung | Am Vortag 18 Uhr genau ein Push an Ja/Vielleicht; nicht bei Absage | AP-5 | hoch |
| TC-198 | Abstimm-Erinnerung | Wer nicht abgestimmt hat, bekommt alle 24 h einen Push, nachts verschoben; nach der Stimme oder dem Festlegen keiner mehr | AP-5 | hoch |
| TC-199 | WhatsApp und Vorschau | Teilen-Text mit Link; der Link liefert für Vorschau-Abrufe Titel, Termine und Bild, Menschen landen in der Umfrage | AP-4 | hoch |
| TC-200 | Mehrere Gruppen | Abende und Umfragen aller eigenen Gruppen nach Datum, Filter, Gruppenwahl beim Anlegen; Gruppenname nur ab zwei Gruppen, auch im Push | AP-7 | hoch |
| TC-201 | Tour durch die App | Neues Gerät: Tour startet einmal; Update: Angebot statt „Was ist neu“; Lichtkegel auf dem erklärten Knopf, App gesperrt; Neustart im Profil; ohne Konto drei Schritte | AP-10 | mittel |
| TC-202 | Gast-Stimme doppelt | Ähnlicher Gastname fragt „Bist du …?“; nach dem Anmelden auf demselben Gerät wandert die Gast-Stimme ins Konto; Ersteller und Admins löschen eine Gast-Stimme | T28 | hoch |
| TC-203 | Startseite Entwurf 3 | Gruß, Saison-Karte (Platz, Punkte, Elo, Verlauf; führt zur Rangliste), ohne geplanten Abend der letzte Sieger und „Umfrage“, Kacheln „Draftplätze auslosen“ und „Draft-Turnier starten“, Gold nur auf „Freies Match“; Zuschauer ohne Umfrage und Turnier-Start | T29 | mittel |
| TC-193 | Turnier aus Termin | Set und Zusagen (auch Gäste) stehen im neuen Turnier | AP-6 | hoch |
| TC-194 | Ausgaben verteilen | Booster gleich auf alle, Pizza auf drei; Summen Cent-genau | AP-8 | hoch |
| TC-195 | Wenige Überweisungen | Vier Personen, drei Zahler: höchstens drei Überweisungen, Salden aufgehen | AP-8 | hoch |
| TC-196 | Abhaken und PayPal.me | Empfänger hakt ab; PayPal.me-Link mit Betrag, wenn hinterlegt | AP-9 | mittel |
| TC-197 | Gate G6 | Echter Spieleabend geplant und abgerechnet | AP-10 | hoch |

---

## 5. Zeitplan

Ohne festes Datum, im Tempo von Phase 5. Reihenfolge wie im Diagramm; v1.2.0 möglichst vor dem Draftabend am 27.12.2026, damit der nächste Abend schon per Umfrage geplant wird.

---

## 6. Entscheidungen

Befragung vom 29.11.2026 (T11 und T12 nachgetragen am selben Tag):

| Nr. | Frage | Entscheidung |
| --- | --- | --- |
| T1 | Wo leben Umfragen in der App? | Neue untere Tab-Leiste (ADR-0020) mit eigenem Reiter „Termine“ |
| T2 | Kalender | Persönlicher Abo-Kalender (`webcal`, geheimer Link je Konto) und .ics je Termin |
| T3 | Erinnerungen | Push am Vortag um 18 Uhr an alle mit Ja oder Vielleicht |
| T11 | WhatsApp | Keine echte Kopplung (geht nur über die kostenpflichtige Business-API und nicht in private Gruppen); stattdessen „In WhatsApp teilen“ mit fertigem Text und Link-Vorschau (Peter, 29.11.2026) |
| T12 | Abstimm-Erinnerung | Alle 24 h ein Push an Mitglieder, die noch nicht abgestimmt haben, bis zur Stimme oder zum Ende der Umfrage; nachts verschoben; dazu ein Knopf, der die Erinnerung als Text in WhatsApp teilt (Peter, 29.11.2026) |
| T4 | Gäste | Stimmen per Link mit Namen ab; im Turnier als Gast übernommen |
| T5 | Woran hängen Ausgaben? | Am Spieleabend; er entsteht aus dem festgelegten Termin oder mit dem Turnier |
| T6 | Abrechnung | Je Abend saldiert, Vorschlag mit möglichst wenigen Überweisungen, Bezahltes abhaken |
| T7 | Rundung | Beträge in Cent, Rest reihum (Vorgabe von Claude) |
| T8 | Bezahlen | PayPal.me-Name im Profil, die App zeigt einen Link mit Betrag |
| T9 | Mehrere Umfragen, Sets | Mehrere offene Umfragen je Gruppe erlaubt; Set-Vorschläge als freier Text (Vorgabe von Claude, änderbar) |
| T10 | Releases | Zwei: v1.2.0 Terminumfrage, v1.2.1 Ausgaben, je mit Release-Kandidat auf Beta |
| T13 | Link zur Umfrage (AP-4) | Ein kurzer Link für alle (`/u/<code>`): Mitglieder landen angemeldet in ihrer Umfrage, alle anderen stimmen als Gast mit Namen ab (Peter, 29.11.2026) |
| T14 | Gäste sehen (AP-4) | Der Link gilt, solange es die Umfrage gibt; nach dem Festlegen zeigt er den Termin. Gäste sehen das Raster mit Namen und ändern ihre Stimme auf demselben Gerät (Peter, 29.11.2026) |
| T15 | Link-Vorschau (AP-4) | Festes Bild „Terminumfrage“; Titel, Termine und Frist stehen im Vorschautext (Peter, 29.11.2026) |
| T16 | Teilen-Knopf (AP-4) | „In WhatsApp teilen“ öffnet WhatsApp direkt (wa.me), daneben „Andere App …“ und „Text kopieren“ (Peter, 29.11.2026) |
| T17 | Zusagen im Turnier (AP-6) | Ja ist dabei (auch Gäste), Mitglieder mit Vielleicht werden eingeladen, Gäste mit Vielleicht kommen nicht mit; wer vorbereitet, spielt mit (Vorgabe von Claude, 30.11.2026) |
| T18 | Ab wann vorbereiten (AP-6) | Vom Vortag bis zum Ende des Abends, weil eine Gruppe nur ein offenes Turnier haben kann (Vorgabe von Claude, 30.11.2026) |
| T19 | Turnier ohne Umfrage (AP-6) | Hängt sich an den Spieleabend von heute, sonst entsteht einer; ein selbst angelegter Abend verschwindet mit dem gelöschten Turnier (Vorgabe von Claude, 30.11.2026) |
| T20 | Mehrere Gruppen | „Termine“ zeigt alle eigenen Gruppen gemeinsam nach Datum, ab zwei Gruppen mit Gruppenname und Filter (Entwurf A); Gruppenwahl beim Anlegen, Gruppenname in Detailansicht, Push und Teilen-Text, Punkt am Reiter über alle Gruppen (Peter, 30.11.2026, #237) |
| T21 | Test vor v1.2.0 | Kein Durchlauf auf Beta; Peter testet mit den Mitspielern in der Produktion, Release am 30.11.2026 um 19 Uhr (Peter, 30.11.2026) |
| T22 | Aufteilung (AP-8) | Wie bei Splitwise: Jeder trägt Posten selbst ein und stellt ein, wie viel wer zahlt: gleich, feste Beträge, Anteile oder Prozent, bei allen Arten (Peter, 30.11.2026). Vorausgewählt sind die Teilnehmer des Turniers, sonst die Zusagen |
| T23 | Wer trägt ein (AP-8) | Jedes Mitglied; der Zahler ist wählbar, auch ein Gast. Ändern und löschen: wer eingetragen oder bezahlt hat, und Admins; Zuschauer sehen keine Ausgaben (Peter, 30.11.2026) |
| T24 | Abhaken (AP-8) | Zahler oder Empfänger, mit Rückgängig; ist jemand ohne Konto beteiligt, auch der Ersteller des Abends und Admins (Peter, 30.11.2026). Abgehaktes zählt als Zahlung, spätere Änderungen rechnen nur den Rest neu |
| T25 | Push zu Ausgaben (AP-8) | Einmal am Tag nach dem Abend ab 12 Uhr an alle mit offenem Betrag, und ein Hinweis beim Abhaken (Peter, 30.11.2026); wird später eingetragen, wartet die Erinnerung eine Stunde Ruhe ab |
| T26 | Tour durch die App (v1.2.1) | Hinweise in der App mit Lichtkegel (Entwurf A), sieben Schritte auf der Startseite, ohne Konto drei; startet einmal nach der ersten Anmeldung auf einem Gerät, wird beim Update auf v1.2.1 einmal statt „Was ist neu“ angeboten und lässt sich im Profil erneut starten (Peter, 03.12.2026, #243) |
| T27 | Versionsplan nach Phase 6 | Das Design „Spielbrett“ (ADR-0024, #245 bis #249) erscheint als v1.3.0; Sealed rückt auf v1.4, Constructed auf v1.5 (Peter, 04.12.2026) |
| T28 | Doppelte Gast-Stimmen | Ein Mitglied hatte vergessen, sich anzumelden, und stand als Gast und als Mitglied in der Umfrage. Deshalb (Peter, 04.12.2026, #252): Ersteller und Admins löschen Gast-Stimmen im Raster; wer sich auf demselben Gerät anmeldet, dessen Gast-Stimme wandert ins Konto (eigene Stimmen gehen vor); die Gast-Seite zeigt „Bist du in der Gruppe?“ oben und fragt bei einem ähnlichen Namen „Bist du …?“ nach |
| T29 | Startseite neu (Entwurf 3 „Mischung“) | Peter wählt am 05.12.2026 Entwurf 3 aus dem Artifact „TopStack Design“ (#255): Gruß mit Namen, Saison-Karte aus der Rangliste der laufenden Saison (ohne Saison gesamt), darunter der nächste Spieleabend oder ein leerer Rahmen mit dem letzten Sieger und „Umfrage“, unten am Daumen „Draftplätze auslosen“, „Draft-Turnier starten“ (nur ohne anstehendes Turnier und nicht für Zuschauer) und „Freies Match“. „Angemeldet als … · Profil“ entfällt, das Profil steht in der Tab-Leiste |

---

## 7. Definition of Done (für jedes Arbeitspaket)

- [ ] Akzeptanzkriterien erfüllt, Testfälle aus Abschnitt 4 bestanden
- [ ] Server-Änderungen mit Tests gegen echtes PostgreSQL, Rechte mit API-Tests je Rolle
- [ ] Neue Bildschirme mit Entwurf, Unit- und E2E-Test, Screenshot im PR
- [ ] Datenbankänderungen per Migration, `docs/schema.sql` und `docs/datenmodell.md` angepasst
- [ ] CI grün (`alles-gruen`), Auto-Merge an
- [ ] Eintrag im Changelog
- [ ] Auf Beta ausprobiert

## 8. Risiken

| Risiko | Folge | Gegenmaßnahme |
| --- | --- | --- |
| Abo-Kalender holt selten neu (Google bis 24 h) | Verschiebung kommt spät an | Zusätzlich Push und neue .ics bei Verschiebung |
| Push am Vortag kommt doppelt (Neustart des API-Prozesses) | Ärger | Gesendet-Zeitstempel je Spieleabend, Test |
| Gäste-Link wird weitergegeben | Fremde stimmen ab | Link mit Ablauf, Ersteller kann Stimmen entfernen |
| Tägliche Erinnerung nervt | Push wird abgeschaltet | Nur an Nichtabstimmer, nachts verschoben, einzeln abschaltbar, endet mit der Stimme |
| Rundung bei Ausgaben | Cent-Differenzen | Cent-Beträge, Rest reihum, Tests |
| Tab-Leiste verdeckt Inhalte auf kleinen Handys | Knöpfe unerreichbar | Sicherheitsabstand, E2E auf iPhone- und Android-Emulation |
