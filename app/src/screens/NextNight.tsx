import { useEffect, useState } from 'react';
import { api } from '../api/client';
import type { GameNight, Tournament, TournamentSummary } from '../api/types';
import { lastFinished, lastNightLine } from '../domain/home';
import { nightKind } from '../domain/format';
import { clock, monthShort, splitNights } from '../domain/poll';

const LONG_WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'] as const;

/** „4 Zusagen, 1 vielleicht“ */
export function promiseLine(n: Pick<GameNight, 'yes' | 'maybe'>): string {
  const yes = n.yes.length === 1 ? '1 Zusage' : `${n.yes.length} Zusagen`;
  return n.maybe.length ? `${yes}, ${n.maybe.length} vielleicht` : yes;
}

/**
 * Nächster Spieleabend auf der Startseite (Design „Spielbrett“, Variante A): Kalenderblatt,
 * Wochentag und Uhrzeit, Ort und Set, Zusagen. Ist keiner geplant, steht dort ein leerer
 * Rahmen mit dem letzten Abend und, für Mitglieder, „Umfrage“ (Entwurf 3). Ohne Netz nichts.
 */
export function NextNight({ onOpen, groupId, onPoll }: { onOpen(id: string): void; groupId?: string; onPoll?(): void }) {
  // undefined: lädt oder kein Netz, null: kein Abend geplant
  const [night, setNight] = useState<GameNight | null | undefined>(undefined);
  useEffect(() => {
    let active = true;
    api<GameNight[]>('/me/game-nights')
      .then((all) => active && setNight(Array.isArray(all) ? (splitNights(all).upcoming[0] ?? null) : undefined))
      .catch(() => active && setNight(undefined));
    return () => {
      active = false;
    };
  }, []);
  if (night === undefined) return null;
  if (night === null) return groupId ? <NoNight groupId={groupId} onPoll={onPoll} /> : null;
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
          <span className="muted small">{[night.location && `bei ${night.location.replace(/^bei\s+/i, '')}`, nightKind(night)].filter(Boolean).join(', ') || 'Ort folgt'}</span>
          <span className="muted small">{promiseLine(night)}</span>
        </span>
      </button>
    </section>
  );
}

/** Kein Abend geplant: leerer Rahmen, der letzte Abend der Gruppe und „Umfrage“. */
function NoNight({ groupId, onPoll }: { groupId: string; onPoll?(): void }) {
  const [last, setLast] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    (async () => {
      const list = await api<TournamentSummary[]>(`/groups/${groupId}/tournaments`);
      const t = lastFinished(Array.isArray(list) ? list : []);
      if (!t) return active && setLast(null);
      const full = await api<Tournament>(`/tournaments/${t.id}`).catch(() => null);
      if (active) setLast(lastNightLine(full?.standings ? full : { ...t, standings: [] }));
    })().catch(() => active && setLast(null));
    return () => {
      active = false;
    };
  }, [groupId]);
  return (
    <section className="no-night" aria-label="Nächster Spieleabend">
      <span className="nn-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <path d="M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M8 3v4M16 3v4M12 13v5M9.5 15.5h5" />
        </svg>
      </span>
      <span className="nn-body">
        <strong>Kein Spieleabend geplant</strong>
        {last && <span className="muted small">{last}</span>}
      </span>
      {onPoll && (
        <button type="button" className="btn small" onClick={onPoll}>
          Umfrage
        </button>
      )}
    </section>
  );
}
