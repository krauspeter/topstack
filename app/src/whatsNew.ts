/**
 * „Was ist neu“: kurze Hinweise auf Deutsch, die nach einem Update einmal erscheinen (AP-4).
 * Der ausführliche Changelog steht auf Englisch in CHANGELOG.md.
 *
 * Pro Version höchstens drei bis vier kurze Punkte, nur was die Spieler merken. Eine
 * Vorabversion wie 1.0.0-rc.1 nutzt den Eintrag ihrer Endversion (1.0.0), falls es keinen
 * eigenen gibt.
 */
export const WHATS_NEW: Record<string, string[]> = {
  '1.4.1': [
    'Diese Version räumt nur im Hintergrund auf dem Server auf.',
    'In der App bleibt alles, wie du es kennst.',
  ],
  '1.4.0': [
    'Neu: Sealed-Turniere. Beim Turnierstart wählst du Draft, Cube oder Sealed; bei Sealed legst du die Booster fest und startest den Deckbau mit Countdown.',
    'Cube-Drafts laufen wie ein Draft, nur mit dem Namen des Cubes statt des Sets.',
    'Rangliste und Statistik lassen sich nach Draft und Sealed filtern, sobald eure Gruppe ein Sealed gespielt hat.',
    'Spieleabende können schon als Sealed-Abend geplant werden; „Turnier vorbereiten“ übernimmt das.',
  ],
  '1.3.3': [
    'Siegerehrung: Lange Namen und Buchstaben wie g oder y stoßen nicht mehr an „gewinnt das Turnier“.',
    'Startseite und Termine: Lange Namen und die Kreise mit den Initialen sind wieder gut lesbar.',
  ],
  '1.3.2': [
    'Neue Startseite: Gruß mit deinem Namen und deine Saison auf einen Blick, mit Platz, Punkten und Elo-Verlauf.',
    'Ist kein Spieleabend geplant, siehst du den letzten Sieger und startest mit einem Tipp eine Umfrage.',
    'Draftplätze, Draft-Turnier und Freies Match liegen jetzt unten, gut mit dem Daumen erreichbar. Dein Profil findest du in der Leiste unten.',
  ],
  '1.3.1': [
    'Termine: Wer als Gast abgestimmt hat und sich danach anmeldet, nimmt die Stimme ins eigene Konto mit, nichts zählt doppelt.',
    'Wer die Umfrage gestartet hat, kann eine doppelte Gast-Stimme im Raster löschen.',
    'Der W20 beim Startwurf ist etwas größer, die Zahl passt jetzt ins Würfelfeld.',
  ],
  '1.3.0': [
    'Neuer Look „Spielbrett“: warmes Braun mit Lampenschein, große Zahlen, Gold zeigt deinen nächsten Schritt.',
    'Im Turnier steht dein Match als eigene Karte oben, mit Spielstand und Lebenspunkten live.',
    'Draftplätze am runden Tisch mit Umschalter für Booster 1 bis 3; die Siegerehrung zeigt den Sieger ganz groß.',
    'Rangliste mit Balken, Profil mit deiner Siegquote je Farbe, Termine mit dem nächsten Abend vorne.',
  ],
  '1.2.1': [
    'Ausgaben teilen: Booster, Pizza und Getränke am Spieleabend eintragen, TopStack rechnet aus, wer wem was zahlt.',
    'Aufteilen gleich, nach Beträgen, Anteilen oder Prozent; abhaken, wenn bezahlt.',
    'PayPal.me im Profil hinterlegen, dann bekommen andere einen Link mit dem Betrag.',
    'Tour durch die App, jederzeit im Profil.',
  ],
  '1.2.0': [
    'Termine: Umfrage starten, im Raster abstimmen und den Spieleabend festlegen.',
    'Umfrage in WhatsApp teilen: Gäste stimmen über den Link ohne Konto ab.',
    'Spieleabende im Kalender deines Handys, dazu eine Erinnerung am Vortag.',
    'Am Spieleabend mit einem Tipp das Turnier vorbereiten, die Zusagen sind schon drin.',
  ],
  '1.1.1': [
    'Awards: Nach jedem Turnier gibt es Medaillen wie Phönix, Blitzsieg oder Dampfhammer, dazu wählt ihr den Spieler des Abends.',
    'Im Profil zeigt ein Regal deine Awards und wer „Bester der letzten 3 Drafts“ ist.',
    '„Bild teilen“ macht aus der Siegerehrung ein Bild für WhatsApp.',
    'Tisch-Modus: Turnier groß auf Fernseher oder Tablet, mit Lebenspunkte-Kurve und Duell-Bilanz.',
  ],
  '1.1.0': [
    'Profilbilder: Such dir im Profil ein Fantasy-Wesen aus oder lade ein eigenes Bild hoch.',
    'Rangliste mit Elo und „Duelle“: deine Bilanz gegen jeden Gegner, samt Angstgegner.',
    'Zuschauer-Link: Freunde und der Fernseher schauen ohne Konto live zu.',
    'Ruhe im Match: TopStack meldet sich erst nach deinem Match, der Bildschirm bleibt an.',
  ],
  '1.0.1': [
    'Neue Siegerehrung: Podest, Krone und Konfetti in den Deckfarben des Siegers.',
    'Kleinere Verbesserungen im Hintergrund für den Draftabend.',
  ],
  '1.0.0': [
    'Turniere: Die Startseite zeigt dein laufendes Turnier, Gold ist immer dein nächster Schritt.',
    'Push: Im Profil aktivieren, dann meldet sich die App, wenn du dran bist.',
    'Feedback geben direkt aus der App, gern mit Screenshot.',
    '„Neues Match“ heißt jetzt „Freies Match“.',
  ],
  '0.9.0': [
    'Die App hat jetzt eine Versionsnummer, unten auf dem Startbildschirm.',
    'Updates kommen automatisch, nach jedem Update steht hier kurz, was neu ist.',
    'Eure Daten werden jede Nacht gesichert, auch außer Haus.',
  ],
};

