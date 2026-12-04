# ADR-0024: Design „Spielbrett“ (Variante A) für die ganze App

- Status: angenommen (03.12.2026)
- Datum: 2026-12-03
- Ändert: [ADR-0011](0011-visuelles-design.md) (Farben und Schrift), ergänzt [ADR-0020](0020-frontend-design.md)

## Kontext
Peter hat im Design-Artifact „TopStack Design“ drei Richtungen für die ganze App entworfen: A „Spielbrett“, B „Tinte und Messing“, C „Anzeigetafel“, je mit Start, Life-Tracker, Turnier, Rangliste und Termine, dazu für A Profil, Spieler-Statistik, Würfeln, Draftplätze und Siegerehrung. Die Roadmap sah ein Redesign erst für v3.1 vor.

## Entscheidung (Peter, 03.12.2026)
- **Variante A „Spielbrett“** für die ganze App: warmes Licht wie eine Lampe über dem Spieltisch.
- **Tokens:** Grund #15120e, Fläche #211c16, Fläche 2 #2c261e, Linie #433a2e, Text #f4efe4, gedämpft #b8ad97, Gold #e4b95e, Schrift auf Gold #1d1407, Tab-Leiste #1b1712; Rundungen 18 px (Karten) und 12 px (Knöpfe); oben auf jeder Seite ein goldener Lampenschein, Karten mit feiner Lichtkante.
- **Schrift:** Big Shoulders Display für Seitentitel und große Zahlen, Inter für Text.
- **Grundsätze aus ADR-0011 bleiben:** Gold markiert genau einen nächsten Schritt pro Bildschirm; die Tab-Leiste zeigt den aktiven Reiter mit einem schmalen goldenen Strich (aus dem Entwurf übernommen, kein Knopf). Kontrast mindestens 4,5:1, Manafarben nur für Spieler.
- **Auch neue Inhalte** aus den Entwürfen kommen, wo es die Daten gibt (z. B. Gruppe und nächster Spieleabend auf der Startseite).
- **Fünf PRs, ein Release:** 1) Grundlagen, Tab-Leiste, Start 2) Life-Tracker und Würfeln 3) Turnier, Draftplätze, Siegerehrung 4) Rangliste, Statistik, Profil 5) Termine.
- **Release v1.3.0** (Peter, 04.12.2026): Das Design kommt als eigene Version; Sealed rückt auf v1.4, Constructed auf v1.5.

## Folgen
- Alle Farben bleiben Tokens in `app/src/styles.css`; Bildschirme ohne eigenen Umbau übernehmen den neuen Look über die Tokens.
- Das Teilen-Bild (`domain/shareImage.ts`) und die Hälften im Life-Tracker (`theme.ts`) folgen in ihren PRs.
- Die Variante B und C bleiben im Artifact als mögliche spätere Themes.
