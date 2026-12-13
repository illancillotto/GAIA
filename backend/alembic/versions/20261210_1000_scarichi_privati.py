"""Scarichi: annualita riscosse dai soli privati e classificazione dei contribuenti."""

import sqlalchemy as sa

from alembic import op

revision = "20261210_1000"
down_revision = "20261209_1300"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("ruolo_scarichi_years") as batch:
        batch.add_column(sa.Column("scope", sa.String(10), nullable=False, server_default="all"))
        batch.create_check_constraint("ck_scarichi_year_scope", "scope IN ('all', 'private')")
    with op.batch_alter_table("ruolo_scarichi_payers") as batch:
        batch.add_column(sa.Column("private", sa.Boolean(), nullable=True))


def downgrade():
    with op.batch_alter_table("ruolo_scarichi_payers") as batch:
        batch.drop_column("private")
    with op.batch_alter_table("ruolo_scarichi_years") as batch:
        batch.drop_constraint("ck_scarichi_year_scope", type_="check")
        batch.drop_column("scope")
