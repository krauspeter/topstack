# ADR-0022: Zuschauer-Link, öffentliche Live-Ansicht ohne Anmeldung

- Status: angenommen (28.11.2026)
- Datum: 2026-11-28
- Ergänzt: [ADR-0006](0006-live-websocket-mqtt.md), [ADR-0018](0018-mehrere-gruppen.md)

## Kontext
Am Spieleabend sollen auch Leute ohne Konto das Turnier verfolgen: Partner, Gäste am Nebentisch, ein Fernseher im Raum (AP-7, F-15). Bisher sehen Turniere nur Mitglieder der Gruppe, der WebSocket `/ws` braucht ein Sitzungs-Cookie.

## Entscheidung (Befragung vom 28.11.2026)
- **Eigene Tabelle `spectator_link`** statt einer neuen Art von `invitation`: Ein Zuschauer-Link tritt niemandem bei, zählt keine Nutzungen und gehört zu genau einem Turnier.
- **Ein Link je Turnier zur Zeit**, gültig bis 6 Uhr deutscher Zeit am nächsten Morgen. Mitglieder (nicht die Zuschauer der Gruppe) erzeugen oder holen ihn, Ersteller und Admins sperren ihn. Danach antwortet der Link mit `410`.
- **Token im Klartext gespeichert**, damit jedes Mitglied denselben QR-Code zeigen kann. Vertretbar, weil der Token nur Lesen erlaubt und von selbst abläuft; Einladungen und Sitzungen bleiben gehasht.
- **`GET /api/v1/spectate/{token}`** liefert denselben Turnierstand wie für Mitglieder, aber ohne Aktionen, ohne „ich“, ohne nächsten Gegner, ohne Abbruch-Abstimmung und **ohne hochgeladene Fotos** (nur Wesen aus der Vorauswahl, sonst Initialen). Profile, Rangliste und andere Turniere bleiben zu.
- **WebSocket mit Zuschauer-Token:** `/ws?zuschauer=<token>` ohne Cookie darf genau das Thema `tournament:<id>` des Links abonnieren; die Gültigkeit wird bei jedem Abonnieren neu geprüft. Schreiben gibt es über den WebSocket ohnehin nicht, alle schreibenden REST-Aufrufe brauchen weiter eine Sitzung (`401`).
- **Ansicht:** `/zuschauen/<token>` in der App, hochkant als Liste, quer und am Fernseher als „Arena“ (Entwurf A): laufende Matches mit großen Lebenspunkten links, Tabelle rechts, QR-Code zum Mitschauen oben rechts; nach dem Turnier Siegerehrung und Endstand. Der Bildschirm bleibt an.
- **Auf den Fernseher:** Mit Chrome und Chromecast/Google TV startet die Presentation API die Ansicht direkt auf dem Fernseher; sonst erklärt die App Bildschirmsynchronisierung (iPhone) und den Weg über den Browser des Fernsehers.

## Folgen
- Wer den Link hat, sieht Namen, Lebenspunkte und Tabelle des Turniers bis zum Morgen. Das ist gewollt; deshalb keine Fotos und kein Zugriff auf andere Daten.
- Auf Beta liegt `/api` hinter Cloudflare Access (ADR-0021): Dort funktioniert der Link nur für freigeschaltete Tester. In der Produktion braucht er keine Anmeldung.
- Ein zweiter API-Prozess müsste die Prüfung des Tokens im WebSocket genauso machen (siehe ADR-0006 zu `LISTEN/NOTIFY`).

## Alternativen
- **`invitation.kind = 'spectator'`** (ursprünglicher Plan): mischt Beitreten und Zuschauen, und Einladungen sind gehasht, also nicht wieder anzeigbar.
- **Ein neuer Link je Mitglied:** mehrere QR-Codes im Umlauf, Sperren wird unübersichtlich.
- **Fotos zeigen:** abgelehnt, hochgeladene Bilder bleiben für Angemeldete.
