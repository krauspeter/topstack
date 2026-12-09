# TopStack – Datenmodell

Vollständiges Schema: [`schema.sql`](schema.sql) (PostgreSQL 16, geprüft). Hintergrund: [ADR-0005](adr/0005-ereignisse-offline-first.md), [ADR-0010](adr/0010-mehrgruppen-datenmodell.md).

```mermaid
erDiagram
    APP_USER ||--o{ MEMBERSHIP : "ist Mitglied"
    PLAY_GROUP ||--o{ MEMBERSHIP : hat
    PLAY_GROUP ||--|| GROUP_RULES : "stellt ein"
    PLAY_GROUP ||--o{ PLAYER : kennt
    APP_USER |o--o{ PLAYER : "ist (optional)"
    PLAY_GROUP ||--o{ SEASON : hat
    PLAY_GROUP ||--o{ TOURNAMENT : veranstaltet
    SEASON |o--o{ TOURNAMENT : enthält
    TOURNAMENT ||--o{ TOURNAMENT_ENTRY : Teilnehmer
    PLAYER ||--o{ TOURNAMENT_ENTRY : "nimmt teil"
    TOURNAMENT ||--o{ ROUND : hat
    ROUND ||--o{ MATCH : enthält
    MATCH ||--o{ GAME : "Best-of-3"
    MATCH ||--o{ MATCH_CORRECTION : protokolliert
    GAME ||--o{ GAME_EVENT : "Ereignisse"
    PLAYER ||--o{ ELO_RATING : hat
    PLAYER ||--o{ AWARD : erhält
    PLAY_GROUP ||--o{ POLL : "plant (v2.0)"
```

## Kernbegriffe

| Begriff | Tabelle | Bedeutung |
| --- | --- | --- |
| Konto | `app_user` | Eine Person mit Anmeldung. Gilt für alle Gruppen. |
| Spieler | `player` | Identität **in einer Gruppe**: Mitglied (mit Konto), Gast oder Ehemaliger (Altdaten). Alle Ergebnisse hängen am Spieler. |
| Gruppe | `play_group` + `group_rules` | Spielgruppe mit eigenen Regeln. Seit v1.1 mehrere (ADR-0018): archivierbar (`archived_at`), 30 Tage im Papierkorb (`deleted_at`), Regeln für die nächste Saison in `pending_rules`, Gruppenbild. |
| Mitgliedschaft | `membership` | Rolle Admin, Mitglied oder Zuschauer. |
| Turnier | `tournament` | Turnier mit Set und Turnierart (`format`: `draft` oder `sealed`; Cube ist Draft mit `variant = 'cube'` und dem Cube-Namen in `set_code`). Sealed-Einstellungen (`boosters`, `build_minutes`, `build_started_at`) stehen in `settings` (ADR-0025). Nur eines pro Gruppe gleichzeitig offen (Teilindex). |
| Teilnahme | `tournament_entry` | Einladung, Draftplatz, Farben, Endplatz, Ranglistenpunkte. |
| Runde | `round` | Feste Runde aus dem Spielplan, optional mit Pause-Spieler. |
| Match | `match` | Best-of-3 zwischen zwei Spielern, Ergebnis als Spiele A : B : Unentschieden. |
| Spiel | `game` | Ein Spiel im Match. ID kommt vom Gerät, damit es offline angelegt werden kann. |
| Ereignis | `game_event` | Unveränderliche Änderung: Lebenspunkte, W20, Rückgängig, Spielende. |
| Terminumfrage | `poll`, `poll_option`, `poll_voter`, `poll_vote` | Seit v1.2 (ADR-0023): Umfrage einer Gruppe mit bis zu 10 Terminen (Beginn, Ende, Ort), Frist und Notiz. Abstimmende sind Konten oder Gäste mit Namen (`poll_voter`), je Termin Ja, Vielleicht oder Nein. |
| Set-Frage | `poll_set`, `poll_set_vote` | Freie Set-Vorschläge einer Umfrage und eine Stimme je Abstimmendem. |
| Spieleabend | `game_night` | Festgelegter Termin einer Gruppe mit Ort, Set, optionaler Turnierart (`format`, leer = Draft) und Status (geplant, abgesagt). Zu- und Absagen sind die Stimmen auf dem gewählten Termin der Umfrage. Turniere hängen am Abend (`tournament.game_night_id`); ohne Umfrage legt das Turnier ihn selbst an. |
| Ausgaben | `expense`, `expense_share`, `expense_person`, `settlement` | Posten eines Spieleabends in Cent mit Aufteilung je Person; eine Person ist ein Spieler der Gruppe oder ein Gast mit Namen. Abgehakte Überweisungen (`settlement`) zählen als Zahlung. |

## Änderungen gegenüber dem Entwurf aus Phase 0

- `Ergebnis` aufgeteilt in `tournament_entry` (Platz, Punkte) und `match` (Spiele).
- `Deck` entfernt, stattdessen `colors` (WUBRG) – Archetypen und Decklisten sind bewusst nicht vorgesehen.
- Ereignisart `Gift` und `Commander-Schaden` entfernt (keine Zähler in v1.0). Commander kommt in v2.0 als neue Ereignisart dazu.
- Neu: Gruppe, Mitgliedschaft mit Rolle, Gruppenregeln, Spieleridentität pro Gruppe, Runde, Korrekturprotokoll, Einladung, Passkeys/Sitzungen, Push, Elo, Award, Terminumfrage.
- Phase 7, AP-1 (09.12.2026): Enum `tournament_format` + `sealed`, `tournament_status` + `building` (Deckbau, zwischen `setup` und Runde 1), Spalten `tournament.variant` (leer oder `cube`) und `game_night.format` (Migration 0018, ADR-0025). Alle bestehenden Turniere bleiben Draft.
- Phase 5, AP-15 (28.11.2026): `app_user.avatar_url` ersetzt durch `avatar` (Schlüssel eines Wesens oder `image`), `avatar_image` (bytea, höchstens 300 kB), `avatar_image_type`, `avatar_updated_at`; `player.avatar` für Spieler ohne Konto (Migration 0008).
- Phase 5, AP-9 (29.11.2026): neue Tabelle `award_vote` (Stimme je Teilnehmer und Turnier für den „Spieler des Abends“, Migration 0012).
- Phase 5, AP-9 (29.11.2026): `group_rules.awards_off` (abgeschaltete Awards), Index `award_tournament_id_idx`; `award` wird beim Turnierabschluss gefüllt (Migration 0011).
- Phase 5, AP-13 (28.11.2026): neue Tabelle `held_push` (Push-Nachrichten, die bis nach dem eigenen Match warten; Migration 0010).
- Phase 5, AP-7 (28.11.2026): neue Tabelle `spectator_link` (Zuschauer-Link je Turnier, Token im Klartext, `expires_at` 6 Uhr am nächsten Morgen, `revoked_at`; Migration 0009, ADR-0022).

## Abgeleitete Werte

Diese Werte werden **nicht** gespeichert, sondern aus den Daten berechnet (Domänenlogik in `server/topstack/domain/`):

- Lebenspunkte eines Spiels: Startleben + Summe aller `life`-Ereignisse, abzüglich rückgängig gemachter.
- Turniertabelle mit Tiebreakern ([`standings.py`](../server/topstack/domain/standings.py)).
- Ranglistenpunkte: Spielerzahl − Platz + 1 + Bonus ([`ranking.py`](../server/topstack/domain/ranking.py)). Werden beim Turnierabschluss zusätzlich in `tournament_entry.ranking_points` festgeschrieben, damit spätere Regeländerungen alte Turniere nicht verändern.
