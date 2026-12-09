/**
 * Tour durch die App (v1.2.1, Entwurf A „Lichtkegel“, 03.12.2026): kurze Hinweise auf der
 * Startseite. Angemeldet startet sie einmal von selbst auf einem neuen Gerät; wer TopStack schon
 * hat, bekommt sie einmal beim Update angeboten. Danach nur über „Tour starten“ im Profil.
 */

export type TourKind = 'member' | 'guest';

export interface TourStep {
  /** Ziel auf der Seite (`data-tour`); ohne Ziel steht der Text in der Mitte. */
  at: string | null;
  title: string;
  text: string;
}

export const MEMBER_STEPS: TourStep[] = [
  { at: null, title: 'Willkommen bei TopStack', text: 'In einer Minute zeige ich dir, wo was ist. Du kannst jederzeit überspringen.' },
  { at: 'match', title: 'Freies Match', text: 'Der Life-Tracker für jedes Spiel: Lebenspunkte, Würfeln, wer anfängt. Läuft auch ohne Netz.' },
  { at: 'termine', title: 'Termine', text: 'Spieleabende planen: Umfrage starten, im Raster abstimmen, in WhatsApp teilen. Am Abend teilt ihr hier auch die Ausgaben.' },
  { at: 'turnier', title: 'Turnier', text: 'Draft, Cube oder Sealed starten, Ergebnisse eintragen. Freunde schauen per Link oder am Fernseher zu.' },
  { at: 'rangliste', title: 'Rangliste', text: 'Punkte der Saison, Elo und deine Bilanz gegen jeden Gegner.' },
  { at: 'profil', title: 'Profil', text: 'Profilbild, Push einschalten, Spieleabende im Kalender, PayPal.me. Hier startest du die Tour auch erneut.' },
  { at: null, title: 'Fertig', text: 'Viel Spaß! Fragen oder Ideen schickst du über „Feedback geben“ auf der Startseite.' },
];

export const GUEST_STEPS: TourStep[] = [
  { at: 'match', title: 'Freies Match', text: 'Der Life-Tracker für jedes Spiel: Lebenspunkte, Würfeln, wer anfängt. Läuft ohne Konto und ohne Netz.' },
  { at: 'seating', title: 'Draftplätze auslosen', text: 'Lost aus, wer an welchem Platz sitzt und in welche Richtung gepasst wird.' },
  { at: 'login', title: 'Turniere und Rangliste', text: 'Mit einer Einladung deiner Gruppe meldest du dich hier an. Dann gibt es Turniere, Termine und die Rangliste.' },
];

export function stepsFor(kind: TourKind): TourStep[] {
  return kind === 'member' ? MEMBER_STEPS : GUEST_STEPS;
}

/** Steigt, wenn sich die Tour so ändert, dass alle sie noch einmal sehen sollen. */
export const TOUR_VERSION = 1;
const KEY: Record<TourKind, string> = { member: 'topstack.tourSeen', guest: 'topstack.tourGuestSeen' };

export function tourSeen(kind: TourKind): number {
  try {
    return Number(localStorage.getItem(KEY[kind]) ?? 0) || 0;
  } catch {
    return TOUR_VERSION; // ohne Speicher lieber keine Tour als bei jedem Start
  }
}

export function markTourSeen(kind: TourKind): void {
  try {
    localStorage.setItem(KEY[kind], String(TOUR_VERSION));
  } catch {
    // ohne Speicher erscheint die Tour ohnehin nicht von selbst
  }
}

/**
 * Was beim Öffnen der Startseite passiert. `seenVersion` ist die vor diesem Start zuletzt
 * gesehene App-Version (`null` = ganz neues Gerät).
 * - angemeldet, neues Gerät: Tour startet
 * - angemeldet, App schon im Einsatz: Tour wird einmal angeboten (statt „Was ist neu“)
 * - ohne Konto, neues Gerät: kurze Tour zum Life-Tracker
 */
export function tourAction(signedIn: boolean, seenVersion: string | null, seen: number): 'start' | 'offer' | null {
  if (seen >= TOUR_VERSION) return null;
  if (signedIn) return seenVersion === null ? 'start' : 'offer';
  return seenVersion === null ? 'start' : null;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Karte oben oder unten? Unten, außer das Ziel läge darunter verdeckt. */
export function sheetPlacement(target: Box | null, viewportHeight: number, sheetHeight: number, bottomGap: number): 'top' | 'bottom' {
  if (!target) return 'bottom';
  const sheetTop = viewportHeight - bottomGap - sheetHeight;
  const overlaps = target.y + target.h > sheetTop - 12 && target.y < viewportHeight - bottomGap;
  const isTab = target.y > viewportHeight - bottomGap - 8;
  return overlaps && !isTab ? 'top' : 'bottom';
}
