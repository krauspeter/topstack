# ADR-0025: Turnierart, Deckbau als eigener Status und Cube als Draft-Variante

- Status: angenommen (09.12.2026)
- Datum: 2026-12-09
- Ergänzt: [ADR-0013](0013-turnier-zustaende.md), [ADR-0023](0023-spieleabend.md)

## Kontext
Bis v1.3 kennt TopStack nur Draft-Turniere. Die Spalte `tournament.format` gibt es seit v1.0 (`draft`, `commander`), sie wird aber nirgends ausgewertet. Phase 7 (v1.4) bringt Sealed: Set ist Pflicht und Farben kommen nach dem Deckbau, aber es gibt keine Draftplätze, keine Passrichtung und keinen Draft. Dazu kommt Cube als Variante des Drafts mit einem Cube-Namen statt eines Sets. Ab v1.5 folgt Constructed, ab v2.1 Commander. Die Entscheidung muss also auch für diese Formate tragen.

## Entscheidung (Befragung vom 09.12.2026, S1 bis S8)
- **Turnierart** steht in `tournament.format`. Der Enum bekommt den Wert `sealed`; `draft` bleibt Standard, auch für alle alten und importierten Turniere. Constructed (v1.5) kommt später als eigener Wert dazu.
- **Cube** ist keine eigene Turnierart, sondern eine Variante des Drafts: neue Spalte `tournament.variant` (Text, leer oder `cube`). Bei Cube steht der Cube-Name im Feld `set_code`, das ohnehin freier Text ist. Rangliste, Elo und Farbstatistik zählen Cube als Draft.
- **Deckbau** ist ein eigener Status `building` zwischen Anmeldung und Runde 1. Sealed läuft `setup → building → running`, Draft weiter `setup → seated → drafting → running`. Die Regeln dazu stehen wie alle Zustände in `domain/tournament.py`: neue Aktion `START_BUILD` (nur Sealed, aus `setup`); `START_ROUND` und `REPORT_COLORS` sind auch in `building` erlaubt. `SEAT` und `START_DRAFT` sind bei Sealed verboten.
- **Einstellungen** der Turnierart stehen in `tournament.settings`: `boosters` (4 bis 8, Standard 6), `build_minutes` (Standard 45) und `build_started_at`. Für sie gibt es keine eigenen Spalten: Sie werden nur angezeigt und nicht gefiltert.
- **Deckbau-Timer:** Der Starter startet ihn mit dem Deckbau. Alle sehen den Countdown, bei 0 gibt es einen Push an die Teilnehmer. Runde 1 startet weiter von Hand. Der Push läuft in der vorhandenen Hintergrundschleife für Erinnerungen (ADR-0023), ein Zeitstempel in `settings` verhindert doppeltes Senden.
- **Spieleabend:** `game_night.format` (optional, leer heißt Draft). „Turnier vorbereiten“ übernimmt die Turnierart.
- **Auswertung:** Rangliste und Statistik bekommen den Filter `format` (alle, Draft, Sealed). Ranglistenpunkte sind für alle Limited-Arten gleich. Das Elo bleibt vorne ein Gesamtwert; die Statistik eines Spielers zeigt zusätzlich ein Elo je Turnierart, aus denselben Matches gerechnet.

## Folgen
- Migration `0018`: Enum-Werte `sealed` (Turnierart) und `building` (Status), Spalten `tournament.variant` und `game_night.format`; `docs/schema.sql` und `docs/datenmodell.md` anpassen.
- Jede Stelle, die heute „Draft“ fest annimmt (Texte, Tischgrafik, Draftplätze, Teilen-Bild, Zuschauer), fragt die Turnierart ab.
- Die Altdaten-Vorlage bekommt eine optionale Spalte „Turnierart“; ohne Angabe gilt Draft.
- Constructed (v1.5) braucht kein Set und keine Farben nach dem Deckbau. Es bekommt einen eigenen Format-Wert und eigene Regeln in `domain/tournament.py`, im selben Muster.

## Alternativen
- **Sealed im Status `drafting`:** Es wäre keine neue Zustandslogik nötig, aber der Name passt nicht, und Statistik und Anzeige müssten immer zusätzlich auf das Format schauen. Abgelehnt (S1).
- **Cube als eigene Turnierart:** Rangliste und Filter hätten eine dritte Limited-Art, obwohl Cube gespielt wird wie ein Draft. Abgelehnt.
- **Eigene Spalten für Booster und Timer:** Das ist mehr Schema für Werte, nach denen nie gesucht wird. `settings` (JSONB) reicht.
