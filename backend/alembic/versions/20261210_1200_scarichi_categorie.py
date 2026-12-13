"""Scarichi: Comuni, altri enti e privati, ciascuno con il proprio testo dell'avviso."""

import sqlalchemy as sa

from alembic import op

revision = "20261210_1200"
down_revision = "20261210_1000"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("ruolo_scarichi_years") as batch:
        batch.add_column(sa.Column("notice_text_ente", sa.Text(), nullable=True))
        batch.add_column(sa.Column("notice_text_privato", sa.Text(), nullable=True))
    with op.batch_alter_table("ruolo_scarichi_payers") as batch:
        batch.add_column(sa.Column("category", sa.String(10), nullable=True))
        batch.create_check_constraint(
            "ck_scarichi_payer_category", "category IN ('comune', 'ente', 'privato')"
        )
    # A private payer is a privato; a public one stays to classify as Comune or ente.
    op.execute("UPDATE ruolo_scarichi_payers SET category = 'privato' WHERE private IS TRUE")
    op.execute("UPDATE ruolo_scarichi_payers SET private = NULL WHERE private IS FALSE")


def downgrade():
    op.execute(
        "UPDATE ruolo_scarichi_payers SET private = (category = 'privato') "
        "WHERE category IS NOT NULL"
    )
    with op.batch_alter_table("ruolo_scarichi_payers") as batch:
        batch.drop_constraint("ck_scarichi_payer_category", type_="check")
        batch.drop_column("category")
    with op.batch_alter_table("ruolo_scarichi_years") as batch:
        batch.drop_column("notice_text_privato")
        batch.drop_column("notice_text_ente")
