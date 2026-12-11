"""Ended INAZ employments linked to the person's current one."""

from sqlalchemy import func, inspect, select

from alembic import op
from app.modules.presenze.previous_employment_models import PresenzePreviousEmployment

revision = "20261211_1800"
down_revision = "20261211_1700"
branch_labels = None
depends_on = None


def upgrade():
    PresenzePreviousEmployment.__table__.create(op.get_bind(), checkfirst=True)


def downgrade():
    bind = op.get_bind()
    table = PresenzePreviousEmployment.__table__
    if table.name in inspect(bind).get_table_names():
        if bind.scalar(select(func.count()).select_from(table)):
            raise RuntimeError("Reconcile previous employments before downgrade")
        table.drop(bind)
