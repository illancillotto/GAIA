"""Exercise the migration, its constraints and the identity swap on PostgreSQL."""

from datetime import date
from pathlib import Path
from uuid import uuid4

import pytest
import test_presenze_operations_postgres as operations_tests
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.util import load_python_file
from sqlalchemy import inspect
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.modules.presenze.ended_employment_models import PresenzeEndedEmployment
from app.modules.presenze.models import PresenzeCollaborator
from app.modules.presenze.previous_employment_models import PresenzePreviousEmployment

operations_engine = operations_tests.operations_engine
pytestmark = pytest.mark.postgres


def test_migration_constraints_and_safe_rollback(operations_engine):
    migration = load_python_file(
        str(Path(__file__).parents[1] / "alembic/versions"),
        "20261211_1800_presenze_previous_employments.py",
    )

    def run(step):
        with operations_engine.begin() as conn:
            with Operations.context(MigrationContext.configure(conn)):
                step()

    run(migration.upgrade)
    run(migration.upgrade)
    old, new = uuid4(), uuid4()
    with Session(operations_engine) as db:
        db.add_all(
            PresenzeCollaborator(id=key, employee_code=code, name="Synthetic")
            for key, code in ((old, "synthetic-1"), (new, "synthetic-2"))
        )
        db.commit()
        link = dict(
            collaborator_id=old,
            successor_collaborator_id=new,
            application_user_id=1,
            ended_on=date(2026, 10, 31),
            successor_started_on=date(2026, 11, 10),
            reason="Synthetic",
            changed_by_user_id=1,
        )
        for wrong in (
            dict(successor_started_on=date(2026, 10, 31)),
            dict(successor_collaborator_id=old),
            dict(successor_collaborator_id=uuid4()),
            dict(application_user_id=987654),
        ):
            db.add(PresenzePreviousEmployment(**(link | wrong)))
            with pytest.raises(IntegrityError):
                db.flush()
            db.rollback()
        db.add(PresenzePreviousEmployment(**link))
        db.commit()
    with pytest.raises(RuntimeError, match="Reconcile"):
        run(migration.downgrade)
    with Session(operations_engine) as db:
        db.delete(db.get(PresenzePreviousEmployment, old))
        db.commit()
    run(migration.downgrade)
    run(migration.downgrade)
    assert "presenze_previous_employments" not in inspect(operations_engine).get_table_names()


def test_ended_employments_migration_follows_the_collaborator(operations_engine):
    migration = load_python_file(
        str(Path(__file__).parents[1] / "alembic/versions"),
        "20261218_0900_presenze_ended_employments.py",
    )

    def run(step):
        with operations_engine.begin() as conn:
            with Operations.context(MigrationContext.configure(conn)):
                step()

    run(migration.upgrade)
    with Session(operations_engine) as db:
        person = PresenzeCollaborator(employee_code="synthetic-ended", name="Synthetic")
        db.add(person)
        db.flush()
        db.add(PresenzeEndedEmployment(collaborator_id=person.id, ended_on=date(2026, 11, 30)))
        db.commit()
        db.delete(person)
        db.commit()
        assert db.query(PresenzeEndedEmployment).count() == 0
    run(migration.downgrade)
    assert "presenze_ended_employments" not in inspect(operations_engine).get_table_names()
