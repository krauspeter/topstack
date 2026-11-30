"""Turnier hängt am Spieleabend (Phase 6, AP-6, ADR-0023).

Ältere Turniere bleiben ohne Spieleabend.

Revision: 0016
Vorgänger: 0015
Erstellt: 2026-11-30
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0016"
down_revision: str | None = "0015"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Gleich wie in docs/schema.sql (die CI vergleicht beide)
    op.execute(
        "ALTER TABLE tournament ADD COLUMN game_night_id uuid "
        "REFERENCES game_night(id) ON DELETE SET NULL"
    )
    op.execute("CREATE INDEX tournament_game_night_id_idx ON tournament (game_night_id)")


def downgrade() -> None:
    op.execute("ALTER TABLE tournament DROP COLUMN game_night_id")
