"""Scarichi: riquadro destinatario scritto dall'ufficio.

- ``ruolo_scarichi_recipient_boxes``: per codice fiscale, le righe che l'avviso stampa
  nel riquadro «Destinatario avviso» al posto di quelle ricavate dalla scheda (per
  esempio il liquidatore pro tempore o un ente per conoscenza). Stato ``active`` o
  ``revoked``; al massimo un riquadro attivo per contribuente (indice unico parziale).

Revision ID: 20261215_1000
Revises: 20261214_1700
Create Date: 2026-12-15
"""

import sqlalchemy as sa

from alembic import op

revision = "20261215_1000"
down_revision = "20261214_1700"
branch_labels = None
depends_on = None

TABLE = "ruolo_scarichi_recipient_boxes"
ACTIVE = "state = 'active'"


def upgrade():
    op.create_table(
        TABLE,
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("tax_code", sa.String(16), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("state", sa.String(10), nullable=False, server_default="active"),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("actor_id", sa.Integer(), sa.ForeignKey("application_users.id"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("revoked_by", sa.Integer(), sa.ForeignKey("application_users.id")),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
        sa.Column("revoke_reason", sa.Text()),
        sa.CheckConstraint(
            "state IN ('active', 'revoked')", name="ck_scarichi_recipient_box_state"
        ),
    )
    op.create_index(f"ix_{TABLE}_tax_code", TABLE, ["tax_code"])
    op.create_index(
        "uq_scarichi_recipient_box_active",
        TABLE,
        ["tax_code"],
        unique=True,
        postgresql_where=sa.text(ACTIVE),
        sqlite_where=sa.text(ACTIVE),
    )


def downgrade():
    op.drop_index("uq_scarichi_recipient_box_active", table_name=TABLE)
    op.drop_index(f"ix_{TABLE}_tax_code", table_name=TABLE)
    op.drop_table(TABLE)
