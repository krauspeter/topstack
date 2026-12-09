-- TopStack – Datenbankschema (PostgreSQL 16)
-- Stand Phase 3 (AP-1). Lesbare Referenz; maßgeblich ist die Alembic-Kette in server/migrations.
-- Die CI vergleicht diese Datei mit einer migrierten Datenbank (ADR-0014).
-- Konventionen: snake_case, UUID-Primärschlüssel, Zeitstempel in UTC (timestamptz).

-- ---------------------------------------------------------------------------
-- Aufzählungen
-- ---------------------------------------------------------------------------
CREATE TYPE group_role        AS ENUM ('admin', 'member', 'viewer');
CREATE TYPE player_kind       AS ENUM ('member', 'guest', 'former', 'reserved');  -- reserved: vorgemerkt, ohne Konto (ADR-0015)
CREATE TYPE tournament_format AS ENUM ('draft', 'commander', 'sealed');  -- sealed seit v1.4 (ADR-0025)
CREATE TYPE tournament_status AS ENUM ('setup', 'building', 'seated', 'drafting', 'running', 'paused', 'finished', 'cancelled');
CREATE TYPE entry_status      AS ENUM ('invited', 'accepted', 'declined', 'removed');
CREATE TYPE round_status      AS ENUM ('planned', 'running', 'finished');
CREATE TYPE match_status      AS ENUM ('scheduled', 'running', 'finished');
CREATE TYPE tracker_mode      AS ENUM ('shared', 'dual', 'none');
CREATE TYPE game_end_reason   AS ENUM ('life_zero', 'concede', 'time', 'manual');
CREATE TYPE event_type        AS ENUM ('game_start', 'die_roll', 'life', 'undo', 'game_end');
CREATE TYPE event_source      AS ENUM ('app', 'hardware', 'table');

-- ---------------------------------------------------------------------------
-- Konten und Anmeldung
-- ---------------------------------------------------------------------------
CREATE TABLE app_user (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email            text UNIQUE,
    display_name     text NOT NULL,
    favorite_colors  text NOT NULL DEFAULT '' CHECK (favorite_colors ~ '^[WUBRG]*$'),
    locale           text NOT NULL DEFAULT 'de',
    created_at       timestamptz NOT NULL DEFAULT now(),
    deleted_at       timestamptz,           -- Löschen = anonymisieren, Ergebnisse bleiben
    avatar             text,                -- Profilbild: Wesen (Schlüssel) oder 'image' (AP-15)
    avatar_image       bytea,               -- eigenes Bild, 256 px, nur auf dem Heimserver
    avatar_image_type  text,
    avatar_updated_at  timestamptz,
    calendar_token_hash bytea UNIQUE,       -- geheimer Abo-Kalender, nur gehasht (AP-5, Phase 6)
    calendar_created_at timestamptz,
    paypal_name         text,               -- PayPal.me-Name, freiwillig (AP-8, Phase 6)
    CONSTRAINT app_user_avatar_image_check CHECK ((avatar_image IS NULL) = (avatar_image_type IS NULL))
);

CREATE TABLE passkey_credential (
    id             bytea PRIMARY KEY,       -- WebAuthn credential ID
    app_user_id    uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    public_key     bytea NOT NULL,
    sign_count     bigint NOT NULL DEFAULT 0,
    transports     text[],
    created_at     timestamptz NOT NULL DEFAULT now(),
    last_used_at   timestamptz
);

CREATE TABLE magic_link (
    token_hash     bytea PRIMARY KEY,       -- nur Hash speichern
    email          text NOT NULL,
    expires_at     timestamptz NOT NULL,
    used_at        timestamptz
);

CREATE TABLE session (
    token_hash     bytea PRIMARY KEY,
    app_user_id    uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    created_at     timestamptz NOT NULL DEFAULT now(),
    expires_at     timestamptz NOT NULL,
    user_agent     text
);

