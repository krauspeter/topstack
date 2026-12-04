import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import type { Me, PlayerStats } from '../../api/types';
import { Avatar } from '../../Avatar';
import { ratesByColor } from '../../domain/colorRates';
import { choiceName } from '../../domain/colors';
import { eloText } from '../../domain/elo';
import { useActiveGroup } from '../../store/activeGroup';
import { StatTile } from '../leaderboard/Leaderboard';

const ROLES: Record<Me['groups'][number]['role'], string> = { admin: 'Admin', member: 'Mitglied', viewer: 'Zuschauer' };

/** Einträge der Sprungliste: Ziel-ID im Profil und Beschriftung. */
export const PROFILE_LINKS = [
  { id: 'profil-name', label: 'Name und Lieblingsfarben' },
  { id: 'profil-bild', label: 'Profilbild' },
  { id: 'profil-push', label: 'Benachrichtigungen' },
  { id: 'profil-kalender', label: 'Kalender abonnieren' },
  { id: 'profil-gruppen', label: 'Gruppen und Mitglieder' },
  { id: 'profil-hilfe', label: 'Tour und Hilfe' },
] as const;

/**
 * Kopf des Profils (Design „Spielbrett“): Profilbild, Name und Gruppe, drei Kacheln aus der
 * aktiven Gruppe und die Siegquote je Farbe. Ohne Netz oder ohne Spieler nur der Kopf.
 */
export function ProfileHead({ me }: { me: Me }) {
  const [group] = useActiveGroup(me.groups);
  const [stats, setStats] = useState<PlayerStats | null>(null);
  const playerId = group?.player_id ?? null;

  useEffect(() => {
    if (!group || !playerId) return setStats(null);
    let active = true;
    api<PlayerStats>(`/groups/${group.id}/players/${playerId}/stats`)
      // Nur eine vollständige Statistik zeigen; alte Server oder Fehlerantworten fallen weg
      .then((s) => active && setStats(s && typeof s.tournaments === 'number' ? s : null))
      .catch(() => active && setStats(null));
    return () => {
      active = false;
    };
  }, [group, playerId]);

  const rates = stats ? ratesByColor(stats.with_colors ?? []) : [];
  return (
    <section className="profile-head" aria-label="Dein Profil">
      <div className="ph-top">
        <Avatar avatar={me.avatar} name={me.display_name} colors={me.favorite_colors || null} size={72} />
        <div className="ph-name">
          <strong>{me.display_name}</strong>
          {group && (
            <span className="muted small">
              {group.name}, {ROLES[group.role]}
            </span>
          )}
        </div>
      </div>
      {stats && (
        <div className="stat-tiles">
          <StatTile value={stats.tournaments} label={stats.tournaments === 1 ? 'Turnier' : 'Turniere'} />
          <StatTile value={stats.tournament_wins} label={stats.tournament_wins === 1 ? 'Turniersieg' : 'Turniersiege'} />
          <StatTile value={stats.elo !== undefined ? eloText(stats.elo) : '–'} label="Elo" />
        </div>
      )}
      {rates.length > 0 && (
        <section className="stack" aria-label="Siegquote nach Farbe">
          <h3 className="sec-title">Siegquote nach Farbe</h3>
          <ul className="color-rates">
            {rates.map((r) => {
              // helle Manafarben wie auf den Award-Münzen, damit auch Schwarz auf Braun sichtbar bleibt
              const tone = `var(--mana-${r.color.toLowerCase()})`;
              return (
                <li key={r.color} aria-label={`${choiceName(r.color)}: ${r.rate} % aus ${r.matches} Matches`}>
                  <i className="pip" style={{ background: tone }}>
                    {r.color}
                  </i>
                  <span className="track">
                    <span style={{ width: `${r.rate}%`, background: tone }} />
                  </span>
                  <span className="pct">{r.rate} %</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <nav className="link-list" aria-label="Einstellungen">
        {PROFILE_LINKS.map((l) => (
          <button
            key={l.id}
            type="button"
            onClick={() => document.getElementById(l.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          >
            <span>{l.label}</span>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m9 6 6 6-6 6" />
            </svg>
          </button>
        ))}
      </nav>
    </section>
  );
}
