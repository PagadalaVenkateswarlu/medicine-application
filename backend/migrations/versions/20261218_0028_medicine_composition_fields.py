"""Add structured medicine strength and formulation fields."""

import sqlalchemy as sa
from alembic import op

revision = "20261218_0028"
down_revision = "20261217_0027"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("medicines", sa.Column("strength", sa.String(length=80), nullable=True))
    op.add_column("medicines", sa.Column("dosage_form", sa.String(length=80), nullable=True))
    op.add_column("medicines", sa.Column("route", sa.String(length=80), nullable=True))


def downgrade() -> None:
    op.drop_column("medicines", "route")
    op.drop_column("medicines", "dosage_form")
    op.drop_column("medicines", "strength")
