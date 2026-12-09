import type { LeaderboardRow, SeasonInfo, Tournament, TournamentSummary } from '../api/types';
import { tournamentKind } from './format';

/** Gruß nach Tageszeit (Startseite, Entwurf 3). */
export function greeting(now: Date): string {
  const h = now.getHours();
  if (h >= 5 && h < 11) return 'Guten Morgen';
  if (h >= 11 && h < 18) return 'Hallo';
  return 'Guten Abend';
}

/** Die laufende Saison, sonst keine (dann zählt die Rangliste gesamt). */
export function currentSeason(seasons: readonly SeasonInfo[]): SeasonInfo | null {
  return seasons.find((s) => s.current) ?? null;
}

export interface SeasonSummary {
  rank: number;
  of: number;
  points: number;
  elo: number | null;
  trend: number[];
}

/** Eigene Zeile der Rangliste als Kacheln; ohne Turnier in der Saison `null`. */
export function seasonSummary(rows: readonly LeaderboardRow[], playerId: string | null | undefined): SeasonSummary | null {
  const row = playerId ? rows.find((r) => r.player_id === playerId) : undefined;
  if (!row || row.tournaments === 0) return null;
  return {
    rank: row.rank,
    of: rows.length,
    points: row.ranking_points,
    elo: typeof row.elo === 'number' ? row.elo : null,
    trend: row.elo_trend ?? [],
  };
}

/** Das zuletzt beendete Turnier der Gruppe (eingespielte Altdaten zählen mit). */
export function lastFinished(list: readonly TournamentSummary[]): TournamentSummary | null {
  const time = (t: TournamentSummary) => Date.parse(t.finished_at ?? t.held_on) || 0;
  return [...list].filter((t) => t.status === 'finished').sort((a, b) => time(b) - time(a))[0] ?? null;
}

/** „Letzter: DSK-Draft am 27.11., Dana gewinnt“ (Sealed: „DSK-Sealed“); ohne bekannten Sieger ohne den Nachsatz. */
export function lastNightLine(t: Pick<Tournament, 'set_code' | 'held_on' | 'standings' | 'format' | 'variant'>): string {
  const [, m, d] = t.held_on.slice(0, 10).split('-');
  const winner = t.standings.find((s) => s.final_place === 1)?.display_name;
  const base = `Letzter: ${tournamentKind(t)} am ${d}.${m}.`;
  return winner ? `${base}, ${winner} gewinnt` : base;
}
