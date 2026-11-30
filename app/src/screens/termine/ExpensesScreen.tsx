import { useEffect, useState } from 'react';
import { api, errorText } from '../../api/client';
import type { Expense, Expenses, GameNight, GroupMembership } from '../../api/types';
import { KINDS, euro, mySummary, personName, signed, sortedTransfers, splitText } from '../../domain/expenses';
import { groupLabel, when } from '../../domain/poll';
import { ExpenseForm } from './ExpenseForm';

/** Karte am Spieleabend (Entwurf A): mein Stand, ein Tipp öffnet die Ausgaben. */
export function ExpensesCard({ nightId, onOpen }: { nightId: string; onOpen(): void }) {
  const [o, setOverview] = useState<Expenses | null>(null);
  useEffect(() => {
    let active = true;
    // Zuschauer bekommen 403 und sehen die Karte nicht
    api<Expenses>(`/game-nights/${nightId}/expenses`)
      .then((x) => active && setOverview(x))
      .catch(() => active && setOverview(null));
    return () => {
      active = false;
    };
  }, [nightId]);
  if (!o) return null;
  const mine = mySummary(o);
  return (
    <button className="night-card expenses-card" onClick={onOpen}>
      <span className="nc-body">
        <strong>Ausgaben</strong>
        <span className="muted small">{o.expenses.length === 0 ? 'Booster, Essen und Trinken teilen' : `${euro(o.total_cents)} insgesamt · ${mine.text}`}</span>
      </span>
      {mine.cents !== 0 && <strong className={mine.cents < 0 ? 'amount minus' : 'amount plus'}>{signed(mine.cents)}</strong>}
    </button>
  );
}

