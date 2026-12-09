import { useState } from 'react';
import type { AwardInfo, Entry, VoteInfo } from '../../api/types';
import { Avatar } from '../../Avatar';
import { validUntil } from '../../domain/spectator';
import { AWARD_NAMES, awardReason, coinColor, groupAwards, names } from '../../domain/awards';

/** Linien-Icons der Awards (eigene Zeichnung, Entwurf vom 29.11.2026), in currentColor. */
export const AWARD_PATHS: Record<string, string[]> = {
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
      {(AWARD_PATHS[kind] ?? AWARD_PATHS.player_of_the_night).map((d) => (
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
      <h3 className="sec-title">Awards des Abends</h3>
      <ul className="award-list">
        {groupAwards(awards).map(({ kind, winners }) => {
          const who = names(winners.map((w) => w.display_name));
          const reason = awardReason(winners[0]);
          return (
            <li key={kind} className="award" aria-label={`${AWARD_NAMES[kind] ?? kind}: ${who}`}>
              <AwardCoin kind={kind} size={40} color={winners.length === 1 ? coinColor(colorsOf(winners[0].player_id)) : 'gold'} />
              <span className="award-text">
                <b>{AWARD_NAMES[kind] ?? kind}</b>
                {reason && <span className="award-reason">{reason}</span>}
              </span>
              <span className="award-who">{who}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * Abstimmung „Spieler des Abends“ (AP-9): eine Stimme, nicht für sich selbst, änderbar bis
 * 6 Uhr. Gold nur auf „stimmen“, solange die Auswahl noch nicht abgegeben ist.
 */
export function VoteCard({
  vote,
  entries,
  busy,
  onVote,
}: {
  vote: VoteInfo;
  entries: readonly Entry[];
  busy: boolean;
  onVote(playerId: string): void;
}) {
  const [choice, setChoice] = useState<string | null>(vote.my_vote);
  if (!vote.open) return null;
  const others = entries.filter((e) => e.status === 'accepted' && !e.is_me);
  const chosen = others.find((e) => e.player_id === choice) ?? null;
  const mine = others.find((e) => e.player_id === vote.my_vote) ?? null;
  const progress = `${vote.voted} von ${vote.eligible} haben abgestimmt.`;
  if (!vote.can_vote) {
    return (
      <p className="muted small" data-testid="vote-progress">
        Abstimmung „Spieler des Abends“ läuft {validUntil(vote.closes_at)}. {progress}
      </p>
    );
  }
  return (
    <section className="card stack vote-card" aria-label="Spieler des Abends">
      <div className="vote-head">
        <AwardCoin kind="player_of_the_night" size={40} />
        <h2>Spieler des Abends</h2>
      </div>
      <p className="muted small">
        Eine Stimme, nicht für dich selbst. Läuft {validUntil(vote.closes_at)}, danach steht es in der Siegerehrung.
      </p>
      <div className="vote-grid" role="radiogroup" aria-label="Wen wählst du?">
        {others.map((e) => (
          <button
            key={e.player_id}
            type="button"
            role="radio"
            aria-checked={choice === e.player_id}
            className={choice === e.player_id ? 'vote-option on' : 'vote-option'}
            onClick={() => setChoice(e.player_id)}
          >
            <Avatar avatar={e.avatar} name={e.display_name} colors={e.colors} size={32} />
            <span>{e.display_name}</span>
          </button>
        ))}
      </div>
      {chosen && choice !== vote.my_vote ? (
        <button className="btn primary big" disabled={busy} onClick={() => onVote(chosen.player_id)}>
          Für {chosen.display_name} stimmen
        </button>
      ) : null}
      <p className="muted small" role="status">
        {mine ? `Deine Stimme: ${mine.display_name}. ` : ''}
        {progress} Das Ergebnis kommt, wenn alle abgestimmt haben.
      </p>
    </section>
  );
}

const SHELF = ['phoenix', 'unbeaten', 'player_of_the_night', 'blitz', 'tremble', 'marathon', 'hammer', 'lucky', 'unlucky', 'rainbow', 'purist'];

/**
 * Award-Regal (AP-9): alle Awards mit Anzahl, noch nicht erreichte blass; darüber der
 * Langzeit-Titel „Bester der letzten 3 Turniere“, wenn der Spieler ihn hält.
 */
export function AwardShelf({
  counts,
  best,
  label = 'Awards',
}: {
  counts: readonly { key: string; count: number }[];
  best?: { places: number[]; average: number } | null;
  label?: string;
}) {
  const n = new Map(counts.map((c) => [c.key, c.count]));
  return (
    <section className="stack award-shelf" aria-label={label}>
      {best && (
        <div className="best3" data-testid="best-of-3">
          <AwardCoin kind="best_of_last_3" size={44} />
          <div>
            <b>Bester der letzten 3 Turniere</b>
            <p className="muted small">
              Plätze {best.places.join(', ')} · Schnitt {best.average.toLocaleString('de-DE', { maximumFractionDigits: 2 })}
            </p>
          </div>
        </div>
      )}
      <ul className="shelf-grid">
        {SHELF.map((kind) => {
          const count = n.get(kind) ?? 0;
          return (
            <li key={kind} className={count ? 'shelf-item' : 'shelf-item off'} aria-label={`${AWARD_NAMES[kind]}: ${count}`}>
              <AwardCoin kind={kind} size={46} />
              <span className="shelf-count">{count || '–'}</span>
              <span className="shelf-name">{AWARD_NAMES[kind]}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
