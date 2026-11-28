/** Ruhe im Match (Phase 5, AP-13, N-06): Hinweis „Nicht stören“, nur ohne React. */

const KEY = 'topstack.dnd-hint';
/** Match, für das der Hinweis schon kam: nach Neuladen nicht noch einmal. */
const SEEN = 'topstack.dnd-hint-seen';

export type Platform = 'iphone' | 'android' | 'other';

export function platformOf(userAgent: string): Platform {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'iphone';
  if (/Android/i.test(userAgent)) return 'android';
  return 'other';
}

/** Anleitung je Gerät; das eigene Gerät zuerst. */
export function dndSteps(platform: Platform): { device: string; text: string }[] {
  const android = { device: 'Android', text: 'Von oben nach unten wischen und „Nicht stören“ antippen.' };
  const iphone = { device: 'iPhone', text: 'Kontrollzentrum öffnen (rechts oben nach unten wischen), „Fokus“ und dann „Nicht stören“ antippen.' };
  return platform === 'iphone' ? [iphone, android] : [android, iphone];
}

/**
 * Einmal pro Match, bis „Nicht mehr zeigen“ (gilt auf diesem Gerät). Ohne Speicher erscheint
 * der Hinweis eben wieder.
 */
export function dndHintWanted(matchId: string, storage: Pick<Storage, 'getItem'> | null = safeStorage()): boolean {
  try {
    return storage?.getItem(KEY) !== 'off' && storage?.getItem(SEEN) !== matchId;
  } catch {
    return true;
  }
}

export function dndHintSeen(matchId: string, storage: Pick<Storage, 'setItem'> | null = safeStorage()): void {
  try {
    storage?.setItem(SEEN, matchId);
  } catch {
    // ohne Speicher: kommt nach dem Neuladen noch einmal
  }
}

export function hideDndHint(storage: Pick<Storage, 'setItem'> | null = safeStorage()): void {
  try {
    storage?.setItem(KEY, 'off');
  } catch {
    // privater Modus: dann eben beim nächsten Match noch einmal
  }
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
