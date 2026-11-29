"""Kalender und Erinnerungen (Phase 6, AP-5, ADR-0023).

``app_user.calendar_token_hash`` ist der Hash des geheimen Abo-Links (wie Sitzungen nur
gehasht); ``game_night.sequence`` zählt Änderungen, damit Kalender eine verschobene
.ics-Datei als Update erkennen (RFC 5545, SEQUENCE).

Revision: 0015
Vorgänger: 0014
Erstellt: 2026-11-29
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0015"
down_revision: str | None = "0014"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Gleich wie in docs/schema.sql (die CI vergleicht beide)
    op.execute(
        """
        ALTER TABLE app_user
            ADD COLUMN calendar_token_hash bytea UNIQUE,
            ADD COLUMN calendar_created_at timestamptz
        """
    )
    op.execute("ALTER TABLE game_night ADD COLUMN sequence integer NOT NULL DEFAULT 0")


def downgrade() -> None:
    op.execute("ALTER TABLE game_night DROP COLUMN sequence")
    op.execute(
        "ALTER TABLE app_user DROP COLUMN calendar_created_at, DROP COLUMN calendar_token_hash"
    )
