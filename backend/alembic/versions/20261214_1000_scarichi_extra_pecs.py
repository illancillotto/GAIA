"""Scarichi: PEC aggiuntive del contribuente (per esempio il liquidatore).

- ``ruolo_scarichi_extra_pecs``: per codice fiscale, valide per tutte le annualità,
  mai copiate in Utenze. Stato ``active`` o ``revoked``; al massimo un indirizzo
  attivo uguale per contribuente (indice unico parziale). Il limite di tre PEC
  attive, il motivo e il riferimento documentale sono controllati dal servizio.

Revision ID: 20261214_1000
Revises: 20261213_2300
Create Date: 2026-12-14
"""

import sqlalchemy as sa

from alembic import op

revision = "20261214_1000"
down_revision = "20261213_2300"
branch_labels = None
depends_on = None

TABLE = "ruolo_scarichi_extra_pecs"
ACTIVE = "state = 'active'"


def upgrade():
    op.create_table(
        TABLE,
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("tax_code", sa.String(16), nullable=False),
        sa.Column("address", sa.String(254), nullable=False),
        sa.Column("label", sa.String(120), nullable=False),
        sa.Column("reference", sa.Text(), nullable=False),
        sa.Column("state", sa.String(10), nullable=False, server_default="active"),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("actor_id", sa.Integer(), sa.ForeignKey("application_users.id"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("revoked_by", sa.Integer(), sa.ForeignKey("application_users.id")),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
        sa.Column("revoke_reason", sa.Text()),
        sa.CheckConstraint("state IN ('active', 'revoked')", name="ck_scarichi_extra_pec_state"),
    )
    op.create_index(f"ix_{TABLE}_tax_code", TABLE, ["tax_code"])
    op.create_index(
        "uq_scarichi_extra_pec_active",
        TABLE,
        ["tax_code", "address"],
        unique=True,
        postgresql_where=sa.text(ACTIVE),
        sqlite_where=sa.text(ACTIVE),
    )


def downgrade():
    op.drop_index("uq_scarichi_extra_pec_active", table_name=TABLE)
    op.drop_index(f"ix_{TABLE}_tax_code", table_name=TABLE)
    op.drop_table(TABLE)
