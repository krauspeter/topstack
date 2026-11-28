/** Zuschauer-Link (Phase 5, AP-7): Texte und Adressen ohne React. */

const TIME = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
const DAY = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit' });

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** „bis morgen 06:00“, „bis heute 06:00“ oder „bis 28.12. 06:00“, in der Zeit des Geräts. */
export function validUntil(expiresAt: string, now: Date = new Date()): string {
  const end = new Date(expiresAt);
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const day = dayKey(end) === dayKey(now) ? 'heute' : dayKey(end) === dayKey(tomorrow) ? 'morgen' : DAY.format(end);
  return `bis ${day} ${TIME.format(end)}`;
}

/** Token aus einem Pfad wie `/zuschauen/<token>`. */
export function tokenFromPath(pathname: string): string {
  return decodeURIComponent(pathname.slice('/zuschauen/'.length).split('/')[0] ?? '');
}

/** Ergebnis von „Auf Fernseher zeigen“ (Presentation API in Chrome). */
export type CastOutcome = 'started' | 'unsupported' | 'none' | 'aborted';

/**
 * Fehler der Presentation API einordnen: `NotFoundError` = kein Fernseher gefunden,
 * `NotAllowedError`/`AbortError` = Auswahl geschlossen, alles andere = Browser kann es nicht.
 */
export function castOutcome(error: unknown): CastOutcome {
  const name = typeof error === 'object' && error !== null && 'name' in error ? String(error.name) : '';
  if (name === 'NotFoundError') return 'none';
  if (name === 'NotAllowedError' || name === 'AbortError') return 'aborted';
  return 'unsupported';
}

/** Kurzer Text zum Ergebnis; `installed` = TopStack läuft als installierte App vom Startbildschirm. */
export function castMessage(outcome: CastOutcome, installed: boolean): string {
  switch (outcome) {
    case 'started':
      return 'Läuft auf dem Fernseher.';
    case 'none':
      return 'Kein Fernseher gefunden. Google TV oder Chromecast einschalten, im selben WLAN sein und noch einmal tippen, oder einen der Wege unten nehmen.';
    case 'aborted':
      return 'Abgebrochen.';
    case 'unsupported':
      return installed
        ? 'Die installierte App kann nicht direkt streamen. Nimm einen der Wege unten oder öffne den Link in Chrome.'
        : 'Dieser Browser kann nicht direkt streamen. Nimm einen der Wege unten.';
  }
}
