"""Dedicated portal credential for the INAZ HR query worker."""

import sqlalchemy as sa

from alembic import op

revision = "20261201_1100"
down_revision = "20261130_1600"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "presenze_inaz_hr_credential",
        sa.Column("id", sa.Integer, primary_key=True, autoincrement=False),
        sa.Column("username", sa.String(256), nullable=False),
        sa.Column("password_encrypted", sa.Text, nullable=False),
        sa.CheckConstraint("id = 1", name="ck_presenze_inaz_hr_singleton"),
    )


def downgrade() -> None:
    op.drop_table("presenze_inaz_hr_credential")
