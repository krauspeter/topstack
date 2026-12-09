"""Ein- und Ausgabeformate der API."""

import re
import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import AwareDatetime, BaseModel, EmailStr, Field, field_validator, model_validator

from topstack.domain.tournament import (
    BOOSTERS_MAX,
    BOOSTERS_MIN,
    BUILD_MINUTES_MAX,
    BUILD_MINUTES_MIN,
    valid_boosters,
    valid_build_minutes,
)

WUBRG = "WUBRG"


def normalize_colors(value: str) -> str:
    """Farben in WUBRG-Reihenfolge, ohne Doppelte: ``"RU"`` wird zu ``"UR"``."""
    letters = value.upper()
    if any(c not in WUBRG for c in letters):
        raise ValueError("nur W, U, B, R, G erlaubt")
    return "".join(c for c in WUBRG if c in letters)


DisplayName = Annotated[str, Field(min_length=1, max_length=40)]


class MagicLinkRequest(BaseModel):
    email: EmailStr
    invitation: str | None = Field(default=None, max_length=100)


class MagicLinkVerify(BaseModel):
    token: str = Field(min_length=10, max_length=100)
    invitation: str | None = Field(default=None, max_length=100)


class Accepted(BaseModel):
    status: str = "accepted"


class GroupMembership(BaseModel):
    id: uuid.UUID
    name: str
    role: str
    player_id: uuid.UUID | None
    archived: bool = False
    has_image: bool = False


class Me(BaseModel):
    id: uuid.UUID
    email: str | None
    display_name: str
    favorite_colors: str
    locale: str
    has_passkey: bool
    groups: list[GroupMembership]
    avatar: str | None = None  # „preset:<Wesen>“ oder Adresse des eigenen Bildes (AP-15)
    paypal_name: str | None = None  # PayPal.me-Name (Phase 6, AP-8)


class MePatch(BaseModel):
    display_name: DisplayName | None = None
    favorite_colors: str | None = Field(default=None, max_length=10)
    paypal_name: str | None = Field(default=None, max_length=100)  # leer = entfernen (AP-8)

    @field_validator("display_name")
    @classmethod
    def strip_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError("darf nicht leer sein")
        return value

    @field_validator("favorite_colors")
    @classmethod
    def colors(cls, value: str | None) -> str | None:
        return None if value is None else normalize_colors(value)


class InvitationCreate(BaseModel):
    days: int = Field(default=7, ge=1, le=90)
    max_uses: int | None = Field(default=None, ge=1, le=100)
    # gesetzt = persönlicher Link, der diesen vorgemerkten Spieler übernimmt (ADR-0015); nur Admins
    player_id: uuid.UUID | None = None


class InvitationCreated(BaseModel):
    token: str
    url: str
    expires_at: datetime
    max_uses: int | None


class InvitationInfo(BaseModel):
    group_name: str
    expires_at: datetime
    player_name: str | None = None  # bei persönlichem Link: der vorgemerkte Spieler


class InvitationOut(BaseModel):
    """Offener Link einer Gruppe; das Token selbst kennt nur, wer ihn erzeugt hat."""

    id: str
    created_by: str | None
    mine: bool
    expires_at: datetime
    uses: int
    max_uses: int | None
    player_name: str | None


class InvitationAccepted(BaseModel):
    group_id: uuid.UUID
    player_id: uuid.UUID
    joined: bool


# ---------------------------------------------------------------------------
# Spieler und Turniere (AP-4)
# ---------------------------------------------------------------------------


class PlayerOut(BaseModel):
    id: uuid.UUID
    display_name: str
    kind: str
    is_me: bool
    avatar: str | None = None  # Profilbild (AP-15)