-- Challenges für Passkeys (WebAuthn), 5 Minuten gültig, einmal nutzbar (AP-3, Migration 0002)
CREATE TABLE webauthn_challenge (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    purpose      text NOT NULL CHECK (purpose IN ('register', 'login')),
    challenge    bytea NOT NULL,
    app_user_id  uuid REFERENCES app_user(id) ON DELETE CASCADE,   -- nur bei 'register'
    expires_at   timestamptz NOT NULL
);

-- ---------------------------------------------------------------------------
-- Gruppen, Regeln, Saisons
-- ---------------------------------------------------------------------------
CREATE TABLE play_group (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name         text NOT NULL,
    created_by   uuid REFERENCES app_user(id) ON DELETE SET NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    archived_at  timestamptz,               -- gesetzt = nur lesbar (Phase 5, ADR-0018)
    deleted_at   timestamptz,               -- gesetzt = gelöscht, 30 Tage wiederherstellbar
    pending_rules jsonb,                    -- geänderte Regeln, gelten ab der nächsten Saison
    image        bytea,                     -- Gruppenbild, in der App auf 512 px verkleinert
    image_type   text,
    CONSTRAINT play_group_image_check CHECK ((image IS NULL) = (image_type IS NULL))
);

CREATE TABLE group_rules (
    group_id              uuid PRIMARY KEY REFERENCES play_group(id) ON DELETE CASCADE,
    season_mode           text NOT NULL DEFAULT 'calendar_year'
                          CHECK (season_mode IN ('calendar_year', 'months', 'eternal')),
    season_months         int CHECK (season_months BETWEEN 1 AND 120),
    match_points_win      int NOT NULL DEFAULT 3,
    match_points_draw     int NOT NULL DEFAULT 1,
    match_points_loss     int NOT NULL DEFAULT 0,
    placement_bonus       int[] NOT NULL DEFAULT '{2,1}',   -- Bonus für Platz 1, 2, …
    starting_life         int NOT NULL DEFAULT 20,
    games_to_win          int NOT NULL DEFAULT 2,            -- Best-of-3
    match_time_limit_min  int,                               -- NULL = aus
    extra_turns           int NOT NULL DEFAULT 5,
    boosters_per_player   int NOT NULL DEFAULT 3,
    awards_off            text[] NOT NULL DEFAULT '{}'      -- abgeschaltete Awards (AP-9)
);

CREATE TABLE membership (
    group_id     uuid NOT NULL REFERENCES play_group(id) ON DELETE CASCADE,
    app_user_id  uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    role         group_role NOT NULL DEFAULT 'member',
    joined_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (group_id, app_user_id)
);

-- Spieleridentität innerhalb einer Gruppe: Mitglied (mit Konto), Gast oder Ehemaliger (Altdaten)
CREATE TABLE player (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id      uuid NOT NULL REFERENCES play_group(id) ON DELETE CASCADE,
    app_user_id   uuid REFERENCES app_user(id) ON DELETE SET NULL,
    kind          player_kind NOT NULL,
    display_name  text NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    avatar        text,                     -- Wesen für Spieler ohne Konto, vom Admin gewählt (AP-15)
    CHECK ((kind = 'member') = (app_user_id IS NOT NULL)),
    UNIQUE (group_id, app_user_id)
);

CREATE TABLE season (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id     uuid NOT NULL REFERENCES play_group(id) ON DELETE CASCADE,
    name         text NOT NULL,
    starts_on    date NOT NULL,
    ends_on      date,                     -- NULL = ewige Saison
    archived_at  timestamptz,
    CHECK (ends_on IS NULL OR ends_on >= starts_on)
);

CREATE TABLE invitation (
    token_hash     bytea PRIMARY KEY,
    group_id       uuid NOT NULL REFERENCES play_group(id) ON DELETE CASCADE,
    tournament_id  uuid,                    -- gesetzt = Einladung in ein Turnier (Gäste)
    created_by     uuid REFERENCES app_user(id) ON DELETE SET NULL,
    expires_at     timestamptz NOT NULL,
    max_uses       int,
    uses           int NOT NULL DEFAULT 0,
    player_id      uuid REFERENCES player(id) ON DELETE CASCADE  -- gesetzt = übernimmt diesen vorgemerkten Spieler (ADR-0015)
);

