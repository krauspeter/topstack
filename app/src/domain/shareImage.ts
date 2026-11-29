/** Teilen-Bild nach dem Turnier (Phase 5, AP-10): Auswahl und Texte, ohne Canvas. */
import type { AwardInfo, Tournament } from '../api/types';
import { groupAwards, names } from './awards';

export const SHARE_WIDTH = 1080;
export const SHARE_HEIGHT = 1350;

/** Manafarben wie die Tokens in styles.css; das Bild braucht feste Werte. */
export const MANA_HEX: Record<string, string> = {
  w: '#f1e3b5',
  u: '#6aa9e0',
  b: '#b9a2c8',
  r: '#e0715b',
  g: '#6fbf7a',
  c: '#b8b5c4',
  gold: '#e8c26a',
};

/** Welche Awards aufs Bild kommen: höchstens vier, die schönsten zuerst. */
const PRIORITY = ['player_of_the_night', 'phoenix', 'unbeaten', 'blitz', 'hammer', 'tremble', 'marathon', 'rainbow', 'purist', 'lucky', 'unlucky'];

export function pickAwards(awards: readonly AwardInfo[], max = 4): { kind: string; who: string; first: AwardInfo }[] {
  return groupAwards(awards)
    .sort((a, b) => PRIORITY.indexOf(a.kind) - PRIORITY.indexOf(b.kind))
    .slice(0, max)
    .map((g) => ({ kind: g.kind, who: names(g.winners.map((w) => w.display_name)), first: g.winners[0] }));
}

const DATE = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

/** „27.12.2026 · 6 Spieler · 3 Runden“ */
export function subtitle(t: Pick<Tournament, 'held_on' | 'entries' | 'rounds'>): string {
  const players = t.entries.filter((e) => e.status === 'accepted').length;
  const rounds = t.rounds.length;
  return [DATE.format(new Date(`${t.held_on}T12:00:00`)), `${players} Spieler`, rounds === 1 ? '1 Runde' : `${rounds} Runden`].join(' · ');
}

/** „topstack-dsk-2026-12-27.png“ */
export function fileName(t: Pick<Tournament, 'set_code' | 'held_on'>): string {
  const set = t.set_code.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'draft';
  return `topstack-${set}-${t.held_on}.png`;
}

/** Ein Wesen aus dem Sprite als eigenständiges SVG, damit es auf die Leinwand passt. */
export function presetSvg(sprite: string, key: string, color: string): string | null {
  const m = sprite.match(new RegExp(`<symbol id="${key}"[^>]*>([\\s\\S]*?)</symbol>`));
  if (!m) return null;
  const style =
    '.av-f{fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}' +
    '.av-t{fill:none;stroke:currentColor;stroke-width:1.2;stroke-linecap:round;stroke-linejoin:round;opacity:.85}' +
    '.av-s{fill:currentColor;stroke:none}.av-soft{fill:currentColor;stroke:none;opacity:.16}' +
    '.av-bg{fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;opacity:.3}';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="256" height="256" color="${color}" style="color:${color}"><style>${style}</style>${m[1]}</svg>`;
}
