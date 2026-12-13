"""Classify non-tax registered mails and link Riordino mails to registry subjects."""

import sqlalchemy as sa

from alembic import op

revision = "20261209_1000"
down_revision = "20261207_1000"
branch_labels = None
depends_on = None

MAILS = "ruolo_tributi_registered_mails"
LINKS = "riordino_registered_mail_links"


def upgrade():
    with op.batch_alter_table(MAILS) as batch:
        batch.add_column(sa.Column("category", sa.String(length=40), nullable=True))
        batch.add_column(sa.Column("category_reason", sa.Text(), nullable=True))
        batch.add_column(sa.Column("category_updated_by", sa.Integer(), nullable=True))
        batch.add_column(
            sa.Column("category_updated_at", sa.DateTime(timezone=True), nullable=True)
        )
        batch.create_index("ix_ruolo_tributi_registered_mails_category", ["category"])
    op.create_table(
        LINKS,
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "registered_mail_id",
            sa.Uuid(),
            sa.ForeignKey(f"{MAILS}.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("subject_id", sa.Uuid(), sa.ForeignKey("ana_subjects.id"), nullable=False),
        sa.Column("link_source", sa.String(length=20), nullable=False),
        sa.Column(
            "created_by", sa.Integer(), sa.ForeignKey("application_users.id"), nullable=False
        ),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index(f"ix_{LINKS}_subject_id", LINKS, ["subject_id"])


def downgrade():
    op.drop_index(f"ix_{LINKS}_subject_id", table_name=LINKS)
    op.drop_table(LINKS)
    with op.batch_alter_table(MAILS) as batch:
        batch.drop_index("ix_ruolo_tributi_registered_mails_category")
        batch.drop_column("category_updated_at")
        batch.drop_column("category_updated_by")
        batch.drop_column("category_reason")
        batch.drop_column("category")
