import { useCallback, useEffect, useState } from 'react';
import { ApiError, api, errorText } from '../../api/client';
import { useLive } from '../../api/live';
import type { Tournament } from '../../api/types';
import { useWakeLock } from '../../hooks';
import { Arena } from './Arena';

/** Ohne WebSocket alle 5 s nachladen, mit nur zur Sicherheit alle 30 s. */
const POLL_MS = 5_000;
const POLL_LIVE_MS = 30_000;

/** Öffentliche Live-Ansicht über den Zuschauer-Link (Phase 5, AP-7): ohne Konto, nur lesen. */
export function Spectate({ token }: { token: string }) {
  const [t, setT] = useState<Tournament | null>(null);
  const [error, setError] = useState<{ gone: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setT(await api<Tournament>(`/spectate/${encodeURIComponent(token)}`));
      setError(null);
    } catch (err) {
      const gone = err instanceof ApiError && (err.status === 410 || err.status === 404);
      setError({ gone, text: errorText(err) });
      if (gone) setT(null);
    }
  }, [token]);

  const connected = useLive(error?.gone ? null : (t?.id ?? null), () => void load(), 150, token);
  useWakeLock(!error?.gone);

  useEffect(() => {
    void load();
    if (error?.gone) return;
    const timer = window.setInterval(() => void load(), connected ? POLL_LIVE_MS : POLL_MS);
    return () => window.clearInterval(timer);
  }, [load, connected, error?.gone]);

  if (error?.gone) {
    return (
      <main className="page center">
        <section className="card stack">
          <h2>Link abgelaufen</h2>
          <p>{error.text}</p>
          <p className="muted small">Zuschauer-Links gelten bis 6 Uhr am Morgen nach dem Turnier oder bis jemand sie sperrt.</p>
        </section>
      </main>
    );
  }
  if (!t) return <main className="page center muted">{error?.text ?? 'Lade Turnier …'}</main>;
  return (
    <Arena
      t={t}
      connected={connected}
      shareUrl={`${location.origin}/zuschauen/${encodeURIComponent(token)}`}
      band="Du schaust zu. Ergebnisse tragen die Spieler am Tisch ein."
    />
  );
}
