"""Crea avviso: registro dei cambi di distretto, da confermare dall'ufficio."""

import sqlalchemy as sa

from alembic import op

revision = "20261212_1000"
down_revision = "20261212_0900"
branch_labels = None
depends_on = None

_TABLE = "ruolo_distretto_eccezioni"


def upgrade():
    op.create_table(
        _TABLE,
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "cat_particella_id",
            sa.Uuid(),
            sa.ForeignKey("cat_particelle.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("distretto_da", sa.String(10), nullable=False),
        sa.Column("distretto_a", sa.String(10), nullable=False),
        sa.Column("origine", sa.String(10), nullable=False),
        sa.Column("anno_da", sa.Integer(), nullable=False),
        sa.Column("anno_a", sa.Integer(), nullable=True),
        sa.Column("stato", sa.String(16), nullable=False),
        sa.Column("motivo", sa.Text(), nullable=True),
        sa.Column(
            "deciso_da",
            sa.Integer(),
            sa.ForeignKey("application_users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("deciso_il", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "stato IN ('da_confermare', 'confermata', 'scartata')",
            name="ck_distretto_eccezione_stato",
        ),
        sa.CheckConstraint(
            "origine IN ('ruolo', 'catasto')", name="ck_distretto_eccezione_origine"
        ),
        sa.CheckConstraint(
            "stato = 'da_confermare' OR (motivo IS NOT NULL AND deciso_il IS NOT NULL)",
            name="ck_distretto_eccezione_decisione",
        ),
    )
    op.create_index("ix_ruolo_distretto_eccezioni_cat_particella_id", _TABLE, ["cat_particella_id"])
    op.create_index("ix_ruolo_distretto_eccezioni_stato", _TABLE, ["stato"])
    op.create_index(
        "uq_distretto_eccezione",
        _TABLE,
        ["cat_particella_id", "distretto_da", "distretto_a", "origine"],
        unique=True,
    )


def downgrade():
    op.drop_table(_TABLE)
