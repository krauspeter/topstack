import { type FormEvent, useState } from 'react';
import { api, errorText } from '../../api/client';
import type { Me, Poll } from '../../api/types';
import { MAX_OPTIONS, endFrom, fromInputs, pollGroups, toInputs, when } from '../../domain/poll';

interface Row {
  key: number;
  date: string;
  time: string;
  end: string;
  location: string;
}

let nextKey = 1;
const emptyRow = (date = '', time = '19:00'): Row => ({ key: nextKey++, date, time, end: '', location: '' });

/** Vorschlag für den nächsten Termin: eine Woche nach dem letzten, sonst nächster Freitag. */
function suggestDate(rows: Row[]): string {
  const last = [...rows].reverse().find((r) => r.date);
  const d = last ? new Date(`${last.date}T12:00`) : new Date();
  if (last) d.setDate(d.getDate() + 7);
  else d.setDate(d.getDate() + ((5 - d.getDay() + 7) % 7 || 7));
  return toInputs(d.toISOString()).date;
}

/** Umfrage anlegen (Phase 6, AP-3): Termine, Frist, Set-Frage und Notiz. */
export function PollCreate({ me, preset, onCreated, onBack }: { me: Me; preset: string | null; onCreated(id: string): void; onBack(): void }) {
  // Mehrere Gruppen: ohne Filter keine Vorauswahl, damit nichts in der falschen Gruppe landet (T20)
  const choices = pollGroups(me.groups);
  const [gid, setGid] = useState<string | null>(() => choices.find((g) => g.id === preset)?.id ?? (choices.length === 1 ? choices[0].id : null));
  const group = choices.find((g) => g.id === gid) ?? null;
  const [title, setTitle] = useState('');
  const [rows, setRows] = useState<Row[]>(() => [emptyRow(suggestDate([]))]);
  const [deadlineDate, setDeadlineDate] = useState('');
  const [deadlineTime, setDeadlineTime] = useState('20:00');
  const [askSet, setAskSet] = useState(false);
  const [sets, setSets] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const options = rows
    .map((r) => {
      const starts_at = fromInputs(r.date, r.time);
      if (!starts_at) return null;
      return { starts_at, ends_at: endFrom(starts_at, r.end), location: r.location.trim() || null };
    })
    .filter((o) => o !== null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!group) {
      setError('Wähl die Gruppe, für die du die Umfrage startest.');
      return;
    }
    if (options.length === 0) {
      setError('Trag mindestens einen Termin mit Datum und Uhrzeit ein.');
      return;
    }
    const deadline = deadlineDate ? fromInputs(deadlineDate, deadlineTime || '20:00') : null;
    setBusy(true);
    try {
      const poll = await api<Poll>(`/groups/${group.id}/polls`, {
        method: 'POST',
        body: {
          title: title.trim(),
          note: note.trim() || null,
          deadline,
          ask_set: askSet,
          options,
          sets: askSet
            ? sets
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
            : [],
        },
      });
      onCreated(poll.id);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="page">
      <header className="title-bar">
        <button className="btn ghost" onClick={onBack}>
          ‹ Zurück
        </button>
        <h2>Umfrage starten</h2>
      </header>
      <form className="stack" onSubmit={submit}>
        {me.groups.length > 1 && (
          <fieldset className="field">
            <legend>Gruppe</legend>
            <div className="stack" role="radiogroup" aria-label="Gruppe">
              {choices.map((g) => (
                <label key={g.id} className={g.id === gid ? 'choice on' : 'choice'}>
                  <input type="radio" name="poll-group" checked={g.id === gid} onChange={() => setGid(g.id)} />
                  <span>{g.name}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <label className="field">
          <span>Titel</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={80} placeholder="z. B. Draftabend Januar" autoComplete="off" />
        </label>

        <fieldset className="field">
          <legend>Termine (höchstens {MAX_OPTIONS})</legend>
          <ol className="option-rows">
            {rows.map((r, i) => {
              const iso = fromInputs(r.date, r.time);
              return (
                <li key={r.key} className="option-row">
                  <div className="or-head">
                    <strong>{iso ? when(iso, endFrom(iso, r.end)) : `Termin ${i + 1}`}</strong>
                    {rows.length > 1 && (
                      <button type="button" className="btn ghost icon" aria-label={`Termin ${i + 1} entfernen`} onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>
                        ✕
                      </button>
                    )}
                  </div>
                  <div className="or-grid">
                    <label className="field">
                      <span>Datum</span>
                      <input type="date" value={r.date} onChange={(e) => update(r.key, { date: e.target.value })} aria-label={`Datum Termin ${i + 1}`} />
                    </label>
                    <label className="field">
                      <span>Beginn</span>
                      <input type="time" value={r.time} onChange={(e) => update(r.key, { time: e.target.value })} aria-label={`Beginn Termin ${i + 1}`} />
                    </label>
                    <label className="field">
                      <span>Ende (optional)</span>
                      <input type="time" value={r.end} onChange={(e) => update(r.key, { end: e.target.value })} aria-label={`Ende Termin ${i + 1}`} />
                    </label>
                    <label className="field">
                      <span>Ort (optional)</span>
                      <input value={r.location} maxLength={80} onChange={(e) => update(r.key, { location: e.target.value })} placeholder="bei Ben" aria-label={`Ort Termin ${i + 1}`} />
                    </label>
                  </div>
                </li>
              );
            })}
          </ol>
          {rows.length < MAX_OPTIONS && (
            <button type="button" className="btn" onClick={() => setRows([...rows, emptyRow(suggestDate(rows), rows[rows.length - 1]?.time || '19:00')])}>
              + Termin
            </button>
          )}
        </fieldset>

        <fieldset className="field">
          <legend>Abstimmen bis (optional)</legend>
          <div className="or-grid">
            <input type="date" value={deadlineDate} onChange={(e) => setDeadlineDate(e.target.value)} aria-label="Frist Datum" />
            <input type="time" value={deadlineTime} onChange={(e) => setDeadlineTime(e.target.value)} aria-label="Frist Uhrzeit" />
          </div>
        </fieldset>

        <label className="check">
          <input type="checkbox" checked={askSet} onChange={(e) => setAskSet(e.target.checked)} />
          <span>
            Nach dem Set fragen
            <small className="muted"> · weitere Vorschläge kann jeder ergänzen</small>
          </span>
        </label>
        {askSet && (
          <label className="field">
            <span>Set-Vorschläge, mit Komma getrennt</span>
            <input value={sets} onChange={(e) => setSets(e.target.value)} placeholder="DSK, MKM" autoComplete="off" />
          </label>
        )}

        <label className="field">
          <span>Notiz (optional)</span>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} placeholder="z. B. Pizza bestellen wir zusammen" />
        </label>

        {error && (
          <p className="warn" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn primary big" disabled={busy || !title.trim() || !group}>
          Umfrage starten
        </button>
        <p className="muted small center-text">{group && me.groups.length > 1 ? `Alle Mitglieder von „${group.name}“` : 'Alle Mitglieder der Gruppe'} bekommen danach einen Push.</p>
      </form>
    </main>
  );
}
