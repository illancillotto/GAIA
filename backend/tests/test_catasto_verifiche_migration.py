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
    CatVerificaTerritoriale,
    CatVerificaTerritorialeEvento,
)

MIGRATION = "20261212_1300_catasto_verifiche_territoriali.py"


def _referenced_tables(metadata: MetaData) -> None:
    Table("application_users", metadata, Column("id", Integer, primary_key=True))
    Table("cat_particelle", metadata, Column("id", Uuid, primary_key=True))
    Table("ruolo_parcel_control_cases", metadata, Column("id", Uuid, primary_key=True))


def _roundtrip(engine) -> None:
    metadata = MetaData()
    _referenced_tables(metadata)
    metadata.create_all(engine)
    migration = load_python_file(str(Path(__file__).parents[1] / "alembic" / "versions"), MIGRATION)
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


def test_sqlite_roundtrip():
    engine = create_engine("sqlite://")
    _roundtrip(engine)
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
