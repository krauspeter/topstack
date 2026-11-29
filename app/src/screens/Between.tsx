import { useState } from 'react';
import { lifeCurve } from '../domain/lifeCurve';
import type { GameEvent } from '../domain/lifeEvents';
import { type MatchConfig, type MatchState, formatDuration, gameDuration, isDrawn, opponentOf } from '../domain/match';
import { playerColors } from '../theme';
import { LifeCurve, lineColor } from './LifeCurve';

interface ChooseProps {
  /** Jeder sein eigenes Handy: Nur das Handy des Verlierers wählt, die anderen warten. */
  waiting?: boolean;
  config: MatchConfig;
  state: MatchState;
  /** Ereignisse des Matches für die Lebenspunkte-Kurve (AP-10). */
  events?: readonly GameEvent[];
  onChoose(starter: string): void;
}

/** Nach einem Spiel entscheidet der Verlierer, wer das nächste beginnt (F-09). */
export function ChooseStarter({ config, state, events = [], onChoose, waiting = false }: ChooseProps) {
  const ids = config.players.map((p) => p.id);
  const chooser = state.chooser ?? ids[0];
  const other = opponentOf(ids, chooser);
  const name = (id: string) => config.players.find((p) => p.id === id)?.name ?? id;
  const last = state.games.at(-1);
  // Der Verlierer soll die Frage lesen können: Sitzt er oben (Spieler 1), wird die Karte gedreht.
  const flipped = chooser === ids[0] && config.remote?.mode !== 'dual';

  return (
    <main className="page center">
      <div className={`card ${flipped ? 'flipped' : ''}`}>
        <p className="muted">
          Spiel {last?.number} an {name(last?.winner ?? '')} · Stand {state.wins[ids[0]]}:{state.wins[ids[1]]}
        </p>
        {waiting ? (
          <p data-testid="waiting-choice">
            {name(chooser)} entscheidet auf dem eigenen Handy, wer Spiel {(last?.number ?? 0) + 1} beginnt …
          </p>
        ) : (
          <h2>{name(chooser)}, wer beginnt Spiel {(last?.number ?? 0) + 1}?</h2>
        )}
        {last && <GameCurve config={config} events={events} gameId={last.gameId} title={`Spiel ${last.number}`} />}
        <div className="stack" hidden={waiting}>
          <button className="btn primary big" onClick={() => onChoose(chooser)}>
            Ich beginne
          </button>
          <button className="btn big" onClick={() => onChoose(other)}>
            {name(other)} beginnt
          </button>
        </div>
      </div>
    </main>
  );
}

interface EndProps {
  config: MatchConfig;
  state: MatchState;
  /** Ereignisse des Matches für die Lebenspunkte-Kurven (AP-10). */
  events?: readonly GameEvent[];
  onRematch(): void;
  onDone(): void;
  /** Turnier-Match: Ergebnis bestätigen, falls der Server es nicht schon selbst abgeschlossen hat. */
  onConfirm?(): Promise<void>;
}

export function MatchEnd({ config, state, events = [], onRematch, onDone, onConfirm }: EndProps) {
  const [sending, setSending] = useState(false);
  const [shown, setShown] = useState(state.games.length - 1);
  const [error, setError] = useState<string | null>(null);
  const remote = config.remote;
  const serverDone = remote?.server?.status === 'finished';
  const ids = config.players.map((p) => p.id);
  const name = (id: string | null) => config.players.find((p) => p.id === id)?.name ?? '–';
  const winner = state.winner;
  const loser = winner ? opponentOf(ids, winner) : null;
  const byTime = state.timeUp || state.games.some(isDrawn);

  return (
    <main className="page center">
      <div className="card trophy">
        <svg viewBox="0 0 64 64" aria-hidden="true" className="cup">
          <path d="M18 8h28v10a14 14 0 0 1-28 0z" />
          <path d="M18 12H8a10 10 0 0 0 10 12M46 12h10a10 10 0 0 1-10 12" fill="none" />
          <rect x="29" y="31" width="6" height="12" />
          <rect x="20" y="43" width="24" height="6" rx="2" />
        </svg>
        <h2 data-testid="match-winner">{state.draw ? 'Unentschieden' : `${name(winner)} gewinnt`}</h2>
        <p className="result">
          {winner && loser ? `${state.wins[winner]}:${state.wins[loser]}` : `${state.wins[ids[0]]}:${state.wins[ids[1]]}`}
        </p>
        {byTime && <p className="muted small">nach Zeitablauf</p>}
        <table className="games">
          <thead>
            <tr>
              <th>Spiel</th>
              <th>Begonnen</th>
              <th>Sieger</th>
              <th>Dauer</th>
            </tr>
          </thead>
          <tbody>
            {state.games.map((g) => (
              <tr key={g.gameId}>
                <td>{g.number}</td>
                <td>{name(g.starter)}</td>
                <td>{isDrawn(g) ? 'unentschieden' : name(g.winner)}</td>
                <td>{formatDuration(gameDuration(g))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {state.games.length > 1 && (
          <div className="segmented" role="tablist" aria-label="Verlauf zeigen">
            {state.games.map((g, i) => (
              <button key={g.gameId} role="tab" aria-selected={i === shown} className={i === shown ? 'on' : ''} onClick={() => setShown(i)}>
                Spiel {g.number}
              </button>
            ))}
          </div>
        )}
        {state.games[shown] && (
          <GameCurve config={config} events={events} gameId={state.games[shown].gameId} title={`Verlauf Spiel ${state.games[shown].number}`} />
        )}
        {remote ? (
          <div className="stack">
            {serverDone ? (
              <p className="ok small" data-testid="result-saved">
                Ergebnis ist im Turnier eingetragen.
              </p>
            ) : (
              onConfirm && (
                <button
                  className="btn primary big"
                  disabled={sending}
                  onClick={async () => {
                    setSending(true);
                    setError(null);
                    try {
                      await onConfirm();
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Fehler beim Speichern');
                    } finally {
                      setSending(false);
                    }
                  }}
                >
                  Ergebnis ins Turnier übernehmen
                </button>
              )
            )}
            {error && (
              <p className="warn" role="alert">
                {error}
              </p>
            )}
            <button className={serverDone ? 'btn primary big' : 'btn big'} onClick={onDone}>
              Zurück zum Turnier
            </button>
          </div>
        ) : (
          <div className="stack">
            <button className="btn primary big" onClick={onRematch}>
              Rückspiel
            </button>
            <button className="btn big" onClick={onDone}>
              Fertig
            </button>
          </div>
        )}
      </div>
    </main>
  );
}

/** Kurve eines Spiels, nur wenn es Lebenspunkt-Änderungen gab. */
function GameCurve({ config, events, gameId, title }: { config: MatchConfig; events: readonly GameEvent[]; gameId: string; title: string }) {
  const [a, b] = config.players;
  const curve = lifeCurve(events, gameId, a.id, b.id, config.startingLife);
  if (curve.points.length < 2) return null;
  return (
    <LifeCurve
      curve={curve}
      names={[a.name, b.name]}
      colors={[lineColor(playerColors(a, 0), 0), lineColor(playerColors(b, 1), 1)]}
      title={title}
    />
  );
}
