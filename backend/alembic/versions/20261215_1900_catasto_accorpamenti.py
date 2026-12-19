"""Catasto GIS: particelle soppresse e particella AdE in cui sono confluite.

Tabella nuova, calcolata da `app.scripts.aggiorna_accorpamenti`: nessuna modifica a
particelle, ruolo o verifiche.
"""

import sqlalchemy as sa

from alembic import op

revision = "20261215_1900"
down_revision = "20261214_1700"
branch_labels = None
depends_on = None

_TABLE = "cat_accorpamenti"


def upgrade():
    op.create_table(
        _TABLE,
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "particella_id",
            sa.Uuid(),
            sa.ForeignKey("cat_particelle.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column(
            "assorbente_id",
            sa.Uuid(),
            sa.ForeignKey("cat_particelle.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("certezza", sa.String(20), nullable=False),
        sa.Column("soppressa_dal", sa.Date(), nullable=True),
        sa.Column(
            "documento_id",
            sa.Uuid(),
            sa.ForeignKey("catasto_documents.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("quota", sa.Numeric(5, 4), nullable=False),
        sa.Column("superficie_mq", sa.Numeric(12, 2), nullable=False),
        sa.Column("superficie_assorbente_mq", sa.Numeric(12, 2), nullable=False),
        sa.Column(
            "calcolato_il", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint("certezza IN ('visura', 'probabile')", name="ck_cat_accorpamento_certezza"),
        sa.CheckConstraint("particella_id <> assorbente_id", name="ck_cat_accorpamento_diverse"),
    )
    op.create_index(f"ix_{_TABLE}_assorbente_id", _TABLE, ["assorbente_id"])


def downgrade():
    op.drop_index(f"ix_{_TABLE}_assorbente_id", table_name=_TABLE)
    op.drop_table(_TABLE)
