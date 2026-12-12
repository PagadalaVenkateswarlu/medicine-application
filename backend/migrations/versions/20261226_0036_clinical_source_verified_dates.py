"""Require an explicit date for clinical source verification citations."""

import sqlalchemy as sa
from alembic import op

revision = "20261226_0036"
down_revision = "20261225_0035"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "rag_sources",
        sa.Column("verified_date", sa.Date(), nullable=True),
    )


def downgrade() -> None:
    raise NotImplementedError(
        "This migration is forward-only because citation records depend on verification dates."
    )
