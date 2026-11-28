import { useState } from 'react';
import { api, errorText } from '../../api/client';
import type { SpectatorLink } from '../../api/types';
import { type CastOutcome, castMessage, castOutcome, validUntil } from '../../domain/spectator';
import { QrCode } from '../QrCode';

/** Presentation API (Chrome mit Chromecast/Google TV); fehlt in den TypeScript-Typen. */
type PresentationRequestCtor = new (urls: string[]) => { start(): Promise<unknown> };

const ICON = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/**
 * Zuschauer-Link teilen (Phase 5, AP-7): QR-Code, Teilen-Menü, Kopieren, auf den Fernseher
 * bringen und sperren. Alle Mitglieder sehen denselben Link; sperren dürfen Ersteller und Admins.
 */
export function SpectatorShare({ tournamentId }: { tournamentId: string }) {
  const [link, setLink] = useState<SpectatorLink | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [tvHelp, setTvHelp] = useState(false);
  const [cast, setCast] = useState<CastOutcome | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const path = `/tournaments/${tournamentId}/spectator-link`;
  const canShare = 'share' in navigator;

  const show = async () => {
    setOpen(true);
    setError(null);
    setNote(null);
    setBusy(true);
    try {
      setLink(await api<SpectatorLink>(path, { method: 'POST' }));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const share = async () => {
    if (!link) return;
    try {
      await navigator.share({ title: 'TopStack: Turnier live', text: 'Turnier live verfolgen, ohne Anmeldung:', url: link.url });
    } catch {
      // abgebrochen: nichts zu tun
    }
  };

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      setNote('Link kopiert.');
    } catch {
      setNote('Kopieren ging nicht. Bitte den Link unter dem QR-Code markieren.');
    }
  };

  /** Chrome mit Google TV/Chromecast: Seite direkt auf den Fernseher; sonst sagen, warum nicht. */
  const toTv = async () => {
    if (!link) return;
    const Request = (window as unknown as { PresentationRequest?: PresentationRequestCtor }).PresentationRequest;
    let outcome: CastOutcome = 'unsupported';
    if (Request) {
      try {
        await new Request([link.url]).start();
        outcome = 'started';
      } catch (err) {
        outcome = castOutcome(err);
      }
    }
    setCast(outcome);
    if (outcome === 'none' || outcome === 'unsupported') setTvHelp(true);
    if (outcome === 'started') setTvHelp(false);
  };
  const installed = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;

  const revoke = async () => {
    setBusy(true);
    try {
      await api(path, { method: 'DELETE' });
      setLink(null);
      setOpen(false);
      setConfirmRevoke(false);
      setNote('Zuschauer-Link gesperrt. Ein neuer Link hat einen neuen QR-Code.');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <div className="stack">
        <button className="btn ghost big" onClick={() => void show()}>
          <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" {...ICON}>
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
          Zuschauer-Link
        </button>
        {note && (
          <p className="muted small" role="status">
            {note}
          </p>
        )}
      </div>
    );
  }

  return (
    <section className="card stack spectator-share" aria-label="Zuschauer-Link">
      <h3>Zuschauer-Link</h3>
      {!link && busy && <div className="skeleton" style={{ height: 220 }} aria-label="Lade Zuschauer-Link" />}
      {link && (
        <>
          <div className="spectator-qr">
            <QrCode text={link.url} label="QR-Code für Zuschauer" />
          </div>
          <p className="muted small center-text">Gültig {validUntil(link.expires_at)}. Ohne Anmeldung, nur ansehen.</p>
          <p className="muted small break">{link.url}</p>
          <div className={canShare ? 'row2' : 'stack'}>
            {canShare && (
              <button className="btn" onClick={() => void share()}>
                <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" {...ICON}>
                  <path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7" />
                  <path d="M12 3v13" />
                  <path d="m7 8 5-5 5 5" />
                </svg>
                Teilen
              </button>
            )}
            <button className="btn" onClick={() => void copy()}>
              <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" {...ICON}>
                <rect x="9" y="9" width="12" height="12" rx="2" />
                <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
              </svg>
              Kopieren
            </button>
          </div>
          <button className="btn" onClick={() => void toTv()}>
            <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" {...ICON}>
              <rect x="2" y="4" width="20" height="13" rx="2" />
              <path d="M8 21h8" />
              <path d="M12 17v4" />
            </svg>
            Auf Fernseher zeigen
          </button>
          {cast && (
            <p className="small" role="status" data-testid="cast-result">
              {castMessage(cast, installed)}
            </p>
          )}
          {tvHelp && (
            <div className="tv-help" role="note" aria-label="Auf den Fernseher bringen">
              <p>
                <strong>Vom PC mit Chrome:</strong> diese Seite öffnen, dann Chrome-Menü ⋮ → „Streamen, speichern und teilen“ → „Streamen …“ →
                Google TV oder Chromecast wählen. Der Tab bleibt offen, sonst ist der PC frei.
              </p>
              <p>
                <strong>Vom Android-Handy:</strong> Schnelleinstellungen von oben herunterwischen → „Bildschirm übertragen“ (auch „Smart View“
                oder „Streamen“) → Fernseher wählen, dann die Zuschauer-Seite öffnen und das Handy quer halten. Das Handy bleibt dabei belegt.
              </p>
              <p>
                <strong>Vom iPhone:</strong> Kontrollzentrum → „Bildschirmsynchronisierung“ → Apple TV oder AirPlay-Fernseher, Handy quer halten.
              </p>
              <p>
                <strong>Fernseher mit Browser:</strong> diese Adresse dort öffnen: <span className="break">{link.url}</span>
              </p>
            </div>
          )}
          {link.can_revoke &&
            (confirmRevoke ? (
              <div className="stack">
                <p className="small">Danach sehen Zuschauer mit diesem Link nichts mehr.</p>
                <div className="row2">
                  <button className="btn danger" onClick={() => void revoke()} disabled={busy}>
                    Sperren
                  </button>
                  <button className="btn" onClick={() => setConfirmRevoke(false)}>
                    Abbrechen
                  </button>
                </div>
              </div>
            ) : (
              <button className="btn danger" onClick={() => setConfirmRevoke(true)}>
                Link sperren
              </button>
            ))}
        </>
      )}
      {note && (
        <p className="muted small" role="status">
          {note}
        </p>
      )}
      {error && (
        <p className="warn" role="alert">
          {error}
        </p>
      )}
      <button className="btn ghost" onClick={() => setOpen(false)}>
        Ausblenden
      </button>
    </section>
  );
}
