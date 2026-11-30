import { useEffect, useState } from 'react';
import { api, errorText } from '../api/client';
import type { GameNight, Me, Poll } from '../api/types';
import { badge, dayMonth, groupLabel, monthShort, pollGroups, sortPolls, splitNights, votedCount, weekday, when } from '../domain/poll';

interface Props {
  me: Me;
  onGo(path: string): void;
}

/** Kalenderblatt mit Tag und Monat für Spieleabende. */
export function DateLeaf({ iso, big = false }: { iso: string; big?: boolean }) {
  return (
    <span className={big ? 'date-leaf big' : 'date-leaf'} aria-hidden="true">
      <span className="dl-day">{new Date(iso).getDate()}</span>
      <span className="dl-month">
        {weekday(iso)} · {monthShort(iso)}
      </span>
    </span>
  );
}

/** Wer zugesagt hat, als kurze Zeile. */
export function attendanceLine(n: GameNight): string {
  const parts = [`${n.yes.length} Ja`];
  if (n.maybe.length) parts.push(`${n.maybe.length} vielleicht`);
  return parts.join(', ');
}

/**
 * Reiter „Termine“ (Phase 6, AP-3, Entwurf gewählt am 29.11.2026): nächster Spieleabend,
 * offene Umfragen, „Umfrage starten“ und vergangene Abende. Alle eigenen Gruppen gemeinsam nach
 * Datum, ab zwei Gruppen mit Gruppenname und Filter (T20, Entwurf A vom 30.11.2026).
 */
export function Termine({ me, onGo }: Props) {
  const [polls, setPolls] = useState<Poll[] | null>(null);
  const [nights, setNights] = useState<GameNight[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showPast, setShowPast] = useState(false);
  const [filter, setFilter] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([api<Poll[]>('/me/polls'), api<GameNight[]>('/me/game-nights')])
      .then(([p, n]) => {
        if (!active) return;
        setPolls(p);
        setNights(n);
      })
      .catch((err: unknown) => active && setError(errorText(err)));
    return () => {
      active = false;
    };
  }, []);

  if (me.groups.length === 0) {
    return (
      <main className="page">
        <h2>Termine</h2>
        <section className="card">
          <p>Für Spieleabende brauchst du eine Gruppe. Lass dich einladen oder leg im Profil eine an.</p>
        </section>
      </main>
    );
  }

  const shown = (x: { group_id: string }) => filter === null || x.group_id === filter;
  const { upcoming, past } = splitNights((nights ?? []).filter(shown));
  const open = sortPolls((polls ?? []).filter(shown).filter((p) => p.status === 'open' || p.status === 'closed'));
  const label = (id: string) => groupLabel(me.groups, id);
  const canStart = pollGroups(me.groups).some((g) => filter === null || g.id === filter);
  // Gold genau einmal (ADR-0011): auf einer Umfrage, die auf mich wartet, sonst auf „Umfrage starten“
  const waiting = open.find((p) => badge(p).hot);

  return (
    <main className="page termine">
      <header className="title-bar plain">
        <div className="title">
          <h2>Termine</h2>
        </div>
      </header>
      {me.groups.length > 1 && (
        <div className="filter-chips" role="group" aria-label="Gruppe filtern">
          <button className={filter === null ? 'fchip on' : 'fchip'} aria-pressed={filter === null} onClick={() => setFilter(null)}>
            Alle
          </button>
          {me.groups.map((g) => (
            <button key={g.id} className={filter === g.id ? 'fchip on' : 'fchip'} aria-pressed={filter === g.id} onClick={() => setFilter(g.id)}>
              {g.name}
            </button>
          ))}
        </div>
      )}
      {error && (
        <p className="warn" role="alert">
          {error}
        </p>
      )}
      {polls === null && !error && <p className="muted">Lade Termine …</p>}

      {upcoming.length > 0 && (
        <section className="stack">
          <h3 className="sec-title">{upcoming.length > 1 ? 'Nächste Spieleabende' : 'Nächster Spieleabend'}</h3>
          {upcoming.map((n) => (
            <button key={n.id} className="night-card" onClick={() => onGo(`/termine/abend/${n.id}`)}>
              <DateLeaf iso={n.starts_at} />
              <span className="nc-body">
                {label(n.group_id) && <span className="group-name">{label(n.group_id)}</span>}
                <strong>{when(n.starts_at, n.ends_at)}</strong>
                <span className="muted small">{[n.location, n.set_code && `Set ${n.set_code}`].filter(Boolean).join(' · ') || 'Ort folgt'}</span>
                <span className="muted small">{attendanceLine(n)}</span>
              </span>
            </button>
          ))}
        </section>
      )}

      {open.length > 0 && (
        <section className="stack">
          <h3 className="sec-title">Offene Umfragen</h3>
          {open.map((p) => {
            const b = badge(p);
            const { voted, total } = votedCount(p);
            return (
              <button key={p.id} className={p === waiting ? 'poll-card hot' : 'poll-card'} onClick={() => onGo(`/termine/umfrage/${p.id}`)}>
                {label(p.group_id) && <span className="group-name">{label(p.group_id)}</span>}
                <span className="pc-head">
                  <strong>{p.title}</strong>
                  <span className={b.hot ? 'pill hot' : 'pill'}>{b.text}</span>
                </span>
                <span className="muted small">
                  {p.options.length} {p.options.length === 1 ? 'Termin' : 'Termine'}
                  {p.deadline && ` · Frist ${weekday(p.deadline)} ${dayMonth(p.deadline)}`}
                  {p.created_by && ` · von ${p.created_by}`}
                </span>
                <span className="muted small">
                  {voted} von {total} haben abgestimmt
                </span>
              </button>
            );
          })}
        </section>
      )}

      {polls !== null && upcoming.length === 0 && open.length === 0 && (
        <section className="card">
          <p>Noch kein Spieleabend geplant. Schlag ein paar Termine vor, die anderen stimmen ab.</p>
        </section>
      )}

      {canStart && polls !== null && (
        <button className={waiting ? 'btn big' : 'btn primary big'} onClick={() => onGo(filter ? `/termine/neu?gruppe=${filter}` : '/termine/neu')}>
          Umfrage starten
        </button>
      )}

      {past.length > 0 && (
        <section className="stack">
          <button className="btn ghost" aria-expanded={showPast} onClick={() => setShowPast(!showPast)}>
            Vergangene und abgesagte Abende ({past.length})
          </button>
          {showPast && (
            <ul className="group-list">
              {past.map((n) => (
                <li key={n.id}>
                  <button className="btn ghost row-btn" onClick={() => onGo(`/termine/abend/${n.id}`)}>
                    <span className="past-when">
                      <strong>{when(n.starts_at)}</strong>
                      {label(n.group_id) && <span className="muted small">{label(n.group_id)}</span>}
                    </span>
                    <span className="muted small">{n.status === 'cancelled' ? 'abgesagt' : n.set_code ?? attendanceLine(n)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </main>
  );
}
