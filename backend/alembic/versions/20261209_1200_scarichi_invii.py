"""Invio avvisi scarichi: numero avviso, allegati e registro avvisi."""

import sqlalchemy as sa

from alembic import op

revision = "20261209_1200"
down_revision = "20261209_1000"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("ruolo_scarichi_payers") as batch:
        batch.add_column(sa.Column("province", sa.String(length=2), nullable=True))
    with op.batch_alter_table("ruolo_scarichi_notices") as batch:
        batch.add_column(sa.Column("notice_number", sa.String(length=40), nullable=True))
        batch.add_column(sa.Column("emission_year", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("progressive", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("register_document_id", sa.Uuid(), nullable=True))
        batch.create_foreign_key(
            "fk_scarichi_notice_register_document",
            "ruolo_notice_documents",
            ["register_document_id"],
            ["id"],
        )
        batch.create_index(
            "ix_ruolo_scarichi_notices_register_document_id", ["register_document_id"]
        )
        batch.create_unique_constraint(
            "uq_scarichi_notice_progressive", ["emission_year", "progressive"]
        )
        batch.create_unique_constraint("uq_scarichi_notice_number", ["notice_number"])
    op.create_table(
        "ruolo_scarichi_attachments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("year", sa.Integer(), nullable=False),
        sa.Column("tax_code", sa.String(length=16), nullable=True),
        sa.Column("kind", sa.String(length=16), nullable=False),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("source_archive", sa.String(length=255), nullable=True),
        sa.Column("content", sa.LargeBinary(), nullable=False),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("pages", sa.Integer(), nullable=False),
        sa.Column("match_method", sa.String(length=16), nullable=True),
        sa.Column("match_note", sa.Text(), nullable=True),
        sa.Column("superseded_by", sa.Uuid(), nullable=True),
        sa.Column("actor_id", sa.Integer(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(["year"], ["ruolo_scarichi_years.year"]),
        sa.ForeignKeyConstraint(["superseded_by"], ["ruolo_scarichi_attachments.id"]),
        sa.ForeignKeyConstraint(["actor_id"], ["application_users.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("year", "sha256", name="uq_scarichi_attachment_sha"),
    )
    op.create_index("ix_ruolo_scarichi_attachments_year", "ruolo_scarichi_attachments", ["year"])
    op.create_index(
        "ix_ruolo_scarichi_attachments_tax_code", "ruolo_scarichi_attachments", ["tax_code"]
    )
    op.create_table(
        "ruolo_scarichi_notice_attachments",
        sa.Column("notice_id", sa.Uuid(), nullable=False),
        sa.Column("attachment_id", sa.Uuid(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["notice_id"], ["ruolo_scarichi_notices.id"]),
        sa.ForeignKeyConstraint(["attachment_id"], ["ruolo_scarichi_attachments.id"]),
        sa.PrimaryKeyConstraint("notice_id", "attachment_id"),
    )


def downgrade():
    op.drop_table("ruolo_scarichi_notice_attachments")
    op.drop_index("ix_ruolo_scarichi_attachments_tax_code", "ruolo_scarichi_attachments")
    op.drop_index("ix_ruolo_scarichi_attachments_year", "ruolo_scarichi_attachments")
    op.drop_table("ruolo_scarichi_attachments")
    with op.batch_alter_table("ruolo_scarichi_notices") as batch:
        batch.drop_constraint("uq_scarichi_notice_number", type_="unique")
        batch.drop_constraint("uq_scarichi_notice_progressive", type_="unique")
        batch.drop_index("ix_ruolo_scarichi_notices_register_document_id")
        batch.drop_constraint("fk_scarichi_notice_register_document", type_="foreignkey")
        for column in ("register_document_id", "progressive", "emission_year", "notice_number"):
            batch.drop_column(column)
    with op.batch_alter_table("ruolo_scarichi_payers") as batch:
        batch.drop_column("province")
