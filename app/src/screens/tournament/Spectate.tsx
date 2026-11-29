import { useCallback, useEffect, useState } from 'react';
import { ApiError, api, errorText } from '../../api/client';
import { useLive } from '../../api/live';
import type { MatchInfo, Tournament } from '../../api/types';
import { Avatar } from '../../Avatar';
import { useWakeLock } from '../../hooks';
import { QrCode } from '../QrCode';
import { ShareImageButton } from './ShareImage';
import { Ceremony, StandingsTable } from './TournamentPlay';

/** Ohne WebSocket alle 5 s nachladen, mit nur zur Sicherheit alle 30 s. */
const POLL_MS = 5_000;
const POLL_LIVE_MS = 30_000;

const PHASE: Partial<Record<Tournament['status'], string>> = {
  setup: 'Anmeldung läuft',
  seated: 'Plätze ausgelost',
  drafting: 'Draft läuft',
  paused: 'Pause',
  cancelled: 'Abgebrochen',
};

/**
 * Öffentliche Live-Ansicht über den Zuschauer-Link (Phase 5, AP-7): ohne Konto, nur lesen.
 * Am Handy hochkant untereinander, quer oder am Fernseher als „Arena“: laufende
 * Matches links groß, Tabelle rechts, QR-Code zum Mitschauen oben rechts.
 */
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

  const round = t.rounds.find((r) => r.number === t.current_round) ?? null;
  const finished = t.status === 'finished';
  const running = (round?.matches ?? []).filter((m) => m.status !== 'finished');
  const done = (round?.matches ?? []).filter((m) => m.status === 'finished');
  const totalRounds = t.rounds.length;
  const phase = PHASE[t.status];
  const shareUrl = `${location.origin}/zuschauen/${encodeURIComponent(token)}`;

  return (
    <main className="spectate" data-testid="spectate">
      <header className="spectate-head">
        <h1 className="spectate-title">{t.set_code.toUpperCase()}</h1>
        <p className="spectate-meta">
          {t.group_name}
          {t.current_round !== null && !finished && ` · Runde ${t.current_round} von ${totalRounds}`}
          {round?.bye && !finished && ` · Freilos: ${round.bye}`}
          {phase && ` · ${phase}`}
        </p>
        {!finished && t.status !== 'cancelled' && (
          <span className={connected ? 'badge live' : 'badge'} title={connected ? 'Live verbunden' : 'Lädt alle paar Sekunden neu'}>
            {connected ? 'Live' : 'Aktualisiert'}
          </span>
        )}
        <span className="spectate-qr">
          <span className="muted">Mitschauen</span>
          <QrCode text={shareUrl} label="QR-Code zum Mitschauen auf dem Handy" />
        </span>
      </header>
      <p className="spectate-band muted small">Du schaust zu. Ergebnisse tragen die Spieler am Tisch ein.</p>

      {finished ? (
        <div className="spectate-final">
          <Ceremony standings={t.standings} entries={t.entries} awards={t.awards} />
          <ShareImageButton t={t} />
          <StandingsTable standings={t.standings} finished />
        </div>
      ) : (
        <div className="arena">
          <section className="arena-matches" aria-label="Matches">
            {running.map((m) => (
              <ArenaMatch key={m.id} m={m} />
            ))}
            {done.map((m) => (
              <ArenaMatch key={m.id} m={m} />
            ))}
            {round === null && (
              <p className="muted">
                {t.status === 'cancelled' ? 'Das Turnier wurde abgebrochen.' : 'Die erste Runde hat noch nicht begonnen.'}
              </p>
            )}
          </section>
          {t.standings.length > 0 && (
            <section className="arena-table">
              <StandingsTable standings={t.standings} finished={false} />
            </section>
          )}
        </div>
      )}
    </main>
  );
}

/** Ein Match groß: Lebenspunkte im laufenden Spiel, sonst Spielstand. */
function ArenaMatch({ m }: { m: MatchInfo }) {
  const live = m.status === 'running' && typeof m.life_a === 'number' && typeof m.life_b === 'number';
  const side = (name: string, avatar: string | null | undefined, life: number | null) => (
    <div className="arena-side">
      <Avatar avatar={avatar} name={name} size={56} />
      <strong>{name}</strong>
      {live && <span className={life !== null && life <= 5 ? 'arena-life low' : 'arena-life'}>{life}</span>}
    </div>
  );
  return (
    <article className={`arena-match ${m.status}`} data-testid="arena-match" aria-label={`${m.player_a} gegen ${m.player_b}`}>
      {side(m.player_a, m.avatar_a, m.life_a)}
      <div className="arena-mid">
        <span className="arena-games">
          {m.games_a} : {m.games_b}
        </span>
        <span className="muted small">
          {m.status === 'finished' ? 'fertig' : live ? `Spiel ${m.game_no ?? 1}` : m.status === 'running' ? 'läuft' : 'gleich'}
        </span>
      </div>
      {side(m.player_b, m.avatar_b, m.life_b)}
    </article>
  );
}
