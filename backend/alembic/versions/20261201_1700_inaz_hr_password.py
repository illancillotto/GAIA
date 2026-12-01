"""Track the first outstanding INAZ HR password change notice."""

import sqlalchemy as sa

from alembic import op

revision = "20261201_1700"
down_revision = "20261201_1100"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "presenze_inaz_hr_credential",
        sa.Column("password_change_required_at", sa.DateTime(timezone=True)),
    )


def downgrade() -> None:
    op.drop_column("presenze_inaz_hr_credential", "password_change_required_at")
