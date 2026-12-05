import { useEffect, useState } from 'react';
import { BUILD, buildLabel } from '../build';
import { markVersionSeen, pendingWhatsNew, seenAtStartup } from '../whatsNew';
import { type Account, reauthenticate } from '../store/useAccount';
import { TournamentCard, useHomeCards } from './HomeTournament';
import { ResetAppButton } from '../UpdateBanner';
import { useActiveGroup } from '../store/activeGroup';
import { NextNight } from './NextNight';
import { SeasonCard } from './HomeSeason';
import { greeting } from '../domain/home';

interface Props {
  account: Account;
  onNewMatch(): void;
  onSeating(): void;
  onLogin(): void;
  /** Seit Phase 6 (AP-1) über die Tab-Leiste; bleibt für ältere Aufrufer. */
  onTournaments?(): void;
  onLeaderboard?(): void;
  onProfile(): void;
  onFeedback(): void;
  onOpenTournament(id: string): void;
  /** Nächster Spieleabend (Design „Spielbrett“). */
  onOpenNight(id: string): void;
  /** Neue Terminumfrage, mit der aktiven Gruppe vorausgewählt (Entwurf 3). */
  onNewPoll?(groupId: string | null): void;
  /** Anmeldestand neu abfragen (Knopf „Erneut versuchen“ im Offline-Hinweis). */
  onRetry(): void;
  /** Beim Update ersetzt das Tour-Angebot „Was ist neu“ (v1.2.1). */
  hideWhatsNew?: boolean;
}

export function Home({
  account,
  onNewMatch,
  onSeating,
  onLogin,
  onTournaments,
  onLeaderboard,
  onProfile,
  onFeedback,
  onOpenTournament,
  onNewPoll,
  onOpenNight,
  onRetry,
  hideWhatsNew = false,
}: Props) {
  const me = account.status === 'signed-in' ? account.me : null;
  const [group] = useActiveGroup(me?.groups ?? []);
  const { cards, reload } = useHomeCards(me);
  // Gold (ADR-0011): im laufenden Turnier gehört es der Karte, sonst dem freien Match
  const matchPrimary = !cards.some((c) => c.hot || c.primary);
  const canPlay = !!group && group.role !== 'viewer';
  // Läuft oder steht schon ein Turnier an, führt die Karte dorthin; dann kein zweiter Einstieg
  const startTournament = canPlay && cards.length === 0 && !!onTournaments;

  if (me) {
    return (
      <main className="page home signed">
        <header className="home-head">
          <svg viewBox="0 0 64 64" aria-hidden="true" className="brand-mark">
            <rect x="14" y="22" width="36" height="26" rx="4" />
            <rect x="18" y="16" width="28" height="26" rx="4" />
            <rect x="22" y="10" width="20" height="26" rx="4" />
          </svg>
          <h1>TopStack</h1>
          {group && <span className="group-chip">{group.name}</span>}
        </header>

        <h2 className="greeting">
          {greeting(new Date())}, {me.display_name}
        </h2>

        {cards.map((c) => (
          <TournamentCard key={c.id} card={c} onOpen={onOpenTournament} onChanged={reload} />
        ))}

        {group && <SeasonCard groupId={group.id} playerId={group.player_id ?? null} onOpen={() => onLeaderboard?.()} />}

        <NextNight onOpen={onOpenNight} groupId={group?.id} onPoll={canPlay && onNewPoll ? () => onNewPoll(group?.id ?? null) : undefined} />

        {/* Entwurf 3: Aktionen unten am Daumen, Gold nur für den nächsten Schritt */}
        <nav className="home-actions" aria-label="Spielen">
          <div className={startTournament ? 'action-tiles' : 'action-tiles single'}>
            <button className="action-tile" onClick={onSeating} data-tour="seating">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 7a5 5 0 1 1 0 10a5 5 0 1 1 0-10zM12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
              </svg>
              <span>Draftplätze auslosen</span>
            </button>
            {startTournament && (
              <button className="action-tile" onClick={onTournaments}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M10 14h4v4h-4zM7 21h10" />
                </svg>
                <span>Draft-Turnier starten</span>
              </button>
            )}
          </div>
          <button className={matchPrimary ? 'btn primary big' : 'btn big'} onClick={onNewMatch} data-tour="match">
            Freies Match
          </button>
        </nav>

        <footer className="home-foot">
          <p className="muted small foot-line">
            <BuildLine inline />
            <button type="button" className="foot-link" onClick={onFeedback}>
              Feedback geben
            </button>
          </p>
        </footer>
        {!hideWhatsNew && <WhatsNew />}
      </main>
    );
  }

  return (
    <main className="page home">
      <header className="brand">
        <svg viewBox="0 0 64 64" aria-hidden="true" className="brand-mark">
          <rect x="14" y="22" width="36" height="26" rx="4" />
          <rect x="18" y="16" width="28" height="26" rx="4" />
          <rect x="22" y="10" width="20" height="26" rx="4" />
        </svg>
        <h1>TopStack</h1>
        <p className="muted">Life-Tracker für eure Draft-Abende</p>
      </header>

      <nav className="stack">
        <button className="btn primary big" onClick={onNewMatch} data-tour="match">
          Freies Match
        </button>
        {/* Angemeldet in einer Gruppe: Turnier und Rangliste in der Tab-Leiste (Phase 6, AP-1) */}
        <button className="btn big" onClick={onSeating} data-tour="seating">
          Draftplätze auslosen
        </button>
      </nav>

      <Footer account={account} onLogin={onLogin} onProfile={onProfile} onFeedback={onFeedback} onRetry={onRetry} />
      {!hideWhatsNew && <WhatsNew />}
    </main>
  );
}

