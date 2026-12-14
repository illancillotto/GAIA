"""Scarichi: PEC con ZIP degli allegati e PEC di prova reale dalla bozza.

- ``communication_messages.mode``: ``official`` (default, tutte le righe esistenti) o
  ``test``. Una prova non è mai una notifica: su PostgreSQL un trigger rende la
  colonna immutabile.
- ``communication_messages.packaging``: ``pdf_parts`` (default, tutte le righe
  esistenti) o ``pdf_zip_v1`` (avviso in PDF più uno ZIP degli altri allegati).
- ``communication_messages.package_filename``: nome dello ZIP, solo per ``pdf_zip_v1``.
- ``document_id`` diventa facoltativo solo per le prove; le prove non hanno ``active_key``.
- ``ruolo_scarichi_pec_tests``: il registro di dominio delle prove.

Revision ID: 20261213_2300
Revises: 20261212_1900
Create Date: 2026-12-13
"""

import sqlalchemy as sa

from alembic import op

revision = "20261213_2300"
down_revision = "20261212_1900"
branch_labels = None
depends_on = None

CHECKS = (
    ("ck_comm_message_mode", "mode IN ('official','test')"),
    ("ck_comm_message_document", "mode = 'test' OR document_id IS NOT NULL"),
    ("ck_comm_message_test_key", "mode = 'official' OR active_key IS NULL"),
    ("ck_comm_message_packaging", "packaging IN ('pdf_parts','pdf_zip_v1')"),
)

TRIGGER = """
CREATE OR REPLACE FUNCTION communication_message_mode_immutable() RETURNS trigger AS $$
BEGIN
    IF NEW.mode IS DISTINCT FROM OLD.mode THEN
        RAISE EXCEPTION 'communication_messages.mode is immutable';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER communication_message_mode_immutable
    BEFORE UPDATE OF mode ON communication_messages
    FOR EACH ROW EXECUTE FUNCTION communication_message_mode_immutable();
"""

DROP_TRIGGER = """
DROP TRIGGER IF EXISTS communication_message_mode_immutable ON communication_messages;
DROP FUNCTION IF EXISTS communication_message_mode_immutable();
"""


def _postgres():
    return op.get_bind().dialect.name == "postgresql"


def upgrade():
    with op.batch_alter_table("communication_messages") as batch:
        batch.add_column(
            sa.Column("mode", sa.String(12), nullable=False, server_default="official")
        )
        batch.add_column(
            sa.Column("packaging", sa.String(20), nullable=False, server_default="pdf_parts")
        )
        batch.add_column(sa.Column("package_filename", sa.String(160), nullable=True))
        batch.alter_column("document_id", existing_type=sa.Uuid(), nullable=True)
        for name, condition in CHECKS:
            batch.create_check_constraint(name, condition)
    if _postgres():
        op.execute(TRIGGER)
    op.create_table(
        "ruolo_scarichi_pec_tests",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("notice_id", sa.Uuid(), nullable=False),
        sa.Column("message_id", sa.Uuid(), nullable=False),
        sa.Column("account_id", sa.Uuid(), nullable=False),
        sa.Column("recipient", sa.String(320), nullable=False),
        sa.Column("notice_status", sa.String(20), nullable=False),
        sa.Column("idempotency_key", sa.String(120), nullable=False),
        sa.Column("request_digest", sa.String(64), nullable=False),
        sa.Column("preview_fingerprint", sa.String(64), nullable=False),
        sa.Column("snapshot_fingerprint", sa.String(64), nullable=False),
        sa.Column("package_sha256", sa.String(64), nullable=True),
        sa.Column("mime_size", sa.Integer(), nullable=False),
        sa.Column("actor_id", sa.Integer(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(["notice_id"], ["ruolo_scarichi_notices.id"]),
        sa.ForeignKeyConstraint(["message_id"], ["communication_messages.id"]),
        sa.ForeignKeyConstraint(["actor_id"], ["application_users.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("message_id"),
        sa.UniqueConstraint("idempotency_key"),
    )
    op.create_index(
        op.f("ix_ruolo_scarichi_pec_tests_notice_id"), "ruolo_scarichi_pec_tests", ["notice_id"]
    )


def downgrade():
    # Without the column a test message would read as a notification: refuse instead.
    tests = op.get_bind().scalar(
        sa.text("SELECT count(*) FROM communication_messages WHERE mode = 'test'")
    )
    if tests:
        raise RuntimeError(f"{tests} PEC di prova presenti: downgrade non sicuro")
    op.drop_index(op.f("ix_ruolo_scarichi_pec_tests_notice_id"), "ruolo_scarichi_pec_tests")
    op.drop_table("ruolo_scarichi_pec_tests")
    if _postgres():
        op.execute(DROP_TRIGGER)
    with op.batch_alter_table("communication_messages") as batch:
        for name, _ in reversed(CHECKS):
            batch.drop_constraint(name, type_="check")
        batch.alter_column("document_id", existing_type=sa.Uuid(), nullable=False)
        batch.drop_column("package_filename")
        batch.drop_column("packaging")
        batch.drop_column("mode")
