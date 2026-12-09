import { useEffect, useState } from 'react';
import { api, errorText } from '../api/client';
import type { GameNight, Me, Poll } from '../api/types';
import { nightKind } from '../domain/format';
import { badge, clock, dayMonth, groupLabel, monthShort, pollGroups, sortPolls, splitNights, votedCount, weekday, when } from '../domain/poll';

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

/** „4 Zusagen, Finn vielleicht“: bis zwei Vielleicht mit Namen, sonst als Zahl. */
export function promiseNames(n: Pick<GameNight, 'yes' | 'maybe'>): string {
  const yes = n.yes.length === 1 ? '1 Zusage' : `${n.yes.length} Zusagen`;
  if (n.maybe.length === 0) return yes;
  const maybe = n.maybe.length <= 2 ? n.maybe.join(' und ') : String(n.maybe.length);
  return `${yes}, ${maybe} vielleicht`;
}

/** „Freitag“ */
function longWeekday(iso: string): string {
  return new Date(iso).toLocaleDateString('de-DE', { weekday: 'long' });
}

/** „Donnerstag, Dezember“ neben dem großen Tag. */
function longDay(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString('de-DE', { weekday: 'long' })}, ${d.toLocaleDateString('de-DE', { month: 'long' })}`;
}

const TONES = ['u', 'r', 'g', 'w', 'b'] as const;

/** Fester Farbton je Name, damit dieselbe Person immer gleich aussieht. */
function hash(name: string): number {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

/** Zusagen als überlappende Köpfe, Vielleicht blass; höchstens acht. */
function Faces({ yes, maybe }: { yes: string[]; maybe: string[] }) {
  const all = [...yes.map((n) => [n, 'yes'] as const), ...maybe.map((n) => [n, 'maybe'] as const)].slice(0, 8);
  if (all.length === 0) return null;
  return (
    <span className="faces" aria-hidden="true">
      {all.map(([name, kind], i) => (
        <span
          key={`${name}-${i}`}
          className={kind === 'maybe' ? 'face maybe' : 'face'}
          style={{ background: `var(--mana-${TONES[hash(name) % TONES.length]})` }}
        >
          {name.slice(0, 1).toLocaleUpperCase('de')}
        </span>
      ))}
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
          {upcoming.map((n, i) =>
            i === 0 ? (
              <button key={n.id} className="night-card lead" onClick={() => onGo(`/termine/abend/${n.id}`)}>
                {label(n.group_id) && <span className="group-name">{label(n.group_id)}</span>}
                <span className="lead-when">
                  <span className="big-day" aria-hidden="true">
                    {new Date(n.starts_at).getDate()}
                  </span>
                  <span className="nc-body">
                    <strong>{longDay(n.starts_at)}</strong>
                    <span className="muted small">
                      {[clock(n.starts_at), n.location && `bei ${n.location.replace(/^bei\s+/i, '')}`].filter(Boolean).join(' ')}
                      {nightKind(n) ? `, ${nightKind(n)}` : ''}
                    </span>
                  </span>
                </span>
                <span className="sr-only">{when(n.starts_at, n.ends_at)}</span>
                <span className="lead-people">
                  <Faces yes={n.yes} maybe={n.maybe} />
                  <span className="muted small">{promiseNames(n)}</span>
                </span>
              </button>
            ) : (
            <button key={n.id} className="night-card" onClick={() => onGo(`/termine/abend/${n.id}`)}>
              <DateLeaf iso={n.starts_at} />
              <span className="nc-body">
                {label(n.group_id) && <span className="group-name">{label(n.group_id)}</span>}
                <strong>{when(n.starts_at, n.ends_at)}</strong>
                <span className="muted small">{[n.location, nightKind(n)].filter(Boolean).join(' · ') || 'Ort folgt'}</span>
                <span className="muted small">{attendanceLine(n)}</span>
              </span>
            </button>
            ),
          )}
        </section>
      )}

      {open.length > 0 && (
        <section className="stack">
          <h3 className="sec-title">Offene Umfragen</h3>
          {open.map((p) => {
            const b = badge(p);
            const { voted, total } = votedCount(p);
            const hot = p === waiting;
            return (
              <button key={p.id} className={hot ? 'poll-card hot' : 'poll-card'} onClick={() => onGo(`/termine/umfrage/${p.id}`)}>
                {label(p.group_id) && <span className="group-name">{label(p.group_id)}</span>}
                <span className="pc-head">
                  <strong>{p.title}</strong>
                  {hot ? (
                    p.created_by && <span className="muted small">von {p.created_by}</span>
                  ) : (
                    <span className={b.hot ? 'pill hot' : 'pill'}>{b.text}</span>
                  )}
                </span>
                <span className="muted small">
                  {p.options.length} {p.options.length === 1 ? 'Termin' : 'Termine'} zur Wahl
                  {p.deadline && `, abstimmen bis ${longWeekday(p.deadline)}, ${dayMonth(p.deadline)}`}
                  {!hot && p.created_by && `, von ${p.created_by}`}
                </span>
                {total > 0 && (
                  <span className="vote-bar" aria-hidden="true">
                    {Array.from({ length: Math.min(total, 12) }, (_, i) => (
                      <i key={i} className={i < Math.round((voted / total) * Math.min(total, 12)) ? 'on' : undefined} />
                    ))}
                  </span>
                )}
                <span className="small">
                  {voted} von {total} haben abgestimmt.{hot ? ` ${b.text}.` : ''}
                </span>
                {hot && <span className="btn primary big as-button">Jetzt abstimmen</span>}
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
                    <span className="muted small">{n.status === 'cancelled' ? 'abgesagt' : ((n.format === 'sealed' ? nightKind(n) : n.set_code) ?? attendanceLine(n))}</span>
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
