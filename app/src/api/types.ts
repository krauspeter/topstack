/** Antworten der API, wie in docs/schnittstellen.md beschrieben. */

export type GroupRole = 'admin' | 'member' | 'viewer';

export interface GroupMembership {
  id: string;
  name: string;
  role: GroupRole;
  player_id: string | null;
  /** Archiviert: nur lesbar (ADR-0018). */
  archived?: boolean;
  has_image?: boolean;
}

export interface Me {
  id: string;
  email: string | null;
  display_name: string;
  favorite_colors: string;
  locale: string;
  has_passkey: boolean;
  groups: GroupMembership[];
  /** Profilbild (AP-15): „preset:<Wesen>“ oder Adresse des eigenen Bildes. */
  avatar?: string | null;
  /** PayPal.me-Name, freiwillig (Phase 6, AP-9). */
  paypal_name?: string | null;
}

export interface InvitationInfo {
  group_name: string;
  expires_at: string;
}

export interface InvitationCreated {
  token: string;
  url: string;
  expires_at: string;
  max_uses: number | null;
}

export interface InvitationAccepted {
  group_id: string;
  player_id: string;
  joined: boolean;
}

export type PlayerKind = 'member' | 'reserved' | 'guest' | 'former';

export interface GroupPlayer {
  id: string;
  display_name: string;
  kind: PlayerKind;
  is_me: boolean;
  avatar?: string | null;
}

export type TournamentStatus =
  | 'setup'
  | 'building' // Deckbau beim Sealed (Phase 7, ADR-0025)
  | 'seated'
  | 'drafting'
  | 'running'
  | 'paused'
  | 'finished'
  | 'cancelled';
/** Turnierart (Phase 7, ADR-0025); Cube ist `variant` beim Draft. */
export type TournamentFormat = 'draft' | 'sealed';
export type TournamentVariant = 'cube';

/** Einstellungen der Turnierart; bei Draft alles `null`. */
export interface TournamentSettings {
  boosters: number | null;
  build_minutes: number | null;
  /** ISO-Zeit, gesetzt mit „Deckbau starten“. */
  build_started_at: string | null;
}
export type TournamentAction =
  | 'invite'
  | 'respond'
  | 'seat'
  | 'start_draft'
  | 'start_build'
  | 'report_colors'
  | 'cancel'
  | 'delete'
  | 'start_round'
  | 'next_round'
  | 'report_result'
  | 'pause'
  | 'resume'
  | 'finish'
  | 'request_cancel'
  | 'vote_cancel';

export interface MatchInfo {
  id: string;
  player_a_id: string;
  player_b_id: string;
  avatar_a?: string | null;
  avatar_b?: string | null;
  player_a: string;
  player_b: string;
  status: 'scheduled' | 'running' | 'finished';
  games_a: number;
  games_b: number;
  games_drawn: number;
  version: number;
  mine: boolean;
  can_report: boolean;
  tracker_mode: 'none' | 'shared' | 'dual';
  /** Live (AP-7): laufendes Spiel und Lebenspunkte, sonst `null`. */
  game_no: number | null;
  life_a: number | null;
  life_b: number | null;
  /** Arena (AP-11): Start und Zeitlimit des Matches, Kurve des laufenden Spiels, Duell-Bilanz. */
  started_at?: string | null;
  time_limit_min?: number | null;
  curve?: [number, number, number][] | null;
  duel?: DuelInfo | null;
}

/** Bilanz der Paarung in der Gruppe bisher und Elo beider (AP-11). */
export interface DuelInfo {
  wins_a: number;
  wins_b: number;
  draws: number;
  elo_a?: number | null;
  elo_b?: number | null;
}

/** Award-Ticker während des Turniers (AP-11). */
export interface TickerItem {
  kind: string;
  names: string[];
  details: Record<string, unknown>;
  possible: boolean;
}

/** Pause-Ansicht: nächster Gegner und meine Bilanz gegen ihn in der Gruppe. */
export interface NextOpponent {
  player_id: string;
  display_name: string;
  round: number;
  wins: number;
  draws: number;
  losses: number;
}