class ReservedCreate(BaseModel):
    display_name: DisplayName

    @field_validator("display_name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("darf nicht leer sein")
        return value


class TournamentCreate(BaseModel):
    # Name des Drafts oder Set-Kürzel, 2 bis 20 Zeichen (geändert am 20.11.2026)
    set_code: str = Field(max_length=40)
    location: str | None = Field(default=None, max_length=80)
    # Abweichende Regeln für dieses Turnier (Phase 5, AP-3): games_to_win, starting_life,
    # match_time_limit_min, match_points_win/draw/loss
    rules: dict[str, int | None] | None = None
    # Turnierart (Phase 7, ADR-0025); ohne Angabe Draft, Cube nur als Variante des Drafts
    format: Literal["draft", "sealed"] = "draft"
    variant: Literal["cube"] | None = None
    # Nur beim Sealed (Phase 7, AP-2): Booster pro Spieler 4 bis 8 (ohne Angabe 6) und
    # Dauer des Deckbaus in Minuten (ohne Angabe 45)
    boosters: int | None = None
    build_minutes: int | None = None

    @model_validator(mode="after")
    def cube_only_draft(self) -> "TournamentCreate":
        if self.variant is not None and self.format != "draft":
            raise ValueError("Cube gibt es nur als Draft.")
        return self

    @model_validator(mode="after")
    def sealed_settings(self) -> "TournamentCreate":
        if self.format != "sealed":
            if self.boosters is not None or self.build_minutes is not None:
                raise ValueError("Booster und Deckbau-Zeit gibt es nur beim Sealed.")
            return self
        if self.boosters is not None and not valid_boosters(self.boosters):
            raise ValueError(f"Booster pro Spieler: {BOOSTERS_MIN} bis {BOOSTERS_MAX}.")
        if self.build_minutes is not None and not valid_build_minutes(self.build_minutes):
            raise ValueError(f"Deckbau-Zeit: {BUILD_MINUTES_MIN} bis {BUILD_MINUTES_MAX} Minuten.")
        return self

    @field_validator("set_code")
    @classmethod
    def draft_name(cls, value: str) -> str:
        value = " ".join(value.split())
        if not 2 <= len(value) <= 20:
            raise ValueError("2 bis 20 Zeichen")
        if not re.fullmatch(r"[\w .,'&:+\-]+", value):
            raise ValueError("nur Buchstaben, Ziffern, Leerzeichen und . , ' & : + -")
        return value


class EntryOut(BaseModel):
    player_id: uuid.UUID
    display_name: str
    kind: str
    avatar: str | None = None  # Profilbild (AP-15)
    status: str
    seat_no: int | None
    colors: str | None
    is_me: bool


class Seating(BaseModel):
    seed: int
    draw: int  # zählt Neuauslosungen, damit die App die Animation neu startet


class DuelOut(BaseModel):
    """Bilanz der Paarung in der Gruppe bisher und Elo beider (Arena, Phase 5, AP-11)."""

    wins_a: int
    wins_b: int
    draws: int
    elo_a: float | None = None
    elo_b: float | None = None


class TickerOut(BaseModel):
    """Eintrag im Award-Ticker: steht schon fest oder ist gerade möglich (AP-11)."""

    kind: str
    names: list[str]
    details: dict[str, object] = {}
    possible: bool = False


class MatchOut(BaseModel):
    id: uuid.UUID
    player_a_id: uuid.UUID
    player_b_id: uuid.UUID
    avatar_a: str | None = None  # Profilbilder (AP-15)
    avatar_b: str | None = None
    player_a: str
    player_b: str
    status: str  # scheduled, running (vorgezogen oder mit Tracker), finished
    games_a: int
    games_b: int
    games_drawn: int
    version: int
    mine: bool
    can_report: bool
    tracker_mode: str = "none"
    # Live: laufendes Spiel mit Lebenspunkten (AP-7)
    game_no: int | None = None
    life_a: int | None = None
    life_b: int | None = None
    # Arena (AP-11): Restzeit, Kurve des laufenden Spiels ([Sekunde, Leben A, Leben B]), Duell
    started_at: datetime | None = None
    time_limit_min: int | None = None
    curve: list[list[int]] | None = None
    duel: DuelOut | None = None


class RoundOut(BaseModel):
    number: int
    status: str  # planned, running, finished
    bye: str | None
    matches: list[MatchOut]
    started_at: datetime | None = None


class StandingOut(BaseModel):
    player_id: uuid.UUID
    display_name: str
    avatar: str | None = None  # Profilbild (AP-15)
    rank: int
    played: int
    wins: int
    draws: int
    losses: int
    match_points: int
    games_won: int
    games_lost: int
    game_diff: int
    needs_roll: bool
    roll: int | None
    final_place: int | None
    ranking_points: int | None


class CancelVoteOut(BaseModel):
    requested_by: str
    confirmed: int
    required: int
    participants: int
    i_voted: bool
    voters: list[uuid.UUID]  # wer schon bestätigt hat (Spieler-IDs)


class NextOpponentOut(BaseModel):
    """Pause-Ansicht: nächster Gegner und eigene Bilanz gegen ihn in der Gruppe."""

    player_id: uuid.UUID
    display_name: str
    round: int
    wins: int
    draws: int
    losses: int


class TournamentRulesOut(BaseModel):
    games_to_win: int
    starting_life: int
    match_time_limit_min: int | None
    match_points_win: int
    match_points_draw: int
    match_points_loss: int
    custom: list[str]  # Schlüssel, die vom Gruppenstandard abweichen


class VoteOut(BaseModel):
    """Abstimmung „Spieler des Abends“; ohne Zwischenstand, bis sie vorbei ist."""

    open: bool
    closes_at: datetime
    eligible: int
    voted: int
    can_vote: bool
    my_vote: uuid.UUID | None = None


class VoteBody(BaseModel):
    player_id: uuid.UUID


class AwardOut(BaseModel):
    """Award eines Turniers (Phase 5, AP-9); ``details`` je nach Art, Spieler als Namen."""

    kind: str
    player_id: uuid.UUID
    display_name: str
    avatar: str | None = None
    details: dict[str, object] = {}


class TournamentSettingsOut(BaseModel):
    """Einstellungen der Turnierart (ADR-0025); bei Draft alles leer."""

    boosters: int | None = None  # Booster pro Spieler beim Sealed, 4 bis 8
    build_minutes: int | None = None  # Deckbau-Timer beim Sealed
    build_started_at: datetime | None = None  # gesetzt mit „Deckbau starten“


class TournamentOut(BaseModel):
    id: uuid.UUID
    group_id: uuid.UUID
    group_name: str
    set_code: str  # bei Cube der Cube-Name
    status: str
    format: str = "draft"  # Turnierart: draft, sealed (Phase 7, ADR-0025)
    variant: str | None = None  # Variante des Drafts: cube
    settings: TournamentSettingsOut = TournamentSettingsOut()
    held_on: date
    location: str | None
    started_by: uuid.UUID | None
    seating: Seating | None
    entries: list[EntryOut]
    my_player_id: uuid.UUID | None
    actions: list[str]  # was der angemeldete Nutzer gerade darf
    rounds: list[RoundOut] = []
    current_round: int | None = None
    open_in_current: int = 0  # offene Matches der laufenden Runde (Warnung bei „nächste Runde“)
    rounds_left: int = 0
    standings: list[StandingOut] = []
    suggestion: uuid.UUID | None = None  # Match, das freie Spieler vorziehen können
    cancel_vote: CancelVoteOut | None = None
    game_night_id: uuid.UUID | None = None  # Spieleabend (Phase 6, AP-6)
    next_opponent: NextOpponentOut | None = None  # nur wenn ich gerade frei bin
    finished_at: datetime | None = None  # Abschluss; Startseite zeigt das Turnier 24 h danach
    rules: TournamentRulesOut | None = None  # gültige Regeln (Phase 5, AP-3)
    imported: bool = False  # aus den Altdaten (AP-4, ADR-0019)
    awards: list[AwardOut] = []  # nach dem Abschluss (Phase 5, AP-9)
    vote: VoteOut | None = None  # „Spieler des Abends“ (AP-9)
    ticker: list[TickerOut] = []  # Award-Ticker während des Turniers (AP-11)


class TournamentSummary(BaseModel):
    id: uuid.UUID
    set_code: str
    status: str
    format: str = "draft"  # Phase 7 (ADR-0025)
    variant: str | None = None
    held_on: date
    players: int
    finished_at: datetime | None = None
    imported: bool = False  # aus den Altdaten (AP-4)


class InviteBody(BaseModel):
    player_ids: list[uuid.UUID] = Field(min_length=1, max_length=40)


class RespondBody(BaseModel):
    accept: bool


class ColorsBody(BaseModel):
    colors: str = Field(max_length=10)

    @field_validator("colors")
    @classmethod
    def colors_valid(cls, value: str) -> str:
        return normalize_colors(value)


class GuestLink(BaseModel):
    token: str
    url: str
    expires_at: datetime


class GuestInfo(BaseModel):
    group_name: str
    set_code: str
    open: bool


class GuestJoin(BaseModel):
    display_name: DisplayName

    @field_validator("display_name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("darf nicht leer sein")
        return value


class GuestJoined(BaseModel):
    tournament_id: uuid.UUID
    player_id: uuid.UUID
    display_name: str
    # Persönlicher Link, mit dem der Gast sich ein Profil anlegt und seine Ergebnisse behält
    claim_url: str | None = None


class ConfirmBody(BaseModel):
    """Warnungen bestätigen: fehlende Farben (Runde 1) oder offene Matches (nächste Runde)."""

    confirm: bool = False


class ResultBody(BaseModel):
    games_a: int = Field(ge=0, le=2)
    games_b: int = Field(ge=0, le=2)
    games_drawn: int = Field(default=0, ge=0, le=3)
    version: int | None = None  # bei Korrektur Pflicht: zuletzt gesehene Version


# ---------------------------------------------------------------------------
# Life-Tracker am Server (AP-6, ADR-0012)
# ---------------------------------------------------------------------------


class TrackerStart(BaseModel):
    mode: Literal["shared", "dual"]


class TrackerPlayer(BaseModel):
    id: uuid.UUID
    display_name: str
    colors: str | None
    kind: str


class TrackerMatch(BaseModel):
    """Stand des Matches aus Sicht des Servers; die App zeigt ihn, rechnet aber selbst."""

    id: uuid.UUID
    status: str
    tracker_mode: str
    games_a: int
    games_b: int
    games_drawn: int
    version: int


class EventBody(BaseModel):
    id: uuid.UUID
    game_id: uuid.UUID
    type: Literal["game_start", "die_roll", "life", "undo", "game_end"]
    player_id: uuid.UUID | None = None
    delta: int | None = None
    value: int | None = None
    undo_of: uuid.UUID | None = None
    reason: Literal["life_zero", "concede", "time", "manual"] | None = None
    device_id: str = Field(min_length=1, max_length=80)
    seq: int = Field(ge=1)
    client_ts: datetime
    source: Literal["app", "hardware", "table"] = "app"


class EventBatch(BaseModel):
    events: list[EventBody] = Field(max_length=500)


class RejectedEvent(BaseModel):
    id: uuid.UUID
    detail: str


class EventBatchResult(BaseModel):
    accepted: list[uuid.UUID]
    duplicates: list[uuid.UUID]
    rejected: list[RejectedEvent]
    match: TrackerMatch


class SeatOut(BaseModel):
    player_id: uuid.UUID
    device_id: str
    roll: int | None


class SeatBody(BaseModel):
    device_id: str = Field(min_length=1, max_length=80)
    force: bool = False  # Platz von einem anderen Handy übernehmen


class RollBody(BaseModel):
    device_id: str = Field(min_length=1, max_length=80)
    value: int = Field(ge=1, le=20)


class TrackerOut(BaseModel):
    tournament_id: uuid.UUID
    match: TrackerMatch
    player_a: TrackerPlayer
    player_b: TrackerPlayer
    my_player_id: uuid.UUID | None
    starting_life: int
    games_to_win: int = 2  # Best-of-3, im Turnier abweichend einstellbar (AP-3)
    time_limit_min: int | None
    events: list[EventBody]
    # Warteraum im Modus „dual“ bis Spiel 1 beginnt
    seats: list[SeatOut] = []
    tie: int | None = None  # letzter Gleichstand beim W20, beide würfeln neu


# ---------------------------------------------------------------------------
# Gruppen (Phase 5, AP-1, ADR-0018)
# ---------------------------------------------------------------------------

GroupName = Annotated[str, Field(min_length=1, max_length=60)]
GroupRole = Literal["admin", "member", "viewer"]


class GroupCreate(BaseModel):
    name: GroupName

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Name darf nicht leer sein")
        return value.strip()


class GroupPatch(BaseModel):
    name: GroupName | None = None

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str | None) -> str | None:
        if value is not None and not value.strip():
            raise ValueError("Name darf nicht leer sein")
        return value.strip() if value else value


class GroupRulesOut(BaseModel):
    match_points_win: int
    match_points_draw: int
    match_points_loss: int
    starting_life: int
    games_to_win: int
    extra_turns: int
    boosters_per_player: int
    match_time_limit_min: int | None
    placement_bonus: list[int]
    season_mode: str
    season_months: int | None


class GroupAwardsBody(BaseModel):
    """Abgeschaltete Awards der Gruppe."""

    off: list[str]


class GroupOut(BaseModel):
    id: uuid.UUID
    name: str
    role: GroupRole
    player_id: uuid.UUID | None
    archived: bool
    has_image: bool
    created_at: datetime
    rules: GroupRulesOut
    # Geänderte Regeln, die mit der nächsten Saison gelten; nur für Admins
    pending_rules: dict[str, object] | None
    can_manage: bool
    can_invite: bool
    can_play: bool
    can_view_profiles: bool
    awards_off: list[str] = []


class GroupRulesChanged(BaseModel):
    applied_now: bool
    group: GroupOut


class GroupImage(BaseModel):
    image: str = Field(max_length=1_400_000)  # data:image/…;base64,…, höchstens 1 MB


class MemberOut(BaseModel):
    user_id: uuid.UUID
    display_name: str
    role: GroupRole
    joined_at: datetime
    player_id: uuid.UUID | None
    is_me: bool


class RoleChange(BaseModel):
    role: GroupRole


class LeftGroup(BaseModel):
    new_admin: str | None


class DeletedGroupOut(BaseModel):
    id: uuid.UUID
    name: str
    deleted_at: datetime
    purge_on: date


class MergeRequest(BaseModel):
    """Spieler ``source`` geht in ``target`` auf; ohne ``apply`` nur Vorschau (Phase 5, AP-2)."""

    source_id: uuid.UUID
    target_id: uuid.UUID
    apply: bool = False


class MergeOut(BaseModel):
    source: str
    target: str
    tournaments: int
    matches: int
    merged: bool


# ---------------------------------------------------------------------------
# Altdaten (Phase 5, AP-4, ADR-0019)
# ---------------------------------------------------------------------------


class ImportCsv(BaseModel):
    tournaments_csv: str = Field(max_length=1_000_000)
    matches_csv: str | None = Field(default=None, max_length=1_000_000)
    source: str = Field(default="", max_length=200)  # z. B. Dateiname
    apply: bool = False


class ManualEntry(BaseModel):
    name: DisplayName
    place: int = Field(ge=1, le=99)


class ManualMatch(BaseModel):
    round: int = Field(ge=1, le=50)
    a: DisplayName
    b: DisplayName
    games_a: int = Field(ge=0, le=9)
    games_b: int = Field(ge=0, le=9)


class ImportManual(BaseModel):
    """Ein Turnier von Papier (UC-19); Matches optional."""

    held_on: date
    set_code: str = Field(default="", max_length=20)
    entries: list[ManualEntry] = Field(min_length=2, max_length=40)
    matches: list[ManualMatch] = Field(default=[], max_length=400)
    apply: bool = False


class ImportProblemOut(BaseModel):
    file: str
    line: int
    message: str


class ImportTournamentOut(BaseModel):
    key: str
    held_on: date
    set_code: str
    players: int
    matches: int
    winner: str
    duplicate: bool
    format: Literal["draft", "sealed"] = "draft"  # Turnierart (Phase 7, AP-5)
    variant: Literal["cube"] | None = None


class ImportPreviewOut(BaseModel):
    tournaments: list[ImportTournamentOut]
    new_players: list[str]  # werden als Ehemalige angelegt
    known_players: list[str]
    problems: list[ImportProblemOut]
    warnings: list[str]
    applied: bool
    run_id: uuid.UUID | None = None


class ImportRunOut(BaseModel):
    id: uuid.UUID
    created_at: datetime
    created_by: str | None
    source: str
    tournaments: int
    new_players: int
    undone_at: datetime | None


class AvatarBody(BaseModel):
    """Genau eins von beiden: ein Wesen aus der Vorauswahl oder ein Bild als Data-URL."""

    preset: str | None = Field(default=None, max_length=40)
    image: str | None = Field(default=None, max_length=500_000)


class PlayerAvatarBody(BaseModel):
    preset: str | None = Field(default=None, max_length=40)


class SpectatorLinkOut(BaseModel):
    """Zuschauer-Link eines Turniers (Phase 5, AP-7)."""

    token: str
    url: str
    expires_at: datetime
    can_revoke: bool


# ---------------------------------------------------------------------------
# Terminumfrage und Spieleabend (Phase 6, AP-2)
# ---------------------------------------------------------------------------

PollAnswer = Literal["yes", "maybe", "no"]


class PollOptionIn(BaseModel):
    starts_at: AwareDatetime
    ends_at: AwareDatetime | None = None
    location: str | None = Field(default=None, max_length=200)


class PollCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    note: str | None = Field(default=None, max_length=2000)
    deadline: AwareDatetime | None = None
    ask_set: bool = False
    options: list[PollOptionIn] = Field(min_length=1, max_length=10)
    sets: list[Annotated[str, Field(max_length=100)]] = Field(default=[], max_length=10)


class PollPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    note: str | None = Field(default=None, max_length=2000)
    deadline: AwareDatetime | None = None


class PollVoteBody(BaseModel):
    answers: dict[uuid.UUID, PollAnswer] = Field(default={}, max_length=10)
    set_id: uuid.UUID | None = None


class PollSetIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)


