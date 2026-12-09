import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { api, errorText } from '../../api/client';
import type { Leaderboard as Board, LeaderboardRow, Me, PlayerStats, SeasonInfo, TournamentFormat, WinRecord } from '../../api/types';
import { describeColors } from '../../domain/colors';
import { useActiveGroup } from '../../store/activeGroup';
import { GroupSwitcher } from '../GroupSwitcher';
import { ManaPips } from '../ManaPips';
import { Avatar } from '../../Avatar';
import { AwardShelf } from '../tournament/Awards';
import { Duel, RivalList } from './Duels';
import { EloDuel, EloFormats, EloLadder, EloSteps } from './Elo';

interface Props {
  me: Me;
  onBack(): void;
}

/** Turnierart im Filter (Phase 7, AP-4): leer = alle; Cube zählt als Draft. */
export type FormatFilter = '' | TournamentFormat;

export const FORMAT_CHIPS: { id: FormatFilter; label: string }[] = [
  { id: '', label: 'Alle' },
  { id: 'draft', label: 'Draft' },
  { id: 'sealed', label: 'Sealed' },
];

/** Filter als Query-String: Saison, Zeitraum (TC-71) und Turnierart (TC-211). */
export function filterQuery(season: string, from: string, to: string, format: FormatFilter = ''): string {
  const q = new URLSearchParams();
  if (season) q.set('season', season);
  if (from) q.set('from', from);
  if (to) q.set('to', to);
  if (format) q.set('format', format);
  const s = q.toString();
  return s ? `?${s}` : '';
}

const pct = (n: number) => `${n.toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`;
const num = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 2 });

