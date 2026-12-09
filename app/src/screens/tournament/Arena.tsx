import type { ReactNode } from 'react';
import type { MatchInfo, TickerItem, Tournament } from '../../api/types';
import { Avatar } from '../../Avatar';
import { LOW_TIME_MS, clockText, duelText, remaining, tickerText } from '../../domain/arena';
import { coinColor } from '../../domain/awards';
import { type CurvePoint, stepPath } from '../../domain/lifeCurve';
import { tournamentTitle } from '../../domain/format';
import { useNow } from '../../hooks';
import { BuildCountdown } from './BuildCountdown';
import { lineColor } from '../LifeCurve';
import { QrCode } from '../QrCode';
import { AwardCoin } from './Awards';
import { ShareImageButton } from './ShareImage';
import { Ceremony, StandingsTable } from './TournamentPlay';
import { SeatingView } from './TournamentView';

const PHASE: Partial<Record<Tournament['status'], string>> = {
  setup: 'Anmeldung läuft',
  building: 'Deckbau läuft',
  seated: 'Plätze ausgelost',
  drafting: 'Draft läuft',
  paused: 'Pause',
  cancelled: 'Abgebrochen',
};

/**
 * Großbild-Ansicht eines Turniers (Phase 5, AP-7 und AP-11): für Zuschauer über den Link und
 * für Mitglieder als Tisch-Modus. Hochkant untereinander, quer und am Fernseher als „Arena“:
 * laufende Matches mit Restzeit, Kurve und Duell-Bilanz links, Tabelle rechts, Uhr der Runde
 * und QR-Code oben, Award-Ticker unten. Vor Runde 1 die Tischgrafik, danach die Siegerehrung.
 */
export function Arena({
  t,
  connected,
  shareUrl,
  band,
  actions,
}: {
  t: Tournament;
  connected: boolean;
  /** Adresse für den QR-Code „Mitschauen“; ohne gültigen Zuschauer-Link keiner. */
  shareUrl: string | null;
  band: string;
  /** Knöpfe oben rechts (Tisch-Modus: Vollbild, Zurück). */
  actions?: ReactNode;
}) {
  const now = useNow(1000, t.status === 'running');
  const round = t.rounds.find((r) => r.number === t.current_round) ?? null;
  const finished = t.status === 'finished';
  const running = (round?.matches ?? []).filter((m) => m.status !== 'finished');
  const done = (round?.matches ?? []).filter((m) => m.status === 'finished');
  const totalRounds = t.rounds.length;
  const phase = PHASE[t.status];
  const colorsOf = (id: string) => t.entries.find((e) => e.player_id === id)?.colors ?? undefined;
  const seated = t.entries
    .filter((e) => e.status === 'accepted' && e.seat_no !== null)
    .sort((a, b) => (a.seat_no ?? 0) - (b.seat_no ?? 0));
  const roundClock = round?.started_at && t.status === 'running' ? clockText(now - Date.parse(round.started_at)) : null;

  return (
    <main className="spectate" data-testid="spectate">
      <header className="spectate-head">
        <h1 className="spectate-title">{tournamentTitle(t).toUpperCase()}</h1>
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
        {roundClock && (
          <span className="round-clock" data-testid="round-clock" aria-label={`Runde läuft seit ${roundClock}`}>
            <small>Runde läuft</small>
            {roundClock}
          </span>
        )}
        {shareUrl && (
          <span className="spectate-qr">
            <span className="muted">Mitschauen</span>
            <QrCode text={shareUrl} label="QR-Code zum Mitschauen auf dem Handy" />
          </span>
        )}
        {actions}
      </header>
      <p className="spectate-band muted small">{band}</p>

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
              <ArenaMatch key={m.id} m={m} now={now} colors={[colorsOf(m.player_a_id), colorsOf(m.player_b_id)]} />
            ))}
            {done.map((m) => (
              <ArenaMatch key={m.id} m={m} now={now} colors={[colorsOf(m.player_a_id), colorsOf(m.player_b_id)]} />
            ))}
            {round === null &&
              (t.status === 'cancelled' ? (
                <p className="muted">Das Turnier wurde abgebrochen.</p>
              ) : t.status === 'building' ? (
                <BuildCountdown settings={t.settings} big />
              ) : t.seating && seated.length > 0 ? (
                <div className="arena-seating">
                  <SeatingView tournament={t} seated={seated} />
                </div>
              ) : (
                <p className="muted">Die erste Runde hat noch nicht begonnen.</p>
              ))}
          </section>
          {(t.standings.length > 0 || (t.ticker?.length ?? 0) > 0) && (
            <section className="arena-table">
              {t.standings.length > 0 && <StandingsTable standings={t.standings} finished={false} />}
              {(t.ticker?.length ?? 0) > 0 && <Ticker items={t.ticker ?? []} t={t} />}
            </section>
          )}
        </div>
      )}
    </main>
  );
}

