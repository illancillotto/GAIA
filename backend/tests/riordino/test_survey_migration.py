"""The survey migration: same schema as the models, and no silent loss of data on downgrade."""

from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from uuid import uuid4

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from ruolo.poste_dispatch_fixtures import dispatch_engine
from sqlalchemy import inspect, text

FILE = Path(__file__).parents[2] / "alembic/versions/20261218_1200_riordino_survey.py"
TABLES = {
    "riordino_surveys",
    "riordino_survey_parcels",
    "riordino_survey_contacts",
    "riordino_survey_contact_parcels",
    "riordino_survey_declarations",
}


def _migration():
    spec = spec_from_file_location("riordino_survey_migration", FILE)
    module = module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def connection():
    """The outbox as it was before the migration."""
    engine = dispatch_engine()
    with engine.begin() as connection:
        connection.execute(text("PRAGMA foreign_keys=OFF"))
        connection.execute(
            text("CREATE TABLE IF NOT EXISTS cat_particelle (id CHAR(32) PRIMARY KEY)")
        )
        with Operations.context(MigrationContext.configure(connection)):
            _drop_surveys(connection)
            yield connection
    engine.dispose()


def _drop_surveys(connection):
    for table in TABLES - {"riordino_surveys", "riordino_survey_contacts"}:
        connection.execute(text(f"CREATE TABLE IF NOT EXISTS {table} (id INTEGER)"))
    _migration().downgrade()


def _state(connection):
    inspector = inspect(connection)
    columns = {column["name"] for column in inspector.get_columns("ruolo_poste_dispatch_items")}
    return TABLES & set(inspector.get_table_names()), "riordino_contact_id" in columns


def test_upgrade_and_downgrade(connection):
    assert _state(connection) == (set(), False)
    _migration().upgrade()
    assert _state(connection) == (TABLES, True)
    _migration().downgrade()
    assert _state(connection) == (set(), False)


def test_downgrade_is_refused_when_surveys_exist(connection):
    _migration().upgrade()
    connection.execute(
        text(
            "INSERT INTO riordino_surveys (id, title, district_code, letter_area, letter_config,"
            " declaration_config, created_by) VALUES (:id, 'Prova', '28', '[]', '{}', '{}', 1)"
        ),
        {"id": uuid4().hex},
    )
    with pytest.raises(RuntimeError, match="downgrade rifiutato"):
        _migration().downgrade()
    assert _state(connection) == (TABLES, True)
