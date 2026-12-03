import { useEffect, useState } from 'react';
import { api } from '../api/client';
import type { GameNight } from '../api/types';
import { clock, monthShort, splitNights } from '../domain/poll';

const LONG_WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'] as const;

/** „4 Zusagen, 1 vielleicht“ */
export function promiseLine(n: Pick<GameNight, 'yes' | 'maybe'>): string {
  const yes = n.yes.length === 1 ? '1 Zusage' : `${n.yes.length} Zusagen`;
  return n.maybe.length ? `${yes}, ${n.maybe.length} vielleicht` : yes;
}

/**
 * Nächster Spieleabend auf der Startseite (Design „Spielbrett“, Variante A): Kalenderblatt,
 * Wochentag und Uhrzeit, Ort und Set, Zusagen. Ohne Netz oder ohne Abend erscheint nichts.
 */
export function NextNight({ onOpen }: { onOpen(id: string): void }) {
  const [night, setNight] = useState<GameNight | null>(null);
  useEffect(() => {
    let active = true;
    api<GameNight[]>('/me/game-nights')
      .then((all) => active && Array.isArray(all) && setNight(splitNights(all).upcoming[0] ?? null))
      .catch(() => active && setNight(null));
    return () => {
      active = false;
    };
  }, []);
  if (!night) return null;
  const d = new Date(night.starts_at);
  return (
    <section className="stack next-night" aria-label="Nächster Spieleabend">
      <h2 className="sec-title">Nächster Spieleabend</h2>
      <button className="night-row" onClick={() => onOpen(night.id)}>
        <span className="date-box" aria-hidden="true">
          <span className="db-day">{d.getDate()}</span>
          <span className="db-month">{monthShort(night.starts_at)}</span>
        </span>
        <span className="nr-body">
          <strong>
            {LONG_WEEKDAYS[d.getDay()]}, {clock(night.starts_at)}
          </strong>
          <span className="muted small">{[night.location && `bei ${night.location.replace(/^bei\s+/i, '')}`, night.set_code && `Set ${night.set_code}`].filter(Boolean).join(', ') || 'Ort folgt'}</span>
          <span className="muted small">{promiseLine(night)}</span>
        </span>
      </button>
    </section>
  );
}
