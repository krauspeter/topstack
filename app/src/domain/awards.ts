/** Awards (Phase 5, AP-9): Namen, Begründung und Farbe, ohne React. */
import type { AwardInfo } from '../api/types';

/** Reihenfolge wie in der Siegerehrung; „Spieler des Abends“ kommt mit der Abstimmung dazu. */
export const AWARD_NAMES: Record<string, string> = {
  phoenix: 'Phönix',
  unbeaten: 'Ungeschlagen',
  tremble: 'Zitterpartie',
  blitz: 'Blitzsieg',
  marathon: 'Marathon',
  hammer: 'Dampfhammer',
  lucky: 'Glückspilz',
  unlucky: 'Pechvogel',
  rainbow: 'Regenbogen',
  purist: 'Purist',
  player_of_the_night: 'Spieler des Abends',
};

/** Die zehn berechneten Awards, die Admins abschalten können. */
export const SWITCHABLE = ['phoenix', 'unbeaten', 'tremble', 'blitz', 'marathon', 'hammer', 'lucky', 'unlucky', 'rainbow', 'purist'] as const;

/** Was den Award ausmacht, kurz und ohne Namen des Gewinners (der steht darüber). */
export const AWARD_RULES: Record<string, string> = {
  phoenix: 'Spiel gewonnen nach 5 Leben oder weniger',
  unbeaten: 'Kein Match verloren',
  tremble: 'Spiel mit genau 1 Leben gewonnen',
  blitz: 'Kürzestes gewonnenes Spiel, ab 3 Minuten',
  marathon: 'Längstes Spiel des Abends',
  hammer: 'Größter Verlust des Gegners auf einen Schlag',
  lucky: 'Alle W20-Würfe gewonnen, ab 3',
  unlucky: 'Alle W20-Würfe verloren, ab 3',
  rainbow: 'Mit 4 oder 5 Farben unter die ersten drei',
  purist: 'Mit einem einfarbigen Deck gewonnen',
};

const num = (v: unknown): number => (typeof v === 'number' ? v : Number(v) || 0);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

export function minutes(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')} min`;
}

/** Begründung zum Award, z. B. „von 3 Leben zurück“. */
export function awardReason(a: Pick<AwardInfo, 'kind' | 'details'>): string {
  const d = a.details ?? {};
  switch (a.kind) {
    case 'phoenix':
      return `von ${num(d.low)} Leben zurück`;
    case 'unbeaten':
      return num(d.matches) === 1 ? '1 Match ohne Niederlage' : `${num(d.matches)} Matches ohne Niederlage`;
    case 'tremble':
      return 'mit 1 Leben gewonnen';
    case 'blitz':
      return `${minutes(num(d.seconds))} gegen ${str(d.against)}`;
    case 'marathon':
      return `${Math.round(num(d.seconds) / 60)} min`;
    case 'hammer':
      return `${num(d.amount)} auf einen Schlag gegen ${str(d.victim)}`;
    case 'lucky':
      return `${num(d.rolls)} von ${num(d.rolls)} Würfen`;
    case 'unlucky':
      return `0 von ${num(d.rolls)} Würfen`;
    case 'rainbow':
    case 'purist':
      return str(d.colors).split('').join(' ');
    case 'player_of_the_night':
      return num(d.votes) === 1 ? '1 Stimme' : `${num(d.votes)} Stimmen`;
    default:
      return '';
  }
}

/** Manafarbe der Münze: erste Farbe des Decks, sonst Gold. */
export function coinColor(colors: string | null | undefined): 'w' | 'u' | 'b' | 'r' | 'g' | 'gold' {
  const c = (colors ?? '').toLowerCase().split('').find((x) => 'wubrg'.includes(x));
  return (c as 'w' | 'u' | 'b' | 'r' | 'g' | undefined) ?? 'gold';
}

/** Mehrere Gewinner desselben Awards zusammenfassen: „Ben und Eli“. */
export function groupAwards(awards: readonly AwardInfo[]): { kind: string; winners: AwardInfo[] }[] {
  const out: { kind: string; winners: AwardInfo[] }[] = [];
  for (const a of awards) {
    const last = out[out.length - 1];
    if (last && last.kind === a.kind) last.winners.push(a);
    else out.push({ kind: a.kind, winners: [a] });
  }
  return out;
}

export function names(list: readonly string[]): string {
  if (list.length <= 1) return list.join('');
  return `${list.slice(0, -1).join(', ')} und ${list[list.length - 1]}`;
}
