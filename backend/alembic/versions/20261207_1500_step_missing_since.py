"""Track STEP contribuenti that are no longer in the portal list."""

import sqlalchemy as sa

from alembic import op

revision = "20261207_1500"
down_revision = "20261202_1200"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "step_contribuenti", sa.Column("missing_since", sa.DateTime(timezone=True), nullable=True)
    )


def downgrade() -> None:
    op.drop_column("step_contribuenti", "missing_since")
