"""Cartelle AdER: import delle estrazioni di articoli e cartelle della consultazione ruoli."""

import sqlalchemy as sa

from alembic import op

revision = "20261212_1100"
down_revision = "20261212_1000"
branch_labels = None
depends_on = None


def _importo(colonna: str) -> sa.Column:
    return sa.Column(colonna, sa.Numeric(14, 2), nullable=False)


def _ultimo_import() -> sa.Column:
    return sa.Column(
        "ultimo_import_id",
        sa.Uuid(),
        sa.ForeignKey("ruolo_ader_import.id", ondelete="RESTRICT"),
        nullable=False,
    )


def upgrade():
    op.create_table(
        "ruolo_ader_import",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("tipo", sa.String(16), nullable=False),
        sa.Column("nome_file", sa.String(255), nullable=False),
        sa.Column("sha256", sa.String(64), nullable=False),
        sa.Column("righe", sa.Integer(), nullable=False),
        sa.Column("scartate", sa.Integer(), nullable=False),
        sa.Column("nuove", sa.Integer(), nullable=False),
        sa.Column("sparite", sa.Integer(), nullable=False),
        sa.Column("agganciate", sa.Integer(), nullable=False),
        sa.Column(
            "created_by",
            sa.Integer(),
            sa.ForeignKey("application_users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint("tipo IN ('articoli', 'cartelle')", name="ck_ruolo_ader_import_tipo"),
    )
    op.create_index("ix_ruolo_ader_import_tipo", "ruolo_ader_import", ["tipo"])

    op.create_table(
        "ruolo_ader_articoli",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("anno_ruolo", sa.Integer(), nullable=False),
        sa.Column("numero_ruolo", sa.Integer(), nullable=False),
        sa.Column("id_partita_ente", sa.String(100), nullable=False),
        sa.Column("progressivo_tributo", sa.Integer(), nullable=False),
        sa.Column("cartella", sa.String(20), nullable=False),
        sa.Column("codice_fiscale", sa.String(16), nullable=False),
        sa.Column("codice_tributo", sa.String(4), nullable=False),
        sa.Column("anno_tributo", sa.Integer(), nullable=True),
        sa.Column("tipo_imposta", sa.String(1), nullable=True),
        *(
            _importo(colonna)
            for colonna in (
                "carico",
                "discarico",
                "sgravato",
                "riscosso",
                "rimborso",
                "mora",
                "rendicontato",
                "residuo",
                "diminuzione_da_norma",
            )
        ),
        sa.Column("sospeso", sa.Boolean(), nullable=False),
        sa.Column("provvedimento_agevolazione", sa.String(16), nullable=True),
        sa.Column("agevolazione_da_coobbligato", sa.Boolean(), nullable=False),
        sa.Column("stato_agevolazione", sa.String(1), nullable=True),
        sa.Column("flag_tributo_agevolazione", sa.String(1), nullable=True),
        sa.Column(
            "avviso_id",
            sa.Uuid(),
            sa.ForeignKey("ruolo_avvisi.id", ondelete="SET NULL"),
            nullable=True,
        ),
        _ultimo_import(),
        sa.UniqueConstraint(
            "anno_ruolo",
            "numero_ruolo",
            "id_partita_ente",
            "progressivo_tributo",
            name="uq_ruolo_ader_articoli_chiave",
        ),
    )
    for colonna in ("cartella", "codice_fiscale", "avviso_id", "ultimo_import_id"):
        op.create_index(f"ix_ruolo_ader_articoli_{colonna}", "ruolo_ader_articoli", [colonna])

    op.create_table(
        "ruolo_ader_cartelle",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("anno_ruolo", sa.Integer(), nullable=False),
        sa.Column("numero_ruolo", sa.Integer(), nullable=False),
        sa.Column("cartella", sa.String(20), nullable=False),
        sa.Column("codice_fiscale", sa.String(16), nullable=False),
        sa.Column("data_notifica", sa.Date(), nullable=True),
        sa.Column("data_minuta", sa.Date(), nullable=True),
        sa.Column("numero_minuta", sa.Integer(), nullable=True),
        sa.Column("ambito", sa.String(3), nullable=True),
        _ultimo_import(),
        sa.UniqueConstraint(
            "anno_ruolo", "numero_ruolo", "cartella", name="uq_ruolo_ader_cartelle_chiave"
        ),
    )
    for colonna in ("cartella", "codice_fiscale", "ultimo_import_id"):
        op.create_index(f"ix_ruolo_ader_cartelle_{colonna}", "ruolo_ader_cartelle", [colonna])


def downgrade():
    op.drop_table("ruolo_ader_cartelle")
    op.drop_table("ruolo_ader_articoli")
    op.drop_index("ix_ruolo_ader_import_tipo", table_name="ruolo_ader_import")
    op.drop_table("ruolo_ader_import")
