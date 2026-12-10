"""Scarichi: secondo indirizzo postale del contribuente, per una seconda raccomandata."""

import sqlalchemy as sa

from alembic import op

revision = "20261210_1600"
down_revision = "20261210_1200"
branch_labels = None
depends_on = None

COLUMNS = (
    ("second_name", 255),
    ("second_address", 255),
    ("second_city", 120),
    ("second_cap", 10),
    ("second_province", 2),
)


def upgrade():
    with op.batch_alter_table("ruolo_scarichi_payers") as batch:
        for name, size in COLUMNS:
            batch.add_column(sa.Column(name, sa.String(size), nullable=True))


def downgrade():
    with op.batch_alter_table("ruolo_scarichi_payers") as batch:
        for name, _ in reversed(COLUMNS):
            batch.drop_column(name)
