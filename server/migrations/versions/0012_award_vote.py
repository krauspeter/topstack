"""Abstimmung „Spieler des Abends“ (Phase 5, AP-9).

Revision: 0012
Vorgänger: 0011
Erstellt: 2026-11-29
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0012"
down_revision: str | None = "0011"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Gleich wie in docs/schema.sql (die CI vergleicht beide)
    op.execute(
        """
        CREATE TABLE award_vote (
            tournament_id  uuid NOT NULL REFERENCES tournament(id) ON DELETE CASCADE,
            voter_id       uuid NOT NULL REFERENCES player(id) ON DELETE CASCADE,
            candidate_id   uuid NOT NULL REFERENCES player(id) ON DELETE CASCADE,
            voted_at       timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (tournament_id, voter_id),
            CHECK (voter_id <> candidate_id)
        )
        """
    )


def downgrade() -> None:
    op.execute("DROP TABLE award_vote")
