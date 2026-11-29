# ADR-0023: Spieleabend als eigene Einheit, Terminumfrage, Abo-Kalender und Ausgaben

- Status: angenommen (29.11.2026)
- Datum: 2026-11-29
- Ergänzt: [ADR-0010](0010-mehrgruppen-datenmodell.md), [ADR-0015](0015-spieler-ohne-konto.md), [ADR-0020](0020-frontend-design.md)

## Kontext
Phase 6 (v1.2) plant Spieleabende per Terminumfrage und teilt deren Ausgaben. Bisher gibt es nur Turniere. Die Tabellen `poll`, `poll_option` und `poll_vote` stehen seit v1.0 im Schema, kennen aber keine Gäste, keinen Ort, keine Frist und keine Set-Frage. Ein Abend kann ein Turnier haben, muss aber nicht (z. B. nur Commander-Runden später), und Ausgaben entstehen auch ohne Turnier.

## Entscheidung (Befragung vom 29.11.2026, T1 bis T10)
- **Spieleabend (`game_night`)** ist eine eigene Einheit je Gruppe mit Termin, Ort, Set und Status (geplant, abgesagt, vorbei). Er entsteht beim Festlegen einer Umfrage oder automatisch mit einem Turnier ohne Umfrage. Turnier und Ausgaben hängen am Spieleabend.
- **Umfrage** gehört zu einer Gruppe; jedes Mitglied darf eine anlegen, mehrere dürfen gleichzeitig offen sein. Stimmen gibt es mit Konto oder als Gast mit Namen über einen Link mit Ablauf (wie der Gäste-Link im Turnier). Der Vorschlag der App ist eine reine Funktion (`domain/poll.py`): Ja zählt 1, Vielleicht 0,5, bei Gleichstand der frühere Termin.
- **Kalender:** .ics je Spieleabend und ein persönlicher Abo-Kalender je Konto über einen geheimen, neu erzeugbaren Link (`webcal://…/api/v1/calendar/<token>.ics`), der nur lesbar ist und die festgelegten Abende der eigenen Gruppen enthält. Der Token wird wie Sitzungen nur gehasht gespeichert.
- **WhatsApp** wird nicht angebunden (keine API für private Gruppen); die App teilt Umfrage, Erinnerung und Termin als Text mit Link, und eine kurze Umfrage-Adresse liefert Open-Graph-Angaben für die Link-Vorschau, ohne Namen von Abstimmenden.
- **Erinnerungen** (am Vortag, dazu alle 24 Stunden an Mitglieder ohne Stimme, nachts verschoben) laufen als Hintergrundschleife im API-Prozess wie `groups.purge_loop`; ein Zeitstempel je Spieleabend verhindert doppeltes Senden. Ruhe im Match (AP-13, Phase 5) gilt auch hier.
- **Ausgaben** in Cent, je Abend saldiert; der Ausgleich mit möglichst wenigen Überweisungen ist eine reine Funktion (`domain/expenses.py`). Bezahlt wird außerhalb der App; ein optionaler PayPal.me-Name im Profil ergibt einen Link mit Betrag.
- **Navigation:** Die untere Tab-Leiste aus ADR-0020 kommt mit dieser Phase (Start, Termine, Turnier, Rangliste, Profil); Life-Tracker, Tisch-Modus und Zuschauer-Link bleiben ohne Leiste.

## Folgen
- Neue Migrationen für `game_night`, die Erweiterung der Umfrage-Tabellen, Ausgaben und Abo-Token.
- Turniere bekommen eine Verknüpfung zum Spieleabend; ältere Turniere bleiben ohne.
- Der Abo-Kalender ist eine öffentliche Adresse mit Geheimnis im Pfad; wer den Link hat, sieht Termine, Orte und Sets der Gruppen dieses Kontos. Deshalb neu erzeugbar und im Profil erklärt.

## Alternativen
- **Ausgaben am Turnier:** einfacher, aber Abende ohne Turnier hätten keine Ausgaben (T5 abgelehnt).
- **Nur .ics:** Verschiebungen kämen nicht von selbst in den Kalender (T2).
- **Laufendes Konto über Abende:** weniger Überweisungen auf Dauer, aber schwerer nachzuvollziehen (T6).
