"""Store cumulative financial notices and their source and recipient relationships."""

import sqlalchemy as sa

from alembic import op
from app.modules.ruolo.notice_cumulative_models import (
    CumulativeNotice,
    CumulativePosition,
    CumulativeQualification,
    CumulativeRecipient,
)

revision = "20261202_1000"
down_revision = "20261201_1215"
branch_labels = None
depends_on = None

_TABLES = (CumulativeNotice, CumulativePosition, CumulativeRecipient, CumulativeQualification)


def upgrade():
    connection = op.get_bind()
    for model in _TABLES:
        model.__table__.create(connection)
    with op.batch_alter_table(CumulativePosition.__tablename__) as batch:
        batch.alter_column("source_id", existing_type=sa.Uuid(), nullable=False)
    if connection.dialect.name == "postgresql":
        connection.exec_driver_sql("""
            DO $$
            BEGIN
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'communications_worker') THEN
                    GRANT SELECT (avviso_id, payment_id) ON ruolo_cumulative_positions
                    TO communications_worker;
                END IF;
            END $$;
        """)


def downgrade():
    notice = CumulativeNotice.__table__
    if op.get_bind().execute(notice.select().limit(1)).first():
        raise RuntimeError("Sono presenti avvisi cumulativi")
    for model in reversed(_TABLES):
        model.__table__.drop(op.get_bind())
