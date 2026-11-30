import { type FormEvent, useState } from 'react';
import { api, errorText } from '../../api/client';
import type { Expense, Expenses } from '../../api/types';
import { type Draft, KINDS, SPLITS, body, canSpread, draftFrom, euro, guestKey, newDraft, personName, preview, problem, spreadRest, toggle, withSplit } from '../../domain/expenses';

const UNIT = { equal: '', exact: 'Euro', shares: 'Anteile', percent: 'Prozent' } as const;

/** Posten eintragen oder ändern (Phase 6, AP-9, T22): vier Aufteilungen, Rest sofort sichtbar. */
export function ExpenseForm({ overview, expense, onSaved, onCancel }: { overview: Expenses; expense: Expense | null; onSaved(o: Expenses): void; onCancel(): void }) {
  const [d, setDraft] = useState<Draft>(() => (expense ? draftFrom(expense) : newDraft(overview)));
  const [guest, setGuest] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);

  // Bekannte Personen und im Formular neu genannte Gäste; wer da war oder mitzahlt, steht oben
  const known = new Set(overview.people.map((p) => p.key));
  const extra = [...new Set([d.payer, ...Object.keys(d.values)])].filter((k) => k && !known.has(k));
  const all = [
    ...overview.people.map((p) => ({ key: p.key, guest: p.is_guest, there: p.attending })),
    ...extra.map((key) => ({ key, guest: true, there: true })),
  ];
  const [first] = useState(() => new Set(Object.keys(d.values)));
  const people = [...all].sort((a, b) => Number(b.there || first.has(b.key)) - Number(a.there || first.has(a.key)));
  const label = (key: string) => (key === overview.me ? `${overview.people.find((p) => p.key === key)?.name ?? 'Du'} (du)` : personName(overview, key));

  const cents = preview(d);
  const open = problem(d);

  const addGuest = () => {
    const key = guestKey(overview, guest);
    if (!key) return;
    if (!(key in d.values)) setDraft(toggle(d, key));
    setGuest('');
  };

  const send = async (fn: () => Promise<Expenses>) => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await fn());
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (open) return;
    void send(() =>
      expense ? api<Expenses>(`/expenses/${expense.id}`, { method: 'PUT', body: body(d) }) : api<Expenses>(`/game-nights/${overview.game_night_id}/expenses`, { method: 'POST', body: body(d) }),
    );
  };

  return (
    <main className="page">
      <header className="title-bar">
        <button className="btn ghost" onClick={onCancel}>
          ‹ Zurück
        </button>
        <h2>{expense ? 'Ausgabe ändern' : 'Ausgabe eintragen'}</h2>
      </header>
      <form className="stack" onSubmit={submit}>
        <div className="filter-chips" role="group" aria-label="Art">
          {KINDS.map((k) => (
            <button key={k.id} type="button" className={d.kind === k.id ? 'fchip on' : 'fchip'} aria-pressed={d.kind === k.id} onClick={() => setDraft({ ...d, kind: k.id })}>
              {k.label}
            </button>
          ))}
        </div>

        <div className="or-grid">
          <label className="field">
            <span>Betrag in Euro</span>
            <input value={d.amount} onChange={(e) => setDraft({ ...d, amount: e.target.value })} inputMode="decimal" autoComplete="off" placeholder="24,80" />
          </label>
          <label className="field">
            <span>Wofür (optional)</span>
            <input value={d.note} onChange={(e) => setDraft({ ...d, note: e.target.value })} maxLength={80} autoComplete="off" placeholder="Pizza" />
          </label>
        </div>

        <label className="field">
          <span>Bezahlt von</span>
          <select value={d.payer} onChange={(e) => setDraft({ ...d, payer: e.target.value })}>
            {people.map((p) => (
              <option key={p.key} value={p.key}>
                {label(p.key)}
                {p.guest ? ' · Gast' : ''}
              </option>
            ))}
          </select>
        </label>

        <div className="segmented" role="group" aria-label="Aufteilung">
          {SPLITS.map((s) => (
            <button key={s.id} type="button" className={d.split === s.id ? 'on' : undefined} aria-pressed={d.split === s.id} onClick={() => d.split !== s.id && setDraft(withSplit(d, s.id))}>
              {s.label}
            </button>
          ))}
        </div>

        <ul className="share-list" aria-label="Wer zahlt mit">
          {people.map((p) => {
            const on = p.key in d.values;
            return (
              <li key={p.key}>
                <label className="share-who">
                  <input type="checkbox" checked={on} onChange={() => setDraft(toggle(d, p.key))} />
                  <span className={on ? undefined : 'muted'}>
                    {label(p.key)}
                    {p.guest && <small className="muted"> Gast</small>}
                  </span>
                </label>
                {on && d.split !== 'equal' && (
                  <input
                    className="share-input"
                    value={d.values[p.key]}
                    onChange={(e) => setDraft({ ...d, values: { ...d.values, [p.key]: e.target.value } })}
                    inputMode={d.split === 'shares' ? 'numeric' : 'decimal'}
                    placeholder={d.split === 'shares' ? '1' : '0'}
                    autoComplete="off"
                    aria-label={`${UNIT[d.split]} für ${personName(overview, p.key)}`}
                  />
                )}
                {on && d.split !== 'exact' && <span className="share-cents muted small">{cents[p.key] === undefined ? '' : euro(cents[p.key])}</span>}
              </li>
            );
          })}
        </ul>

        <div className="row">
          <input value={guest} onChange={(e) => setGuest(e.target.value)} maxLength={40} placeholder="Gast mit Namen" aria-label="Gast mit Namen" autoComplete="off" />
          <button type="button" className="btn" disabled={!guest.trim()} onClick={addGuest}>
            Hinzufügen
          </button>
        </div>

        {open && d.amount.trim() !== '' && (
          <div className="warn-box" role="status">
            {open}
            {canSpread(d) && (
              <button type="button" className="btn ghost inline" onClick={() => setDraft(spreadRest(d))}>
                Rest auf alle verteilen
              </button>
            )}
          </div>
        )}
        {error && (
          <p className="warn" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn primary big" disabled={busy || open !== null}>
          {expense ? 'Speichern' : 'Eintragen'}
        </button>
        <p className="muted small center-text">Bleiben beim Teilen Cent übrig, verteilt die App sie reihum.</p>
      </form>
      {expense &&
        (confirm ? (
          <section className="card left">
            <p>Posten wirklich löschen? Die Beträge rechnen sich neu.</p>
            <div className="row">
              <button className="btn danger" disabled={busy} onClick={() => void send(() => api<Expenses>(`/expenses/${expense.id}`, { method: 'DELETE' }))}>
                Posten löschen
              </button>
              <button className="btn ghost" onClick={() => setConfirm(false)}>
                Behalten
              </button>
            </div>
          </section>
        ) : (
          <button className="btn ghost danger" onClick={() => setConfirm(true)}>
            Posten löschen
          </button>
        ))}
    </main>
  );
}
