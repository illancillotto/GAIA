"""Contributi di scarico: annualita, superfici, riparti e avvisi."""

import sqlalchemy as sa

from alembic import op

revision = "20261207_1000"
down_revision = "20261202_1200"
branch_labels = None
depends_on = None

TABLES = [
    "ruolo_scarichi_years",
    "ruolo_scarichi_indexes",
    "ruolo_scarichi_payers",
    "ruolo_scarichi_imports",
    "ruolo_scarichi_areas",
    "ruolo_scarichi_runs",
    "ruolo_scarichi_run_payers",
    "ruolo_scarichi_notices",
    "ruolo_scarichi_notice_positions",
    "ruolo_scarichi_audit",
]


def upgrade():
    op.create_table(
        "ruolo_scarichi_years",
        sa.Column("year", sa.Integer(), autoincrement=False, nullable=False),
        sa.Column("closed", sa.Boolean(), nullable=False),
        sa.Column("amount", sa.Numeric(precision=14, scale=2), nullable=True),
        sa.Column("amount_source", sa.Text(), nullable=True),
        sa.Column("act_reference", sa.Text(), nullable=True),
        sa.Column("notice_text", sa.Text(), nullable=True),
        sa.Column("payment_text", sa.Text(), nullable=True),
        sa.Column("notices_cleared", sa.Boolean(), nullable=False),
        sa.Column("clearance_note", sa.Text(), nullable=True),
        sa.PrimaryKeyConstraint("year"),
    )
    op.create_table(
        "ruolo_scarichi_audit",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("year", sa.Integer(), nullable=True),
        sa.Column("action", sa.String(length=40), nullable=False),
        sa.Column("entity", sa.String(length=80), nullable=False),
        sa.Column("before", sa.JSON(), nullable=True),
        sa.Column("after", sa.JSON(), nullable=True),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("actor_id", sa.Integer(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["actor_id"],
            ["application_users.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_ruolo_scarichi_audit_year"), "ruolo_scarichi_audit", ["year"], unique=False
    )
    op.create_table(
        "ruolo_scarichi_imports",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("year", sa.Integer(), nullable=False),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column("content", sa.LargeBinary(), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("parsed", sa.JSON(), nullable=False),
        sa.Column("actor_id", sa.Integer(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["actor_id"],
            ["application_users.id"],
        ),
        sa.ForeignKeyConstraint(
            ["year"],
            ["ruolo_scarichi_years.year"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("year", "sha256"),
    )
    op.create_index(
        op.f("ix_ruolo_scarichi_imports_year"), "ruolo_scarichi_imports", ["year"], unique=False
    )
    op.create_table(
        "ruolo_scarichi_indexes",
        sa.Column("year", sa.Integer(), nullable=False),
        sa.Column("kind", sa.String(length=16), nullable=False),
        sa.Column("code", sa.String(length=120), nullable=False),
        sa.Column("value", sa.Numeric(precision=12, scale=6), nullable=False),
        sa.Column("source", sa.Text(), nullable=True),
        sa.Column("verified", sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(
            ["year"],
            ["ruolo_scarichi_years.year"],
        ),
        sa.PrimaryKeyConstraint("year", "kind", "code"),
    )
    op.create_table(
        "ruolo_scarichi_notices",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tax_code", sa.String(length=16), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("total", sa.Numeric(precision=14, scale=2), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("template_version", sa.String(length=32), nullable=False),
        sa.Column("pdf", sa.LargeBinary(), nullable=False),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column("protocol_reference", sa.String(length=160), nullable=True),
        sa.Column("cancel_reason", sa.Text(), nullable=True),
        sa.Column("actor_id", sa.Integer(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["actor_id"],
            ["application_users.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_ruolo_scarichi_notices_tax_code"),
        "ruolo_scarichi_notices",
        ["tax_code"],
        unique=False,
    )
    op.create_table(
        "ruolo_scarichi_payers",
        sa.Column("year", sa.Integer(), nullable=False),
        sa.Column("tax_code", sa.String(length=16), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("subject_id", sa.Uuid(), nullable=True),
        sa.Column("pec", sa.String(length=255), nullable=True),
        sa.Column("address", sa.String(length=255), nullable=True),
        sa.Column("city", sa.String(length=120), nullable=True),
        sa.Column("cap", sa.String(length=10), nullable=True),
        sa.Column("hold_reason", sa.Text(), nullable=True),
        sa.Column("requested_amount", sa.Numeric(precision=14, scale=2), nullable=True),
        sa.Column("requested_reference", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(
            ["subject_id"],
            ["ana_subjects.id"],
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["year"],
            ["ruolo_scarichi_years.year"],
        ),
        sa.PrimaryKeyConstraint("year", "tax_code"),
    )
    op.create_index(
        op.f("ix_ruolo_scarichi_payers_subject_id"),
        "ruolo_scarichi_payers",
        ["subject_id"],
        unique=False,
    )
    op.create_table(
        "ruolo_scarichi_runs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("year", sa.Integer(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("rules_version", sa.String(length=32), nullable=False),
        sa.Column("input_hash", sa.String(length=64), nullable=False),
        sa.Column("amount", sa.Numeric(precision=14, scale=2), nullable=False),
        sa.Column("weighted_total", sa.Numeric(precision=28, scale=10), nullable=False),
        sa.Column("allocated", sa.Numeric(precision=14, scale=2), nullable=False),
        sa.Column("inputs", sa.JSON(), nullable=False),
        sa.Column("anomalies", sa.JSON(), nullable=False),
        sa.Column("reconciliation", sa.JSON(), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("actor_id", sa.Integer(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["actor_id"],
            ["application_users.id"],
        ),
        sa.ForeignKeyConstraint(
            ["year"],
            ["ruolo_scarichi_years.year"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("year", "version"),
    )
    op.create_index(
        op.f("ix_ruolo_scarichi_runs_year"), "ruolo_scarichi_runs", ["year"], unique=False
    )
    op.create_table(
        "ruolo_scarichi_areas",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("lineage_id", sa.Uuid(), nullable=False),
        sa.Column("year", sa.Integer(), nullable=False),
        sa.Column("tax_code", sa.String(length=16), nullable=False),
        sa.Column("category", sa.String(length=120), nullable=False),
        sa.Column("basin", sa.String(length=120), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("surface", sa.Numeric(precision=16, scale=4), nullable=False),
        sa.Column("municipality", sa.String(length=120), nullable=True),
        sa.Column("references", sa.JSON(), nullable=False),
        sa.Column("provenance", sa.String(length=32), nullable=False),
        sa.Column("source_year", sa.Integer(), nullable=True),
        sa.Column("import_id", sa.Uuid(), nullable=True),
        sa.Column("source_row", sa.Integer(), nullable=True),
        sa.Column("verified", sa.Boolean(), nullable=False),
        sa.Column("excluded_reason", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(
            ["import_id"],
            ["ruolo_scarichi_imports.id"],
        ),
        sa.ForeignKeyConstraint(
            ["year"],
            ["ruolo_scarichi_years.year"],
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_ruolo_scarichi_areas_import_id"),
        "ruolo_scarichi_areas",
        ["import_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_ruolo_scarichi_areas_lineage_id"),
        "ruolo_scarichi_areas",
        ["lineage_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_ruolo_scarichi_areas_tax_code"), "ruolo_scarichi_areas", ["tax_code"], unique=False
    )
    op.create_index(
        op.f("ix_ruolo_scarichi_areas_year"), "ruolo_scarichi_areas", ["year"], unique=False
    )
    op.create_table(
        "ruolo_scarichi_notice_positions",
        sa.Column("notice_id", sa.Uuid(), nullable=False),
        sa.Column("year", sa.Integer(), nullable=False),
        sa.Column("run_id", sa.Uuid(), nullable=False),
        sa.Column("amount", sa.Numeric(precision=14, scale=2), nullable=False),
        sa.Column("active_key", sa.String(length=32), nullable=True),
        sa.ForeignKeyConstraint(
            ["notice_id"],
            ["ruolo_scarichi_notices.id"],
        ),
        sa.ForeignKeyConstraint(
            ["run_id"],
            ["ruolo_scarichi_runs.id"],
        ),
        sa.ForeignKeyConstraint(
            ["year"],
            ["ruolo_scarichi_years.year"],
        ),
        sa.PrimaryKeyConstraint("notice_id", "year"),
        sa.UniqueConstraint("active_key"),
    )
    op.create_table(
        "ruolo_scarichi_run_payers",
        sa.Column("run_id", sa.Uuid(), nullable=False),
        sa.Column("tax_code", sa.String(length=16), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("surface", sa.Numeric(precision=18, scale=4), nullable=False),
        sa.Column("weighted", sa.Numeric(precision=28, scale=10), nullable=False),
        sa.Column("amount", sa.Numeric(precision=14, scale=2), nullable=False),
        sa.Column("recipient", sa.JSON(), nullable=False),
        sa.Column("lines", sa.JSON(), nullable=False),
        sa.ForeignKeyConstraint(
            ["run_id"],
            ["ruolo_scarichi_runs.id"],
        ),
        sa.PrimaryKeyConstraint("run_id", "tax_code"),
    )
    op.create_index(
        op.f("ix_ruolo_scarichi_run_payers_tax_code"),
        "ruolo_scarichi_run_payers",
        ["tax_code"],
        unique=False,
    )


def downgrade():
    for name in reversed(TABLES):
        op.drop_table(name)
