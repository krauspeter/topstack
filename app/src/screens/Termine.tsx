import { useEffect, useState } from 'react';
import { api, errorText } from '../api/client';
import type { GameNight, Me, Poll } from '../api/types';
import { badge, dayMonth, monthShort, votedCount, weekday, when } from '../domain/poll';
import { useActiveGroup } from '../store/activeGroup';
import { GroupSwitcher } from './GroupSwitcher';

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
 * offene Umfragen, „Umfrage starten“ und vergangene Abende.
 */
export function Termine({ me, onGo }: Props) {
  const [group, selectGroup] = useActiveGroup(me.groups);
  const [polls, setPolls] = useState<Poll[] | null>(null);
  const [nights, setNights] = useState<GameNight[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showPast, setShowPast] = useState(false);
  const gid = group?.id;

  useEffect(() => {
    if (!gid) return;
    let active = true;
    setPolls(null);
    setNights(null);
    setError(null);
    Promise.all([api<Poll[]>(`/groups/${gid}/polls`), api<GameNight[]>(`/groups/${gid}/game-nights`)])
      .then(([p, n]) => {
        if (!active) return;
        setPolls(p);
        setNights(n);
      })
      .catch((err: unknown) => active && setError(errorText(err)));
    return () => {
      active = false;
    };
  }, [gid]);

  if (!group) {
    return (
      <main className="page">
        <h2>Termine</h2>
        <section className="card">
          <p>Für Spieleabende brauchst du eine Gruppe. Lass dich einladen oder leg im Profil eine an.</p>
        </section>
      </main>
    );
  }

  const upcoming = nights?.filter((n) => n.status === 'planned') ?? [];
  const past = nights?.filter((n) => n.status !== 'planned') ?? [];
  const open = polls?.filter((p) => p.status === 'open' || p.status === 'closed') ?? [];
  const canStart = group.role !== 'viewer' && !group.archived;
  // Gold genau einmal (ADR-0011): auf einer Umfrage, die auf mich wartet, sonst auf „Umfrage starten“
  const waiting = open.find((p) => badge(p).hot);

  return (
    <main className="page termine">
      <header className="title-bar plain">
        <div className="title">
          <h2>Termine</h2>
          {me.groups.length > 1 && <span className="muted small">{group.name}</span>}
        </div>
      </header>
      <GroupSwitcher groups={me.groups} active={group} onSelect={selectGroup} />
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
        <button className={waiting ? 'btn big' : 'btn primary big'} onClick={() => onGo('/termine/neu')}>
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
                    <strong>{when(n.starts_at)}</strong>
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
