"""Zuschauer-Link: öffentliche, nur lesende Live-Ansicht eines Turniers (Phase 5, AP-7).

Revision: 0009
Vorgänger: 0008
Erstellt: 2026-11-28
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0009"
down_revision: str | None = "0008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Gleich wie in docs/schema.sql (die CI vergleicht beide)
    op.execute(
        """
        CREATE TABLE spectator_link (
            id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            tournament_id  uuid NOT NULL REFERENCES tournament(id) ON DELETE CASCADE,
            token          text NOT NULL UNIQUE,
            created_by     uuid REFERENCES app_user(id) ON DELETE SET NULL,
            created_at     timestamptz NOT NULL DEFAULT now(),
            expires_at     timestamptz NOT NULL,
            revoked_at     timestamptz
        )
        """
    )
    op.execute("CREATE INDEX spectator_link_tournament_id_idx ON spectator_link (tournament_id)")


def downgrade() -> None:
    op.execute("DROP TABLE spectator_link")
