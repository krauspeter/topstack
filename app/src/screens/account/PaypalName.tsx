import { type FormEvent, useState } from 'react';
import { api, errorText } from '../../api/client';
import type { Me } from '../../api/types';

/** PayPal.me-Name im Profil (Phase 6, AP-9, T8): freiwillig, ergibt bei Ausgaben einen Link mit Betrag. */
export function PaypalName({ me, onChange }: { me: Me; onChange(me: Me): void }) {
  const [name, setName] = useState(me.paypal_name ?? '');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = name.trim() !== (me.paypal_name ?? '');

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const updated = await api<Me>('/me', { method: 'PATCH', body: { paypal_name: name.trim() } });
      onChange(updated);
      setName(updated.paypal_name ?? '');
      setSaved(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="stack paypal-name">
      <h3>PayPal.me</h3>
      <p className="muted small">Freiwillig. Wer dir vom Spieleabend Geld schuldet, bekommt damit einen Link mit dem Betrag. Sichtbar für Mitglieder deiner Gruppen, die dir etwas zahlen.</p>
      <form className="row" onSubmit={save}>
        <input value={name} onChange={(e) => { setName(e.target.value); setSaved(false); }} maxLength={100} placeholder="Name oder Link" aria-label="PayPal.me-Name" autoComplete="off" autoCapitalize="none" />
        <button className="btn" type="submit" disabled={busy || !dirty}>
          {name.trim() === '' && me.paypal_name ? 'Entfernen' : 'Übernehmen'}
        </button>
      </form>
      {saved && !dirty && (
        <p className="ok small" role="status">
          {me.paypal_name ? 'Gespeichert.' : 'Entfernt.'}
        </p>
      )}
      {error && (
        <p className="warn small" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