const SEEN_KEY = 'topstack.seenVersion';

/** Einträge zu einer Version, bei Vorabversionen ersatzweise die der Endversion. */
export function whatsNewEntries(version: string): string[] {
  return WHATS_NEW[version] ?? WHATS_NEW[version.split('-')[0]] ?? [];
}

/**
 * Was soll beim Start angezeigt werden? Beim allerersten Start nichts (es gibt ja kein
 * Update), sonst einmal pro neuer Version, falls es Einträge gibt.
 */
export function pendingWhatsNew(version: string, seen: string | null): string[] {
  if (!version || seen === null || seen === version) return [];
  return whatsNewEntries(version);
}

/**
 * Liest die zuletzt gesehene Version und merkt sich beim ersten Aufruf die aktuelle.
 * Wer die App schon vor der Versionsanzeige genutzt hat (andere `topstack.*`-Einträge
 * vorhanden), bekommt '' zurück und sieht den Hinweis einmal; ganz neue Geräte nicht.
 */
export function readSeenVersion(version: string): string | null {
  try {
    const seen = localStorage.getItem(SEEN_KEY);
    if (seen !== null || !version) return seen;
    const usedBefore = Object.keys(localStorage).some((k) => k.startsWith('topstack.'));
    localStorage.setItem(SEEN_KEY, version);
    return usedBefore ? '' : null;
  } catch {
    return version; // ohne Speicher lieber nie anzeigen als bei jedem Start
  }
}

let startupSeen: string | null = null;

/** Beim App-Start aufrufen (main.tsx): hält fest, welche Version vorher zuletzt lief. */
export function rememberStartupVersion(version: string): void {
  startupSeen = readSeenVersion(version);
}

/** Die beim App-Start gemerkte Version, für den Startbildschirm. */
export function seenAtStartup(): string | null {
  return startupSeen;
}

export function markVersionSeen(version: string): void {
  startupSeen = version;
  try {
    localStorage.setItem(SEEN_KEY, version);
  } catch {
    // ohne Speicher zeigt readSeenVersion den Hinweis gar nicht erst an
  }
}
