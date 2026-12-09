"""Raccomandate Poste: una prenotazione puo nascere anche da un avviso scarichi."""

import sqlalchemy as sa

from alembic import op

revision = "20261209_1300"
down_revision = "20261209_1200"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("ruolo_poste_dispatch_items") as batch:
        batch.alter_column("batch_item_id", existing_type=sa.Uuid(), nullable=True)
        batch.add_column(sa.Column("scarichi_notice_id", sa.Uuid(), nullable=True))
        batch.create_foreign_key(
            "fk_poste_dispatch_item_scarichi_notice",
            "ruolo_scarichi_notices",
            ["scarichi_notice_id"],
            ["id"],
            ondelete="RESTRICT",
        )
        batch.create_index(
            "ix_ruolo_poste_dispatch_items_scarichi_notice_id", ["scarichi_notice_id"]
        )
        batch.create_check_constraint(
            "ck_poste_dispatch_item_one_source",
            "(batch_item_id IS NULL) <> (scarichi_notice_id IS NULL)",
        )


def downgrade():
    with op.batch_alter_table("ruolo_poste_dispatch_items") as batch:
        batch.drop_constraint("ck_poste_dispatch_item_one_source", type_="check")
        batch.drop_index("ix_ruolo_poste_dispatch_items_scarichi_notice_id")
        batch.drop_constraint("fk_poste_dispatch_item_scarichi_notice", type_="foreignkey")
        batch.drop_column("scarichi_notice_id")
        batch.alter_column("batch_item_id", existing_type=sa.Uuid(), nullable=False)
