import type { AwardInfo, Entry } from '../../api/types';
import { AWARD_NAMES, awardReason, coinColor, groupAwards, names } from '../../domain/awards';

/** Linien-Icons der Awards (eigene Zeichnung, Entwurf vom 29.11.2026), in currentColor. */
const PATHS: Record<string, string[]> = {
  phoenix: [
    'M16 29c-5 0-8-3.5-8-8 0-4 3-6 3-10 2 2 3 4 3 6 1-3 3-6 2-11 4 3 8 8 8 14 0 5-3 9-8 9z',
    'M16 29c-2 0-3.5-1.6-3.5-3.6 0-2 1.5-3 1.5-5 1.5 1 3.5 2.7 3.5 5 0 2-.5 3.6-1.5 3.6z',
  ],
  tremble: ['M16 27S5 20 5 12.5A5.5 5.5 0 0 1 16 9a5.5 5.5 0 0 1 11 3.5C27 20 16 27 16 27z', 'M14.5 13.5 16.5 12v8', 'M2 10l2 1M2 15h2M30 10l-2 1M30 15h-2'],
  blitz: ['M18 3 7 18h8l-2 11 12-16h-8z'],
  marathon: ['M9 4h14M9 28h14M10 4c0 7 6 8 6 12s-6 5-6 12M22 4c0 7-6 8-6 12s6 5 6 12', 'M12.5 26c1-2 2.4-3 3.5-3s2.5 1 3.5 3z'],
  hammer: ['M6 10l8-6 5 5-8 6z', 'M13 13l13 13', 'M5 22l3 2M3 17l3 1'],
  unbeaten: ['M16 3l10 4v8c0 7-5 11-10 14C11 26 6 22 6 15V7z', 'M11 16l3.5 3.5L21 12'],
  lucky: ['M16 3l11 6.5v13L16 29 5 22.5v-13z', 'M5 9.5l11 6.5 11-6.5M16 16v13', 'M16 7.6l.9 1.9 2 .3-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.3z'],
  unlucky: ['M9 18a5 5 0 0 1 .8-9.9A7 7 0 0 1 23 9.5 4.5 4.5 0 0 1 23 18z', 'M11 22l-1 3M16 22l-1 3M21 22l-1 3'],
  rainbow: ['M3 25a13 13 0 0 1 26 0', 'M7 25a9 9 0 0 1 18 0', 'M11 25a5 5 0 0 1 10 0'],
  purist: ['M16 3c4 6 9 11 9 16a9 9 0 0 1-18 0c0-5 5-10 9-16z', 'M12 20a4 4 0 0 0 4 4'],
  player_of_the_night: ['M16 3l3.8 8 8.7 1.1-6.4 6 1.7 8.6L16 22.5l-7.8 4.2 1.7-8.6-6.4-6 8.7-1.1z'],
  best_of_last_3: ['M6 27h20M8 27V17h5v10M13.5 27V11h5v16M19 27V20h5v7', 'M16 3l1.2 2.5 2.7.4-2 1.9.5 2.7L16 9.2l-2.4 1.3.5-2.7-2-1.9 2.7-.4z'],
};

export function AwardIcon({ kind }: { kind: string }) {
  return (
    <svg className="award-icon" viewBox="0 0 32 32" aria-hidden="true">
      {(PATHS[kind] ?? PATHS.player_of_the_night).map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

/** Münze im Stil A: Goldrand, Linie in der Manafarbe des Gewinners. */
export function AwardCoin({ kind, color = 'gold', size = 58 }: { kind: string; color?: string; size?: number }) {
  return (
    <span className={`award-coin coin-${color}`} style={{ width: size, height: size, padding: Math.round(size * 0.22) }}>
      <AwardIcon kind={kind} />
    </span>
  );
}

/** „Awards des Abends“ in der Siegerehrung (Phase 5, AP-9). */
export function AwardsOfTheNight({ awards, entries }: { awards: readonly AwardInfo[]; entries: readonly Entry[] }) {
  if (awards.length === 0) return null;
  const colorsOf = (id: string) => entries.find((e) => e.player_id === id)?.colors ?? null;
  return (
    <section className="awards" aria-label="Awards des Abends" data-testid="awards">
      <h3>Awards des Abends</h3>
      <ul className="award-grid">
        {groupAwards(awards).map(({ kind, winners }) => {
          const who = names(winners.map((w) => w.display_name));
          const reason = awardReason(winners[0]);
          return (
            <li key={kind} className="award" aria-label={`${AWARD_NAMES[kind] ?? kind}: ${who}`}>
              <AwardCoin kind={kind} color={winners.length === 1 ? coinColor(colorsOf(winners[0].player_id)) : 'gold'} />
              <b>{AWARD_NAMES[kind] ?? kind}</b>
              <span className="award-who">{who}</span>
              {reason && <span className="award-reason">{reason}</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
