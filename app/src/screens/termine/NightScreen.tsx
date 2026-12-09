import { type FormEvent, useEffect, useState } from 'react';
import { api, errorText } from '../../api/client';
import type { GameNight, GroupMembership, Poll, PollAnswer } from '../../api/types';
import { choiceOf, type FormatChoice, nightKind } from '../../domain/format';
import { endFrom, fromInputs, groupLabel, nightTournament, toInputs, when } from '../../domain/poll';
import { nightText } from '../../domain/share';
import { FormatPick } from '../tournament/FormatPick';
import { DateLeaf } from '../Termine';
import { ExpensesCard } from './ExpensesScreen';
import { PrepareTournament } from './PrepareTournament';
import { ShareRow } from './ShareRow';

interface Props {
  id: string;
  groups: readonly GroupMembership[];
  onBack(): void;
  onPoll(id: string): void;
  onTournament(id: string): void;
  onExpenses(): void;
}

const ATTEND: { answer: PollAnswer; label: string }[] = [
  { answer: 'yes', label: 'Ich komme' },
  { answer: 'maybe', label: 'Vielleicht' },
  { answer: 'no', label: 'Ich kann nicht' },
];

/** Spieleabend (Phase 6, AP-3): Termin, Ort, Set, Zu- und Absagen; Ersteller verschieben oder sagen ab. */
export function NightScreen({ id, groups: myGroups, onBack, onPoll, onTournament, onExpenses }: Props) {
  const [night, setNight] = useState<GameNight | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [share, setShare] = useState<{ url: string; title: string } | null>(null);

  useEffect(() => {
    let active = true;
    api<GameNight>(`/game-nights/${id}`)
      .then((n) => active && setNight(n))
      .catch((err: unknown) => active && setError(errorText(err)));
    return () => {
      active = false;
    };
  }, [id]);

  // Termin teilen (AP-4): Link der Umfrage, damit auch Gäste den festen Termin sehen
  const pollId = night?.poll_id ?? null;
  useEffect(() => {
    if (!pollId) return;
    let active = true;
    Promise.all([api<{ url: string }>(`/polls/${pollId}/share-link`, { method: 'POST' }), api<Poll>(`/polls/${pollId}`)])
      .then(([l, p]) => active && setShare({ url: l.url, title: p.title }))
      .catch(() => active && setShare(null));
    return () => {
      active = false;
    };
  }, [pollId]);

  const run = async (fn: () => Promise<GameNight | void>) => {
    setBusy(true);
    setError(null);
    try {
      const n = await fn();
      setNight(n ?? (await api<GameNight>(`/game-nights/${id}`)));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const groupName = night ? groupLabel(myGroups, night.group_id) : null;
  const header = (
    <header className="title-bar">
      <button className="btn ghost" onClick={onBack}>
        ‹ Zurück
      </button>
      <div className="title">
        <h2>Spieleabend</h2>
        {groupName && <span className="muted small">{groupName}</span>}
      </div>
    </header>
  );

  if (!night) {
    return (
      <main className="page">
        {header}
        {error ? (
          <p className="warn" role="alert">
            {error}
          </p>
        ) : (
          <p className="muted">Lade Spieleabend …</p>
        )}
      </main>
    );
  }

  const tournament = nightTournament(night);
  const running = tournament !== null && tournament.status !== 'finished';

  const groups: [string, string[]][] = [
    ['Kommen', night.yes],
    ['Vielleicht', night.maybe],
    ['Können nicht', night.no],
  ];

  return (
    <main className="page night">
      {header}
      <section className={night.status === 'cancelled' ? 'night-hero cancelled' : 'night-hero'}>
        <DateLeaf iso={night.starts_at} big />
        <div className="nh-body">
          <strong className="nh-when">{when(night.starts_at, night.ends_at)}</strong>
          <span>{night.location ?? 'Ort folgt'}</span>
          {nightKind(night) && <span className="muted">{nightKind(night)}</span>}
          {night.status === 'cancelled' && <span className="pill">abgesagt</span>}
          {night.status === 'past' && <span className="pill">vorbei</span>}
        </div>
      </section>

      {night.can_answer && (
        <div className="segmented attend" role="group" aria-label="Deine Antwort">
          {ATTEND.map((a) => (
            <button
              key={a.answer}
              className={night.my_answer === a.answer ? `on ${a.answer}` : undefined}
              aria-pressed={night.my_answer === a.answer}
              disabled={busy}
              onClick={() => void run(() => api<GameNight>(`/game-nights/${night.id}/attendance`, { method: 'PUT', body: { answer: a.answer } }))}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}

      <section className="attend-lists">
        {groups.map(([label, names]) =>
          names.length ? (
            <div key={label}>
              <h3 className="sec-title">
                {label} ({names.length})
              </h3>
              <p>{names.join(', ')}</p>
            </div>
          ) : null,
        )}
        {night.poll_id && night.yes.length + night.maybe.length + night.no.length === 0 && <p className="muted">Noch keine Zu- oder Absagen.</p>}
      </section>
      {night.created_by && <p className="muted small">Geplant von {night.created_by}</p>}

      {error && (
        <p className="warn" role="alert">
          {error}
        </p>
      )}

      {/* Turnier des Abends (AP-6): Gold auf dem nächsten Schritt */}
      {tournament && (
        <button className={running ? 'btn primary big' : 'btn'} onClick={() => onTournament(tournament.id)}>
          {running ? 'Zum Turnier' : 'Ergebnis des Turniers'}: {tournament.set_code}
        </button>
      )}
      {night.can_prepare &&
        !running &&
        (preparing ? (
          <PrepareTournament night={night} onDone={onTournament} onCancel={() => setPreparing(false)} />
        ) : (
          <button className={tournament ? 'btn' : 'btn primary big'} onClick={() => setPreparing(true)}>
            {tournament ? 'Weiteres Turnier vorbereiten' : 'Turnier vorbereiten'}
          </button>
        ))}

      <ExpensesCard nightId={night.id} onOpen={onExpenses} />

      {night.status !== 'cancelled' && (
        <a className="btn" href={`/api/v1/game-nights/${night.id}/ics`} download="spieleabend.ics">
          In den Kalender
        </a>
      )}

      {night.status === 'planned' && (
        <section className="stack share">
          <h3 className="sec-title">Teilen</h3>
          <ShareRow label="Termin in WhatsApp teilen" text={nightText(night, share?.title ?? 'Spieleabend', share?.url ?? null, groupName)} />
        </section>
      )}

      {night.poll_id && (
        <button className="btn ghost" onClick={() => onPoll(night.poll_id!)}>
          Zur Umfrage
        </button>
      )}

      {night.can_manage && night.status === 'planned' && (
        <>
          {editing ? (
            <EditNight night={night} onSaved={(n) => { setNight(n); setEditing(false); }} onCancel={() => setEditing(false)} />
          ) : (
            <button className="btn" onClick={() => setEditing(true)}>
              Verschieben oder ändern
            </button>
          )}
          {confirmCancel ? (
            <section className="card left">
              <p>Spieleabend wirklich absagen? Alle bekommen einen Push.</p>
              <div className="row">
                <button className="btn danger" disabled={busy} onClick={() => void run(async () => { await api(`/game-nights/${night.id}`, { method: 'DELETE' }); setConfirmCancel(false); })}>
                  Spieleabend absagen
                </button>
                <button className="btn ghost" onClick={() => setConfirmCancel(false)}>
                  Behalten
                </button>
              </div>
            </section>
          ) : (
            <button className="btn ghost danger" onClick={() => setConfirmCancel(true)}>
              Spieleabend absagen
            </button>
          )}
        </>
      )}
    </main>
  );
}

function EditNight({ night, onSaved, onCancel }: { night: GameNight; onSaved(n: GameNight): void; onCancel(): void }) {
  const start = toInputs(night.starts_at);
  const [date, setDate] = useState(start.date);
  const [time, setTime] = useState(start.time);
  const [end, setEnd] = useState(night.ends_at ? toInputs(night.ends_at).time : '');
  const [location, setLocation] = useState(night.location ?? '');
  const [setCode, setSetCode] = useState(night.set_code ?? '');
  const [format, setFormat] = useState<FormatChoice>(choiceOf(night.format));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const starts_at = fromInputs(date, time);
    if (!starts_at) {
      setError('Datum und Uhrzeit fehlen.');
      return;
    }
    const body: Record<string, unknown> = { ends_at: endFrom(starts_at, end), location: location.trim() || null, set_code: setCode.trim() || null };
    if (format !== choiceOf(night.format)) body.format = format === 'sealed' ? 'sealed' : null;
    if (starts_at !== night.starts_at) body.starts_at = starts_at;
    setBusy(true);
    setError(null);
    try {
      onSaved(await api<GameNight>(`/game-nights/${night.id}`, { method: 'PATCH', body }));
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <form className="card left stack" onSubmit={submit}>
      <strong>Spieleabend ändern</strong>
      <div className="or-grid">
        <label className="field">
          <span>Datum</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="field">
          <span>Beginn</span>
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
        <label className="field">
          <span>Ende (optional)</span>
          <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
        </label>
        <label className="field">
          <span>Set</span>
          <input value={setCode} onChange={(e) => setSetCode(e.target.value)} maxLength={40} />
        </label>
      </div>
      <label className="field">
        <span>Ort</span>
        <input value={location} onChange={(e) => setLocation(e.target.value)} maxLength={80} />
      </label>
      <FormatPick value={format} onChange={setFormat} />
      {error && (
        <p className="warn small" role="alert">
          {error}
        </p>
      )}
      <p className="muted small">Bei neuem Termin oder Ort bekommen alle einen Push.</p>
      <div className="row">
        <button className="btn" type="submit" disabled={busy}>
          Speichern
        </button>
        <button className="btn ghost" type="button" onClick={onCancel}>
          Abbrechen
        </button>
      </div>
    </form>
  );
}
