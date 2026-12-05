import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { api } from './api/client';
import { useWakeLock } from './hooks';
import { useLocation } from './router';
import { Feedback } from './screens/account/Feedback';
import { GroupSettings } from './screens/account/GroupSettings';
import { LegacyImport } from './screens/account/LegacyImport';
import { Invitation } from './screens/account/Invitation';
import { Login } from './screens/account/Login';
import { Profile } from './screens/account/Profile';
import { RedeemLink } from './screens/account/RedeemLink';
import { GuestJoin } from './screens/tournament/GuestJoin';
import { Spectate } from './screens/tournament/Spectate';
import { TableMode } from './screens/tournament/TableMode';
import { tokenFromPath } from './domain/spectator';
import { TournamentHome } from './screens/tournament/TournamentHome';
import { TournamentView } from './screens/tournament/TournamentView';
import { ChooseStarter, MatchEnd } from './screens/Between';
import { Home } from './screens/Home';
import { TabBar, tabFor } from './screens/TabBar';
import { Termine } from './screens/Termine';
import { Tour, TourOffer } from './screens/Tour';
import { type TourKind, markTourSeen, tourAction, tourSeen } from './domain/tour';
import { BUILD } from './build';
import { markVersionSeen, seenAtStartup } from './whatsNew';
import { ExpensesScreen } from './screens/termine/ExpensesScreen';
import { GuestPoll } from './screens/termine/GuestPoll';
import { NightScreen } from './screens/termine/NightScreen';
import { PollCreate } from './screens/termine/PollCreate';
import { PollScreen } from './screens/termine/PollScreen';
import { usePollDot } from './store/pollDot';
import { DualRoll } from './screens/DualRoll';
import { Leaderboard } from './screens/leaderboard/Leaderboard';
import { Roll } from './screens/Roll';
import { Seating } from './screens/Seating';
import { Setup } from './screens/Setup';
import { Tracker } from './screens/Tracker';
import { useAccount } from './store/useAccount';
import { deviceId, useMatch } from './store/useMatch';
import { controls } from './domain/match';
import { fromApi, lobbyFrom, remoteStatus } from './domain/remote';
import { useSync } from './store/useSync';
import { setMatchActive } from './store/appUpdate';
import { playerColors } from './theme';

type Screen = 'home' | 'setup' | 'seating';

/**
 * Konto-Seiten haben eigene Adressen (Links aus Mails und Einladungen). Sonst gilt wie in
 * Phase 2: Ein laufendes Match hat Vorrang, nach einem Neuladen geht es dort weiter.
 */
