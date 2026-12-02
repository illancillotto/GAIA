"""Store cumulative financial notices and their source and recipient relationships."""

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
    for model in _TABLES:
        model.__table__.create(op.get_bind())


def downgrade():
    notice = CumulativeNotice.__table__
    if op.get_bind().execute(notice.select().limit(1)).first():
        raise RuntimeError("Sono presenti avvisi cumulativi")
    for model in reversed(_TABLES):
        model.__table__.drop(op.get_bind())