# Turnierart eines Spieleabends (Phase 7, AP-5, ADR-0025); leer heißt Draft. Cube ist eine
# Variante des Drafts und wird erst beim Turnier gewählt.
NightFormat = Literal["draft", "sealed"]


class PollFix(BaseModel):
    option_id: uuid.UUID
    set_code: str | None = Field(default=None, max_length=100)
    format: NightFormat | None = None


class PollOptionOut(BaseModel):
    id: uuid.UUID
    starts_at: datetime
    ends_at: datetime | None
    location: str | None
    proposed_by: str | None
    yes: int
    maybe: int
    no: int
    score: float
    my_answer: PollAnswer | None


class PollVoterOut(BaseModel):
    id: uuid.UUID
    name: str
    is_guest: bool
    is_me: bool
    answers: dict[uuid.UUID, PollAnswer]
    set_id: uuid.UUID | None


class PollSetOut(BaseModel):
    id: uuid.UUID
    name: str
    votes: int
    mine: bool


class PollOut(BaseModel):
    id: uuid.UUID
    group_id: uuid.UUID
    title: str
    note: str | None
    deadline: datetime | None
    ask_set: bool
    status: Literal["open", "closed", "fixed", "cancelled"]
    created_by: str | None
    created_at: datetime
    can_vote: bool
    can_manage: bool
    options: list[PollOptionOut]
    voters: list[PollVoterOut]
    sets: list[PollSetOut]
    missing: list[str]
    suggestion: uuid.UUID | None
    too_few: bool
    best_set: uuid.UUID | None
    chosen_option: uuid.UUID | None
    game_night_id: uuid.UUID | None


