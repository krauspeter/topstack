import { useCallback, useEffect, useState } from 'react';
import { api, errorText } from '../../api/client';
import { useLive } from '../../api/live';
import type { SpectatorLink, Tournament } from '../../api/types';
import { useWakeLock } from '../../hooks';
import { Arena } from './Arena';

const POLL_MS = 5_000;
const POLL_LIVE_MS = 30_000;

/**
 * Tisch-Modus (Phase 5, AP-11): dieselbe Arena wie beim Zuschauer-Link, aber für Mitglieder
 * mit ihrer Anmeldung, z. B. auf einem Tablet oder Fernseher am Tisch. Bildschirm bleibt an.
 */
export function TableMode({ id, onBack }: { id: string; onBack(): void }) {
  const [t, setT] = useState<Tournament | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<SpectatorLink | null>(null);

  const load = useCallback(async () => {
    try {
      setT(await api<Tournament>(`/tournaments/${id}`));
      setError(null);
    } catch (err) {
      setError(errorText(err));
    }
  }, [id]);

  const connected = useLive(id, () => void load());
  useWakeLock(true);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), connected ? POLL_LIVE_MS : POLL_MS);
    return () => window.clearInterval(timer);
  }, [load, connected]);

  // Gibt es einen Zuschauer-Link, zeigt die Arena dessen QR-Code zum Mitschauen
  useEffect(() => {
    api<SpectatorLink | null>(`/tournaments/${id}/spectator-link`)
      .then(setLink)
      .catch(() => setLink(null));
  }, [id]);

  const fullscreen = () => {
    const el = document.documentElement;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void el.requestFullscreen?.().catch(() => undefined);
  };

  if (!t) return <main className="page center muted">{error ?? 'Lade Turnier …'}</main>;
  return (
    <Arena
      t={t}
      connected={connected}
      shareUrl={link?.url ?? null}
      band="Tisch-Modus. Ergebnisse tragt ihr wie immer am Handy ein."
      actions={
        <span className="table-actions">
          <button className="btn ghost small" onClick={fullscreen}>
            Vollbild
          </button>
          <button className="btn ghost small" onClick={onBack}>
            Zurück
          </button>
        </span>
      }
    />
  );
}
