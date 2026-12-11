"""PostgreSQL-only guarantees: the partial unique index and the per-year confirmation lock."""

import os
from pathlib import Path
from uuid import uuid4

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.util import load_python_file
from sqlalchemy import create_engine, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.schema import CreateSchema, DropSchema

import app.db.base  # noqa: F401 - registers every model referenced by the foreign keys
from app.core.database import Base
from app.modules.ruolo.crea_avviso.confirmation import lock_year
from app.modules.ruolo.crea_avviso.models import RuoloCreatedNotice, RuoloNoticeRate

from .fixtures_parcels import add_subject, add_user


def _dependencies():
    """Tables our two tables reference, transitively; the whole metadata does not build on PG."""
    pending = [RuoloCreatedNotice.__table__, RuoloNoticeRate.__table__]
    seen = {}
    while pending:
        for key in pending.pop().foreign_keys:
            table = key.column.table
            if table.name not in seen:
                seen[table.name] = table
                pending.append(table)
    return [table for table in Base.metadata.sorted_tables if table.name in seen]


@pytest.fixture
def pg_engine():
    url = os.getenv("GAIA_TEST_POSTGRES_URL")
    if not url:
        pytest.skip("GAIA_TEST_POSTGRES_URL non configurato")
    admin = create_engine(url)
    schema = f"crea_avviso_{uuid4().hex}"
    with admin.begin() as connection:
        connection.execute(CreateSchema(schema))
    engine = create_engine(url, connect_args={"options": f"-csearch_path={schema},public"})
    try:
        Base.metadata.create_all(engine, tables=_dependencies(), checkfirst=False)
        versions = str(Path(__file__).parents[3] / "alembic" / "versions")
        with (
            engine.begin() as connection,
            Operations.context(MigrationContext.configure(connection)),
        ):
            for name in (
                "20261210_1800_ruolo_crea_avviso.py",
                "20261211_1700_ruolo_crea_avviso_tariffe.py",
            ):
                load_python_file(versions, name).upgrade()
        yield engine
    finally:
        engine.dispose()
        with admin.begin() as connection:
            connection.execute(DropSchema(schema, cascade=True))
        admin.dispose()


def _draft(db, subject, user, status="draft"):
    db.add(
        RuoloCreatedNotice(
            anno_tributario=2025,
            subject_id=subject.id,
            codice_fiscale="RSSMRA80A01H501U",
            status=status,
            input_json={},
            calculation_json={},
            totale=0,
            created_by=user.id,
        )
    )
    db.flush()


def test_one_active_draft_per_tax_code_and_year(pg_engine):
    with Session(pg_engine) as db:
        user = add_user(db)
        subject = add_subject(db)
        _draft(db, subject, user, status="discarded")
        _draft(db, subject, user)
        with pytest.raises(IntegrityError):
            _draft(db, subject, user, status="confirmed")


def test_the_year_lock_runs_on_postgresql(pg_engine):
    with Session(pg_engine) as db:
        lock_year(db, 2025)
        held = db.execute(
            text("SELECT count(*) FROM pg_locks WHERE locktype = 'advisory' AND granted")
        ).scalar_one()
        assert held >= 1
        count = db.execute(text("SELECT count(*) FROM ruolo_crea_avviso_rates")).scalar_one()
        assert count == 15