export interface RoundInfo {
  number: number;
  status: 'planned' | 'running' | 'finished';
  bye: string | null;
  matches: MatchInfo[];
  started_at?: string | null;
}

export interface Standing {
  player_id: string;
  display_name: string;
  avatar?: string | null;
  rank: number;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  match_points: number;
  games_won: number;
  games_lost: number;
  game_diff: number;
  needs_roll: boolean;
  roll: number | null;
  final_place: number | null;
  ranking_points: number | null;
}

export interface CancelVote {
  requested_by: string;
  confirmed: number;
  required: number;
  participants: number;
  i_voted: boolean;
  /** Spieler-IDs, die schon bestätigt haben. */
  voters: string[];
}

export interface Entry {
  player_id: string;
  display_name: string;
  kind: PlayerKind;
  avatar?: string | null;
  status: 'invited' | 'accepted' | 'declined' | 'removed';
  seat_no: number | null;
  colors: string | null;
  is_me: boolean;
}

/** Abstimmung „Spieler des Abends“ (Phase 5, AP-9); ohne Zwischenstand. */
export interface VoteInfo {
  open: boolean;
  closes_at: string;
  eligible: number;
  voted: number;
  can_vote: boolean;
  my_vote: string | null;
}

/** Award eines Turniers (Phase 5, AP-9); `details` je nach Art, Spieler als Namen. */
export interface AwardInfo {
  kind: string;
  player_id: string;
  display_name: string;
  avatar?: string | null;
  details: Record<string, unknown>;
}

export interface Tournament {
  id: string;
  group_id: string;
  group_name: string;
  /** Bei Cube der Cube-Name. */
  set_code: string;
  status: TournamentStatus;
  /** Turnierart (Phase 7); ältere Server schicken nichts, dann gilt Draft. */
  format?: TournamentFormat;
  variant?: TournamentVariant | null;
  settings?: TournamentSettings;
  held_on: string;
  location: string | null;
  started_by: string | null;
  seating: { seed: number; draw: number } | null;
  entries: Entry[];
  my_player_id: string | null;
  actions: TournamentAction[];
  rounds: RoundInfo[];
  current_round: number | null;
  open_in_current: number;
  rounds_left: number;
  standings: Standing[];
  suggestion: string | null;
  cancel_vote: CancelVote | null;
  /** Spieleabend (Phase 6, AP-6); ältere Turniere haben keinen. */
  game_night_id?: string | null;
  next_opponent: NextOpponent | null;
  /** Abschlusszeit (ISO); die Startseite zeigt das Turnier 24 h danach noch. */
  finished_at?: string | null;
  /** Gültige Regeln des Turniers (Phase 5, AP-3); `custom` nennt, was vom Gruppenstandard abweicht. */
  rules?: TournamentRules;
  /** Awards nach dem Abschluss (Phase 5, AP-9). */
  awards?: AwardInfo[];
  /** Abstimmung „Spieler des Abends“ nach dem Abschluss (AP-9). */
  vote?: VoteInfo | null;
  /** Award-Ticker während des Turniers (AP-11). */
  ticker?: TickerItem[];
  /** Aus den Altdaten (AP-4). */
  imported?: boolean;
}

export interface TrackerPlayer {
  id: string;
  display_name: string;
  colors: string | null;
  kind: PlayerKind;
}

export interface TrackerMatch {
  id: string;
  status: 'scheduled' | 'running' | 'finished';
  tracker_mode: 'shared' | 'dual' | 'none';
  games_a: number;
  games_b: number;
  games_drawn: number;
  version: number;
}

/** Ereignis im Format der API (snake_case), siehe `domain/remote.ts`. */
export interface ApiEvent {
  id: string;
  game_id: string;
  type: 'game_start' | 'die_roll' | 'life' | 'undo' | 'game_end';
  player_id: string | null;
  delta?: number | null;
  value?: number | null;
  undo_of?: string | null;
  reason?: 'life_zero' | 'concede' | 'time' | 'manual' | null;
  device_id: string;
  seq: number;
  client_ts: string;
  source: 'app' | 'hardware' | 'table';
}