class GameNightPatch(BaseModel):
    starts_at: AwareDatetime | None = None
    ends_at: AwareDatetime | None = None
    location: str | None = Field(default=None, max_length=200)
    set_code: str | None = Field(default=None, max_length=100)
    format: NightFormat | None = None  # null setzt zurück auf Draft


class AttendanceBody(BaseModel):
    answer: PollAnswer


class NightTournament(BaseModel):
    id: uuid.UUID
    set_code: str
    status: str
    format: Literal["draft", "sealed", "commander"] = "draft"
    variant: Literal["cube"] | None = None


class GameNightOut(BaseModel):
    id: uuid.UUID
    group_id: uuid.UUID
    poll_id: uuid.UUID | None
    starts_at: datetime
    ends_at: datetime | None
    location: str | None
    set_code: str | None
    format: NightFormat | None = None  # Turnierart, leer heißt Draft (Phase 7, AP-5)
    status: Literal["planned", "cancelled", "past"]
    created_by: str | None
    can_manage: bool
    can_answer: bool
    yes: list[str]
    maybe: list[str]
    no: list[str]
    my_answer: PollAnswer | None
    guests: list[str]  # Gäste unter den Zu- und Absagen
    can_prepare: bool  # „Turnier vorbereiten“ (AP-6)
    tournaments: list[NightTournament]