/** Rangliste der Gruppe mit Filter und Spielerstatistik (F-18, F-22, AP-9). */
export function Leaderboard({ me, onBack }: Props) {
  const [group, selectGroup] = useActiveGroup(me.groups);
  const groupId = group?.id ?? '';
  const [seasons, setSeasons] = useState<SeasonInfo[]>([]);
  const [season, setSeason] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [format, setFormat] = useState<FormatFilter>('');
  const [board, setBoard] = useState<Board | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [stats, setStats] = useState<PlayerStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<BoardMode>(loadMode);
  const [duelWith, setDuelWith] = useState<string | null>(null);
  const query = useMemo(() => filterQuery(season, from, to, format), [season, from, to, format]);
  // Ohne Sealed in der Gruppe gibt es keine Chips, also auch keinen Filter (z. B. nach Gruppenwechsel)
  const hasSealed = board?.has_sealed ?? false;
  useEffect(() => {
    if (board && !board.has_sealed) setFormat('');
  }, [board]);
  const chooseMode = (m: BoardMode) => {
    setMode(m);
    saveMode(m);
  };

  useEffect(() => {
    if (!groupId) return;
    api<SeasonInfo[]>(`/groups/${groupId}/seasons`)
      .then(setSeasons)
      .catch(() => setSeasons([]));
  }, [groupId]);

  useEffect(() => {
    if (!groupId) return;
    let active = true;
    setError(null);
    api<Board>(`/groups/${groupId}/leaderboard${query}`)
      .then((b) => active && setBoard(b))
      .catch((err: unknown) => active && setError(errorText(err)));
    return () => {
      active = false;
    };
  }, [groupId, query]);

  useEffect(() => {
    if (!groupId || !selected) return setStats(null);
    let active = true;
    api<PlayerStats>(`/groups/${groupId}/players/${selected}/stats${query}`)
      .then((s) => active && setStats(s))
      .catch((err: unknown) => active && setError(errorText(err)));
    return () => {
      active = false;
    };
  }, [groupId, selected, query]);

  const myPlayer = me.groups.find((g) => g.id === groupId)?.player_id ?? null;
  // Zuschauer ohne eigenen Spieler sehen keine Duelle; gemerkte Wahl fällt dann auf „Punkte“ zurück
  const shown: BoardMode = mode === 'duels' && !myPlayer ? 'points' : mode;

  return (
    <main className="page">
      <header className="title-bar">
        <button className="btn ghost" onClick={onBack}>
          ‹ Zurück
        </button>
        <div className="title">
          <h2>Rangliste</h2>
        </div>
      </header>

      <section className="stack" aria-label="Filter">
        <GroupSwitcher groups={me.groups} active={group} onSelect={selectGroup} />
        <div className="chips-select" role="group" aria-label="Saison">
          <button type="button" className={season === '' ? 'chip on' : 'chip'} aria-pressed={season === ''} onClick={() => setSeason('')}>
            Gesamt
          </button>
          {seasons.map((s) => (
            <button
              key={s.id}
              type="button"
              className={season === s.id ? 'chip on' : 'chip'}
              aria-pressed={season === s.id}
              onClick={() => setSeason(s.id)}
            >
              {s.name}
              {s.current ? ' · aktuell' : ''}
            </button>
          ))}
        </div>
        {hasSealed && (
          <div className="chips-select" role="group" aria-label="Turnierart">
            {FORMAT_CHIPS.map((f) => (
              <button
                key={f.id || 'all'}
                type="button"
                className={format === f.id ? 'chip on' : 'chip'}
                aria-pressed={format === f.id}
                onClick={() => setFormat(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
        <div className="row date-range">
          <label className="field">
            <span className="muted small">Von</span>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Von" />
          </label>
          <label className="field">
            <span className="muted small">Bis</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Bis" />
          </label>
        </div>
        {(from || to) && (
          <button
            className="btn ghost"
            onClick={() => {
              setFrom('');
              setTo('');
            }}
          >
            Zeitraum zurücksetzen
          </button>
        )}
      </section>

      {error && (
        <p className="warn" role="alert">
          {error}
        </p>
      )}

      {board && board.rows.length === 0 && (
        <p className="muted" data-testid="empty">
          Noch keine abgeschlossenen {format === 'sealed' ? 'Sealed-Turniere' : format === 'draft' ? 'Draft-Turniere' : 'Turniere'}
          {season || from || to ? ' in diesem Zeitraum' : ''}.
        </p>
      )}

      {board && board.rows.length > 0 && (
        <section className="stack">
          <div className="chips-select" role="group" aria-label="Sortierung der Rangliste">
            {(myPlayer ? (['points', 'elo', 'duels'] as const) : (['points', 'elo'] as const)).map((m) => (
              <button
                key={m}
                type="button"
                className={shown === m ? 'chip on' : 'chip'}
                aria-pressed={shown === m}
                onClick={() => chooseMode(m)}
              >
                {MODE_LABEL[m]}
              </button>
            ))}
          </div>
          <p className="muted small">
            {shown === 'elo'
              ? 'Elo zählt über alle Saisons, ohne Gäste und Altdaten · Tippen für die Statistik'
              : shown === 'duels'
                ? `Deine Bilanz gegen jeden${format === 'sealed' ? ' im Sealed' : format === 'draft' ? ' im Draft' : ''}, über alle Zeit und mit Altdaten · Tippen für das Duell`
                : `${board.tournaments} ${board.tournaments === 1 ? 'Turnier' : 'Turniere'}. Tippe auf einen Namen für die Statistik.`}
          </p>
          {shown === 'duels' && myPlayer ? (
            <RivalList groupId={groupId} me={myPlayer} format={format} onOpen={setDuelWith} />
          ) : shown === 'elo' ? (
            <EloLadder rows={board.rows} myPlayer={myPlayer} selected={selected} onSelect={setSelected} />
          ) : (
            <PointsBoard rows={board.rows} myPlayer={myPlayer} selected={selected} onSelect={setSelected} />
          )}
        </section>
      )}

      {duelWith && myPlayer && <Duel groupId={groupId} me={myPlayer} opponent={duelWith} format={format} onClose={() => setDuelWith(null)} />}

      {stats && selected && (
        <StatsCard
          stats={stats}
          row={board?.rows.find((r) => r.player_id === selected) ?? null}
          season={seasons.find((x) => x.id === season)?.name ?? null}
          me={board?.rows.find((r) => r.player_id === myPlayer) ?? null}
          byFormat={hasSealed}
          onClose={() => setSelected(null)}
          onDuel={myPlayer && selected !== myPlayer ? () => setDuelWith(selected) : undefined}
        />
      )}
    </main>
  );
}

/**
 * Rangliste nach Punkten (Design „Spielbrett“): oben die Spitze als Karte, darunter alle
 * Spieler mit Balken im Verhältnis zum Ersten. Tippen öffnet die Statistik.
 */
function PointsBoard({
  rows,
  myPlayer,
  selected,
  onSelect,
}: {
  rows: readonly LeaderboardRow[];
  myPlayer: string | null;
  selected: string | null;
  onSelect(id: string | null): void;
}) {
  const lead = rows[0];
  const second = rows[1];
  const top = Math.max(lead?.ranking_points ?? 0, 1);
  const gap = second ? lead.ranking_points - second.ranking_points : null;
  const leadLine = [
    gap === null
      ? null
      : gap === 0
        ? `gleichauf mit ${second.display_name}`
        : `${gap} ${gap === 1 ? 'Punkt' : 'Punkte'} vor ${second.display_name}`,
    lead.wins === 1 ? '1 Turniersieg' : `${lead.wins} Turniersiege`,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <>
      <button
        type="button"
        className="lead-card"
        onClick={() => onSelect(lead.player_id === selected ? null : lead.player_id)}
        aria-label={`Spitze: ${lead.display_name}, ${lead.ranking_points} Punkte. Statistik öffnen`}
        data-testid="lead"
      >
        <Avatar avatar={lead.avatar} name={lead.display_name} size={52} />
        <span className="lead-text">
          <strong>{lead.display_name} führt</strong>
          <span className="muted small">{leadLine}</span>
        </span>
        <span className="lead-points">
          <b>{lead.ranking_points}</b>
          <small>Punkte</small>
        </span>
      </button>
      <ol className="points-board" aria-label="Rangliste">
        {rows.map((r) => {
          const classes = [r.player_id === myPlayer ? 'mine' : '', r.player_id === selected ? 'selected' : ''].join(' ').trim();
          return (
            <li key={r.player_id} className={classes || undefined}>
              <button
                type="button"
                onClick={() => onSelect(r.player_id === selected ? null : r.player_id)}
                aria-label={`Statistik von ${r.display_name}`}
              >
                <span className="rank">{r.rank}</span>
                <Avatar avatar={r.avatar} name={r.display_name} size={28} />
                <span className="who">
                  {r.display_name}
                  {r.player_id === myPlayer ? ' (du)' : ''}
                  <small>
                    {r.tournaments === 1 ? '1 Turnier' : `${r.tournaments} Turniere`}
                    {r.wins > 0 ? `, ${r.wins === 1 ? '1 Sieg' : `${r.wins} Siege`}` : ''}, Ø {num(r.avg_match_points)} MP
                  </small>
                </span>
                <span className="value">{r.ranking_points}</span>
                <span className="bar" aria-hidden="true">
                  <i style={{ width: `${Math.round((100 * Math.max(r.ranking_points, 0)) / top)}%` }} />
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </>
  );
}

/** Rangliste nach Punkten (Liste) oder nach Elo (Leiter, AP-5); gemerkt pro Gerät. */
type BoardMode = 'points' | 'elo' | 'duels';
const MODE_KEY = 'topstack.boardMode';
const MODE_LABEL: Record<BoardMode, string> = { points: 'Punkte', elo: 'Elo', duels: 'Duelle' };

function loadMode(): BoardMode {
  try {
    const v = localStorage.getItem(MODE_KEY);
    return v === 'elo' || v === 'duels' ? v : 'points';
  } catch {
    return 'points';
  }
}

function saveMode(m: BoardMode) {
  try {
    localStorage.setItem(MODE_KEY, m);
  } catch {
    // ohne Speicher gilt die Wahl nur bis zum Neuladen
  }
}

/** Kachel mit großer Zahl, auch im Profil. */
export function StatTile({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div className="stat-tile">
      <b>{value}</b>
      <span>{label}</span>
    </div>
  );
}

type StatsView = 'opponents' | 'with' | 'vs';

const VIEWS: { id: StatsView; label: string }[] = [
  { id: 'opponents', label: 'Gegner' },
  { id: 'with', label: 'Meine Farben' },
  { id: 'vs', label: 'Gegen Farben' },
];

const VIEW_KEY = 'topstack.statsView';

/** Zuletzt gewählte Ansicht, damit sie beim nächsten Öffnen wieder da ist. */
function loadView(): StatsView {
  try {
    const v = localStorage.getItem(VIEW_KEY);
    return VIEWS.some((x) => x.id === v) ? (v as StatsView) : 'opponents';
  } catch {
    return 'opponents';
  }
}

function saveView(v: StatsView) {
  try {
    localStorage.setItem(VIEW_KEY, v);
  } catch {
    // ohne Speicher gilt die Auswahl nur bis zum Schließen
  }
}

const record = (r: WinRecord) => `${r.wins}-${r.draws}-${r.losses}`;
/** Siegquote wie auf dem Server: Unentschieden zählen als nicht gewonnen. */
const winRate = (r: WinRecord) => {
  const n = r.wins + r.draws + r.losses;
  return n ? Math.round((1000 * r.wins) / n) / 10 : 0;
};
/** „C“ steht für farblos und wird als C-Symbol gezeigt. */
const Pips = ({ k }: { k: string }) => <ManaPips colors={k === 'C' ? '' : k} />;
const colorName = (k: string) => describeColors(k === 'C' ? '' : k);

/** Eine Zeile mit Name links und Zahlen in festen, rechtsbündigen Spalten. */
function RecordRow({ label, r, rate, aria }: { label: ReactNode; r: WinRecord; rate: number; aria: string }) {
  const n = r.wins + r.draws + r.losses || 1;
  return (
    <li aria-label={aria}>
      <span className="name">{label}</span>
      <span className="wl" aria-hidden="true">
        <i className="w" style={{ width: `${(100 * r.wins) / n}%` }} />
        <i className="d" style={{ width: `${(100 * r.draws) / n}%` }} />
        <i className="l" style={{ width: `${(100 * r.losses) / n}%` }} />
      </span>
      <span className="num rec">{record(r)}</span>
      <span className="num muted">{pct(rate)}</span>
    </li>
  );
}

function StatsCard({
  stats: s,
  row,
  season,
  me,
  byFormat,
  onClose,
  onDuel,
}: {
  stats: PlayerStats;
  /** Zeile des Spielers in der aktuellen Rangliste, für „Platz 2, 35 Punkte“. */
  row: LeaderboardRow | null;
  /** Name der gewählten Saison, sonst Gesamt. */
  season: string | null;
  me: LeaderboardRow | null;
  /** Elo je Turnierart zeigen; nur, wenn die Gruppe ein Sealed hat (AP-4). */
  byFormat: boolean;
  onClose(): void;
  /** Direktvergleich mit mir öffnen (AP-6); fehlt bei mir selbst. */
  onDuel?(): void;
}) {
  const [view, setView] = useState<StatsView>(loadView);
  const places = Object.entries(s.places)
    .map(([place, n]) => [Number(place), n] as const)
    .sort((a, b) => a[0] - b[0]);
  const choose = (v: StatsView) => {
    setView(v);
    saveView(v);
  };
  return (
    <section className="card left" data-testid="player-stats" aria-label={`Statistik von ${s.display_name}`}>
      <div className="stats-head">
        <div>
          <h3>{s.display_name}</h3>
          <span className="muted small">
            {row ? `Platz ${row.rank}${season ? ` in ${season}` : ''}, ${row.ranking_points} Punkte` : `${s.ranking_points} Punkte`}
          </span>
        </div>
        <button className="btn ghost" onClick={onClose} aria-label="Statistik schließen">
          ✕
        </button>
      </div>
      {s.elo !== undefined && (
        <section className="stack" aria-label="Elo">
          <EloDuel stats={s} me={me} />
          {byFormat && <EloFormats list={s.elo_by_format ?? []} />}
          <EloSteps history={s.elo_history ?? []} />
          {onDuel && (
            <button className="btn" onClick={onDuel}>
              Duell mit {s.display_name} ansehen
            </button>
          )}
        </section>
      )}
      {(s.awards?.length || s.best_of_last_3) && <AwardShelf counts={s.awards ?? []} best={s.best_of_last_3} label={`Awards von ${s.display_name}`} />}
      <div className="stat-tiles">
        <StatTile value={s.tournaments} label={s.tournaments === 1 ? 'Turnier' : 'Turniere'} />
        <StatTile value={s.tournament_wins} label={s.tournament_wins === 1 ? 'Turniersieg' : 'Turniersiege'} />
        <StatTile value={s.tournaments > 0 ? num(s.avg_place) : '–'} label="Ø Platz" />
      </div>
      {places.length > 0 && (
        <section className="stack" aria-label="Platzierungen">
          <h4 className="sec-title">Platzierungen</h4>
          <ul className="place-tiles">
            {places.map(([place, n]) => (
              <li key={place} className={place === 1 ? 'first' : undefined} aria-label={`${n}× Platz ${place}`}>
                <b>{place}</b>
                <small>{n}×</small>
              </li>
            ))}
          </ul>
        </section>
      )}
      <dl className="stats">
        <dt>Matches</dt>
        <dd>
          {record(s.matches)} · {pct(s.match_win_rate)}
        </dd>
        <dt>Spiele</dt>
        <dd>
          {s.games_won}:{s.games_lost} · {pct(s.game_win_rate)}
        </dd>
        <dt>Farben</dt>
        <dd className="color-stats">
          {s.combos.length === 0
            ? '–'
            : s.combos.slice(0, 3).map((c) => (
                <span key={c.key}>
                  <Pips k={c.key} /> {c.count}×
                </span>
              ))}
        </dd>
      </dl>

      <div className="chips-select" role="group" aria-label="Bilanz">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            className={view === v.id ? 'chip on' : 'chip'}
            aria-pressed={view === v.id}
            onClick={() => choose(v.id)}
          >
            {v.label}
          </button>
        ))}
      </div>
      <p className="muted small">
        {view === 'opponents' && 'Siege-Unentschieden-Niederlagen gegen jeden Spieler'}
        {view === 'with' && 'Mit welchen Farben du am besten warst'}
        {view === 'vs' && 'Gegen welche Farben du am häufigsten verloren hast'}
      </p>
      <ul className="records" data-testid="records">
        {view === 'opponents' &&
          s.opponents.map((o) => <RecordRow key={o.player_id} label={o.display_name} r={o} rate={winRate(o)} aria={o.display_name} />)}
        {view === 'with' &&
          s.with_colors.map((c) => <RecordRow key={c.key} label={<Pips k={c.key} />} r={c} rate={c.win_rate} aria={colorName(c.key)} />)}
        {view === 'vs' &&
          s.vs_colors.map((c) => <RecordRow key={c.key} label={<Pips k={c.key} />} r={c} rate={c.win_rate} aria={colorName(c.key)} />)}
      </ul>
      {((view === 'opponents' && s.opponents.length === 0) ||
        (view === 'with' && s.with_colors.length === 0) ||
        (view === 'vs' && s.vs_colors.length === 0)) && (
        <p className="muted" data-testid="records-empty">
          {view === 'opponents' ? 'Noch keine Matches.' : 'Noch keine Farben gemeldet.'}
        </p>
      )}
    </section>
  );
}