export interface TrackerInfo {
  tournament_id: string;
  match: TrackerMatch;
  player_a: TrackerPlayer;
  player_b: TrackerPlayer;
  my_player_id: string | null;
  starting_life: number;
  /** Nötige Spielsiege: 2 = Best-of-3 (Phase 5, AP-3); fehlt bei älteren Servern. */
  games_to_win?: number;
  time_limit_min: number | null;
  events: ApiEvent[];
  /** Modus `dual`: Warteraum bis Spiel 1. */
  seats?: { player_id: string; device_id: string; roll: number | null }[];
  tie?: number | null;
}

export interface EventBatchResult {
  accepted: string[];
  duplicates: string[];
  rejected: { id: string; detail: string }[];
  match: TrackerMatch;
}

export interface TournamentSummary {
  id: string;
  set_code: string;
  status: TournamentStatus;
  format?: TournamentFormat;
  variant?: TournamentVariant | null;
  held_on: string;
  players: number;
  finished_at?: string | null;
  imported?: boolean;
}

export interface GuestLink {
  token: string;
  url: string;
  expires_at: string;
}

/** Zuschauer-Link eines Turniers (Phase 5, AP-7). */
export interface SpectatorLink {
  token: string;
  url: string;
  expires_at: string;
  can_revoke: boolean;
}

export interface GuestInfo {
  group_name: string;
  set_code: string;
  open: boolean;
}

export interface GuestJoined {
  tournament_id: string;
  player_id: string;
  display_name: string;
  /** Persönlicher Link zum Profil: Ergebnisse bleiben erhalten (UC-05, UC-18). */
  claim_url?: string | null;
}

// ---------------------------------------------------------------------------
// Rangliste und Statistik (AP-9)
// ---------------------------------------------------------------------------

export interface SeasonInfo {
  id: string;
  name: string;
  starts_on: string;
  ends_on: string | null;
  current: boolean;
}

export interface LeaderboardRow {
  rank: number;
  player_id: string;
  display_name: string;
  avatar?: string | null;
  kind: PlayerKind;
  tournaments: number;
  wins: number;
  ranking_points: number;
  match_points: number;
  avg_match_points: number;
  /** Gruppen-Elo über alle Saisons (AP-5); fehlt bei älteren Servern. */
  elo?: number;
  elo_matches?: number;
  /** Letzte 8 Stände für die Mini-Kurve. */
  elo_trend?: number[];
}

export interface Leaderboard {
  tournaments: number;
  rows: LeaderboardRow[];
  /** Gruppe hat ein Sealed-Turnier: Filter nach Turnierart zeigen (Phase 7, AP-4). */
  has_sealed?: boolean;
}

/** Elo nur aus den Matches einer Turnierart; Cube zählt als Draft (Phase 7, AP-4). */
export interface EloByFormat {
  format: TournamentFormat;
  elo: number;
  matches: number;
}

export interface WinRecord {
  wins: number;
  draws: number;
  losses: number;
}

export interface PlayerStats {
  player_id: string;
  display_name: string;
  elo?: number;
  elo_matches?: number;
  elo_global?: number | null;
  elo_history?: EloPoint[];
  /** Nur Turnierarten mit Matches, Draft zuerst. */
  elo_by_format?: EloByFormat[];
  tournaments: number;
  tournament_wins: number;
  ranking_points: number;
  places: Record<string, number>;
  avg_place: number;
  matches: WinRecord;
  match_win_rate: number;
  games_won: number;
  games_lost: number;
  games_drawn: number;
  game_win_rate: number;
  colors: { key: string; count: number }[];
  combos: { key: string; count: number }[];
  opponents: (WinRecord & { player_id: string; display_name: string })[];
  /** Eigene Kombinationen, beste Siegquote zuerst. */
  with_colors: ColorRecord[];
  /** Farbkombinationen der Gegner, meiste Niederlagen zuerst. */
  vs_colors: ColorRecord[];
  /** Awards mit Anzahl, alle Turniere (Phase 5, AP-9). */
  awards?: { key: string; count: number }[];
  /** Nur gesetzt, wenn der Spieler „Bester der letzten 3 Drafts“ ist. */
  best_of_last_3?: { places: number[]; average: number } | null;
}

