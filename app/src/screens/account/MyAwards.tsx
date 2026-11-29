import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import type { Me, PlayerStats } from '../../api/types';
import { AwardShelf } from '../tournament/Awards';

/** „Deine Awards“ im Profil (Phase 5, AP-9): je Gruppe, in der man mitspielt. */
export function MyAwards({ groups }: { groups: Me['groups'] }) {
  const mine = groups.filter((g) => g.player_id && g.role !== 'viewer');
  const [stats, setStats] = useState<Record<string, PlayerStats>>({});

  useEffect(() => {
    let active = true;
    for (const g of mine) {
      api<PlayerStats>(`/groups/${g.id}/players/${g.player_id}/stats`)
        .then((s) => active && setStats((all) => ({ ...all, [g.id]: s })))
        .catch(() => undefined); // ohne Netz bleibt das Regal einfach weg
    }
    return () => {
      active = false;
    };
    // nur beim Öffnen des Profils laden
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mine.map((g) => g.id).join()]);

  const loaded = mine.filter((g) => stats[g.id]);
  if (loaded.length === 0) return null;
  return (
    <section className="stack" aria-label="Deine Awards">
      <h3>Deine Awards</h3>
      {loaded.map((g) => {
        const s = stats[g.id];
        const empty = (s.awards ?? []).length === 0 && !s.best_of_last_3;
        // Mehrere Gruppen: Name sichtbar darüber; ohne Award nur eine Zeile statt leerer Münzen
        return (
          <div key={g.id} className="stack">
            {loaded.length > 1 && <h4 className="shelf-group">{g.name}</h4>}
            {empty ? (
              <p className="muted small">{loaded.length > 1 ? 'Hier noch keine Awards.' : 'Noch keine Awards. Die gibt es nach dem nächsten Turnier.'}</p>
            ) : (
              <AwardShelf counts={s.awards ?? []} best={s.best_of_last_3} label={loaded.length > 1 ? `Awards in ${g.name}` : 'Awards'} />
            )}
          </div>
        );
      })}
    </section>
  );
}
