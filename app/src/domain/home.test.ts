import { describe, expect, it } from 'vitest';
import type { LeaderboardRow, Standing, TournamentSummary } from '../api/types';
import { currentSeason, greeting, lastFinished, lastNightLine, seasonSummary } from './home';

const row = (player_id: string, rank: number, extra: Partial<LeaderboardRow> = {}): LeaderboardRow => ({
  rank,
  player_id,
  display_name: player_id,
  kind: 'member',
  tournaments: 2,
  wins: 1,
  ranking_points: 20 - rank,
  match_points: 9,
  avg_match_points: 4.5,
  ...extra,
});

describe('greeting', () => {
  it.each([
    [7, 'Guten Morgen'],
    [12, 'Hallo'],
    [19, 'Guten Abend'],
    [2, 'Guten Abend'],
  ])('%i Uhr: %s', (h, text) => {
    expect(greeting(new Date(2026, 11, 5, h))).toBe(text);
  });
});

describe('currentSeason', () => {
  it('nimmt die laufende Saison, sonst keine', () => {
    const s = { id: 's1', name: '2026', starts_on: '2026-01-01', ends_on: '2026-12-31', current: false };
    expect(currentSeason([s])).toBeNull();
    expect(currentSeason([s, { ...s, id: 's2', name: '2027', current: true }])?.name).toBe('2027');
  });
});

describe('seasonSummary', () => {
  const rows = [row('p-dana', 1), row('p-anna', 2, { elo: 1512.4, elo_trend: [1500, 1490, 1512.4] }), row('p-ben', 3)];

  it('eigene Zeile mit Platz, Punkten und Elo', () => {
    expect(seasonSummary(rows, 'p-anna')).toEqual({ rank: 2, of: 3, points: 18, elo: 1512.4, trend: [1500, 1490, 1512.4] });
  });

  it('ohne Spieler oder ohne Turnier in der Saison nichts', () => {
    expect(seasonSummary(rows, null)).toBeNull();
    expect(seasonSummary(rows, 'p-chris')).toBeNull();
    expect(seasonSummary([row('p-anna', 1, { tournaments: 0 })], 'p-anna')).toBeNull();
  });

  it('alter Server ohne Elo', () => {
    expect(seasonSummary([row('p-anna', 1)], 'p-anna')).toMatchObject({ elo: null, trend: [] });
  });
});

describe('lastFinished', () => {
  const t = (id: string, status: TournamentSummary['status'], held_on: string, finished_at?: string): TournamentSummary => ({
    id,
    set_code: 'DSK',
    status,
    held_on,
    players: 6,
    finished_at,
  });

  it('das zuletzt beendete Turnier, laufende zählen nicht', () => {
    const list = [t('a', 'finished', '2026-10-01'), t('b', 'running', '2026-12-01'), t('c', 'finished', '2026-11-27', '2026-11-27T23:00:00Z')];
    expect(lastFinished(list)?.id).toBe('c');
    expect(lastFinished([t('b', 'running', '2026-12-01')])).toBeNull();
  });
});

describe('lastNightLine', () => {
  const standing = (display_name: string, final_place: number | null) => ({ display_name, final_place }) as Standing;

  it('Set, Datum und Sieger', () => {
    expect(lastNightLine({ set_code: 'DSK', held_on: '2026-11-27', standings: [standing('Ben', 2), standing('Dana', 1)] })).toBe(
      'Letzter: DSK-Draft am 27.11., Dana gewinnt',
    );
  });

  it('ohne Sieger nur Set und Datum', () => {
    expect(lastNightLine({ set_code: 'MKM', held_on: '2026-03-05', standings: [] })).toBe('Letzter: MKM-Draft am 05.03.');
  });
});

describe('lastNightLine nach Turnierart (Phase 7, AP-3)', () => {
  it('Sealed und Cube statt „Draft“', () => {
    expect(lastNightLine({ set_code: 'DSK', held_on: '2026-12-27', standings: [], format: 'sealed' })).toBe('Letzter: DSK-Sealed am 27.12.');
    expect(lastNightLine({ set_code: 'Peters Cube', held_on: '2026-12-27', standings: [], format: 'draft', variant: 'cube' })).toBe(
      'Letzter: Cube-Draft Peters Cube am 27.12.',
    );
  });
});