/** Ausgaben eines Spieleabends (Phase 6, AP-9, Entwurf A): mein Saldo, wer wem zahlt, Posten. */
export function ExpensesScreen({ nightId, groups, onBack }: { nightId: string; groups: readonly GroupMembership[]; onBack(): void }) {
  const [night, setNight] = useState<GameNight | null>(null);
  const [o, setOverview] = useState<Expenses | null>(null);
  const [form, setForm] = useState<Expense | 'new' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([api<GameNight>(`/game-nights/${nightId}`), api<Expenses>(`/game-nights/${nightId}/expenses`)])
      .then(([n, x]) => {
        if (!active) return;
        setNight(n);
        setOverview(x);
      })
      .catch((err: unknown) => active && setError(errorText(err)));
    return () => {
      active = false;
    };
  }, [nightId]);

  if (o && form !== null) {
    return (
      <ExpenseForm
        overview={o}
        expense={form === 'new' ? null : form}
        onSaved={(x) => {
          setOverview(x);
          setForm(null);
        }}
        onCancel={() => setForm(null)}
      />
    );
  }

  const groupName = night ? groupLabel(groups, night.group_id) : null;
  const header = (
    <header className="title-bar">
      <button className="btn ghost" onClick={onBack}>
        ‹ Zurück
      </button>
      <div className="title">
        <h2>Ausgaben</h2>
        {night && <span className="muted small">{[groupName, when(night.starts_at), night.location].filter(Boolean).join(' · ')}</span>}
      </div>
    </header>
  );

  if (!o) {
    return (
      <main className="page">
        {header}
        {error ? (
          <p className="warn" role="alert">
            {error}
          </p>
        ) : (
          <p className="muted">Lade Ausgaben …</p>
        )}
      </main>
    );
  }

  const run = async (fn: () => Promise<Expenses>) => {
    setBusy(true);
    setError(null);
    try {
      setOverview(await fn());
    } catch (err) {
      setError(errorText(err));
      // Hat sich inzwischen etwas geändert, gleich den neuen Stand zeigen
      api<Expenses>(`/game-nights/${nightId}/expenses`)
        .then(setOverview)
        .catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };

  const mine = mySummary(o);
  const moves = sortedTransfers(o);
  // Gold genau einmal: erst die eigene Schuld begleichen, sonst eintragen
  const gold = moves.find((t) => t.from_person === o.me);

  return (
    <main className="page expenses">
      {header}
      <section className="saldo-card">
        <span className="muted small">{mine.text}</span>
        {mine.cents !== 0 && <strong className={mine.cents < 0 ? 'saldo minus' : 'saldo plus'}>{euro(Math.abs(mine.cents))}</strong>}
        {o.expenses.length > 0 && <span className="muted small">von {euro(o.total_cents)} insgesamt</span>}
      </section>

      {error && (
        <p className="warn" role="alert">
          {error}
        </p>
      )}

      {moves.length > 0 && (
        <section className="stack">
          <h3 className="sec-title">Wer zahlt wem</h3>
          <ul className="transfer-list">
            {moves.map((t) => (
              <li key={t.from_person + t.to_person} className={t === gold ? 'hot' : undefined}>
                <div className="tr-line">
                  <span>
                    <strong>{personName(o, t.from_person)}</strong> an <strong>{t.to_person === o.me ? 'dich' : personName(o, t.to_person)}</strong>
                  </span>
                  <strong className="amount">{euro(t.amount_cents)}</strong>
                </div>
                {t.can_settle && (
                  <div className="row">
                    {t === gold && t.paypal_url && (
                      <a className="btn primary" href={t.paypal_url} target="_blank" rel="noopener noreferrer">
                        PayPal öffnen
                      </a>
                    )}
                    <button
                      className={t === gold && !t.paypal_url ? 'btn primary' : 'btn'}
                      disabled={busy}
                      onClick={() => void run(() => api<Expenses>(`/game-nights/${nightId}/settlements`, { method: 'POST', body: { from_person: t.from_person, to_person: t.to_person, amount_cents: t.amount_cents } }))}
                    >
                      {t.to_person === o.me ? 'Erhalten' : 'Bezahlt'}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {o.people.some((p) => p.balance_cents !== 0) && (
        <details className="option-details">
          <summary className="muted small">Salden aller Personen</summary>
          <ul className="member-list">
            {o.people
              .filter((p) => p.balance_cents !== 0)
              .map((p) => (
                <li key={p.key} className="tr-line">
                  <span>{personName(o, p.key)}</span>
                  <strong className={p.balance_cents < 0 ? 'amount minus' : 'amount plus'}>{signed(p.balance_cents)}</strong>
                </li>
              ))}
          </ul>
        </details>
      )}

      {o.expenses.length > 0 && (
        <section className="stack">
          <h3 className="sec-title">Posten</h3>
          <ul className="expense-list">
            {o.expenses.map((e) => {
              const kind = KINDS.find((k) => k.id === e.kind)!;
              const content = (
                <>
                  <span className="ex-icon" aria-hidden="true">
                    {kind.short}
                  </span>
                  <span className="ex-body">
                    <strong>{e.note ?? kind.label}</strong>
                    <span className="muted small">
                      {personName(o, e.payer)} · {splitText(e)}
                    </span>
                  </span>
                  <strong className="amount">{euro(e.amount_cents)}</strong>
                </>
              );
              return (
                <li key={e.id}>
                  {e.can_edit ? (
                    <button className="expense-item" onClick={() => setForm(e)} aria-label={`${e.note ?? kind.label} ändern`}>
                      {content}
                    </button>
                  ) : (
                    <div className="expense-item">{content}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {o.can_add && (
        <button className={gold ? 'btn big' : 'btn primary big'} onClick={() => setForm('new')}>
          Ausgabe eintragen
        </button>
      )}

      {o.settlements.length > 0 && (
        <details className="option-details">
          <summary className="muted small">Erledigt ({o.settlements.length})</summary>
          <ul className="member-list">
            {o.settlements.map((s) => (
              <li key={s.id} className="tr-line">
                <span>
                  {personName(o, s.from_person)} an {s.to_person === o.me ? 'dich' : personName(o, s.to_person)} · {euro(s.amount_cents)}
                </span>
                {s.can_undo && (
                  <button className="btn ghost" disabled={busy} onClick={() => void run(() => api<Expenses>(`/settlements/${s.id}`, { method: 'DELETE' }))}>
                    Zurücknehmen
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </main>
  );
}