function Footer({
  account,
  onLogin,
  onProfile,
  onFeedback,
  onRetry,
}: Pick<Props, 'account' | 'onLogin' | 'onProfile' | 'onFeedback' | 'onRetry'>) {
  return (
    <footer className="stack">
        {account.status === 'offline' && <OfflineNote reason={account.reason} onRetry={onRetry} />}
        {account.status === 'signed-in' && (
          <button className="btn ghost account" onClick={onProfile}>
            Angemeldet als <strong>{account.me.display_name}</strong> · Profil
          </button>
        )}
        {account.status === 'signed-in' && (
          <button className="btn ghost" onClick={onFeedback}>
            Feedback geben
          </button>
        )}
        {account.status === 'anonymous' && (
          <button className="btn ghost account" onClick={onLogin} data-tour="login">
            Anmelden
          </button>
        )}
        <p className="muted small">Läuft auch ohne Internet · Spielstand bleibt auf diesem Gerät gespeichert</p>
        <BuildLine />
      </footer>
  );
}

/**
 * Server nicht erreichbar: sagen, warum Konto, Turniere und Rangliste fehlen. Auf Staging ist
 * oft nur die Anmeldung bei Cloudflare Access abgelaufen; dann führt der Knopf dorthin.
 */
function OfflineNote({ reason, onRetry }: { reason: 'network' | 'access'; onRetry(): void }) {
  const [busy, setBusy] = useState(false);
  if (reason === 'access') {
    return (
      <div className="offline-note" role="status">
        <p>Anmeldung bei Cloudflare abgelaufen. Nach der Anmeldung sind Konto und Turniere wieder da; der Life-Tracker geht auch so.</p>
        <button className="btn small" onClick={() => reauthenticate(window.location.pathname)}>
          Bei Cloudflare anmelden
        </button>
        <ResetAppButton className="btn small ghost" />
      </div>
    );
  }
  return (
    <div className="offline-note" role="status">
      <p>Server gerade nicht erreichbar. Freies Match und Draftplätze gehen trotzdem.</p>
      <button
        className="btn small"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          onRetry();
          setTimeout(() => setBusy(false), 1500);
        }}
      >
        Erneut versuchen
      </button>
    </div>
  );
}

/** Nach einem Update auf eine neue Version einmal kurz zeigen, was neu ist (AP-4). */
function WhatsNew() {
  const [entries, setEntries] = useState(() => pendingWhatsNew(BUILD.version, seenAtStartup()));
  if (entries.length === 0) return null;
  const close = () => {
    markVersionSeen(BUILD.version);
    setEntries([]);
  };
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Was ist neu">
      <div className="sheet whats-new">
        <h2>Was ist neu in v{BUILD.version}</h2>
        <ul>
          {entries.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
        <button className="btn primary big" onClick={close}>
          Alles klar
        </button>
      </div>
    </div>
  );
}

/**
 * Welches Update läuft? App-Stand aus dem Build; weicht der Server ab (z. B. nur ein
 * Image aktualisiert), steht seine Nummer dahinter.
 */
function BuildLine({ inline = false }: { inline?: boolean }) {
  const [server, setServer] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    fetch('/api/v1/health')
      .then((r) => (r.ok ? (r.json() as Promise<{ build?: { pr?: string; sha?: string } }>) : null))
      .then((h) => {
        if (!active || !h?.build) return;
        const pr = h.build.pr ?? '';
        const sha = (h.build.sha ?? '').slice(0, 7);
        if (pr ? pr !== BUILD.pr : sha && sha !== BUILD.sha) setServer(pr ? `#${pr}` : sha);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  const content = (
    <>
      {buildLabel(BUILD)}
      {server && <span className="warn"> · Server {server}</span>}
    </>
  );
  return inline ? (
    <span className="build" data-testid="build">
      {content}
    </span>
  ) : (
    <p className="muted small build" data-testid="build">
      {content}
    </p>
  );
}
