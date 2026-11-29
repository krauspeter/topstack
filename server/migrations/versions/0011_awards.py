"""Awards: je Gruppe abschaltbar, Index für Awards eines Turniers (Phase 5, AP-9).

Revision: 0011
Vorgänger: 0010
Erstellt: 2026-11-29
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0011"
down_revision: str | None = "0010"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Gleich wie in docs/schema.sql (die CI vergleicht beide)
    op.execute("ALTER TABLE group_rules ADD COLUMN awards_off text[] NOT NULL DEFAULT '{}'")
    op.execute("CREATE INDEX award_tournament_id_idx ON award (tournament_id)")


def downgrade() -> None:
    op.execute("DROP INDEX award_tournament_id_idx")
    op.execute("ALTER TABLE group_rules DROP COLUMN awards_off")