-- ---------------------------------------------------------------------------
-- Altdaten als Importläufe (Phase 5, AP-4, ADR-0019)
-- ---------------------------------------------------------------------------
CREATE TABLE import_run (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id         uuid NOT NULL REFERENCES play_group(id) ON DELETE CASCADE,
    created_by       uuid REFERENCES app_user(id) ON DELETE SET NULL,
    created_at       timestamptz NOT NULL DEFAULT now(),
    source           text NOT NULL DEFAULT '',          -- z. B. Dateiname oder „von Hand“
    tournaments      int NOT NULL DEFAULT 0,
    created_players  uuid[] NOT NULL DEFAULT '{}',     -- angelegte Ehemalige, fürs Zurücknehmen
    undone_at        timestamptz
);

-- ---------------------------------------------------------------------------
-- Turniere
-- ---------------------------------------------------------------------------
CREATE TABLE tournament (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id      uuid NOT NULL REFERENCES play_group(id) ON DELETE CASCADE,
    season_id     uuid REFERENCES season(id) ON DELETE SET NULL,
    format        tournament_format NOT NULL DEFAULT 'draft',
    set_code      text NOT NULL,            -- offizielles Set-Kürzel, z. B. 'DSK'
    status        tournament_status NOT NULL DEFAULT 'setup',
    started_by    uuid REFERENCES player(id) ON DELETE SET NULL,
    settings      jsonb NOT NULL DEFAULT '{}',  -- Abweichungen von group_rules, Timer
    imported      boolean NOT NULL DEFAULT false,
    held_on       date NOT NULL DEFAULT current_date,
    location      text,
    created_at    timestamptz NOT NULL DEFAULT now(),
    finished_at   timestamptz,
    cancel_requested_by  uuid REFERENCES player(id) ON DELETE SET NULL,  -- Abbruch per Abstimmung (ADR-0013)
    cancel_requested_at  timestamptz,
    import_run_id  uuid REFERENCES import_run(id) ON DELETE SET NULL,  -- Altdaten (ADR-0019)
    CHECK ((cancel_requested_by IS NULL) = (cancel_requested_at IS NULL))
);
-- nur ein offenes Turnier pro Gruppe (UC-03); abgebrochene zählen nicht
CREATE UNIQUE INDEX one_open_tournament_per_group
    ON tournament (group_id) WHERE status NOT IN ('finished', 'cancelled') AND NOT imported;

ALTER TABLE invitation
    ADD FOREIGN KEY (tournament_id) REFERENCES tournament(id) ON DELETE CASCADE;

CREATE TABLE tournament_entry (
    tournament_id   uuid NOT NULL REFERENCES tournament(id) ON DELETE CASCADE,
    player_id       uuid NOT NULL REFERENCES player(id) ON DELETE RESTRICT,
    status          entry_status NOT NULL DEFAULT 'invited',
    seat_no         int,                   -- Draftplatz ab 1, gesetzt bei der Auslosung
    colors          text CHECK (colors ~ '^[WUBRG]*$'),
    final_place     int,
    ranking_points  int,
    PRIMARY KEY (tournament_id, player_id),
    UNIQUE (tournament_id, seat_no)
);

-- Bestätigungen für einen Abbruch per Abstimmung (ADR-0013)
CREATE TABLE tournament_cancel_vote (
    tournament_id  uuid NOT NULL,
    player_id      uuid NOT NULL,
    created_at     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tournament_id, player_id),
    FOREIGN KEY (tournament_id, player_id)
        REFERENCES tournament_entry (tournament_id, player_id) ON DELETE CASCADE
);