class PollShareLink(BaseModel):
    code: str
    url: str


class PublicPollOut(BaseModel):
    """Umfrage über den Link für alle (AP-4): Mitglieder bekommen nur die ID ihrer Umfrage."""

    poll: PollOut | None
    member_poll_id: uuid.UUID | None
    group_name: str


class GuestVoteBody(BaseModel):
    name: str | None = Field(default=None, max_length=100)
    answers: dict[uuid.UUID, PollAnswer] = Field(default={}, max_length=10)
    set_id: uuid.UUID | None = None
    # Gast hat bestätigt, dass er nicht das ähnlich heißende Mitglied ist
    not_member: bool = False


class GuestVoteOut(BaseModel):
    token: str | None
    poll: PollOut


# ---------------------------------------------------------------------------
# Ausgaben (Phase 6, AP-8)
# ---------------------------------------------------------------------------

ExpenseKind = Literal["booster", "food", "drinks", "other"]
ExpenseSplit = Literal["equal", "exact", "shares", "percent"]
# „p:<Spieler-ID>“ oder „g:<Gastname>“
PersonKey = Annotated[str, Field(min_length=3, max_length=100)]


class ExpenseShareIn(BaseModel):
    person: PersonKey
    # equal: ohne Wert; exact: Cent; shares: Anteile; percent: Hundertstel Prozent
    value: int | None = Field(default=None, ge=0, le=1_000_000)


