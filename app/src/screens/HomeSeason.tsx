import { useEffect, useState } from 'react';
import { api } from '../api/client';
import type { Leaderboard, SeasonInfo } from '../api/types';
import { currentSeason, seasonSummary, type SeasonSummary } from '../domain/home';
import { eloText, sparkPath } from '../domain/elo';

/**
 * Saison-Karte auf der Startseite (Entwurf 3 „Mischung“): Platz, Punkte und Elo aus der
 * Rangliste der laufenden Saison, darunter der Elo-Verlauf. Tippen führt zur Rangliste.
 * Ohne Netz, ohne Spieler oder ohne Turnier in der Saison erscheint nichts.
 */
export function SeasonCard({ groupId, playerId, onOpen }: { groupId: string; playerId: string | null; onOpen(): void }) {
  const [data, setData] = useState<{ title: string; s: SeasonSummary } | null>(null);

  useEffect(() => {
    if (!playerId) return setData(null);
    let active = true;
    (async () => {
      const seasons = await api<SeasonInfo[]>(`/groups/${groupId}/seasons`).catch(() => [] as SeasonInfo[]);
      const season = currentSeason(Array.isArray(seasons) ? seasons : []);
      const board = await api<Leaderboard>(`/groups/${groupId}/leaderboard${season ? `?season=${season.id}` : ''}`);
      const s = seasonSummary(board?.rows ?? [], playerId);
      if (active) setData(s ? { title: season ? `Deine Saison ${season.name}` : 'Deine Bilanz', s } : null);
    })().catch(() => active && setData(null));
    return () => {
      active = false;
    };
  }, [groupId, playerId]);

  if (!data) return null;
  const { title, s } = data;
  const elo = s.elo !== null ? eloText(s.elo) : '–';
  const line = s.trend.length > 1 ? sparkPath(s.trend, 316, 40) : '';
  return (
    <button
      type="button"
      className="season-card"
      onClick={onOpen}
      aria-label={`${title}: Platz ${s.rank} von ${s.of}, ${s.points} Punkte, Elo ${elo}. Zur Rangliste`}
    >
      <span className="sc-head" aria-hidden="true">
        <span>{title}</span>
        <span className="sc-link">
          Rangliste
          <svg viewBox="0 0 24 24">
            <path d="m9 6 6 6-6 6" />
          </svg>
        </span>
      </span>
      <span className="sc-tiles" aria-hidden="true">
        <span>
          <b>{s.rank}.</b>
          <small>Platz von {s.of}</small>
        </span>
        <span>
          <b>{s.points}</b>
          <small>Punkte</small>
        </span>
        <span>
          <b>{elo}</b>
          <small>Elo</small>
        </span>
      </span>
      {line && (
        <svg className="sc-spark" viewBox="-2 -2 320 44" preserveAspectRatio="none" aria-hidden="true">
          <path d={line} />
        </svg>
      )}
    </button>
  );
}
