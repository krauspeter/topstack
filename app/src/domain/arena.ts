/** Arena und Tisch-Modus (Phase 5, AP-11): Zeiten, Duell-Text und Ticker, ohne React. */
import type { DuelInfo, TickerItem } from '../api/types';
import { AWARD_NAMES, minutes, names } from './awards';

/** Restzeit eines Matches in ms, `null` ohne Zeitlimit oder vor dem Start. */
export function remaining(startedAt: string | null | undefined, limitMin: number | null | undefined, now: number): number | null {
  if (!startedAt || !limitMin) return null;
  return Date.parse(startedAt) + limitMin * 60_000 - now;
}

/** „27:14“ (bei einer Stunde und mehr „1:02:05“); negative Zeit als „+3:10“. */
export function clockText(ms: number): string {
  const sign = ms < 0 ? '+' : '';
  const s = Math.floor(Math.abs(ms) / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${sign}${h}:${String(m).padStart(2, '0')}:${sec}` : `${sign}${m}:${sec}`;
}

/** Ab 10 Minuten Restzeit rot. */
export const LOW_TIME_MS = 10 * 60_000;

/** „Dana führt 5:3“, „2:2 im Duell“ oder „Erstes Duell“ aus Sicht der Paarung. */
export function duelText(d: DuelInfo, a: string, b: string): string {
  const played = d.wins_a + d.wins_b + d.draws;
  if (played === 0) return 'Erstes Duell';
  const draws = d.draws ? ` (${d.draws} unentschieden)` : '';
  if (d.wins_a === d.wins_b) return `${d.wins_a}:${d.wins_b} im Duell${draws}`;
  return d.wins_a > d.wins_b ? `${a} führt ${d.wins_a}:${d.wins_b}${draws}` : `${b} führt ${d.wins_b}:${d.wins_a}${draws}`;
}

const num = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0);

/** Ein Eintrag im Award-Ticker als kurzer Satz, z. B. „Phönix möglich: Anna steht bei 4“. */
export function tickerText(i: TickerItem): { lead: string; who: string; rest: string } {
  const who = names(i.names.length > 3 ? [...i.names.slice(0, 3), `${i.names.length - 3} weitere`] : i.names);
  const d = i.details ?? {};
  if (i.possible) return { lead: `${AWARD_NAMES[i.kind]} möglich:`, who, rest: `steht bei ${num(d.life)}` };
  switch (i.kind) {
    case 'unbeaten':
      return { lead: 'Noch ungeschlagen:', who, rest: '' };
    case 'blitz':
      return { lead: 'Blitzsieg bisher:', who, rest: minutes(num(d.seconds)) };
    case 'marathon':
      return { lead: 'Marathon bisher:', who, rest: `${Math.round(num(d.seconds) / 60)} min` };
    case 'hammer':
      return { lead: 'Dampfhammer:', who, rest: `${num(d.amount)} auf einen Schlag` };
    case 'phoenix':
      return { lead: 'Phönix:', who, rest: `von ${num(d.low)} Leben zurück` };
    case 'tremble':
      return { lead: 'Zitterpartie:', who, rest: 'mit 1 Leben gewonnen' };
    case 'lucky':
      return { lead: 'Glückspilz bisher:', who, rest: `${num(d.rolls)} von ${num(d.rolls)} Würfen` };
    case 'unlucky':
      return { lead: 'Pechvogel bisher:', who, rest: `0 von ${num(d.rolls)} Würfen` };
    default:
      return { lead: `${AWARD_NAMES[i.kind] ?? i.kind}:`, who, rest: '' };
  }
}