export interface ColorRecord extends WinRecord {
  /** Kombination wie „BRG“ oder einzelne Farbe; „C“ = farblos. */
  key: string;
  win_rate: number;
}

/** Gruppen verwalten (Phase 5, AP-1, ADR-0018). */
export interface GroupRules {
  match_points_win: number;
  match_points_draw: number;
  match_points_loss: number;
  starting_life: number;
  games_to_win: number;
  extra_turns: number;
  boosters_per_player: number;
  match_time_limit_min: number | null;
  placement_bonus: number[];
  season_mode: 'calendar_year' | 'months' | 'eternal';
  season_months: number | null;
}

export interface GroupDetail {
  id: string;
  name: string;
  role: GroupRole;
  player_id: string | null;
  archived: boolean;
  has_image: boolean;
  created_at: string;
  rules: GroupRules;
  /** Geänderte Regeln, die ab der nächsten Saison gelten; nur für Admins. */
  pending_rules: Partial<GroupRules> | null;
  can_manage: boolean;
  can_invite: boolean;
  can_play: boolean;
  can_view_profiles: boolean;
  /** Abgeschaltete Awards (AP-9). */
  awards_off?: string[];
}

export interface GroupRulesChanged {
  applied_now: boolean;
  group: GroupDetail;
}

export interface GroupMember {
  user_id: string;
  display_name: string;
  role: GroupRole;
  joined_at: string;
  player_id: string | null;
  is_me: boolean;
}

export interface LeftGroup {
  new_admin: string | null;
}

export interface DeletedGroup {
  id: string;
  name: string;
  deleted_at: string;
  purge_on: string;
}

/** Offener Einladungslink einer Gruppe (Phase 5, AP-2). */
export interface InvitationOut {
  id: string;
  created_by: string | null;
  mine: boolean;
  expires_at: string;
  uses: number;
  max_uses: number | null;
  player_name: string | null;
}

export interface MergeResult {
  source: string;
  target: string;
  tournaments: number;
  matches: number;
  merged: boolean;
}

export interface TournamentRules {
  games_to_win: number;
  starting_life: number;
  match_time_limit_min: number | null;
  match_points_win: number;
  match_points_draw: number;
  match_points_loss: number;
  custom: string[];
}

/** Altdaten-Import (Phase 5, AP-4, ADR-0019). */
export interface ImportProblem {
  file: 'turniere' | 'matches' | 'formular';
  line: number;
  message: string;
}

export interface ImportPreview {
  tournaments: { key: string; held_on: string; set_code: string; players: number; matches: number; winner: string; duplicate: boolean; format?: TournamentFormat; variant?: TournamentVariant | null }[];
  new_players: string[];
  known_players: string[];
  problems: ImportProblem[];
  warnings: string[];
  applied: boolean;
  run_id: string | null;
}

export interface ImportRun {
  id: string;
  created_at: string;
  created_by: string | null;
  source: string;
  tournaments: number;
  new_players: number;
  undone_at: string | null;
}

/** Elo nach einem Match (Phase 5, AP-5). */
export interface EloPoint {
  played_on: string;
  rating: number;
  delta: number;
  opponent_id: string | null;
  opponent: string | null;
}

/** Head-to-Head (Phase 5, AP-6). */
export interface H2HPlayer {
  player_id: string;
  display_name: string;
  avatar?: string | null;
}

export interface H2HPair extends WinRecord {
  player_id: string;
  opponent_id: string;
  games_won: number;
  games_lost: number;
  /** Davon aus den Altdaten. */
  imported: number;
}

export interface H2HTable {
  players: H2HPlayer[];
  pairs: H2HPair[];
}

export interface Meeting {
  played_on: string;
  set_code: string;
  games_won: number;
  games_lost: number;
  imported: boolean;
}

export interface H2HDuel extends WinRecord {
  player: H2HPlayer;
  opponent: H2HPlayer;
  games_won: number;
  games_lost: number;
  imported: number;
  elo: number;
  opponent_elo: number;
  meetings: Meeting[];
}

