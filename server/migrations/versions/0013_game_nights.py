"""Terminumfrage und Spieleabend (Phase 6, AP-2, ADR-0023).

Die Umfrage-Tabellen stehen seit v1.0 im Schema, wurden aber nie benutzt; ``poll_vote`` wird
deshalb neu angelegt (Stimmen jetzt je Abstimmendem, auch Gäste).

Revision: 0013
Vorgänger: 0012
Erstellt: 2026-11-29
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0013"
down_revision: str | None = "0012"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Gleich wie in docs/schema.sql (die CI vergleicht beide)
    op.execute(
        """
        ALTER TABLE poll
            ADD COLUMN deadline timestamptz,
            ADD COLUMN note text,
            ADD COLUMN ask_set boolean NOT NULL DEFAULT false,
            ADD COLUMN cancelled_at timestamptz,
            ADD COLUMN last_reminder_at timestamptz
        """
    )
    op.execute(
        """
        ALTER TABLE poll_option
            ADD COLUMN ends_at timestamptz,
            ADD COLUMN location text,
            ADD COLUMN proposed_by uuid REFERENCES app_user(id) ON DELETE SET NULL
        """
    )
    op.execute(
        """
        CREATE TABLE poll_voter (
            id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            poll_id      uuid NOT NULL REFERENCES poll(id) ON DELETE CASCADE,
            app_user_id  uuid REFERENCES app_user(id) ON DELETE CASCADE,
            guest_name   text,
            created_at   timestamptz NOT NULL DEFAULT now(),
            CHECK ((app_user_id IS NULL) <> (guest_name IS NULL)),
            UNIQUE (poll_id, app_user_id)
        )
        """
    )
    op.execute(
        "CREATE UNIQUE INDEX poll_voter_guest_idx ON poll_voter (poll_id, lower(guest_name)) "
        "WHERE guest_name IS NOT NULL"
    )
    op.execute("DROP TABLE poll_vote")
    op.execute(
        """
        CREATE TABLE poll_vote (
            option_id  uuid NOT NULL REFERENCES poll_option(id) ON DELETE CASCADE,
            voter_id   uuid NOT NULL REFERENCES poll_voter(id) ON DELETE CASCADE,
            answer     text NOT NULL CHECK (answer IN ('yes', 'maybe', 'no')),
            PRIMARY KEY (option_id, voter_id)
        )
        """
    )
    op.execute(
        """
        CREATE TABLE poll_set (
            id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            poll_id     uuid NOT NULL REFERENCES poll(id) ON DELETE CASCADE,
            name        text NOT NULL,
            created_at  timestamptz NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE UNIQUE INDEX poll_set_name_idx ON poll_set (poll_id, lower(name))")
    op.execute(
        """
        CREATE TABLE poll_set_vote (
            poll_id   uuid NOT NULL REFERENCES poll(id) ON DELETE CASCADE,
            voter_id  uuid NOT NULL REFERENCES poll_voter(id) ON DELETE CASCADE,
            set_id    uuid NOT NULL REFERENCES poll_set(id) ON DELETE CASCADE,
            PRIMARY KEY (poll_id, voter_id)
        )
        """
    )
    op.execute(
        """
        CREATE TABLE game_night (
            id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            group_id    uuid NOT NULL REFERENCES play_group(id) ON DELETE CASCADE,
            poll_id     uuid REFERENCES poll(id) ON DELETE SET NULL,
            starts_at   timestamptz NOT NULL,
            ends_at     timestamptz,
            location    text,
            set_code    text,
            status      text NOT NULL DEFAULT 'planned'
                        CHECK (status IN ('planned', 'cancelled')),
            created_by  uuid REFERENCES app_user(id) ON DELETE SET NULL,
            created_at  timestamptz NOT NULL DEFAULT now(),
            reminded_at timestamptz
        )
        """
    )
    op.execute("CREATE INDEX game_night_group_id_starts_at_idx ON game_night (group_id, starts_at)")


def downgrade() -> None:
    op.execute("DROP TABLE game_night")
    op.execute("DROP TABLE poll_set_vote")
    op.execute("DROP TABLE poll_set")
    op.execute("DROP TABLE poll_vote")
    op.execute("DROP TABLE poll_voter")
    op.execute(
        """
        CREATE TABLE poll_vote (
            option_id    uuid NOT NULL REFERENCES poll_option(id) ON DELETE CASCADE,
            app_user_id  uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
            answer       text NOT NULL CHECK (answer IN ('yes', 'maybe', 'no')),
            PRIMARY KEY (option_id, app_user_id)
        )
        """
    )
    op.execute(
        "ALTER TABLE poll_option DROP COLUMN proposed_by, DROP COLUMN location, DROP COLUMN ends_at"
    )
    op.execute(
        "ALTER TABLE poll DROP COLUMN last_reminder_at, DROP COLUMN cancelled_at, "
        "DROP COLUMN ask_set, DROP COLUMN note, DROP COLUMN deadline"
    )
