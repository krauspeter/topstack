# TopStack – Schnittstellen

Version der Schnittstelle: `v1` (Präfix `/api/v1`). Die genaue OpenAPI-Beschreibung erzeugt FastAPI unter `/api/v1/docs`; dieses Dokument ist der abgestimmte Entwurf dafür.

Alle Zeiten in ISO 8601 UTC. Alle IDs sind UUIDs. Fehler als [RFC 9457 Problem Details](https://www.rfc-editor.org/rfc/rfc9457) (`application/problem+json`).

## 1. REST-API

### Anmeldung

| Methode | Pfad | Zweck |
| --- | --- | --- |
| POST | `/auth/magic-link` | Magic-Link an E-Mail senden; Body `{email, invitation?}`, Antwort immer `202` |
| POST | `/auth/magic-link/verify` | Link einlösen, setzt Sitzungs-Cookie; Body `{token, invitation?}`, `410` wenn abgelaufen oder benutzt |
| POST | `/auth/passkey/register/options` · `/register/verify` | Passkey anlegen |
| POST | `/auth/passkey/login/options` · `/login/verify` | Mit Passkey anmelden |
| POST | `/auth/logout` | Sitzung beenden |
| GET | `/me` | Eigenes Profil, Gruppen, Rollen |
| PATCH | `/me` | Anzeigename, Lieblingsfarben |
| PUT · DELETE | `/me/avatar` | Profilbild setzen (`{preset}` aus der Vorauswahl oder `{image}` als Data-URL, JPEG/PNG/WebP, höchstens 300 kB) oder entfernen; Antwort ist `/me` |
| GET | `/avatars/{uid}` | Eigenes Bild eines Kontos (angemeldet, Cache einen Tag; die Adresse trägt `?v=` mit dem Zeitpunkt der Änderung) |

Geändert in AP-3 (19.11.2026): Der Link in der Mail zeigt auf die App (`/anmelden?token=…&einladung=…`), die ihn per `POST /auth/magic-link/verify` einlöst. Ein `GET` würden Link-Prüfer in Mailprogrammen schon vor dem Klick aufrufen und den einmaligen Link verbrauchen. Neue Konten entstehen nur mit gültiger Einladung; unbekannte Adressen ohne Einladung bekommen keine Mail, die Antwort ist trotzdem `202`. Höchstens 5 Links pro Adresse in 15 Minuten. Passkeys: Die `…/options`-Aufrufe liefern die WebAuthn-Optionen als JSON und setzen ein kurzlebiges Cookie mit der ID der Challenge (Tabelle `webauthn_challenge`, 5 Minuten, einmal nutzbar); `…/verify` erwartet die Antwort von `navigator.credentials.create` bzw. `.get` als JSON. Relying Party ist der Hostname von `TOPSTACK_PUBLIC_ORIGIN`.

### Gruppen und Spieler

Seit Phase 5 (AP-1, ADR-0018). Fremde und gelöschte Gruppen antworten mit `404`, fehlende Rechte mit `403`, Schreiben in archivierten Gruppen mit `409`. Rollen: Admin (alles), Mitglied (mitspielen, Profile sehen), Zuschauer (Live, Rangliste, Statistik).

| Methode | Pfad | Zweck | Wer |
| --- | --- | --- | --- |
| POST | `/groups` | Gruppe anlegen (`name`); Standardregeln, Saison fürs laufende Jahr, Ersteller wird Admin; höchstens 5 eigene | angemeldet |
| GET | `/groups/{gid}` | Gruppe mit Rolle, Regeln, `pending_rules` (nur Admins), `archived`, `has_image` und `can_*`-Rechten | alle Rollen |
| PATCH | `/groups/{gid}` | Umbenennen | Admin |
| PUT · DELETE | `/groups/{gid}/image` | Gruppenbild als Data-URL (JPEG, PNG, WebP, höchstens 1 MB; die App verkleinert auf 512 px) setzen oder entfernen | Admin |
| GET | `/groups/{gid}/image` | Gruppenbild | alle Rollen |
| PATCH | `/groups/{gid}/rules` | Regeln ändern; Antwort `applied_now`: sofort nur ohne Turniere, sonst ab der nächsten Saison | Admin |
| DELETE | `/groups/{gid}/rules/pending` | Vorgemerkte Regeln verwerfen | Admin |
| GET | `/groups/{gid}/members` | Mitglieder mit Konto und Rolle | Admin, Mitglied |
| PUT | `/groups/{gid}/members/{uid}/role` | Rolle ändern; mindestens ein Admin bleibt | Admin |
| PUT | `/groups/{gid}/players/{pid}/avatar` | Wesen für einen Spieler ohne Konto (`{preset}` oder `null`) | Admin |
| DELETE | `/groups/{gid}/members/me` | Gruppe verlassen; Antwort `new_admin`, wenn der letzte Admin ging | alle Rollen |
| POST · DELETE | `/groups/{gid}/archive` | Archivieren (nur ohne offenes Turnier) oder zurückholen | Admin |
| DELETE | `/groups/{gid}` | In den Papierkorb (nur ohne offenes Turnier); nach 30 Tagen endgültig gelöscht | Admin |
| GET | `/me/deleted-groups` | Eigene gelöschte Gruppen mit `purge_on` | angemeldet |
| POST | `/groups/{gid}/restore` | Aus dem Papierkorb holen | Admin |
| POST | `/groups/{gid}/invitations` | Gruppenlink erzeugen (alle Mitglieder); mit `player_id` persönlicher Link für einen Spieler ohne Konto (nur Admins) | Admin, Mitglied |
| GET | `/groups/{gid}/invitations` | Offene Links mit Ersteller, Ablauf, Nutzungen; Admins sehen alle, Mitglieder ihre eigenen | Admin, Mitglied |
| DELETE | `/groups/{gid}/invitations/{id}` | Link zurückziehen (Ersteller oder Admin) | Admin, Mitglied |
| POST | `/groups/{gid}/players/merge` | Spieler ohne Konto (`source_id`) in einen anderen (`target_id`) übernehmen; ohne `apply` nur Vorschau mit Zahl der Turniere und Matches; verweigert, wenn beide im selben Turnier stehen | Admin |
| POST | `/groups/{gid}/imports/csv` | Altdaten als CSV (`tournaments_csv` mit optionaler Spalte `turnierart`: leer = Draft, `Sealed`, `Cube`; optional `matches_csv`, `source`); ohne `apply` nur Vorschau mit Fehlern je Datei und Zeile, mit `apply` ein Importlauf (ADR-0019) | Admin |
| POST | `/groups/{gid}/imports/manual` | Ein Turnier von Papier (`held_on`, `set_code`, `entries` mit Platz, optional `matches`), sonst wie oben | Admin |
| GET | `/groups/{gid}/imports` | Importläufe mit Quelle, Zahl der Turniere und neuen Ehemaligen | Admin |
| DELETE | `/groups/{gid}/imports/{id}` | Importlauf zurücknehmen: seine Turniere und ungenutzte Ehemalige verschwinden | Admin |
| GET | `/invitations/{token}` | Gruppenname und Ablauf für die Einladungsseite; archivierte und gelöschte Gruppen `410` | öffentlich |
| POST | `/invitations/{token}/accept` | Einladung annehmen (UC-02); wer ausgetreten war, bekommt seinen alten Spieler zurück | angemeldet |
| GET | `/groups/{gid}/players` | Spielerliste; mit `?all=true` (Admins) auch Gäste und Ehemalige | Admin, Mitglied |

### Spieler der Gruppe

| Methode | Pfad | Zweck |
| --- | --- | --- |
| GET | `/groups/{gid}/players` | Mitglieder und vorgemerkte Spieler (ohne Gäste) |
| POST | `/groups/{gid}/players` | Vorgemerkten Spieler ohne Konto anlegen, nur Admin (ADR-0015) |

`POST /groups/{gid}/invitations` nimmt optional `player_id`: ein persönlicher Link (einmal nutzbar), mit dem ein Freund den vorgemerkten Spieler samt Ergebnissen übernimmt.

Turnier-Antworten enthalten `actions`: was der angemeldete Nutzer im aktuellen Status darf (`invite`, `respond`, `seat`, `start_draft`, `report_colors`, `cancel`). Die App zeigt danach ihre Knöpfe.

### Turniere

| Methode | Pfad | Zweck | UC |
| --- | --- | --- | --- |
| POST | `/groups/{gid}/tournaments` | Turnier starten; `set_code` = Name des Drafts oder Set-Kürzel, 2 bis 20 Zeichen. Optional `rules` mit `games_to_win` (1–3), `starting_life`, `match_time_limit_min`, `match_points_win`/`_draw`/`_loss` für dieses Turnier; gespeichert wird nur, was von den Gruppenregeln abweicht (AP-3). Die Antwort jedes Turniers enthält `rules` mit den gültigen Werten und `custom`. Fehlt die Saison für heute, beginnt hier die nächste und übernimmt vorgemerkte Regeln (ADR-0018). Optional `format` (`draft` Standard, `sealed`) und `variant` (`cube`, nur bei Draft; dann ist `set_code` der Cube-Name), sonst `422` (Phase 7, ADR-0025). Nur bei Sealed: `boosters` (4–8, Standard 6) und `build_minutes` (5–120, Standard 45), außerhalb oder bei Draft `422`. Jedes Mitglied darf starten, Zuschauer nicht (`403`) | UC-03, UC-26 |
| GET | `/tournaments/{tid}` | Turnier mit Teilnehmern, Runden, Matches. Seit v1.4 mit `format` (`draft`, `sealed`; alte Turniere `draft`), `variant` (`null` oder `cube`) und `settings` (`boosters`, `build_minutes`, `build_started_at`; bei Draft alle `null`, bei Sealed Standard 6 und 45). Status `building` = Deckbau beim Sealed; `actions` enthält dann `start_build` statt `seat` (ADR-0025) | – |
| GET | `/groups/{gid}/tournaments` | Turniere der Gruppe, offenes zuerst, höchstens 20; mit `format` und `variant` | – |
| POST | `/tournaments/{tid}/entries` | Mitglieder und vorgemerkte Spieler einladen (`{player_ids}`); vorgemerkte sind sofort zugesagt | UC-04 |
| PUT | `/tournaments/{tid}/entries/me` | Eigene Einladung zusagen oder absagen (`{accept}`) | UC-04 |
| DELETE | `/tournaments/{tid}/entries/{pid}` | Teilnehmer vor der Auslosung entfernen | UC-04 |
| POST | `/tournaments/{tid}/guest-link` | QR-Code-/Link-Token für Gäste, 12 Stunden gültig; App-Seite `/gast/<token>` | UC-05 |
| GET | `/guest/{token}` | Öffentlich: Gruppe, Set, ob die Anmeldung offen ist | UC-05 |
| POST | `/guest/{token}` | Gast tritt mit Namen bei (`{display_name}`), ohne Konto; Antwort mit `claim_url`: persönlicher Link (30 Tage), mit dem er sich ein Profil anlegt und seine Ergebnisse behält | UC-05, UC-18 |
| GET · POST · DELETE | `/tournaments/{tid}/spectator-link` | Zuschauer-Link (AP-7, ADR-0022): holen (`null`, wenn keiner gilt), anlegen oder den gültigen bekommen (`201`/`200`), sperren (Ersteller, Admin; `204`). Antwort `{token, url, expires_at, can_revoke}`, gültig bis 6 Uhr am nächsten Morgen; App-Seite `/zuschauen/<token>`. Nur Mitglieder, nicht die Zuschauer der Gruppe | F-15 |
| PUT | `/tournaments/{tid}/vote` | Stimme für den „Spieler des Abends“ (`{player_id}`); nur Teilnehmer mit Konto, nicht für sich selbst, änderbar bis 6 Uhr am Morgen nach dem Turnier (AP-9) | Teilnehmer |
| PUT | `/groups/{gid}/awards` | Abgeschaltete Awards der Gruppe (`{off: [...]}`, Arten wie unten); Antwort ist die Gruppe mit `awards_off`; gilt ab dem nächsten Abschluss (AP-9) | Admin |
| GET | `/spectate/{token}` | Öffentlich, ohne Anmeldung: Turnierstand wie `GET /tournaments/{tid}`, aber ohne Aktionen, „ich“, nächsten Gegner und Abbruch-Abstimmung, nur Wesen statt Fotos; `404` unbekannt, `410` abgelaufen oder gesperrt | F-15 |
| POST | `/tournaments/{tid}/seating` | Draftplätze auslosen (erneut = neu auslosen); bei Sealed `409`; Antwort enthält `seating.seed` und `seating.draw` für die gleiche Animation auf allen Handys | UC-06 |
| POST | `/tournaments/{tid}/draft` | Draft beginnen (`seated` → `drafting`); bei Sealed `409` | – |
| POST | `/tournaments/{tid}/build` | Sealed: Deckbau starten (`setup` → `building`), nur der Starter (`403`); schließt die Anmeldung (offene Einladungen gelten als abgesagt), setzt `settings.build_started_at` und schickt `tournament.updated` mit `reason` `build_started`. Unter 2 Zusagen oder bei Draft `409`. Ist der Timer abgelaufen, bekommen alle Teilnehmer einmal den Push `build_over` (Erinnerungsschleife, Ruhe im Match gilt) | UC-26 |
| PUT | `/tournaments/{tid}/entries/{pid}/colors` | Farben melden, z. B. `"UB"`, farblos `""`; für Gäste und vorgemerkte Spieler auch durch Starter oder Admin | UC-07 |
| POST | `/tournaments/{tid}/cancel` | Abbrechen: vor Runde 1 Starter oder Admin, danach nur Admin (ADR-0013) | – |
| DELETE | `/tournaments/{tid}` | Abgebrochenes Turnier löschen (Starter oder Admin) oder abgeschlossenes, fehlerhaftes Turnier (nur Admin); Gäste des Turniers werden mit gelöscht | – |
| POST | `/tournaments/{tid}/rounds/next` | Runde 1 starten (aus `drafting` oder beim Sealed aus `building`; erzeugt den ganzen Spielplan jeder gegen jeden, Pause bei ungerader Zahl) oder nächste Runde; jeder Teilnehmer. Fehlende Farben oder offene Matches: `409` mit `code` `missing_colors` (`names`) bzw. `open_matches` (`count`), mit `{ "confirm": true }` trotzdem | UC-08, UC-15 |
| POST | `/tournaments/{tid}/matches/{mid}/start` | Match aus einer späteren Runde vorziehen, wenn beide frei sind; der Vorschlag steht in `GET /tournaments/{tid}` als `suggestion` | UC-09 |
| PUT | `/tournaments/{tid}/matches/{mid}/result` | Ergebnis ohne Tracker eintragen (`{games_a, games_b, games_drawn}`), Best-of-3, Unentschieden erlaubt; mit `version` korrigieren bis Turnierende, Protokoll in `match_correction` | UC-12 bis UC-14 |
| POST | `/tournaments/{tid}/finish` | Abschluss, wenn alle Matches gespielt sind; schreibt Endplätze und Ranglistenpunkte. `409` mit `code` `open_matches` oder `needs_roll` | UC-17 |
| POST | `/matches/{mid}/pull-forward` | Match vorziehen | UC-09 |
| POST | `/tournaments/{tid}/pause` · `/resume` | Pausieren und fortsetzen | UC-16 |
| – | Turniertabelle | steht in `GET /tournaments/{tid}` als `standings` (mit `needs_roll`, `roll`, `final_place`, `ranking_points`) | – |

### Matches, Spiele, Ereignisse

| Methode | Pfad | Zweck | UC |
| --- | --- | --- | --- |
| POST | `/tournaments/{tid}/matches/{mid}/tracker` | Match mit dem Life-Tracker starten (`{mode: "shared" \| "dual"}`), idempotent; Antwort wie `GET` | UC-10 |
| GET | `/tournaments/{tid}/matches/{mid}/tracker` | Spieler, Startleben, nötige Spielsiege (`games_to_win`, AP-3), Zeitlimit, Stand des Matches und alle Ereignisse; zum Koppeln des zweiten Handys und zum Nachladen | UC-11 |
| PUT | `/tournaments/{tid}/matches/{mid}/tracker/seats/{pid}` | Modus `dual`: dieses Handy zählt für `pid` (`{device_id, force}`); `409`, wenn schon ein anderes Handy zählt. `GET …/tracker` zeigt `seats` und `tie` | UC-11 |
| PUT | `/tournaments/{tid}/matches/{mid}/tracker/seats/{pid}/roll` | Modus `dual`: eigener W20 vor Spiel 1 (`{device_id, value}`), erst wenn beide da sind; Gleichstand setzt `tie` und beide würfeln neu | UC-10 |
| POST | `/tournaments/{tid}/matches/{mid}/events` | Stapel aus der Outbox (idempotent, bis 500 Ereignisse, mehrere Spiele möglich); Spiele entstehen beim `game_start` | UC-10, UC-11 |
| PUT | `/matches/{mid}/result` | Ergebnis bestätigen oder direkt eintragen | UC-12, UC-13 |
| PATCH | `/matches/{mid}/result` | Ergebnis korrigieren (wird protokolliert) | UC-14 |

**Ereignis-Stapel (`POST /games/{gameId}/events`)**

```json
{
  "events": [
    {
      "id": "0193a1b2-7c4e-7a10-9c2b-5d1e6f7a8b90",
      "player_id": "3f1c…",
      "type": "life",
      "delta": -3,
      "device_id": "pwa-6b2f",
      "seq": 17,
      "client_ts": "2027-01-20T19:42:11.250Z",
      "source": "app"
    }
  ]
}
```

Jedes Ereignis trägt zusätzlich `game_id`; `game_end` trägt `reason` (`life_zero`, `concede`, `time`, `manual`).

Antwort `200`: `{ "accepted": ["0193…"], "duplicates": [], "rejected": [{ "id": "…", "detail": "…" }], "match": { "status", "games_a", "games_b", "games_drawn", "version" } }`. Bekannte IDs landen in `duplicates`, das ist kein Fehler. Widersprüchliche Ereignisse landen in `rejected`, der Rest des Stapels wird trotzdem gespeichert (ADR-0012).

Ereignisarten: `game_start`, `die_roll` (`value` 1–20), `life` (`delta` ≠ 0), `undo` (`undo_of`), `game_end`.

### Rangliste und Statistik

| Methode | Pfad | Zweck |
| --- | --- | --- |
| GET | `/groups/{gid}/seasons` | Saisons der Gruppe, neueste zuerst, mit `current` |
| GET | `/groups/{gid}/leaderboard?season=&from=&to=&format=` | Rangliste: Rang, Ranglistenpunkte, Turniere, Turniersiege, Summe und Schnitt der Matchpunkte. Ohne `season` gesamt; `from`/`to` (JJJJ-MM-TT) nach Turnierdatum; `format` (`all`, `draft`, `sealed`; Cube zählt als Draft) nach Turnierart, die Elo-Spalte bleibt das Gesamt-Elo. `has_sealed`: die Gruppe hat ein Sealed (dann zeigt die App den Filter). Sortiert nach Punkten, Matchpunkten, Schnitt, Turniersiegen; gleiche Werte teilen sich den Rang |
| GET | `/groups/{gid}/players/{pid}/stats?season=&from=&to=&format=` | Spielerstatistik (Filter wie die Rangliste; `elo_by_format`: Elo je Turnierart mit Anzahl der Matches, nur Arten mit Matches, Gesamt-Elo unverändert): Turniersiege, Platzierungen, Match- und Spiel-Siegquote, Farben (einzeln und als Kombination), Bilanz gegen jeden Gegner, Bilanz je eigener Farbkombination (`with_colors`, beste Siegquote zuerst) und gegen die Farbkombination der Gegner inkl. Gästen (`vs_colors`, meiste Niederlagen zuerst; seit 28.11.2026 als Kombination, nicht mehr einzeln) |
| GET | `/groups/{gid}/head-to-head?format=` | Alle Paarungen in beide Richtungen mit Siegen, Unentschieden, Niederlagen, Spielen und Zahl der Altdaten-Matches (AP-6) |
| GET | `/groups/{gid}/head-to-head/{a}/{b}?format=` | Direktvergleich (Bilanz und Begegnungen nach Turnierart filterbar, Elo gesamt): Bilanz aus Sicht von `a`, Spiele, Elo beider, letzte 10 Begegnungen (neueste zuerst, Altdaten markiert) |
| – | Gruppenstatistik, Direktvergleich | ab v1.1 (Head-to-Head, Statistik pro Set) |

Es zählen nur abgeschlossene Turniere der Gruppe; Gäste stehen nicht in der Rangliste, ihre Matches zählen aber für die Gegner (TC-72, TC-73). Nur Mitglieder der Gruppe dürfen abfragen.

### Termine (Phase 6, AP-2)

| Methode | Pfad | Zweck |
| --- | --- | --- |
| GET | `/me/polls`, `/me/game-nights` | Umfragen und Spieleabende aller eigenen Gruppen (T20); die App sortiert und filtert |
| GET | `/groups/{gid}/polls` | Umfragen der Gruppe, offene zuerst (höchstens 20) |
| POST | `/groups/{gid}/polls` | Umfrage anlegen (`{title, note?, deadline?, ask_set, options: [{starts_at, ends_at?, location?}], sets?}`), 1 bis 10 Termine in der Zukunft; Mitglieder und Admins, keine Zuschauer |
| GET | `/polls/{pid}` | Umfrage mit Terminen (Ja, Vielleicht, Nein, Punkte, eigene Antwort), wer wie gestimmt hat, Set-Vorschlägen, wer noch fehlt, `suggestion` (Vorschlag der App), `too_few` (unter 4 Zusagen) und `best_set` |
| PATCH | `/polls/{pid}` | Titel, Notiz oder Frist ändern (Ersteller oder Admins); eine neue Frist öffnet die Abstimmung wieder |
| POST | `/polls/{pid}/options` | Termin ergänzen, solange offen und unter 10 Terminen |
| POST | `/polls/{pid}/sets` | Set-Vorschlag ergänzen (nur mit Set-Frage); gleicher Name ergibt keinen zweiten |
| PUT | `/polls/{pid}/vote` | Eigene Stimmen setzen oder ändern (`{answers: {option_id: "yes"\|"maybe"\|"no"}, set_id?}`); `409` nach Frist, Festlegen oder Absage |
| POST | `/polls/{pid}/fix` | Termin festlegen (`{option_id, set_code?, format?}`, Ersteller oder Admins): legt den Spieleabend an, ohne `set_code` mit dem besten Set; `format` (`draft`, `sealed`) ist die Turnierart des Abends, ohne Angabe Draft (Phase 7, AP-5) |
| DELETE | `/polls/{pid}` | Offene Umfrage absagen |
| DELETE | `/polls/{pid}/voters/{vid}` | Stimme eines Gasts löschen (Ersteller oder Admins), z. B. wenn jemand doppelt abgestimmt hat; Mitglieder lassen sich so nicht löschen (`404`) |
| POST | `/polls/{pid}/adopt-guest` | Mit `X-Gast-Token`: die Gast-Stimme dieses Geräts ins eigene Konto übernehmen; eigene Stimmen gehen vor, die Gast-Zeile verschwindet. Ohne passenden Gast ändert sich nichts |
| GET | `/groups/{gid}/game-nights` | Kommende Spieleabende (früheste zuerst), danach vergangene und abgesagte |
| GET | `/game-nights/{nid}` | Spieleabend mit Zu- und Absagen (`yes`, `maybe`, `no` als Namen) |
| PUT | `/game-nights/{nid}/attendance` | Eigene Zu- oder Absage nach dem Festlegen (`{answer}`); der Ersteller bekommt einen Push |
| PATCH | `/game-nights/{nid}` | Verschieben, Ort, Set oder Turnierart (`format`, `null` = Draft) ändern (Ersteller oder Admins); neuer Termin oder Ort geht als Push an alle |
| DELETE | `/game-nights/{nid}` | Spieleabend absagen, Push an alle |
| POST | `/polls/{pid}/share-link` | Link für alle (`{code, url}`, `url` = `/u/<code>`); einmal erzeugt, bleibt er gleich (AP-4) |
| GET | `/public/polls/{code}` | Ohne Anmeldung: `{poll, member_poll_id, group_name}`. Mitglieder bekommen nur `member_poll_id`; Gäste die Umfrage ohne „wer fehlt noch“. Kopfzeile `X-Gast-Token` erkennt den Gast auf diesem Gerät |
| PUT | `/public/polls/{code}/vote` | Gast stimmt ab (`{name, answers, set_id?}`); beim ersten Mal kommt `token` zurück, danach mit `X-Gast-Token` ohne Namen. Name schon vergeben (Gast oder Mitglied): `409`. Ähnelt der Name einem Mitglied (z. B. „Benni“ und „bennikr“): `409` mit `code: "similar_member"` und `names`; mit `not_member: true` bestätigt der Gast, dass er es nicht ist |
| GET | `/u/{code}` (außerhalb von `/api/v1`) | HTML mit Open-Graph-Angaben für Link-Vorschauen (Titel, Termine, Frist, festes Bild, nie Namen von Abstimmenden), leitet nach `/umfrage/<code>` weiter |
| POST | `/game-nights/{nid}/tournament` | Turnier aus dem Spieleabend (`{set_code, rules?, format?, variant?, boosters?, build_minutes?}`, ohne `format` die Turnierart des Abends, ohne die Draft; Phase 7, AP-5): Ja ist dabei (auch Gäste), Mitglieder mit Vielleicht werden eingeladen; vom Vortag bis zum Ende des Abends, sonst `409`. `POST /groups/{gid}/tournaments` hängt sich an den Abend von heute oder legt einen an; `TournamentOut.game_night_id`, `GameNightOut.tournaments`, `can_prepare`, `guests` (AP-6) |
| GET | `/game-nights/{nid}/ics` | Spieleabend als .ics (RFC 5545, UTC, feste UID, `SEQUENCE` zählt Änderungen, abgesagt = `STATUS:CANCELLED`) (AP-5) |
| GET | `/public/polls/{code}/termin.ics` | Festgelegter Termin als .ics für alle mit dem Umfrage-Link; `404`, solange nichts festgelegt ist |
| GET | `/me/calendar` | Abo-Kalender: `{active, created_at}` |
| POST | `/me/calendar` | Neuer geheimer Abo-Link `{url (webcal://), https_url}`; nur jetzt sichtbar, der alte wird ungültig |
| DELETE | `/me/calendar` | Abo beenden |
| GET | `/calendar/{token}.ics` | Ohne Anmeldung: alle Spieleabende der Gruppen des Kontos ab 60 Tagen zurück |

**Erinnerungen (AP-5):** Eine Schleife in der API prüft alle 5 Minuten. Am Vortag um 18 Uhr deutscher Zeit geht „Morgen ist Spieleabend“ an alle mit Ja oder Vielleicht, genau einmal (`game_night.reminded_at`, beim Verschieben zurückgesetzt). Offene Umfragen erinnern alle 24 Stunden nach dem Anlegen die Mitglieder ohne Stimme; Zeitpunkte zwischen 22 und 8 Uhr rücken auf 8 Uhr (`poll.last_reminder_at`). Ruhe im Match gilt.

Der Vorschlag der App (`domain/poll.py`): Ja zählt 1, Vielleicht 0,5, bei Gleichstand der frühere Termin; ohne Ja oder Vielleicht kein Vorschlag. Push geht an alle Mitglieder mit Spielrecht außer dem Auslöser. Wer in mehreren Gruppen ist, sieht den Gruppennamen vor dem Text.

### Ausgaben (Phase 6, AP-8)

Personen heißen `p:<Spieler-ID>` oder `g:<Gastname>`; ein neuer Gast entsteht durch seinen Namen. Alle Beträge in Cent. Jede Änderung liefert die ganze Übersicht zurück. Zuschauer der Gruppe bekommen `403`.

| Methode | Pfad | Zweck |
| --- | --- | --- |
| GET | `/game-nights/{nid}/expenses` | Übersicht: `people` (mit `attending` für die Vorauswahl und `balance_cents`), `expenses`, `transfers` (wer wem wie viel, möglichst wenige; `paypal_url` nur in der eigenen Schuld), `settlements`, `total_cents` |
| POST | `/game-nights/{nid}/expenses` | Posten eintragen: `{payer, kind, amount_cents, note?, split, shares: [{person, value?}]}`; `kind` = `booster`, `food`, `drinks`, `other`; `split` = `equal` (ohne `value`), `exact` (Cent, Summe = Betrag), `shares` (Anteile), `percent` (Hundertstel Prozent, Summe 10000) |
| PUT, DELETE | `/expenses/{eid}` | Ändern oder löschen: wer eingetragen oder bezahlt hat, und Admins |
| POST | `/game-nights/{nid}/settlements` | Vorgeschlagene Überweisung abhaken (`{from_person, to_person, amount_cents}`); `409`, wenn sich der Vorschlag geändert hat |
| DELETE | `/settlements/{sid}` | Abhaken zurücknehmen |

`PATCH /me` nimmt `paypal_name` (Name, `@Name` oder Link; leer entfernt ihn). Rest beim Teilen geht Cent für Cent reihum (`domain/expenses.py`, T7). Erinnerung: einmal am Tag nach dem Abend ab 12 Uhr (`game_night.expenses_reminded_at`).

### Push

| Methode | Pfad | Zweck |
| --- | --- | --- |
| GET | `/push/vapid-key` | Öffentlicher VAPID-Schlüssel (`{key}`, `null` = Push nicht eingerichtet) |
| POST | `/push/subscriptions` | Abo speichern, Format wie `PushSubscription.toJSON()`; gleicher Endpunkt = kein zweites Abo |
| DELETE | `/push/subscriptions?endpoint=` | Abo dieses Geräts löschen |
| GET | `/me/notifications` | Anzahl Geräte mit Abo und alle Ereignisse mit `enabled` |
| PUT | `/me/notifications/{event}` | Ereignis ein-/ausschalten (`{enabled}`): `your_turn`, `new_round`, `tournament_end`, `invitation`, `build_over`, `result_corrected`, `cancel_requested`, `poll_new`, `night_fixed`, `night_changed`, `attendance`, `night_reminder`, `vote_reminder`, `expense_reminder`, `expense_settled` |
| POST | `/push/test` | Testnachricht an alle eigenen Geräte; `503`, wenn VAPID fehlt |

Wer etwas selbst auslöst, bekommt dazu keine Nachricht. Bei einer neuen Runde bekommt jeder Spieler mit Match „Du bist dran“ (mit Gegner), wer Pause hat „Neue Runde“. Abgelaufene Abos (404/410 vom Push-Dienst) werden beim Senden gelöscht. **Ruhe im Match (AP-13, 28.11.2026):** Läuft das eigene Match (Runde gestartet, Ergebnis offen), wartet jede Nachricht außer „Du bist dran“, „Neue Runde“ und „Abbruch beantragt“ in `held_push`. Nach dem Ergebnis, dem Turnierende oder dem Abbruch kommt alles als eine Nachricht „Während deines Matches: …“ (Tag `held`); was älter als 6 Stunden ist, verfällt.

## 2. WebSocket

Pfad `/ws`, Anmeldung über das Sitzungs-Cookie; ohne gültige Sitzung schließt der Server mit Code `4401`. Gäste ohne Konto haben keinen WebSocket. Ausnahme Zuschauer-Link (AP-7): `/ws?zuschauer=<token>` ohne Cookie darf genau `tournament:<id>` des Links abonnieren, solange er gilt; ein ungültiger Token schließt ebenfalls mit `4401`. Nachrichten sind JSON mit `type`.

Client → Server:

```json
{ "type": "subscribe", "topic": "tournament:<tid>" }
{ "type": "unsubscribe", "topic": "tournament:<tid>" }
{ "type": "pong" }
```

Abonnieren darf, wer das Turnier auch per REST sieht (Mitglieder der Gruppe). Antwort `{ "type": "subscribed", "topic" }` oder `{ "type": "error", "topic", "detail" }`.

Server → Client (jede Nachricht trägt `topic`):

| `type` | Inhalt | Auslöser |
| --- | --- | --- |
| `tournament.updated` | `{ tournament_id, reason }` | Jede Änderung am Turnier: Teilnehmer, Auslosung, Farben, Runde, Ergebnis, Korrektur, Pause, Abschluss, Abbruch, Löschen (`reason: "deleted"`) |
| `game.events` | `{ match_id, events: [...] }` | Neue Ereignisse aus dem Tracker, Format wie im REST-Stapel (Lebenspunkte live) |
| `ping` | – | Alle 25 Sekunden |

Die Nachrichten sind Hinweise: Die App lädt danach `GET /tournaments/{tid}` (Runden, Matches mit Lebenspunkten im laufenden Spiel, Tabelle, Pause-Ansicht) und im Tracker `GET …/tracker`. Ein eigenes `GET /tournaments/{tid}/live` und feinere Nachrichtenarten (`match.updated`, `round.started` …) entfallen dadurch (AP-7, 21.11.2026). Nach einem Verbindungsabbruch holt die App den Stand per REST nach und abonniert neu. Ziel: Ende-zu-Ende unter 2 Sekunden (N-04).

## 3. MQTT (Steuergerät, ab Phase 6)

Broker Mosquitto aus dem Plattform-Stack im Repo `heimserver` ([ADR-0026](adr/0026-gemeinsamer-mqtt-broker.md)), nur im Heimnetz erreichbar, Anmeldung pro Gerät mit Benutzer und Passwort, später TLS. Nutzlast JSON, UTF-8.

| Topic | Richtung | QoS | Retain | Inhalt |
| --- | --- | --- | --- | --- |
| `topstack/v1/devices/{deviceId}/status` | Gerät → Server | 1 | ja | `{ "online": true, "fw": "0.1.0", "battery": 87 }`, Last Will `{ "online": false }` |
| `topstack/v1/devices/{deviceId}/events` | Gerät → Server | 1 | nein | Ereignis im gleichen Format wie REST, `source: "hardware"` |
| `topstack/v1/devices/{deviceId}/ack` | Server → Gerät | 1 | nein | `{ "ids": ["…"] }` – Gerät löscht bestätigte Ereignisse aus seinem Puffer |
| `topstack/v1/devices/{deviceId}/binding` | Server → Gerät | 1 | ja | Aktuelles Spiel: `{ "game_id", "players": [{ "id", "name", "seat": "a" }] }` oder `{}` |
| `topstack/v1/games/{gameId}/state` | Server → Gerät | 0 | ja | `{ "life": { "<playerId>": 14, … }, "game_no": 2, "score": "1:0" }` |

Ablauf: Das Handy koppelt das Steuergerät per QR-Code mit dem Match (REST `POST /matches/{mid}/devices`). Der Server schreibt `binding`, das Gerät sendet ab dann Ereignisse. Bei WLAN-Ausfall puffert das Gerät mit fortlaufender `seq` und sendet nach, bis ein `ack` kommt.

## 4. Ergänzungen für Phase 3 (Entwurf, 18.11.2026)

Aus der Planung von [Phase 3](phase3/README.md) und ADR-0012 und ADR-0013. Sie werden mit dem jeweiligen Arbeitspaket in die Tabellen oben übernommen.

| Methode | Pfad | Zweck | AP |
| --- | --- | --- | --- |
| GET | `/groups/{gid}/tournaments?status=` | Turniere der Gruppe, offenes zuerst (Startseite der App) | AP-4 |
| POST | `/tournaments/{tid}/draft` | Draft beginnen (`seated` → `drafting`) | AP-4 |
| POST | `/tournaments/{tid}/cancel` | Turnier abbrechen (`cancelled`, ADR-0013): vor Runde 1 durch Starter oder Admin, ab Runde 1 direkt nur durch den Admin | AP-5 |
| POST | `/tournaments/{tid}/cancel-request` | Abbruch per Abstimmung beantragen (Starter oder Admin, ab Runde 1); `409`, wenn schon ein Antrag offen ist | AP-5 |
| DELETE | `/tournaments/{tid}/cancel-request` | Antrag zurückziehen (Antragsteller oder Admin) | AP-5 |
| PUT, DELETE | `/tournaments/{tid}/cancel-request/vote` | Eigene Bestätigung abgeben oder zurücknehmen; Antwort enthält `cancel_vote` mit `confirmed`, `required`, `participants`, `i_voted`, `voters` | AP-5 |
| PUT, DELETE | `/tournaments/{tid}/cancel-request/votes/{pid}` | Starter oder Admin bestätigen für Gäste und Spieler ohne Konto (wie bei den Farben) | AP-5 |
| POST | `/tournaments/{tid}/tiebreak-roll` | W20-Wurf bei Gleichstand nach allen Tiebreakern | AP-5 |

**Präzisierungen**

- `PUT /matches/{mid}/games/{gameId}` nimmt `{ "number", "starting_player_id", "starting_life" }` beim Anlegen und `{ "winner_player_id", "end_reason" }` beim Abschluss. `end_reason` ist `life_zero`, `concede`, `time` oder `manual`; Unentschieden = `winner_player_id: null` mit `end_reason: "time"`.
- `game_end` im Ereignis-Stapel trägt `reason` mit denselben Werten (ADR-0012).
- `PUT` und `PATCH /matches/{mid}/result` verlangen die bekannte `version` des Matches. Passt sie nicht, antwortet der Server mit `409 Conflict` und dem aktuellen Match (ADR-0013).
- `POST /tournaments/{tid}/rounds/next` mit offenen Matches antwortet `409` mit `code: "open_matches"` und der Anzahl (`count`); mit `{ "confirm": true }` wird die Runde trotzdem gestartet (UC-15).
- Der WebSocket sendet alle 25 Sekunden `{ "type": "ping" }`; die App antwortet mit `pong`. Bleibt der Ping aus, baut die App neu auf.

Neu in Phase 5, AP-15 (28.11.2026): Profilbilder. Spieler-, Turnier-, Ranglisten- und Duell-Antworten tragen `avatar` (bei Matches `avatar_a`/`avatar_b`): `preset:<wesen>` (eines der 16 Wesen der App), die Adresse eines eigenen Bildes oder `null`; dann zeigt die App Initialen. Spieler mit Konto haben das Bild ihres Kontos in allen Gruppen, Spieler ohne Konto das Wesen, das ein Admin gewählt hat.

Neu in Phase 5, AP-9 (29.11.2026): Awards. Nach dem Abschluss trägt die Turnier-Antwort `awards`: Liste mit `kind` (`phoenix`, `unbeaten`, `tremble`, `blitz`, `marathon`, `hammer`, `lucky`, `unlucky`, `rainbow`, `purist`), `player_id`, `display_name`, `avatar` und `details` (z. B. `low`, `matches`, `seconds`, `amount`, `rolls`, `colors`; Gegner als Namen in `against`, `victim`, `with`). Berechnet beim Abschluss aus Tracker-Ereignissen, Ergebnissen und Farben; Regeln in `server/topstack/domain/awards.py`.

Abstimmung (AP-9): Nach dem Abschluss trägt die Turnier-Antwort `vote` (`open`, `closes_at`, `eligible`, `voted`, `can_vote`, `my_vote`), aber keinen Zwischenstand. Ist sie vorbei (6 Uhr oder alle haben abgestimmt), steht der Award `player_of_the_night` mit `details.votes` in `awards`; bei Gleichstand für alle mit den meisten Stimmen.

Spielerstatistik (AP-9): `GET /groups/{gid}/players/{pid}/stats` trägt `awards` (Liste `{key, count}`, alle Turniere) und `best_of_last_3` (`{places, average}`, nur wenn der Spieler den Titel „Bester der letzten 3 Drafts“ hält: bester Schnitt der Plätze in den drei neuesten beendeten Turnieren der Gruppe, nur bei mindestens zwei davon dabei).

Arena (AP-11): Matches der laufenden Runde tragen `started_at`, `time_limit_min`, `curve` (Kurve des laufenden Spiels als `[Sekunde, Leben A, Leben B]`) und `duel` (`wins_a`, `wins_b`, `draws`, `elo_a`, `elo_b`; ohne Match zählt Elo 1000); Runden tragen `started_at`; das Turnier trägt während des Spielens `ticker` (Liste aus `kind`, `names`, `details`, `possible`). Der Zuschauer-Link liefert dieselben Felder.
