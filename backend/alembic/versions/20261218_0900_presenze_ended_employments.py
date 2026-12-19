"""Last day of the ended INAZ employments."""

from sqlalchemy import inspect

from alembic import op
from app.modules.presenze.ended_employment_models import PresenzeEndedEmployment

revision = "20261218_0900"
down_revision = "20261217_1500"
branch_labels = None
depends_on = None


def upgrade():
    PresenzeEndedEmployment.__table__.create(op.get_bind(), checkfirst=True)


def downgrade():
    # The rows are a copy of INAZ: the next HR reading fills them again.
    bind = op.get_bind()
    if PresenzeEndedEmployment.__tablename__ in inspect(bind).get_table_names():
        PresenzeEndedEmployment.__table__.drop(bind)
