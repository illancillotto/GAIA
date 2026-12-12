"""Catasto GIS: verifica territoriale delle particelle e storico dei salvataggi.

Tabelle nuove e indipendenti: nessuna modifica a ruolo, pratiche o geometrie.
"""

import sqlalchemy as sa

from alembic import op

revision = "20261212_1300"
down_revision = "20261212_1000"
branch_labels = None
depends_on = None

_VERIFICHE = "cat_verifiche_territoriali"
_EVENTI = "cat_verifiche_territoriali_eventi"
_STATI = "'da_verificare', 'in_lavorazione', 'verificata', 'attesa_documenti', 'non_verificabile'"
_MOTIVAZIONI = (
    "'non_rilevata_ruolo', 'intestatario_da_verificare', 'possibile_errore_catastale', "
    "'possibile_mancato_assoggettamento', 'verifica_avviso', 'verifica_pagamento', "
    "'necessaria_visura', 'altra_anomalia'"
)


def _user_fk(name: str) -> sa.Column:
    return sa.Column(
        name,
        sa.Integer(),
        sa.ForeignKey("application_users.id", ondelete="SET NULL"),
        nullable=True,
    )


def _timestamp(name: str) -> sa.Column:
    return sa.Column(name, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)


def upgrade():
    op.create_table(
        _VERIFICHE,
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "particella_id",
            sa.Uuid(),
            sa.ForeignKey("cat_particelle.id", ondelete="RESTRICT"),
            nullable=False,
            unique=True,
        ),
        sa.Column("stato", sa.String(20), nullable=False),
        sa.Column("motivazione", sa.String(40), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("anno_riferimento", sa.Integer(), nullable=False),
        _user_fk("assegnataria_id"),
        sa.Column("data_verifica", sa.Date(), nullable=True),
        sa.Column("prossima_attivita", sa.String(300), nullable=True),
        sa.Column("prossima_attivita_entro", sa.Date(), nullable=True),
        sa.Column("documento_ids", sa.JSON(), nullable=False),
        sa.Column(
            "pratica_id",
            sa.Uuid(),
            sa.ForeignKey("ruolo_parcel_control_cases.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("version", sa.Integer(), nullable=False),
        _user_fk("aperta_da"),
        _timestamp("aperta_il"),
        _user_fk("aggiornata_da"),
        _timestamp("aggiornata_il"),
        sa.CheckConstraint(f"stato IN ({_STATI})", name="ck_cat_verifica_stato"),
        sa.CheckConstraint(
            f"motivazione IS NULL OR motivazione IN ({_MOTIVAZIONI})",
            name="ck_cat_verifica_motivazione",
        ),
    )
    for column in ("stato", "assegnataria_id", "pratica_id", "aggiornata_il"):
        op.create_index(f"ix_{_VERIFICHE}_{column}", _VERIFICHE, [column])

    op.create_table(
        _EVENTI,
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "verifica_id",
            sa.Uuid(),
            sa.ForeignKey(f"{_VERIFICHE}.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("azione", sa.String(30), nullable=False),
        _user_fk("autore_id"),
        sa.Column("modifiche", sa.JSON(), nullable=False),
        sa.Column("fotografia", sa.JSON(), nullable=False),
        _timestamp("creato_il"),
        sa.UniqueConstraint("verifica_id", "version", name="uq_cat_verifica_evento_version"),
    )
    op.create_index(f"ix_{_EVENTI}_verifica_id", _EVENTI, ["verifica_id"])


def downgrade():
    op.drop_index(f"ix_{_EVENTI}_verifica_id", table_name=_EVENTI)
    op.drop_table(_EVENTI)
    for column in ("stato", "assegnataria_id", "pratica_id", "aggiornata_il"):
        op.drop_index(f"ix_{_VERIFICHE}_{column}", table_name=_VERIFICHE)
    op.drop_table(_VERIFICHE)
