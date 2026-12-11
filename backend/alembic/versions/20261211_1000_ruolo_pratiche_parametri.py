"""Pratiche tributi: versioni dei parametri di calcolo e serie Euribor 3M."""

import sqlalchemy as sa

from alembic import op

revision = "20261211_1000"
down_revision = "20261210_1800"
branch_labels = None
depends_on = None


def _utente(colonna: str) -> sa.Column:
    return sa.Column(
        colonna,
        sa.Integer(),
        sa.ForeignKey("application_users.id", ondelete="SET NULL"),
        nullable=True,
    )


def _timestamp(colonna: str) -> sa.Column:
    return sa.Column(
        colonna, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
    )


def upgrade():
    op.create_table(
        "ruolo_pratiche_parametri",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("valido_dal", sa.Date(), nullable=False, unique=True),
        sa.Column("config", sa.JSON(), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        _utente("created_by"),
        _timestamp("created_at"),
    )
    op.create_table(
        "ruolo_pratiche_euribor_3m",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("data", sa.Date(), nullable=False, unique=True),
        sa.Column("valore", sa.Numeric(9, 6), nullable=False),
        sa.Column("fonte", sa.String(160), nullable=True),
        _utente("updated_by"),
        _timestamp("created_at"),
        _timestamp("updated_at"),
    )


def downgrade():
    op.drop_table("ruolo_pratiche_euribor_3m")
    op.drop_table("ruolo_pratiche_parametri")
