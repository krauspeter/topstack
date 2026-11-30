"""Ausgaben eines Spieleabends (Phase 6, AP-8, ADR-0023).

``expense_person`` steht für eine Person am Abend: Spieler der Gruppe oder Gast mit Namen.
Gäste eines Turniers verschwinden mit dem Turnier, ihre Ausgaben sollen bleiben.

Revision: 0017
Vorgänger: 0016
Erstellt: 2026-11-30
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0017"
down_revision: str | None = "0016"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Gleich wie in docs/schema.sql (die CI vergleicht beide)
    op.execute("ALTER TABLE app_user ADD COLUMN paypal_name text")
    op.execute("ALTER TABLE game_night ADD COLUMN expenses_reminded_at timestamptz")
    op.execute(
        """
        CREATE TABLE expense_person (
            id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            game_night_id uuid NOT NULL REFERENCES game_night(id) ON DELETE CASCADE,
            player_id     uuid REFERENCES player(id) ON DELETE SET NULL,
            guest_name    text,
            UNIQUE (game_night_id, player_id)
        )
        """
    )
    op.execute(
        "CREATE UNIQUE INDEX expense_person_guest_idx "
        "ON expense_person (game_night_id, lower(guest_name)) WHERE guest_name IS NOT NULL"
    )
    op.execute(
        """
        CREATE TABLE expense (
            id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            game_night_id uuid NOT NULL REFERENCES game_night(id) ON DELETE CASCADE,
            payer_id      uuid NOT NULL REFERENCES expense_person(id) ON DELETE CASCADE,
            kind          text NOT NULL CHECK (kind IN ('booster', 'food', 'drinks', 'other')),
            amount_cents  integer NOT NULL CHECK (amount_cents > 0),
            note          text,
            split         text NOT NULL CHECK (split IN ('equal', 'exact', 'shares', 'percent')),
            position      integer NOT NULL DEFAULT 0,
            created_by    uuid REFERENCES app_user(id) ON DELETE SET NULL,
            created_at    timestamptz NOT NULL DEFAULT now(),
            updated_at    timestamptz NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX expense_game_night_id_idx ON expense (game_night_id)")
    op.execute(
        """
        CREATE TABLE expense_share (
            expense_id   uuid NOT NULL REFERENCES expense(id) ON DELETE CASCADE,
            person_id    uuid NOT NULL REFERENCES expense_person(id) ON DELETE CASCADE,
            value        integer,
            amount_cents integer NOT NULL CHECK (amount_cents >= 0),
            PRIMARY KEY (expense_id, person_id)
        )
        """
    )
    op.execute(
        """
        CREATE TABLE settlement (
            id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            game_night_id uuid NOT NULL REFERENCES game_night(id) ON DELETE CASCADE,
            from_id       uuid NOT NULL REFERENCES expense_person(id) ON DELETE CASCADE,
            to_id         uuid NOT NULL REFERENCES expense_person(id) ON DELETE CASCADE,
            amount_cents  integer NOT NULL CHECK (amount_cents > 0),
            marked_by     uuid REFERENCES app_user(id) ON DELETE SET NULL,
            created_at    timestamptz NOT NULL DEFAULT now(),
            CHECK (from_id <> to_id)
        )
        """
    )
    op.execute("CREATE INDEX settlement_game_night_id_idx ON settlement (game_night_id)")


def downgrade() -> None:
    op.execute("DROP TABLE settlement")
    op.execute("DROP TABLE expense_share")
    op.execute("DROP TABLE expense")
    op.execute("DROP TABLE expense_person")
    op.execute("ALTER TABLE game_night DROP COLUMN expenses_reminded_at")
    op.execute("ALTER TABLE app_user DROP COLUMN paypal_name")
