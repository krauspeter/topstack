import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { api, errorText } from '../../api/client';
import type { GameNight, Poll, PollAnswer } from '../../api/types';
import {
  ANSWER_LABEL,
  ANSWER_SIGN,
  MAX_OPTIONS,
  MIN_YES,
  STATUS_LABEL,
  changed,
  clock,
  cycle,
  dayMonth,
  fromInputs,
  gridRows,
  myAnswers,
  weekday,
  when,
  yesCounts,
} from '../../domain/poll';

interface Props {
  id: string;
  onBack(): void;
  onNight(id: string): void;
}

/** Eine Zelle im Raster: Zeichen plus Farbe, nie nur Farbe. */
function Cell({ answer }: { answer?: PollAnswer }) {
  if (!answer) return <span className="cell empty">·</span>;
  return (
    <span className={`cell ${answer}`} title={ANSWER_LABEL[answer]}>
      {ANSWER_SIGN[answer]}
    </span>
  );
}

/**
 * Abstimmen als Raster (Phase 6, AP-3, Entwurf A): Zeilen sind Leute, Spalten Termine, die
 * eigene Zeile oben. Ein Tippen schaltet Ja → Vielleicht → Nein, „Stimme speichern“ schickt ab.
 */
export function PollScreen({ id, onBack, onNight }: Props) {
  const [poll, setPoll] = useState<Poll | null>(null);
  const [draft, setDraft] = useState<Record<string, PollAnswer>>({});
  const [mySet, setMySet] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [adding, setAdding] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const take = useCallback((p: Poll) => {
    setPoll(p);
    setDraft(myAnswers(p));
    setMySet(p.sets.find((s) => s.mine)?.id ?? null);
  }, []);

  useEffect(() => {
    let active = true;
    api<Poll>(`/polls/${id}`)
      .then((p) => active && take(p))
      .catch((err: unknown) => active && setError(errorText(err)));
    return () => {
      active = false;
    };
  }, [id, take]);

  if (!poll) {
    return (
      <main className="page">
        <header className="title-bar">
          <button className="btn ghost" onClick={onBack}>
            ‹ Zurück
          </button>
          <h2>Umfrage</h2>
        </header>
        {error ? (
          <p className="warn" role="alert">
            {error}
          </p>
        ) : (
          <p className="muted">Lade Umfrage …</p>
        )}
      </main>
    );
  }

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await fn();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const diff = changed(myAnswers(poll), draft);
  const savedSet = poll.sets.find((s) => s.mine)?.id ?? null;
  const dirty = Object.keys(diff).length > 0 || mySet !== savedSet;
  const save = () =>
    run(async () => {
      take(await api<Poll>(`/polls/${poll.id}/vote`, { method: 'PUT', body: { answers: diff, set_id: mySet !== savedSet ? mySet : undefined } }));
      setSaved(true);
    });

  const rows = gridRows(poll);
  const yes = yesCounts(poll, draft);
  const hasVoted = Object.keys(myAnswers(poll)).length > 0;
  const fixable = poll.can_manage && (poll.status === 'open' || poll.status === 'closed');
  // Gold genau einmal: erst die eigene Stimme, danach für Ersteller und Admins „Termin festlegen“
  const goldSave = poll.can_vote && (dirty || !hasVoted);

  return (
    <main className="page poll">
      <header className="title-bar">
        <button className="btn ghost" onClick={onBack}>
          ‹ Zurück
        </button>
        <div className="title">
          <h2>{poll.title}</h2>
          {poll.status !== 'open' && <span className="pill">{STATUS_LABEL[poll.status]}</span>}
        </div>
      </header>
      <p className="muted small">
        {poll.created_by && `Von ${poll.created_by}`}
        {poll.deadline && ` · bis ${weekday(poll.deadline)} ${dayMonth(poll.deadline)} ${clock(poll.deadline)}`}
        {poll.can_vote && ' · Tippe auf deine Zeile'}
      </p>
      {poll.note && <p className="poll-note">{poll.note}</p>}

      {poll.status === 'fixed' && poll.game_night_id && (
        <section className="card left">
          <strong>Der Termin steht fest.</strong>
          <button className="btn primary" onClick={() => onNight(poll.game_night_id!)}>
            Zum Spieleabend
          </button>
        </section>
      )}

      <div className="poll-grid" role="region" aria-label="Abstimmung" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Name</span>
              </th>
              {poll.options.map((o) => (
                <th key={o.id} scope="col" className={o.id === poll.suggestion ? 'best' : undefined}>
                  {weekday(o.starts_at)}
                  <small>{dayMonth(o.starts_at)}</small>
                  <small>{clock(o.starts_at)}</small>
                  {o.id === poll.suggestion && <span className="sr-only"> (Vorschlag)</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={r.me ? 'me' : undefined}>
                <th scope="row">
                  {r.name}
                  {r.guest && <small className="muted"> Gast</small>}
                </th>
                {poll.options.map((o) => {
                  if (!r.me || !poll.can_vote) return <td key={o.id}>{<Cell answer={r.me ? draft[o.id] : r.answers[o.id]} />}</td>;
                  const a = draft[o.id];
                  return (
                    <td key={o.id}>
                      <button
                        type="button"
                        className="cell-btn"
                        aria-label={`${when(o.starts_at)}: ${a ? ANSWER_LABEL[a] : 'keine Antwort'}`}
                        onClick={() => {
                          setSaved(false);
                          setDraft({ ...draft, [o.id]: cycle(a) });
                        }}
                      >
                        <Cell answer={a} />
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr className="sum">
              <th scope="row">Ja</th>
              {poll.options.map((o) => (
                <td key={o.id}>{yes[o.id]}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="muted small legend">
        ✓ Ja · ? Vielleicht · ✕ Nein
        {poll.missing.length > 0 && ` · Noch offen: ${poll.missing.join(', ')}`}
      </p>

      <details className="option-details">
        <summary className="muted small">Termine im Detail</summary>
        <ul className="member-list">
          {poll.options.map((o) => (
            <li key={o.id}>
              <span>
                <strong>{when(o.starts_at, o.ends_at)}</strong>
                <span className="muted small">
                  {' '}
                  {[o.location, o.proposed_by && `vorgeschlagen von ${o.proposed_by}`].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className="muted small">
                {o.yes} Ja · {o.maybe} vielleicht · {o.no} Nein
              </span>
            </li>
          ))}
        </ul>
      </details>

      {poll.ask_set && <SetQuestion poll={poll} mySet={mySet} onPick={setMySet} onAdded={take} disabled={!poll.can_vote} />}

      {poll.can_vote && poll.options.length < MAX_OPTIONS && (adding ? <AddOption pollId={poll.id} onDone={(p) => { take(p); setAdding(false); }} onCancel={() => setAdding(false)} /> : (
        <button className="btn" onClick={() => setAdding(true)}>
          + Termin vorschlagen
        </button>
      ))}

      {error && (
        <p className="warn" role="alert">
          {error}
        </p>
      )}
      {saved && !dirty && <p className="ok small" role="status">Deine Stimme ist gespeichert.</p>}

      {poll.can_vote && (
        <button className={goldSave ? 'btn primary big' : 'btn big'} disabled={busy || !dirty} onClick={() => void save()}>
          Stimme speichern
        </button>
      )}
      {fixable && (
        <button className={goldSave ? 'btn big' : 'btn primary big'} disabled={busy || dirty} onClick={() => setFixing(true)}>
          Termin festlegen
        </button>
      )}
      {fixable &&
        (confirmCancel ? (
          <section className="card left">
            <p>Umfrage wirklich absagen? Abstimmen geht danach nicht mehr.</p>
            <div className="row">
              <button className="btn danger" disabled={busy} onClick={() => void run(async () => { await api(`/polls/${poll.id}`, { method: 'DELETE' }); take(await api<Poll>(`/polls/${poll.id}`)); setConfirmCancel(false); })}>
                Umfrage absagen
              </button>
              <button className="btn ghost" onClick={() => setConfirmCancel(false)}>
                Behalten
              </button>
            </div>
          </section>
        ) : (
          <button className="btn ghost" onClick={() => setConfirmCancel(true)}>
            Umfrage absagen
          </button>
        ))}

      {fixing && <FixSheet poll={poll} onClose={() => setFixing(false)} onFixed={(n) => onNight(n.id)} />}
    </main>
  );
}

function SetQuestion({ poll, mySet, onPick, onAdded, disabled }: { poll: Poll; mySet: string | null; onPick(id: string): void; onAdded(p: Poll): void; disabled: boolean }) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const add = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const p = await api<Poll>(`/polls/${poll.id}/sets`, { method: 'POST', body: { name: name.trim() } });
      onAdded(p);
      const added = p.sets.find((s) => s.name.toLowerCase() === name.trim().toLowerCase());
      if (added) onPick(added.id);
      setName('');
    } catch (err) {
      setError(errorText(err));
    }
  };
  return (
    <section className="stack">
      <h3 className="sec-title">Welches Set?</h3>
      <div className="chips-select" role="group" aria-label="Set wählen">
        {poll.sets.map((s) => (
          <button key={s.id} type="button" className={mySet === s.id ? 'chip on' : 'chip'} aria-pressed={mySet === s.id} disabled={disabled} onClick={() => onPick(s.id)}>
            {s.name} · {s.votes}
          </button>
        ))}
      </div>
      {!disabled && (
        <form className="row" onSubmit={add}>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Anderes Set vorschlagen" aria-label="Set vorschlagen" autoComplete="off" />
          <button className="btn" type="submit" disabled={!name.trim()}>
            Vorschlagen
          </button>
        </form>
      )}
      {error && (
        <p className="warn small" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function AddOption({ pollId, onDone, onCancel }: { pollId: string; onDone(p: Poll): void; onCancel(): void }) {
  const [date, setDate] = useState('');
  const [time, setTime] = useState('19:00');
  const [location, setLocation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const starts_at = fromInputs(date, time);
    if (!starts_at) {
      setError('Datum und Uhrzeit fehlen.');
      return;
    }
    try {
      onDone(await api<Poll>(`/polls/${pollId}/options`, { method: 'POST', body: { starts_at, location: location.trim() || null } }));
    } catch (err) {
      setError(errorText(err));
    }
  };
  return (
    <form className="card left stack" onSubmit={submit}>
      <strong>Termin vorschlagen</strong>
      <div className="or-grid">
        <label className="field">
          <span>Datum</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Neuer Termin Datum" />
        </label>
        <label className="field">
          <span>Beginn</span>
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Neuer Termin Beginn" />
        </label>
      </div>
      <label className="field">
        <span>Ort (optional)</span>
        <input value={location} onChange={(e) => setLocation(e.target.value)} maxLength={80} />
      </label>
      {error && (
        <p className="warn small" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button className="btn" type="submit">
          Termin hinzufügen
        </button>
        <button className="btn ghost" type="button" onClick={onCancel}>
          Abbrechen
        </button>
      </div>
    </form>
  );
}

/** Festlegen (Ersteller und Admins): Vorschlag der App vorausgewählt, Warnung unter 4 Zusagen. */
function FixSheet({ poll, onClose, onFixed }: { poll: Poll; onClose(): void; onFixed(n: GameNight): void }) {
  const [choice, setChoice] = useState(poll.suggestion ?? poll.options[0]?.id);
  const best = poll.sets.find((s) => s.id === poll.best_set)?.name ?? null;
  const [setName, setSetName] = useState<string | null>(best);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = poll.options.find((o) => o.id === choice);
  const ranked = [...poll.options].sort((a, b) => b.score - a.score || a.starts_at.localeCompare(b.starts_at));

  const fix = async () => {
    if (!chosen) return;
    setBusy(true);
    setError(null);
    try {
      onFixed(await api<GameNight>(`/polls/${poll.id}/fix`, { method: 'POST', body: { option_id: chosen.id, set_code: setName } }));
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Termin festlegen" onClick={onClose}>
      <section className="sheet left fix-sheet" onClick={(e) => e.stopPropagation()}>
        <h2>Termin festlegen</h2>
        <div className="stack" role="radiogroup" aria-label="Termin">
          {ranked.map((o) => (
            <label key={o.id} className={o.id === choice ? 'choice on' : 'choice'}>
              <input type="radio" name="fix" checked={o.id === choice} onChange={() => setChoice(o.id)} />
              <span>
                <strong>{when(o.starts_at, o.ends_at)}</strong>
                {o.id === poll.suggestion && <span className="suggest"> Vorschlag</span>}
                <br />
                <small className="muted">
                  {o.yes} Ja, {o.maybe} vielleicht{o.location && ` · ${o.location}`}
                </small>
              </span>
            </label>
          ))}
        </div>
        {chosen && chosen.yes < MIN_YES && (
          <p className="warn-box" role="alert">
            Nur {chosen.yes} sichere {chosen.yes === 1 ? 'Zusage' : 'Zusagen'}. Für einen Draft braucht ihr mindestens {MIN_YES}. Trotzdem festlegen?
          </p>
        )}
        {poll.ask_set && poll.sets.length > 0 && (
          <div className="field">
            <span>Set</span>
            <div className="chips-select">
              {poll.sets.map((s) => (
                <button key={s.id} type="button" className={setName === s.name ? 'chip on' : 'chip'} aria-pressed={setName === s.name} onClick={() => setSetName(s.name)}>
                  {s.name} · {s.votes}
                </button>
              ))}
            </div>
          </div>
        )}
        {error && (
          <p className="warn" role="alert">
            {error}
          </p>
        )}
        <button className="btn primary big" disabled={busy || !chosen} onClick={() => void fix()}>
          {chosen ? `${weekday(chosen.starts_at)} ${dayMonth(chosen.starts_at)} festlegen` : 'Festlegen'}
        </button>
        <button className="btn ghost" onClick={onClose}>
          Abbrechen
        </button>
      </section>
    </div>
  );
}
