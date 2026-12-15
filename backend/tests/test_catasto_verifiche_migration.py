"""Migration della verifica territoriale: andata, ritorno e colonne allineate al modello."""

from __future__ import annotations

import os
from pathlib import Path

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.util import load_python_file
from sqlalchemy import Column, Integer, MetaData, Table, Uuid, create_engine, inspect, text

from app.modules.catasto.verifiche.models import (
    CatAccorpamento,
    CatVerificaTerritoriale,
    CatVerificaTerritorialeEvento,
)

MIGRATION = "20261212_1300_catasto_verifiche_territoriali.py"
MIGRATION_ACCORPAMENTI = "20261215_1900_catasto_accorpamenti.py"
VERSIONS = str(Path(__file__).parents[1] / "alembic" / "versions")


def _referenced_tables(metadata: MetaData) -> None:
    Table("application_users", metadata, Column("id", Integer, primary_key=True))
    Table("cat_particelle", metadata, Column("id", Uuid, primary_key=True))
    Table("ruolo_parcel_control_cases", metadata, Column("id", Uuid, primary_key=True))


def _roundtrip(engine) -> None:
    metadata = MetaData()
    _referenced_tables(metadata)
    metadata.create_all(engine)
    migration = load_python_file(VERSIONS, MIGRATION)
    assert (migration.revision, migration.down_revision) == ("20261212_1300", "20261212_1000")
    with engine.begin() as connection, Operations.context(MigrationContext.configure(connection)):
        migration.upgrade()
        for model in (CatVerificaTerritoriale, CatVerificaTerritorialeEvento):
            columns = {
                column["name"] for column in inspect(connection).get_columns(model.__tablename__)
            }
            assert columns == set(model.__table__.columns.keys())
        migration.downgrade()
        assert "cat_verifiche_territoriali" not in inspect(connection).get_table_names()
        migration.upgrade()
        assert "cat_verifiche_territoriali_eventi" in inspect(connection).get_table_names()


def _roundtrip_accorpamenti(engine) -> None:
    metadata = MetaData()
    for name in ("cat_particelle", "catasto_documents"):
        Table(name, metadata, Column("id", Uuid, primary_key=True))
    metadata.create_all(engine)
    migration = load_python_file(VERSIONS, MIGRATION_ACCORPAMENTI)
    assert (migration.revision, migration.down_revision) == ("20261215_1900", "20261214_1700")
    table = CatAccorpamento.__table__
    with engine.begin() as connection, Operations.context(MigrationContext.configure(connection)):
        migration.upgrade()
        inspector = inspect(connection)
        columns = {
            column["name"]: column["nullable"] for column in inspector.get_columns(table.name)
        }
        assert columns == {column.name: column.nullable for column in table.columns}
        indexes = {index["name"] for index in inspector.get_indexes(table.name)}
        assert {index.name for index in table.indexes} <= indexes
        migration.downgrade()
        assert table.name not in inspect(connection).get_table_names()


def test_sqlite_roundtrip():
    engine = create_engine("sqlite://")
    _roundtrip(engine)
    engine.dispose()


def test_sqlite_roundtrip_accorpamenti():
    engine = create_engine("sqlite://")
    _roundtrip_accorpamenti(engine)
    engine.dispose()


@pytest.mark.postgres
def test_postgres_roundtrip():
    url = os.getenv("VERIFICHE_TEST_POSTGRES_URL")
    if not url:
        pytest.skip("Richiede PostgreSQL isolato: VERIFICHE_TEST_POSTGRES_URL")
    engine = create_engine(url)
    assert engine.url.database == "verifiche_territoriali_test", "Solo database sintetico isolato"
    with engine.begin() as connection:
        connection.execute(text("DROP SCHEMA IF EXISTS public CASCADE"))
        connection.execute(text("CREATE SCHEMA public"))
    _roundtrip(engine)
    engine.dispose()
