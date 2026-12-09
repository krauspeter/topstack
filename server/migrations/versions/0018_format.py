"""Turnierart Sealed, Status Deckbau, Cube als Variante, Turnierart am Spieleabend.

Phase 7, AP-1 (ADR-0025). Alle bestehenden Turniere bleiben Draft (Standard der Spalte),
``variant`` ist bei ihnen leer, ``game_night.format`` leer heißt Draft.

Revision: 0018
Vorgänger: 0017
Erstellt: 2026-12-09
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0018"
down_revision: str | None = "0017"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Gleich wie in docs/schema.sql (die CI vergleicht beide). Neue Enum-Werte außerhalb
    # der Transaktion, damit spätere Migrationen und Tests sie sofort benutzen können.
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE tournament_format ADD VALUE IF NOT EXISTS 'sealed'")
        op.execute("ALTER TYPE tournament_status ADD VALUE IF NOT EXISTS 'building' AFTER 'setup'")
    op.execute(
        "ALTER TABLE tournament ADD COLUMN variant text "
        "CONSTRAINT tournament_variant_check CHECK (variant = 'cube')"
    )
    op.execute("ALTER TABLE game_night ADD COLUMN format tournament_format")


def downgrade() -> None:
    op.execute("ALTER TABLE game_night DROP COLUMN format")
    op.execute("ALTER TABLE tournament DROP COLUMN variant")
    # PostgreSQL kann keinen Enum-Wert entfernen: Typen neu anlegen (wie in 0003)
    op.execute("DELETE FROM tournament WHERE format = 'sealed'")
    op.execute("UPDATE tournament SET status = 'cancelled' WHERE status = 'building'")
    op.execute("DROP INDEX one_open_tournament_per_group")
    op.execute("ALTER TABLE tournament ALTER COLUMN format DROP DEFAULT")
    op.execute("ALTER TABLE tournament ALTER COLUMN status DROP DEFAULT")
    op.execute("ALTER TYPE tournament_format RENAME TO tournament_format_old")
    op.execute("CREATE TYPE tournament_format AS ENUM ('draft', 'commander')")
    op.execute(
        "ALTER TABLE tournament ALTER COLUMN format TYPE tournament_format "
        "USING format::text::tournament_format"
    )
    op.execute("DROP TYPE tournament_format_old")
    op.execute("ALTER TYPE tournament_status RENAME TO tournament_status_old")
    op.execute(
        "CREATE TYPE tournament_status AS ENUM "
        "('setup', 'seated', 'drafting', 'running', 'paused', 'finished', 'cancelled')"
    )
    op.execute(
        "ALTER TABLE tournament ALTER COLUMN status TYPE tournament_status "
        "USING status::text::tournament_status"
    )
    op.execute("DROP TYPE tournament_status_old")
    op.execute("ALTER TABLE tournament ALTER COLUMN format SET DEFAULT 'draft'")
    op.execute("ALTER TABLE tournament ALTER COLUMN status SET DEFAULT 'setup'")
    op.execute(
        "CREATE UNIQUE INDEX one_open_tournament_per_group ON tournament (group_id) "
        "WHERE status NOT IN ('finished', 'cancelled') AND NOT imported"
    )
