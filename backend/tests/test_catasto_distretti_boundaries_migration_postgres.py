from __future__ import annotations

import os
import uuid
from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.util import load_python_file
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Connection, Engine
from sqlalchemy.schema import CreateSchema, DropSchema

pytestmark = pytest.mark.postgres

SQUARE = "POLYGON((8 39,9 39,9 40,8 40,8 39))"
# Centro e raggio: un cerchio fitto obbliga a dividere il confine in piu tratti.
CIRCLE = "ST_Multi(ST_Buffer(ST_SetSRID(ST_MakePoint(8.5, 39.5), 4326), 0.2, 400))"


def _run_migration(connection: Connection, filename: str, operation_name: str) -> None:
    versions = Path(__file__).resolve().parents[1] / "alembic" / "versions"
    with Operations.context(MigrationContext.configure(connection)):
        getattr(load_python_file(str(versions), filename), operation_name)()


def _migrate(connection: Connection, operation_name: str) -> None:
    _run_migration(connection, "20261212_0900_catasto_distretti_boundary_tables.py", operation_name)


def _insert_district(connection: Connection, num: str, geometry_sql: str) -> uuid.UUID:
    district_id = uuid.uuid4()
    connection.execute(
        text(
            "INSERT INTO cat_distretti (id, num_distretto, nome_distretto, attivo, geometry) "
            f"VALUES (:id, :num, :name, true, {geometry_sql})"
        ),
        {"id": district_id, "num": num, "name": f"Distretto {num}"},
    )
    return district_id


def _square(wkt: str = SQUARE) -> str:
    return f"ST_Multi(ST_GeomFromText('{wkt}', 4326))"


def _boundary_matches(connection: Connection, district_id: uuid.UUID) -> bool:
    return bool(
        connection.execute(
            text(
                "SELECT ST_Equals(b.geometry, ST_Boundary(d.geometry)) "
                "FROM cat_distretti_boundaries b JOIN cat_distretti d USING (id) WHERE id = :id"
            ),
            {"id": district_id},
        ).scalar_one()
    )


def _parts(connection: Connection, district_id: uuid.UUID) -> tuple[int, float]:
    count, difference = connection.execute(
        text(
            "SELECT count(*), abs(sum(ST_Length(t.geometry)) - ("
            "  SELECT ST_Length(geometry) FROM cat_distretti_boundaries WHERE id = :id)) "
            "FROM cat_distretti_boundary_tiles t WHERE t.id = :id"
        ),
        {"id": district_id},
    ).one()
    return count, difference


@pytest.fixture
def connection() -> Iterator[Connection]:
    database_url = os.getenv("GAIA_TEST_POSTGRES_URL", "").strip()
    if not database_url:
        pytest.skip("GAIA_TEST_POSTGRES_URL non configurato")
    schema = f"test_distretti_boundaries_{uuid.uuid4().hex}"
    admin: Engine = create_engine(database_url)
    with admin.begin() as setup:
        setup.execute(text("CREATE EXTENSION IF NOT EXISTS postgis"))
        setup.execute(CreateSchema(schema))
    engine = create_engine(database_url, connect_args={"options": f"-csearch_path={schema},public"})
    try:
        with engine.begin() as active:
            active.execute(
                text(
                    "CREATE TABLE cat_distretti (id uuid PRIMARY KEY, num_distretto varchar(10), "
                    "nome_distretto varchar(200), attivo boolean, "
                    "geometry geometry(MULTIPOLYGON, 4326))"
                )
            )
            active.execute(
                text("CREATE TABLE cat_utenze_irrigue (id uuid PRIMARY KEY, particella_id uuid)")
            )
            _run_migration(active, "20260511_0073_catasto_distretti_boundaries_view.py", "upgrade")
            yield active
    finally:
        engine.dispose()
        with admin.begin() as cleanup:
            cleanup.execute(DropSchema(schema, cascade=True))
        admin.dispose()


def test_migration_precomputes_the_existing_boundaries(connection: Connection) -> None:
    square = _insert_district(connection, "01", _square())
    circle = _insert_district(connection, "FD", CIRCLE)
    empty = _insert_district(connection, "99", "NULL")

    _migrate(connection, "upgrade")

    assert _boundary_matches(connection, square)
    assert _boundary_matches(connection, circle)
    assert _parts(connection, square) == (1, pytest.approx(0, abs=1e-9))
    count, difference = _parts(connection, circle)
    assert count > 1
    assert difference == pytest.approx(0, abs=1e-9)
    visible = connection.execute(text("SELECT id FROM cat_distretti_boundaries")).scalars().all()
    assert empty not in visible


def test_trigger_follows_geometry_changes_and_deletions(connection: Connection) -> None:
    _migrate(connection, "upgrade")
    district = _insert_district(connection, "01", _square())
    assert _boundary_matches(connection, district)

    connection.execute(
        text(f"UPDATE cat_distretti SET geometry = {CIRCLE}, nome_distretto = 'Nuovo nome'")
    )
    assert _boundary_matches(connection, district)
    assert _parts(connection, district)[0] > 1
    names = connection.execute(
        text("SELECT DISTINCT nome_distretto FROM cat_distretti_boundary_tiles")
    ).scalars()
    assert list(names) == ["Nuovo nome"]

    before = connection.execute(text("SELECT max(id) FROM cat_distretti_boundary_parts")).scalar()
    connection.execute(text("UPDATE cat_distretti SET geometry = geometry, attivo = false"))
    after = connection.execute(text("SELECT max(id) FROM cat_distretti_boundary_parts")).scalar()
    assert after == before

    connection.execute(text("UPDATE cat_distretti SET geometry = NULL"))
    assert connection.execute(text("SELECT count(*) FROM cat_distretti_boundaries")).scalar() == 0

    connection.execute(text(f"UPDATE cat_distretti SET geometry = {_square()}"))
    connection.execute(text("DELETE FROM cat_distretti"))
    for table in ("cat_distretti_boundary_lines", "cat_distretti_boundary_parts"):
        assert connection.execute(text(f"SELECT count(*) FROM {table}")).scalar() == 0


def test_downgrade_restores_the_computed_view(connection: Connection) -> None:
    district = _insert_district(connection, "01", _square())
    _migrate(connection, "upgrade")
    indexes = "SELECT count(*) FROM pg_indexes WHERE indexname = 'ix_cat_utenze_irrigue_particella_id' AND schemaname = current_schema()"
    assert connection.execute(text(indexes)).scalar() == 1

    _migrate(connection, "downgrade")

    assert _boundary_matches(connection, district)
    assert connection.execute(text(indexes)).scalar() == 0
    _migrate(connection, "upgrade")
    assert _boundary_matches(connection, district)
