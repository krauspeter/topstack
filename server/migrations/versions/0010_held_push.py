"""Ruhe im Match: zurückgehaltene Push-Nachrichten (Phase 5, AP-13, N-06).

Revision: 0010
Vorgänger: 0009
Erstellt: 2026-11-28
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0010"
down_revision: str | None = "0009"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Gleich wie in docs/schema.sql (die CI vergleicht beide)
    op.execute(
        """
        CREATE TABLE held_push (
            id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            app_user_id  uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
            event        text NOT NULL,
            title        text NOT NULL,
            body         text NOT NULL,
            url          text NOT NULL DEFAULT '/',
            created_at   timestamptz NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX held_push_app_user_id_idx ON held_push (app_user_id)")


def downgrade() -> None:
    op.execute("DROP TABLE held_push")
