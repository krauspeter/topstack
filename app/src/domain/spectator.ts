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
