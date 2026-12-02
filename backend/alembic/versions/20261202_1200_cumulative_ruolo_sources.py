"""Allow a cumulative position to refer directly to the imported Ruolo avviso."""

import sqlalchemy as sa

from alembic import op

revision = "20261202_1200"
down_revision = "20261202_1000"
branch_labels = None
depends_on = None

TABLE = "ruolo_cumulative_positions"


def upgrade():
    with op.batch_alter_table(TABLE) as batch:
        batch.alter_column("source_id", existing_type=sa.Uuid(), nullable=True)


def downgrade():
    has_imported = op.get_bind().scalar(
        sa.text("SELECT 1 FROM ruolo_cumulative_positions WHERE source_id IS NULL LIMIT 1")
    )
    if has_imported:
        raise RuntimeError("Sono presenti posizioni cumulative importate dal Ruolo")
    with op.batch_alter_table(TABLE) as batch:
        batch.alter_column("source_id", existing_type=sa.Uuid(), nullable=False)
