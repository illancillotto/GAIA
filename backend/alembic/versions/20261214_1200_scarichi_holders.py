"""Scarichi: avvisi intestati a un erede, a un coobbligato o a un nuovo intestatario.

- ``ruolo_scarichi_holders``: per codice fiscale, il destinatario Utenze che riceve gli
  avvisi del contribuente (qualifica ``heir``/``coobligor``/``new_holder``, motivo).
  Stato ``active`` o ``revoked``; un solo destinatario attivo per contribuente (indice
  unico parziale). Ogni modifica è registrata in ``ruolo_scarichi_audit``.
- ``ruolo_scarichi_notices``: il destinatario stampato sull'avviso (soggetto, qualifica,
  nome, codice fiscale, riga di qualifica, recapito postale e PEC stampata). Le bozze lo
  copiano dal destinatario attivo quando sono disegnate; l'avviso definitivo lo conserva.
  Il debito resta del contribuente: numero, posizioni, importi e allegati non cambiano.

Revision ID: 20261214_1200
Revises: 20261214_1100
Create Date: 2026-12-14
"""

import sqlalchemy as sa

from alembic import op

revision = "20261214_1200"
down_revision = "20261214_1100"
branch_labels = None
depends_on = None

TABLE = "ruolo_scarichi_holders"
NOTICES = "ruolo_scarichi_notices"
ACTIVE = "state = 'active'"
ROLES = "('heir', 'coobligor', 'new_holder')"


def upgrade():
    op.create_table(
        TABLE,
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("tax_code", sa.String(16), nullable=False),
        sa.Column(
            "subject_id",
            sa.Uuid(),
            sa.ForeignKey("ana_subjects.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("role", sa.String(16), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("state", sa.String(10), nullable=False, server_default="active"),
        sa.Column("actor_id", sa.Integer(), sa.ForeignKey("application_users.id"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("revoked_by", sa.Integer(), sa.ForeignKey("application_users.id")),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
        sa.Column("revoke_reason", sa.Text()),
        sa.CheckConstraint("state IN ('active', 'revoked')", name="ck_scarichi_holder_state"),
        sa.CheckConstraint(f"role IN {ROLES}", name="ck_scarichi_holder_role"),
    )
    op.create_index(f"ix_{TABLE}_tax_code", TABLE, ["tax_code"])
    op.create_index(f"ix_{TABLE}_subject_id", TABLE, ["subject_id"])
    op.create_index(
        "uq_scarichi_holder_active",
        TABLE,
        ["tax_code"],
        unique=True,
        postgresql_where=sa.text(ACTIVE),
        sqlite_where=sa.text(ACTIVE),
    )
    with op.batch_alter_table(NOTICES) as batch:
        batch.add_column(sa.Column("recipient_subject_id", sa.Uuid(), nullable=True))
        batch.add_column(sa.Column("recipient_role", sa.String(16), nullable=True))
        batch.add_column(sa.Column("recipient_name", sa.String(255), nullable=True))
        batch.add_column(sa.Column("recipient_tax_code", sa.String(16), nullable=True))
        batch.add_column(sa.Column("qualification", sa.Text(), nullable=True))
        batch.add_column(sa.Column("recipient", sa.JSON(), nullable=True))
        batch.create_foreign_key(
            "fk_scarichi_notice_recipient_subject",
            "ana_subjects",
            ["recipient_subject_id"],
            ["id"],
        )
        batch.create_check_constraint(
            "ck_scarichi_notice_recipient_role",
            f"recipient_role IS NULL OR recipient_role IN {ROLES}",
        )


def downgrade():
    """Refused once a notice was addressed to a holder: its channels would change."""
    used = op.get_bind().scalar(
        sa.text(f"SELECT COUNT(*) FROM {NOTICES} WHERE recipient_subject_id IS NOT NULL")
    )
    if used:
        raise RuntimeError("Avvisi scarichi intestati a un destinatario: downgrade rifiutato")
    with op.batch_alter_table(NOTICES) as batch:
        batch.drop_constraint("ck_scarichi_notice_recipient_role", type_="check")
        batch.drop_constraint("fk_scarichi_notice_recipient_subject", type_="foreignkey")
        for column in (
            "recipient",
            "qualification",
            "recipient_tax_code",
            "recipient_name",
            "recipient_role",
            "recipient_subject_id",
        ):
            batch.drop_column(column)
    op.drop_index("uq_scarichi_holder_active", table_name=TABLE)
    op.drop_index(f"ix_{TABLE}_subject_id", table_name=TABLE)
    op.drop_index(f"ix_{TABLE}_tax_code", table_name=TABLE)
    op.drop_table(TABLE)