class ExpenseIn(BaseModel):
    payer: PersonKey
    kind: ExpenseKind
    amount_cents: int = Field(gt=0, le=1_000_000)
    note: str | None = Field(default=None, max_length=200)
    split: ExpenseSplit = "equal"
    shares: list[ExpenseShareIn] = Field(min_length=1, max_length=30)


class ExpensePersonOut(BaseModel):
    key: str
    name: str
    is_guest: bool
    attending: bool  # vorausgewählt: Teilnehmer des Turniers, sonst Zusagen
    balance_cents: int  # positiv bekommt Geld, negativ schuldet


class ExpenseShareOut(BaseModel):
    person: str
    value: int | None
    amount_cents: int


class ExpenseOut(BaseModel):
    id: uuid.UUID
    payer: str
    kind: ExpenseKind
    amount_cents: int
    note: str | None
    split: ExpenseSplit
    shares: list[ExpenseShareOut]
    created_by: str | None
    created_at: datetime
    can_edit: bool


class TransferOut(BaseModel):
    from_person: str
    to_person: str
    amount_cents: int
    can_settle: bool
    paypal_url: str | None


class SettlementIn(BaseModel):
    from_person: PersonKey
    to_person: PersonKey
    amount_cents: int = Field(gt=0)


class SettlementOut(BaseModel):
    id: uuid.UUID
    from_person: str
    to_person: str
    amount_cents: int
    created_at: datetime
    can_undo: bool


class ExpensesOut(BaseModel):
    game_night_id: uuid.UUID
    me: str | None
    can_add: bool
    total_cents: int
    people: list[ExpensePersonOut]
    expenses: list[ExpenseOut]
    transfers: list[TransferOut]
    settlements: list[SettlementOut]
