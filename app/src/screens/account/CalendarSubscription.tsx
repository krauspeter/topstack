import { useEffect, useState } from 'react';
import { api, errorText } from '../../api/client';

interface State {
  active: boolean;
  created_at: string | null;
}

interface Link {
  url: string;
  https_url: string;
}

/**
 * Abo-Kalender im Profil (Phase 6, AP-5, T2): ein geheimer Link je Konto mit allen
 * Spieleabenden der eigenen Gruppen. Der Server speichert nur den Hash; den Link gibt es
 * deshalb nur direkt nach dem Erzeugen. Neu erzeugen macht den alten ungültig.
 */
export function CalendarSubscription() {
  const [state, setState] = useState<State | null>(null);
  const [link, setLink] = useState<Link | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api<State>('/me/calendar')
      .then((s) => active && setState(s))
      .catch(() => active && setState(null));
    return () => {
      active = false;
    };
  }, []);

  const create = async () => {
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      setLink(await api<Link>('/me/calendar', { method: 'POST' }));
      setState({ active: true, created_at: new Date().toISOString() });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    setBusy(true);
    setError(null);
    try {
      await api('/me/calendar', { method: 'DELETE' });
      setLink(null);
      setState({ active: false, created_at: null });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.https_url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="stack calendar-sub">
      <h3>Kalender</h3>
      <p className="muted small">Alle Spieleabende deiner Gruppen im Kalender deines Handys. Verschiebungen und Absagen kommen von selbst nach, meist innerhalb einer Stunde.</p>
      {link ? (
        <>
          <a className="btn" href={link.url}>
            Im Kalender abonnieren
          </a>
          <button className="btn ghost" onClick={() => void copy()}>
            {copied ? 'Link kopiert' : 'Link kopieren (für Google Kalender am PC)'}
          </button>
          <p className="muted small">Der Link ist geheim: Wer ihn hat, sieht Termine, Orte und Sets deiner Gruppen. Er wird nur jetzt angezeigt.</p>
        </>
      ) : (
        <button className="btn" disabled={busy || state === null} onClick={() => void create()}>
          {state?.active ? 'Neuen Abo-Link erzeugen' : 'Kalender abonnieren'}
        </button>
      )}
      {state?.active && !link && <p className="muted small">Abo aktiv seit {state.created_at ? new Date(state.created_at).toLocaleDateString('de-DE') : '–'}. Ein neuer Link macht den alten ungültig.</p>}
      {state?.active && (
        <button className="btn ghost danger" disabled={busy} onClick={() => void stop()}>
          Abo beenden
        </button>
      )}
      {error && (
        <p className="warn small" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
