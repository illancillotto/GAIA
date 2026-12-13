"""Presenze: mail di avviso anomalia dalla console GATE e email per gli avvisi."""

import sqlalchemy as sa

from alembic import op

revision = "20261210_1400"
down_revision = "20261210_1000"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "presenze_notice_contacts",
        sa.Column(
            "application_user_id",
            sa.Integer(),
            sa.ForeignKey("application_users.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("email", sa.String(255), nullable=False),
        sa.Column("updated_by_user_id", sa.Integer(), nullable=True),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_table(
        "presenze_anomaly_emails",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "collaborator_id",
            sa.Uuid(),
            sa.ForeignKey("presenze_collaborators.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("work_date", sa.Date(), nullable=False),
        sa.Column("record_id", sa.Uuid(), nullable=False),
        sa.Column("to_email", sa.String(255), nullable=False),
        sa.Column("subject", sa.String(255), nullable=False),
        sa.Column("text_body", sa.Text(), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("requested_by_user_id", sa.Integer(), nullable=True),
        sa.Column("gate_action_id", sa.String(64), nullable=False, unique=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index(
        "ix_presenze_anomaly_emails_collaborator_id", "presenze_anomaly_emails", ["collaborator_id"]
    )


def downgrade():
    op.drop_index(
        "ix_presenze_anomaly_emails_collaborator_id", table_name="presenze_anomaly_emails"
    )
    op.drop_table("presenze_anomaly_emails")
    op.drop_table("presenze_notice_contacts")