// ---------------------------------------------------------------------------
// Terminumfrage und Spieleabend (Phase 6, AP-2/AP-3)
// ---------------------------------------------------------------------------

export type PollAnswer = 'yes' | 'maybe' | 'no';

export interface PollOption {
  id: string;
  starts_at: string;
  ends_at: string | null;
  location: string | null;
  proposed_by: string | null;
  yes: number;
  maybe: number;
  no: number;
  score: number;
  my_answer: PollAnswer | null;
}

export interface PollVoter {
  id: string;
  name: string;
  is_guest: boolean;
  is_me: boolean;
  answers: Record<string, PollAnswer>;
  set_id: string | null;
}

export interface PollSet {
  id: string;
  name: string;
  votes: number;
  mine: boolean;
}

export interface Poll {
  id: string;
  group_id: string;
  title: string;
  note: string | null;
  deadline: string | null;
  ask_set: boolean;
  status: 'open' | 'closed' | 'fixed' | 'cancelled';
  created_by: string | null;
  created_at: string;
  can_vote: boolean;
  can_manage: boolean;
  options: PollOption[];
  voters: PollVoter[];
  sets: PollSet[];
  /** Mitglieder mit Spielrecht ohne Stimme. */
  missing: string[];
  /** Vorschlag der App: Ja zählt 1, Vielleicht 0,5, bei Gleichstand der frühere Termin. */
  suggestion: string | null;
  /** Weniger als 4 Zusagen beim Vorschlag. */
  too_few: boolean;
  best_set: string | null;
  /** Festgelegter Termin (auch für Gäste sichtbar). */
  chosen_option: string | null;
  game_night_id: string | null;
}

export interface GameNight {
  id: string;
  group_id: string;
  poll_id: string | null;
  starts_at: string;
  ends_at: string | null;
  location: string | null;
  set_code: string | null;
  /** Turnierart des Abends (Phase 7, AP-5); `null` oder fehlt heißt Draft. */
  format?: TournamentFormat | null;
  status: 'planned' | 'cancelled' | 'past';
  created_by: string | null;
  can_manage: boolean;
  can_answer: boolean;
  yes: string[];
  maybe: string[];
  no: string[];
  my_answer: PollAnswer | null;
  /** Gäste unter den Zu- und Absagen. */
  guests: string[];
  /** „Turnier vorbereiten“: vom Vortag bis zum Ende des Abends (AP-6). */
  can_prepare: boolean;
  tournaments: { id: string; set_code: string; status: TournamentSummary['status']; format?: TournamentFormat; variant?: TournamentVariant | null }[];
}

export interface PublicPoll {
  /** Für Mitglieder der Gruppe `null`, sie werden in ihre Umfrage geschickt. */
  poll: Poll | null;
  member_poll_id: string | null;
  group_name: string;
}

// ---------------------------------------------------------------------------
// Ausgaben eines Spieleabends (Phase 6, AP-8/AP-9); Beträge in Cent
// ---------------------------------------------------------------------------

export type ExpenseKind = 'booster' | 'food' | 'drinks' | 'other';
export type ExpenseSplit = 'equal' | 'exact' | 'shares' | 'percent';

export interface Expense {
  id: string;
  payer: string;
  kind: ExpenseKind;
  amount_cents: number;
  note: string | null;
  split: ExpenseSplit;
  /** `value`: Cent, Anteile oder Hundertstel Prozent, je nach Aufteilung. */
  shares: { person: string; value: number | null; amount_cents: number }[];
  created_by: string | null;
  created_at: string;
  can_edit: boolean;
}

export interface Expenses {
  game_night_id: string;
  /** Eigener Schlüssel „p:<Spieler-ID>“; Gäste heißen „g:<Name>“. */
  me: string | null;
  can_add: boolean;
  total_cents: number;
  people: { key: string; name: string; is_guest: boolean; attending: boolean; balance_cents: number }[];
  expenses: Expense[];
  transfers: { from_person: string; to_person: string; amount_cents: number; can_settle: boolean; paypal_url: string | null }[];
  settlements: { id: string; from_person: string; to_person: string; amount_cents: number; created_at: string; can_undo: boolean }[];
}
