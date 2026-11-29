"""Umfrage-Link für alle und Gäste-Stimmen (Phase 6, AP-4, ADR-0023).

``poll.share_code`` ist der kurze Code im Link ``/u/<code>``; ``poll_voter.guest_token_hash``
erkennt einen Gast auf demselben Gerät wieder, damit er seine Stimme ändern kann.

Revision: 0014
Vorgänger: 0013
Erstellt: 2026-11-29
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0014"
down_revision: str | None = "0013"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Gleich wie in docs/schema.sql (die CI vergleicht beide)
    op.execute("ALTER TABLE poll ADD COLUMN share_code text UNIQUE")
    op.execute("ALTER TABLE poll_voter ADD COLUMN guest_token_hash bytea")


def downgrade() -> None:
    op.execute("ALTER TABLE poll_voter DROP COLUMN guest_token_hash")
    op.execute("ALTER TABLE poll DROP COLUMN share_code")