export function App() {
  const match = useMatch();
  const sync = useSync(match);
  const { account, signedIn, signOut, refresh } = useAccount();
  const { url, navigate } = useLocation();
  const [screen, setScreen] = useState<Screen>('home');
  // Hinweis im Profil nach dem Verlassen oder Löschen einer Gruppe
  const [notice, setNotice] = useState<string | null>(null);
  const { record, state } = match;

  useWakeLock(url.pathname === '/' && (record !== null || screen === 'seating'));
  // Läuft ein Match, wartet der Hinweis auf eine neue Version bis danach (AP-14, N-06)
  const inMatch = record !== null && state !== null && state.phase !== 'finished';
  useEffect(() => setMatchActive(inMatch), [inMatch]);

  const home = () => navigate('/');
  const goToPoll = useCallback((id: string) => navigate(`/termine/umfrage/${id}`, true), [navigate]);

  // Seiten mit unterer Tab-Leiste (Phase 6, AP-1): nur angemeldet, nicht im Life-Tracker
  const tab = tabFor(url.pathname);
  const showTabs = account.status === 'signed-in' && tab !== null && (tab !== 'start' || (!record && screen === 'home'));
  const pollDot = usePollDot(showTabs, url.pathname);

  // Tour durch die App (v1.2.1): einmal von selbst, beim Update als Angebot, sonst aus dem Profil
  const [tour, setTour] = useState<TourKind | null>(null);
  const [offer, setOffer] = useState(false);
  const onStart = url.pathname === '/' && screen === 'home' && !record;
  const accountReady = account.status === 'signed-in' || account.status === 'anonymous';
  useEffect(() => {
    if (!onStart || !accountReady || tour || offer || !autoTour()) return;
    const kind: TourKind = account.status === 'signed-in' ? 'member' : 'guest';
    const action = tourAction(kind === 'member', seenAtStartup(), tourSeen(kind));
    if (action === 'start') setTour(kind);
    else if (action === 'offer') setOffer(true);
  }, [onStart, accountReady, account.status, tour, offer]);

  const page = ((): ReactNode => {

    if (url.pathname === '/anmelden') {
      const token = url.searchParams.get('token');
      if (token) {
        return (
          <RedeemLink
            token={token}
            invitation={url.searchParams.get('einladung')}
            onSignedIn={signedIn}
            onDone={() => navigate('/', true)}
            onNewLink={() => navigate('/anmelden', true)}
          />
        );
      }
      if (account.status === 'signed-in') {
        return (
          <main className="page center">
            <section className="card">
              <h2>Schon angemeldet</h2>
              <p>Du bist als {account.me.display_name} angemeldet.</p>
              <button className="btn primary big" onClick={home}>
                Zur Startseite
              </button>
            </section>
          </main>
        );
      }
      return (
        <Login
          onSignedIn={(me) => {
            signedIn(me);
            home();
          }}
          onBack={home}
        />
      );
    }

    if (url.pathname.startsWith('/einladung/')) {
      const token = decodeURIComponent(url.pathname.slice('/einladung/'.length));
      return (
        <Invitation
          token={token}
          account={account}
          onSignedIn={(me) => {
            signedIn(me);
            home();
          }}
          onJoined={() => {
            void refresh();
            navigate('/profil', true);
          }}
          onBack={home}
        />
      );
    }

    if (url.pathname.startsWith('/zuschauen/')) {
      // Zuschauer-Link (AP-7): ohne Anmeldung, nur lesen
      return <Spectate token={tokenFromPath(url.pathname)} />;
    }

    if (url.pathname.startsWith('/umfrage/') || url.pathname.startsWith('/u/')) {
      // Link für alle zur Terminumfrage (AP-4): Gäste ohne Konto, Mitglieder in ihre Umfrage
      const code = decodeURIComponent(url.pathname.split('/')[2] ?? '');
      return <GuestPoll key={code} code={code} onMember={goToPoll} onLogin={() => navigate('/anmelden')} />;
    }

    if (url.pathname.startsWith('/gast/')) {
      const token = decodeURIComponent(url.pathname.slice('/gast/'.length));
      return <GuestJoin token={token} onDone={home} />;
    }

    if (url.pathname === '/turnier' || url.pathname.startsWith('/turnier/')) {
      if (account.status === 'loading') return <main className="page center muted">Lade …</main>;
      if (account.status !== 'signed-in') {
        return (
          <main className="page center">
            <section className="card">
              <h2>{account.status === 'offline' ? 'Keine Verbindung' : 'Bitte anmelden'}</h2>
              <p>Turniere brauchen eine Anmeldung und eine Verbindung zum Server.</p>
              <button className="btn" onClick={home}>
                Zur Startseite
              </button>
            </section>
          </main>
        );
      }
      const id = url.pathname.slice('/turnier/'.length);
      const table = id.match(/^([^/]+)\/tisch$/);
      if (table) {
        // Tisch-Modus (AP-11): Arena für Mitglieder, z. B. am Fernseher
        return <TableMode id={table[1]} onBack={() => navigate(`/turnier/${table[1]}`)} />;
      }
      if (url.pathname === '/turnier' || !id) {
        return <TournamentHome me={account.me} onOpen={(tid) => navigate(`/turnier/${tid}`)} onBack={home} />;
      }
      return (
        <TournamentView
          key={id}
          id={id}
          me={account.me}
          onBack={() => navigate('/turnier')}
          onDeleted={() => navigate('/turnier', true)}
          onTable={() => navigate(`/turnier/${id}/tisch`)}
          onNight={(nid) => navigate(`/termine/abend/${nid}`)}
          onPlay={(config, events) => {
            if (!match.openRemote(config, events)) return false;
            navigate('/');
            return true;
          }}
        />
      );
    }

    if (url.pathname === '/termine' || url.pathname.startsWith('/termine/')) {
      // Terminumfrage und Spieleabend (Phase 6, AP-3)
      if (account.status === 'loading') return <main className="page center muted">Lade …</main>;
      if (account.status !== 'signed-in') return <main className="page center muted">Termine brauchen eine Anmeldung.</main>;
      const rest = url.pathname.slice('/termine/'.length);
      if (rest === 'neu') {
        return <PollCreate me={account.me} preset={url.searchParams.get('gruppe')} onCreated={(id) => navigate(`/termine/umfrage/${id}`, true)} onBack={() => navigate('/termine')} />;
      }
      const poll = rest.match(/^umfrage\/([^/]+)$/);
      if (poll) return <PollScreen key={poll[1]} id={poll[1]} groups={account.me.groups} onBack={() => navigate('/termine')} onNight={(nid) => navigate(`/termine/abend/${nid}`)} />;
      const night = rest.match(/^abend\/([^/]+)$/);
      if (night) return <NightScreen key={night[1]} id={night[1]} groups={account.me.groups} onBack={() => navigate('/termine')} onPoll={(pid) => navigate(`/termine/umfrage/${pid}`)} onTournament={(tid) => navigate(`/turnier/${tid}`)} onExpenses={() => navigate(`/termine/abend/${night[1]}/ausgaben`)} />;
      const spent = rest.match(/^abend\/([^/]+)\/ausgaben$/);
      if (spent) return <ExpensesScreen key={spent[1]} nightId={spent[1]} groups={account.me.groups} onBack={() => navigate(`/termine/abend/${spent[1]}`)} />;
      return <Termine me={account.me} onGo={navigate} />;
    }

    if (url.pathname === '/rangliste') {
      if (account.status === 'loading') return <main className="page center muted">Lade …</main>;
      if (account.status !== 'signed-in') {
        return (
          <main className="page center">
            <section className="card">
              <h2>{account.status === 'offline' ? 'Keine Verbindung' : 'Bitte anmelden'}</h2>
              <p>Die Rangliste braucht eine Anmeldung und eine Verbindung zum Server.</p>
              <button className="btn" onClick={home}>
                Zur Startseite
              </button>
            </section>
          </main>
        );
      }
      return <Leaderboard me={account.me} onBack={home} />;
    }

    if (url.pathname === '/feedback') {
      if (account.status === 'loading') return <main className="page center muted">Lade …</main>;
      if (account.status !== 'signed-in') {
        return (
          <main className="page center">
            <section className="card">
              <h2>{account.status === 'offline' ? 'Keine Verbindung' : 'Bitte anmelden'}</h2>
              <p>Feedback geht nur mit Anmeldung und Verbindung zum Server.</p>
              <button className="btn" onClick={home}>
                Zur Startseite
              </button>
            </section>
          </main>
        );
      }
      return <Feedback onBack={() => (window.history.length > 1 ? window.history.back() : home())} />;
    }

    if (url.pathname.startsWith('/gruppe/')) {
      if (account.status === 'loading') return <main className="page center muted">Lade …</main>;
      if (account.status !== 'signed-in') {
        return (
          <main className="page center">
            <section className="card">
              <h2>{account.status === 'offline' ? 'Keine Verbindung' : 'Bitte anmelden'}</h2>
              <p>Gruppen verwalten geht nur mit Anmeldung und Verbindung zum Server.</p>
              <button className="btn" onClick={home}>
                Zur Startseite
              </button>
            </section>
          </main>
        );
      }
      const [gid, sub] = url.pathname.slice('/gruppe/'.length).split('/').map(decodeURIComponent);
      if (sub === 'altdaten') {
        const name = account.me.groups.find((g) => g.id === gid)?.name ?? '';
        return <LegacyImport key={gid} groupId={gid} groupName={name} onBack={() => navigate(`/gruppe/${gid}`)} />;
      }
      return (
        <GroupSettings
          key={gid}
          id={gid}
          onLegacy={() => navigate(`/gruppe/${gid}/altdaten`)}
          onChanged={() => void refresh()}
          onGone={(message) => {
            setNotice(message);
            void refresh();
            navigate('/profil', true);
          }}
          onBack={() => navigate('/profil')}
        />
      );
    }

    if (url.pathname === '/profil') {
      if (account.status === 'loading') return <main className="page center muted">Lade Profil …</main>;
      if (account.status === 'signed-in') {
        return (
          <Profile
            me={account.me}
            notice={notice}
            onOpenGroup={(gid) => {
              setNotice(null);
              navigate(`/gruppe/${gid}`);
            }}
            onRefresh={() => void refresh()}
            onFeedback={() => navigate('/feedback')}
            onChange={signedIn}
            onSignOut={() => {
              void signOut().then(home);
            }}
            onBack={home}
            onTour={() => {
              navigate('/');
              setTour('member');
            }}
          />
        );
      }
      if (account.status === 'offline') {
        return (
          <main className="page center">
            <section className="card">
              <h2>Keine Verbindung</h2>
              <p>Das Profil braucht eine Verbindung zum Server. Der Life-Tracker funktioniert auch offline.</p>
              <button className="btn" onClick={home}>
                Zur Startseite
              </button>
            </section>
          </main>
        );
      }
      return (
        <Login
          onSignedIn={(me) => {
            signedIn(me);
            navigate('/profil', true);
          }}
          onBack={home}
        />
      );
    }

    if (!match.loaded) return <main className="page center muted">Lade Spielstand …</main>;

    if (record && state) {
      const { config } = record;
      const remote = config.remote;
      switch (state.phase) {
        case 'roll':
          if (remote?.mode === 'dual' && remote.myPlayer)
            return (
              <DualRoll
                config={config}
                device={deviceId()}
                onInfo={(info) =>
                  match.applyServer(remote.matchId, info.events.map(fromApi), [], remoteStatus(info.match), lobbyFrom(info))
                }
                onStart={match.beginFirstGame}
                onCancel={() => {
                  match.close();
                  navigate(`/turnier/${remote.tournamentId}`);
                }}
              />
            );
          return (
            <Roll
              players={config.players}
              onStart={match.beginFirstGame}
              onCancel={() => {
                match.close();
                if (remote) navigate(`/turnier/${remote.tournamentId}`);
              }}
            />
          );
        case 'playing':
          return (
            <Tracker
              config={config}
              state={state}
              events={record.events}
              onChange={match.changeLife}
              onUndo={match.undo}
              onWin={match.endGame}
              onAbort={() => {
                match.close();
                if (config.remote) navigate(`/turnier/${config.remote.tournamentId}`);
              }}
              sync={config.remote ? sync : undefined}
            />
          );
        case 'choose':
          return (
            <ChooseStarter
              config={config}
              state={state}
              events={record.events}
              onChoose={match.startNextGame}
              waiting={remote?.mode === 'dual' && state.chooser !== null && !controls(config, state.chooser)}
            />
          );
        case 'finished':
          return (
            <MatchEnd
              config={config}
              state={state}
              events={record.events}
              onRematch={() => {
                match.close();
                match.start({
                  names: [config.players[0].name, config.players[1].name],
                  colors: [playerColors(config.players[0], 0), playerColors(config.players[1], 1)],
                  startingLife: config.startingLife,
                  timeLimitMin: config.timeLimitMin ?? null,
                });
              }}
              onDone={() => {
                match.close();
                setScreen('home');
                if (config.remote) navigate(`/turnier/${config.remote.tournamentId}`);
              }}
              onConfirm={
                remote
                  ? async () => {
                      const r = remote;
                      const ids = config.players.map((p) => p.id);
                      await api(`/tournaments/${r.tournamentId}/matches/${r.matchId}/result`, {
                        method: 'PUT',
                        body: {
                          games_a: state.wins[ids[0]],
                          games_b: state.wins[ids[1]],
                          games_drawn: state.games.filter((g) => g.endedAt !== null && g.winner === null).length,
                        },
                      });
                      match.close();
                      navigate(`/turnier/${r.tournamentId}`);
                    }
                  : undefined
              }
            />
          );
      }
    }

    switch (screen) {
      case 'setup':
        return (
          <Setup
            onStart={(setup) => {
              match.start(setup);
              setScreen('home');
            }}
            onBack={() => setScreen('home')}
          />
        );
      case 'seating':
        return <Seating onBack={() => setScreen('home')} />;
      default:
        return (
          <Home
            account={account}
            onNewMatch={() => setScreen('setup')}
            onSeating={() => setScreen('seating')}
            onLogin={() => navigate('/anmelden')}
            onTournaments={() => navigate('/turnier')}
            onLeaderboard={() => navigate('/rangliste')}
            onProfile={() => navigate('/profil')}
            onFeedback={() => navigate('/feedback')}
            onOpenTournament={(id) => navigate(`/turnier/${id}`)}
            onOpenNight={(id) => navigate(`/termine/abend/${id}`)}
            onNewPoll={(gid) => navigate(gid ? `/termine/neu?gruppe=${gid}` : '/termine/neu')}
            onRetry={() => void refresh()}
            hideWhatsNew={offer}
          />
        );
    }
  })();

  const overlay = tour ? (
    <Tour kind={tour} onClose={() => setTour(null)} />
  ) : offer ? (
    <TourOffer
      onStart={() => {
        markVersionSeen(BUILD.version);
        setOffer(false);
        setTour('member');
      }}
      onLater={() => {
        markVersionSeen(BUILD.version);
        markTourSeen('member');
        setOffer(false);
      }}
    />
  ) : null;

  if (!showTabs || tab === null)
    return (
      <>
        {page}
        {overlay}
      </>
    );
  return (
    <>
      <div className="with-tabs">{page}</div>
      <TabBar active={tab} dots={pollDot ? ['termine'] : []} onGo={(path) => navigate(path)} />
      {overlay}
    </>
  );
}

/** In den E2E-Tests startet die Tour nur, wenn ein Test sie ausdrücklich will. */
function autoTour(): boolean {
  return import.meta.env.MODE !== 'e2e' || (window as { __TOPSTACK_TOUR__?: boolean }).__TOPSTACK_TOUR__ === true;
}