CREATE TABLE round (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tournament_id  uuid NOT NULL REFERENCES tournament(id) ON DELETE CASCADE,
    number         int NOT NULL,
    status         round_status NOT NULL DEFAULT 'planned',
    bye_player_id  uuid REFERENCES player(id),  -- Pause bei ungerader Spielerzahl
    started_at     timestamptz,
    UNIQUE (tournament_id, number)
);

CREATE TABLE match (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tournament_id   uuid NOT NULL REFERENCES tournament(id) ON DELETE CASCADE,
    round_id        uuid NOT NULL REFERENCES round(id) ON DELETE CASCADE,
    player_a_id     uuid NOT NULL REFERENCES player(id),
    player_b_id     uuid NOT NULL REFERENCES player(id),
    status          match_status NOT NULL DEFAULT 'scheduled',
    tracker_mode    tracker_mode NOT NULL DEFAULT 'shared',
    games_a         int NOT NULL DEFAULT 0,
    games_b         int NOT NULL DEFAULT 0,
    games_drawn     int NOT NULL DEFAULT 0,
    time_limit_min  int,
    started_at      timestamptz,
    finished_at     timestamptz,
    result_by       uuid REFERENCES player(id),
    version         int NOT NULL DEFAULT 0,   -- optimistische Sperre (ADR-0013)
    CHECK (player_a_id <> player_b_id)
);
CREATE INDEX match_tournament_idx ON match (tournament_id);

