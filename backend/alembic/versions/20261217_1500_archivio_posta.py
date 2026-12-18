"""Archivio PEC e posta: caselle, messaggi, allegati, accessi e registro.

Revision ID: 20261217_1500
Revises: 20261216_1100
"""

import sqlalchemy as sa

from alembic import op

revision = "20261217_1500"
down_revision = "20261216_1100"
branch_labels = None
depends_on = None

USERS = "application_users.id"


def _id():
    return sa.Column("id", sa.Uuid(), primary_key=True)


def _when(name, nullable=False):
    return sa.Column(name, sa.DateTime(timezone=True), nullable=nullable)


def _mailbox(nullable=False):
    return sa.Column(
        "mailbox_id", sa.Uuid(), sa.ForeignKey("posta_mailboxes.id"), nullable=nullable
    )


def upgrade():
    op.add_column(
        "application_users",
        sa.Column("module_posta", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.create_table(
        "posta_mailboxes",
        _id(),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("address", sa.String(254), nullable=False, unique=True),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column("imap_host", sa.String(253), nullable=False),
        sa.Column("username", sa.String(254), nullable=False),
        sa.Column("password_encrypted", sa.LargeBinary(), nullable=False),
        sa.Column("state", sa.String(20), nullable=False),
        sa.Column("measured_messages", sa.Integer()),
        sa.Column("measured_bytes", sa.BigInteger()),
        _when("approved_at", True),
        sa.Column("backfill_done", sa.Boolean(), nullable=False),
        _when("next_check_at"),
        _when("last_sync_at", True),
        sa.Column("last_error", sa.String(300)),
        sa.Column("login_failures", sa.Integer(), nullable=False),
        sa.Column("created_by_id", sa.Integer(), sa.ForeignKey(USERS, ondelete="SET NULL")),
        _when("created_at"),
        sa.CheckConstraint("kind IN ('pec','email')", name="ck_posta_mailbox_kind"),
        sa.CheckConstraint(
            "state IN ('misura','da_confermare','attiva','pausa','bloccata')",
            name="ck_posta_mailbox_state",
        ),
    )
    op.create_table(
        "posta_folders",
        _id(),
        _mailbox(),
        sa.Column("wire_name", sa.String(500), nullable=False),
        sa.Column("label", sa.String(300), nullable=False),
        sa.Column("sent", sa.Boolean(), nullable=False),
        sa.Column("uidvalidity", sa.String(40)),
        sa.Column("high_uid", sa.BigInteger(), nullable=False),
        sa.Column("low_uid", sa.BigInteger(), nullable=False),
        sa.UniqueConstraint("mailbox_id", "wire_name", name="uq_posta_folder"),
    )
    op.create_table(
        "posta_skipped",
        _id(),
        _mailbox(),
        sa.Column("folder_id", sa.Uuid(), sa.ForeignKey("posta_folders.id"), nullable=False),
        sa.Column("uidvalidity", sa.String(40), nullable=False),
        sa.Column("uid", sa.BigInteger(), nullable=False),
        sa.Column("reason", sa.String(200), nullable=False),
        _when("created_at"),
        sa.UniqueConstraint("folder_id", "uidvalidity", "uid", name="uq_posta_skipped"),
    )
    op.create_index("ix_posta_skipped_mailbox_id", "posta_skipped", ["mailbox_id"])
    op.create_table(
        "posta_messages",
        _id(),
        _mailbox(),
        sa.Column("folder_label", sa.String(300), nullable=False),
        sa.Column("sha256", sa.String(64), nullable=False),
        sa.Column("size", sa.BigInteger(), nullable=False),
        sa.Column("direction", sa.String(3), nullable=False),
        sa.Column("kind", sa.String(12), nullable=False),
        sa.Column("receipt_type", sa.String(40)),
        sa.Column("message_id", sa.String(500), nullable=False),
        sa.Column("related_id", sa.String(500)),
        *(
            sa.Column(name, sa.Text(), nullable=False)
            for name in ("subject", "sender", "recipients", "copies", "body_text")
        ),
        sa.Column("attachment_count", sa.Integer(), nullable=False),
        sa.Column("readable", sa.Boolean(), nullable=False),
        sa.Column("search_text", sa.Text(), nullable=False),
        _when("sent_at"),
        _when("archived_at"),
        _when("deleted_at", True),
        sa.Column("deleted_by_id", sa.Integer(), sa.ForeignKey(USERS, ondelete="SET NULL")),
        sa.Column("delete_reason", sa.String(500)),
        _when("purge_after", True),
        _when("purged_at", True),
        sa.UniqueConstraint("mailbox_id", "sha256", name="uq_posta_message_content"),
        sa.CheckConstraint("direction IN ('in','out')", name="ck_posta_message_direction"),
        sa.CheckConstraint(
            "(deleted_at IS NULL) = (purge_after IS NULL)", name="ck_posta_message_trash"
        ),
    )
    op.create_index("ix_posta_messages_list", "posta_messages", ["mailbox_id", "sent_at"])
    op.create_index("ix_posta_messages_related", "posta_messages", ["mailbox_id", "related_id"])
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")
    op.create_index(
        "ix_posta_messages_search",
        "posta_messages",
        ["search_text"],
        postgresql_using="gin",
        postgresql_ops={"search_text": "gin_trgm_ops"},
    )
    op.create_index(
        "ix_posta_messages_purge",
        "posta_messages",
        ["purge_after"],
        postgresql_where=sa.text("purge_after IS NOT NULL AND purged_at IS NULL"),
    )
    op.create_table(
        "posta_attachments",
        _id(),
        sa.Column("message_id", sa.Uuid(), sa.ForeignKey("posta_messages.id"), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("filename", sa.Text(), nullable=False),
        sa.Column("content_type", sa.String(200), nullable=False),
        sa.Column("size", sa.BigInteger(), nullable=False),
        sa.Column("text_content", sa.Text(), nullable=False),
        sa.UniqueConstraint("message_id", "position", name="uq_posta_attachment"),
    )
    op.create_table(
        "posta_access",
        sa.Column(
            "mailbox_id", sa.Uuid(), sa.ForeignKey("posta_mailboxes.id"), primary_key=True
        ),
        sa.Column(
            "user_id", sa.Integer(), sa.ForeignKey(USERS, ondelete="CASCADE"), primary_key=True
        ),
        sa.Column("can_delete", sa.Boolean(), nullable=False),
    )
    op.create_table(
        "posta_events",
        _id(),
        sa.Column("actor_id", sa.Integer(), sa.ForeignKey(USERS, ondelete="SET NULL")),
        sa.Column("actor_name", sa.String(255), nullable=False),
        sa.Column("action", sa.String(40), nullable=False),
        _mailbox(True),
        sa.Column("message_id", sa.Uuid(), sa.ForeignKey("posta_messages.id")),
        sa.Column("detail", sa.JSON(), nullable=False),
        _when("created_at"),
    )
    op.create_index("ix_posta_events_message_id", "posta_events", ["message_id"])


def downgrade():
    for table in (
        "posta_events",
        "posta_access",
        "posta_attachments",
        "posta_messages",
        "posta_skipped",
        "posta_folders",
        "posta_mailboxes",
    ):
        op.drop_table(table)
    op.drop_column("application_users", "module_posta")
