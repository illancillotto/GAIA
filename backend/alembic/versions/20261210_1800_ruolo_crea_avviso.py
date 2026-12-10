"""Crea avviso: aliquote per anno e bozze degli avvisi creati a mano in GAIA."""

import uuid
from decimal import Decimal

import sqlalchemy as sa

from alembic import op

revision = "20261210_1800"
down_revision = "20261210_1600"
branch_labels = None
depends_on = None

_ACTIVE = "status IN ('draft', 'confirmed')"


def upgrade():
    rates = op.create_table(
        "ruolo_crea_avviso_rates",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("anno_tributario", sa.Integer(), nullable=False, unique=True),
        sa.Column("aliquota_0648", sa.Numeric(10, 6), nullable=False),
        sa.Column("aliquota_0985", sa.Numeric(10, 6), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column(
            "updated_by",
            sa.Integer(),
            sa.ForeignKey("application_users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.bulk_insert(
        rates,
        [
            {
                "id": uuid.UUID("6f1b2c3d-2025-4a00-8000-000000000648"),
                "anno_tributario": 2025,
                "aliquota_0648": Decimal("0.003042"),
                "aliquota_0985": Decimal("0.002172"),
                "notes": "Aliquote del ruolo Capacitas 2025 (utenze irrigue).",
            }
        ],
    )
    op.create_table(
        "ruolo_crea_avviso_notices",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("anno_tributario", sa.Integer(), nullable=False),
        sa.Column(
            "subject_id",
            sa.Uuid(),
            sa.ForeignKey("ana_subjects.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("codice_fiscale", sa.String(16), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("input_json", sa.JSON(), nullable=False),
        sa.Column("calculation_json", sa.JSON(), nullable=False),
        sa.Column("totale", sa.Numeric(12, 2), nullable=False),
        sa.Column(
            "avviso_id",
            sa.Uuid(),
            sa.ForeignKey("ruolo_avvisi.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "batch_item_id",
            sa.Uuid(),
            sa.ForeignKey("ruolo_tributi_reminder_batch_items.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("notice_number", sa.String(40), nullable=True),
        sa.Column(
            "created_by",
            sa.Integer(),
            sa.ForeignKey("application_users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "confirmed_by",
            sa.Integer(),
            sa.ForeignKey("application_users.id", ondelete="RESTRICT"),
            nullable=True,
        ),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "status IN ('draft', 'confirmed', 'discarded')", name="ck_crea_avviso_status"
        ),
    )
    op.create_index(
        "uq_crea_avviso_active_tax_year",
        "ruolo_crea_avviso_notices",
        ["codice_fiscale", "anno_tributario"],
        unique=True,
        postgresql_where=sa.text(_ACTIVE),
        sqlite_where=sa.text(_ACTIVE),
    )
    for column in ("anno_tributario", "subject_id", "codice_fiscale", "status", "avviso_id"):
        op.create_index(
            f"ix_ruolo_crea_avviso_notices_{column}", "ruolo_crea_avviso_notices", [column]
        )


def downgrade():
    for column in ("anno_tributario", "subject_id", "codice_fiscale", "status", "avviso_id"):
        op.drop_index(
            f"ix_ruolo_crea_avviso_notices_{column}", table_name="ruolo_crea_avviso_notices"
        )
    op.drop_index("uq_crea_avviso_active_tax_year", table_name="ruolo_crea_avviso_notices")
    op.drop_table("ruolo_crea_avviso_notices")
    op.drop_table("ruolo_crea_avviso_rates")
