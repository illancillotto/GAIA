"""Pratiche tributi: pratiche salvate e loro storico."""

import sqlalchemy as sa

from alembic import op

revision = "20261211_1400"
down_revision = "20261211_1000"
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
        "ruolo_pratiche",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("codice_fiscale", sa.String(16), nullable=False),
        sa.Column("intestatario", sa.String(200), nullable=False),
        sa.Column(
            "subject_id",
            sa.Uuid(),
            sa.ForeignKey("ana_subjects.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("stato", sa.String(16), nullable=False),
        sa.Column("origine", sa.String(16), nullable=False),
        sa.Column("legacy_id", sa.String(80), nullable=True, unique=True),
        sa.Column("data_calcolo", sa.Date(), nullable=False),
        sa.Column("metodo_interessi", sa.String(24), nullable=False),
        sa.Column("input_json", sa.JSON(), nullable=False),
        sa.Column("risultato_json", sa.JSON(), nullable=False),
        sa.Column("totale", sa.Numeric(12, 2), nullable=False),
        sa.Column("n_rate", sa.Integer(), nullable=False),
        sa.Column("totale_rateizzato", sa.Numeric(12, 2), nullable=True),
        sa.Column(
            "parametri_id",
            sa.Uuid(),
            sa.ForeignKey("ruolo_pratiche_parametri.id", ondelete="RESTRICT"),
            nullable=True,
        ),
        sa.Column("versione", sa.Integer(), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("motivo_annullamento", sa.Text(), nullable=True),
        _utente("created_by"),
        _utente("updated_by"),
        _utente("confermata_by"),
        sa.Column("confermata_at", sa.DateTime(timezone=True), nullable=True),
        _utente("annullata_by"),
        sa.Column("annullata_at", sa.DateTime(timezone=True), nullable=True),
        _timestamp("created_at"),
        _timestamp("updated_at"),
        sa.CheckConstraint(
            "stato IN ('bozza', 'confermata', 'annullata')", name="ck_pratiche_stato"
        ),
        sa.CheckConstraint("origine IN ('gaia', 'registro_app')", name="ck_pratiche_origine"),
    )
    op.create_index("ix_ruolo_pratiche_codice_fiscale", "ruolo_pratiche", ["codice_fiscale"])
    op.create_index("ix_ruolo_pratiche_subject_id", "ruolo_pratiche", ["subject_id"])
    op.create_index("ix_ruolo_pratiche_stato", "ruolo_pratiche", ["stato"])
    op.create_table(
        "ruolo_pratiche_eventi",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "pratica_id",
            sa.Uuid(),
            sa.ForeignKey("ruolo_pratiche.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("tipo", sa.String(20), nullable=False),
        sa.Column("versione", sa.Integer(), nullable=False),
        _utente("utente_id"),
        sa.Column("dettaglio", sa.JSON(), nullable=True),
        _timestamp("created_at"),
    )
    op.create_index("ix_ruolo_pratiche_eventi_pratica_id", "ruolo_pratiche_eventi", ["pratica_id"])


def downgrade():
    op.drop_table("ruolo_pratiche_eventi")
    op.drop_table("ruolo_pratiche")