-- Protokoll für Ergebniskorrekturen (UC-14)
CREATE TABLE match_correction (
    id           bigserial PRIMARY KEY,
    match_id     uuid NOT NULL REFERENCES match(id) ON DELETE CASCADE,
    changed_by   uuid REFERENCES player(id),
    old_result   jsonb NOT NULL,
    new_result   jsonb NOT NULL,
    changed_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE game (
    id                 uuid PRIMARY KEY,   -- auf dem Gerät erzeugt (offline)
    match_id           uuid NOT NULL REFERENCES match(id) ON DELETE CASCADE,
    number             int NOT NULL,
    starting_player_id uuid REFERENCES player(id),
    winner_player_id   uuid REFERENCES player(id),   -- NULL + end_reason='time' = Unentschieden
    end_reason         game_end_reason,
    starting_life      int NOT NULL DEFAULT 20,
    started_at         timestamptz,
    ended_at           timestamptz,
    UNIQUE (match_id, number)
);

-- Ereignisprotokoll (ADR-0005). Unveränderlich, idempotent über die Geräte-UUID.
CREATE TABLE game_event (
    id           uuid PRIMARY KEY,          -- UUIDv7 vom Gerät
    game_id      uuid NOT NULL REFERENCES game(id) ON DELETE CASCADE,
    player_id    uuid REFERENCES player(id),
    type         event_type NOT NULL,
    delta        int,                       -- bei type='life'
    value        int,                       -- bei type='die_roll' (W20)
    undo_of      uuid REFERENCES game_event(id),
    source       event_source NOT NULL DEFAULT 'app',
    device_id    text NOT NULL,
    seq          int NOT NULL,              -- fortlaufend pro Gerät und Spiel
    client_ts    timestamptz NOT NULL,
    server_ts    timestamptz NOT NULL DEFAULT now(),
    UNIQUE (game_id, device_id, seq),
    CHECK (type <> 'life' OR delta IS NOT NULL),
    CHECK (type <> 'undo' OR undo_of IS NOT NULL)
);
CREATE INDEX game_event_game_idx ON game_event (game_id, client_ts);

-- ---------------------------------------------------------------------------
-- v1.1: Awards (Elo wird berechnet, ADR-0019)
-- ---------------------------------------------------------------------------
CREATE TABLE award (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id       uuid NOT NULL REFERENCES play_group(id) ON DELETE CASCADE,
    tournament_id  uuid REFERENCES tournament(id) ON DELETE CASCADE,  -- NULL = Langzeit-Erfolg
    player_id      uuid NOT NULL REFERENCES player(id) ON DELETE CASCADE,
    kind           text NOT NULL,           -- z. B. 'longest_game', 'comeback', 'best_of_last_3'
    details        jsonb NOT NULL DEFAULT '{}',
    awarded_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX award_tournament_id_idx ON award (tournament_id);

-- Abstimmung „Spieler des Abends“ (Phase 5, AP-9): eine Stimme je Teilnehmer mit Konto,
-- nicht für sich selbst, bis 6 Uhr am Morgen nach dem Turnier; änderbar, solange sie läuft.
CREATE TABLE award_vote (
    tournament_id  uuid NOT NULL REFERENCES tournament(id) ON DELETE CASCADE,
    voter_id       uuid NOT NULL REFERENCES player(id) ON DELETE CASCADE,
    candidate_id   uuid NOT NULL REFERENCES player(id) ON DELETE CASCADE,
    voted_at       timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tournament_id, voter_id),
    CHECK (voter_id <> candidate_id)
);

-- ---------------------------------------------------------------------------
-- Benachrichtigungen
-- ---------------------------------------------------------------------------
CREATE TABLE push_subscription (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    app_user_id  uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    endpoint     text NOT NULL UNIQUE,
    p256dh       text NOT NULL,
    auth         text NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notification_pref (
    app_user_id  uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    event        text NOT NULL,             -- your_turn, new_round, tournament_end, invitation, …
    enabled      boolean NOT NULL DEFAULT true,
    PRIMARY KEY (app_user_id, event)
);

-- ---------------------------------------------------------------------------
-- Terminumfrage und Spieleabend (Phase 6, AP-2, ADR-0023; Tabellen seit v1.0,
-- erweitert in Migration 0013). Abstimmen mit Konto oder als Gast mit Namen.
-- ---------------------------------------------------------------------------
CREATE TABLE poll (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id     uuid NOT NULL REFERENCES play_group(id) ON DELETE CASCADE,
    created_by   uuid REFERENCES app_user(id) ON DELETE SET NULL,
    title        text NOT NULL,
    chosen_option uuid,
    remind_before interval,
    created_at   timestamptz NOT NULL DEFAULT now(),
    closed_at    timestamptz,
    deadline     timestamptz,                -- Frist zum Abstimmen (optional)
    note         text,
    ask_set      boolean NOT NULL DEFAULT false,  -- Set als zweite Frage
    cancelled_at timestamptz,
    last_reminder_at timestamptz,            -- Abstimm-Erinnerung (AP-5)
    share_code   text UNIQUE                 -- kurzer Link /u/<code> für alle (AP-4)
);

CREATE TABLE poll_option (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    poll_id    uuid NOT NULL REFERENCES poll(id) ON DELETE CASCADE,
    starts_at  timestamptz NOT NULL,
    ends_at    timestamptz,
    location   text,
    proposed_by uuid REFERENCES app_user(id) ON DELETE SET NULL
);

ALTER TABLE poll
    ADD FOREIGN KEY (chosen_option) REFERENCES poll_option(id) ON DELETE SET NULL;

-- Wer abstimmt: Konto oder Gast mit Namen (AP-4)
CREATE TABLE poll_voter (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    poll_id      uuid NOT NULL REFERENCES poll(id) ON DELETE CASCADE,
    app_user_id  uuid REFERENCES app_user(id) ON DELETE CASCADE,
    guest_name   text,
    created_at   timestamptz NOT NULL DEFAULT now(),
    guest_token_hash bytea,                  -- Gast auf demselben Gerät wiedererkennen (AP-4)
    CHECK ((app_user_id IS NULL) <> (guest_name IS NULL)),
    UNIQUE (poll_id, app_user_id)
);
CREATE UNIQUE INDEX poll_voter_guest_idx ON poll_voter (poll_id, lower(guest_name)) WHERE guest_name IS NOT NULL;

CREATE TABLE poll_vote (
    option_id  uuid NOT NULL REFERENCES poll_option(id) ON DELETE CASCADE,
    voter_id   uuid NOT NULL REFERENCES poll_voter(id) ON DELETE CASCADE,
    answer     text NOT NULL CHECK (answer IN ('yes', 'maybe', 'no')),
    PRIMARY KEY (option_id, voter_id)
);

-- Set als zweite Frage: Vorschläge als freier Text, eine Stimme je Abstimmendem
CREATE TABLE poll_set (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    poll_id     uuid NOT NULL REFERENCES poll(id) ON DELETE CASCADE,
    name        text NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX poll_set_name_idx ON poll_set (poll_id, lower(name));

CREATE TABLE poll_set_vote (
    poll_id   uuid NOT NULL REFERENCES poll(id) ON DELETE CASCADE,
    voter_id  uuid NOT NULL REFERENCES poll_voter(id) ON DELETE CASCADE,
    set_id    uuid NOT NULL REFERENCES poll_set(id) ON DELETE CASCADE,
    PRIMARY KEY (poll_id, voter_id)
);

-- Spieleabend: entsteht beim Festlegen einer Umfrage oder mit einem Turnier (ADR-0023)
CREATE TABLE game_night (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id    uuid NOT NULL REFERENCES play_group(id) ON DELETE CASCADE,
    poll_id     uuid REFERENCES poll(id) ON DELETE SET NULL,
    starts_at   timestamptz NOT NULL,
    ends_at     timestamptz,
    location    text,
    set_code    text,
    status      text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'cancelled')),
    created_by  uuid REFERENCES app_user(id) ON DELETE SET NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    reminded_at timestamptz,                 -- Erinnerung am Vortag (AP-5)
    sequence    integer NOT NULL DEFAULT 0,  -- Änderungen für Kalender (RFC 5545, AP-5)
    expenses_reminded_at timestamptz,        -- Erinnerung an offene Beträge (AP-8)
    format      tournament_format            -- geplante Turnierart, leer = Draft (Phase 7, ADR-0025)
);
CREATE INDEX game_night_group_id_starts_at_idx ON game_night (group_id, starts_at);

-- Turnier am Spieleabend (AP-6); ältere und importierte Turniere haben keinen
ALTER TABLE tournament
    ADD COLUMN game_night_id uuid REFERENCES game_night(id) ON DELETE SET NULL;
CREATE INDEX tournament_game_night_id_idx ON tournament (game_night_id);

-- Variante des Drafts (Phase 7, ADR-0025): leer oder 'cube'; bei Cube steht der Cube-Name in set_code
ALTER TABLE tournament
    ADD COLUMN variant text CONSTRAINT tournament_variant_check CHECK (variant = 'cube');

-- Ausgaben (AP-8): Person am Abend ist ein Spieler der Gruppe oder ein Gast mit Namen
CREATE TABLE expense_person (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    game_night_id uuid NOT NULL REFERENCES game_night(id) ON DELETE CASCADE,
    player_id     uuid REFERENCES player(id) ON DELETE SET NULL,
    guest_name    text,
    UNIQUE (game_night_id, player_id)
);
CREATE UNIQUE INDEX expense_person_guest_idx
    ON expense_person (game_night_id, lower(guest_name)) WHERE guest_name IS NOT NULL;

CREATE TABLE expense (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    game_night_id uuid NOT NULL REFERENCES game_night(id) ON DELETE CASCADE,
    payer_id      uuid NOT NULL REFERENCES expense_person(id) ON DELETE CASCADE,
    kind          text NOT NULL CHECK (kind IN ('booster', 'food', 'drinks', 'other')),
    amount_cents  integer NOT NULL CHECK (amount_cents > 0),
    note          text,
    split         text NOT NULL CHECK (split IN ('equal', 'exact', 'shares', 'percent')),
    position      integer NOT NULL DEFAULT 0,   -- Reihenfolge, auch für den Rest reihum (T7)
    created_by    uuid REFERENCES app_user(id) ON DELETE SET NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX expense_game_night_id_idx ON expense (game_night_id);

CREATE TABLE expense_share (
    expense_id   uuid NOT NULL REFERENCES expense(id) ON DELETE CASCADE,
    person_id    uuid NOT NULL REFERENCES expense_person(id) ON DELETE CASCADE,
    value        integer,                       -- Eingabe: Cent, Anteile oder Hundertstel Prozent
    amount_cents integer NOT NULL CHECK (amount_cents >= 0),
    PRIMARY KEY (expense_id, person_id)
);

CREATE TABLE settlement (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    game_night_id uuid NOT NULL REFERENCES game_night(id) ON DELETE CASCADE,
    from_id       uuid NOT NULL REFERENCES expense_person(id) ON DELETE CASCADE,
    to_id         uuid NOT NULL REFERENCES expense_person(id) ON DELETE CASCADE,
    amount_cents  integer NOT NULL CHECK (amount_cents > 0),
    marked_by     uuid REFERENCES app_user(id) ON DELETE SET NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    CHECK (from_id <> to_id)
);
CREATE INDEX settlement_game_night_id_idx ON settlement (game_night_id);

-- ---------------------------------------------------------------------------
-- Phase 4: Feedback aus der App (AP-5). Wird als GitHub-Issue weitergegeben;
-- bleibt hier, bis GitHub die Übergabe bestätigt (sent_at, issue_number).
-- ---------------------------------------------------------------------------
CREATE TABLE feedback (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    app_user_id      uuid REFERENCES app_user(id) ON DELETE SET NULL,
    category         text NOT NULL CHECK (category IN ('bug', 'wish', 'other')),
    message          text NOT NULL,
    context          text,                  -- „Was hast du gerade gemacht?“
    app_version      text NOT NULL DEFAULT '',
    build            text NOT NULL DEFAULT '',  -- Update-Nummer der App
    user_agent       text NOT NULL DEFAULT '',
    screenshot       bytea,                 -- bleibt auf dem Heimserver, nie im Issue
    screenshot_type  text,
    created_at       timestamptz NOT NULL DEFAULT now(),
    sent_at          timestamptz,
    issue_number     integer,
    attempts         integer NOT NULL DEFAULT 0,
    last_error       text
);
CREATE INDEX feedback_app_user_id_created_at_idx ON feedback (app_user_id, created_at);

-- ---------------------------------------------------------------------------
-- Phase 5: Zuschauer-Link (AP-7). Öffentliche, nur lesende Live-Ansicht eines
-- Turniers ohne Anmeldung, gültig bis 6 Uhr am nächsten Morgen. Der Token steht
-- im Klartext, damit alle Mitglieder denselben QR-Code zeigen können; er gibt
-- nur Lesen frei und läuft von selbst ab.
-- ---------------------------------------------------------------------------
CREATE TABLE spectator_link (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tournament_id  uuid NOT NULL REFERENCES tournament(id) ON DELETE CASCADE,
    token          text NOT NULL UNIQUE,
    created_by     uuid REFERENCES app_user(id) ON DELETE SET NULL,
    created_at     timestamptz NOT NULL DEFAULT now(),
    expires_at     timestamptz NOT NULL,
    revoked_at     timestamptz
);
CREATE INDEX spectator_link_tournament_id_idx ON spectator_link (tournament_id);

-- ---------------------------------------------------------------------------
-- Phase 5: Ruhe im Match (AP-13, N-06). Push-Nachrichten an Spieler, deren
-- Match läuft (ab Rundenstart bis zum Ergebnis), warten hier und kommen nach
-- dem Match als eine Sammelnachricht. Ausnahmen: Rundenstart, Abbruch.
-- ---------------------------------------------------------------------------
CREATE TABLE held_push (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    app_user_id  uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    event        text NOT NULL,
    title        text NOT NULL,
    body         text NOT NULL,
    url          text NOT NULL DEFAULT '/',
    created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX held_push_app_user_id_idx ON held_push (app_user_id);