/** Ein Match groß: Lebenspunkte, Restzeit, Kurve des laufenden Spiels und Duell-Bilanz. */
function ArenaMatch({ m, now, colors }: { m: MatchInfo; now: number; colors: [string | undefined, string | undefined] }) {
  const live = m.status === 'running' && typeof m.life_a === 'number' && typeof m.life_b === 'number';
  const left = m.status !== 'finished' ? remaining(m.started_at, m.time_limit_min, now) : null;
  const lines: [string, string] = [lineColor(colors[0], 0), lineColor(colors[1], 1)];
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
        {left !== null && (
          <span className={left < LOW_TIME_MS ? 'arena-timer low' : 'arena-timer'} data-testid="match-timer">
            {left >= 0 ? `noch ${clockText(left)}` : `Zeit! ${clockText(left)}`}
          </span>
        )}
      </div>
      {side(m.player_b, m.avatar_b, m.life_b)}
      {(live || m.duel) && (
        <div className="arena-extra">
          {live && m.curve && m.curve.length > 1 ? <MiniCurve points={m.curve} colors={lines} names={[m.player_a, m.player_b]} /> : <span />}
          {m.duel && (
            <p className="arena-duel" data-testid="duel">
              <b>{duelText(m.duel, m.player_a, m.player_b)}</b>
              {m.duel.elo_a != null && m.duel.elo_b != null && (
                <>
                  <br />
                  Elo {Math.round(m.duel.elo_a)} · {Math.round(m.duel.elo_b)}
                </>
              )}
            </p>
          )}
        </div>
      )}
    </article>
  );
}

/** Kurve des laufenden Spiels, klein und ohne Achsen; der zweite Spieler gestrichelt. */
function MiniCurve({ points, colors, names }: { points: [number, number, number][]; colors: [string, string]; names: [string, string] }) {
  const pts: CurvePoint[] = points.map(([t, a, b]) => ({ t, a, b }));
  const end = Math.max(1, pts[pts.length - 1].t);
  const max = Math.max(20, ...pts.flatMap((p) => [p.a, p.b]));
  const min = Math.min(0, ...pts.flatMap((p) => [p.a, p.b]));
  const x = (t: number) => (t / end) * 300;
  const y = (v: number) => 4 + ((max - v) / (max - min || 1)) * 36;
  const last = pts[pts.length - 1];
  return (
    <svg className="mini-curve" viewBox="0 0 300 44" preserveAspectRatio="none" role="img" aria-label={`Verlauf: ${names[0]} ${last.a}, ${names[1]} ${last.b}`}>
      <path d={stepPath(pts, 'a', x, y, end)} style={{ stroke: colors[0] }} />
      <path className="dashed" d={stepPath(pts, 'b', x, y, end)} style={{ stroke: colors[1] }} />
    </svg>
  );
}

/** Award-Ticker: was feststeht oder gerade möglich ist. */
function Ticker({ items, t }: { items: readonly TickerItem[]; t: Tournament }) {
  const colorOf = (name: string) => coinColor(t.entries.find((e) => e.display_name === name)?.colors);
  return (
    <ul className="arena-ticker" aria-label="Award-Ticker">
      {items.map((i, n) => {
        const text = tickerText(i);
        return (
          <li key={`${i.kind}-${n}`} className="tick">
            <AwardCoin kind={i.kind} size={30} color={i.names.length === 1 ? colorOf(i.names[0]) : 'gold'} />
            <span className={i.possible ? 'tick-lead possible' : 'tick-lead'}>{text.lead}</span> <b>{text.who}</b>
            {text.rest && <span> {text.rest}</span>}
          </li>
        );
      })}
    </ul>
  );
}
