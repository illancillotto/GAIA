"""Aree a ruolo per la mappa vista da lontano.

I test PostGIS usano solo il database sintetico isolato indicato da
`VERIFICHE_TEST_POSTGRES_URL`, in uno schema creato e cancellato da ogni test;
senza variabile vengono saltati.
"""

from __future__ import annotations

import asyncio
import os
import uuid
from collections.abc import Iterator
from contextlib import asynccontextmanager
from pathlib import Path
from unittest.mock import MagicMock

import pytest
import yaml
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.util import load_python_file
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Connection, Engine
from sqlalchemy.schema import CreateSchema, DropSchema

import app.main as main_module
from app.modules.catasto.services import ruolo_overview
from app.modules.catasto.services.ruolo_overview import (
    _refresh_once,
    keep_ruolo_overview_fresh,
    refresh_ruolo_overview,
    ruolo_overview_refresher,
)

MIGRATION = "20261212_1900_catasto_ruolo_overview.py"


def _session(result: int) -> MagicMock:
    db = MagicMock()
    db.execute.return_value.scalar_one.return_value = result
    return db


def test_refresh_calls_the_sql_function_and_commits() -> None:
    db = _session(12)

    assert refresh_ruolo_overview(db, force=True) == 12

    statement, params = db.execute.call_args.args
    assert "refresh_cat_particelle_ruolo_overview(:force)" in str(statement)
    assert params == {"force": True}
    db.commit.assert_called_once()


@pytest.mark.parametrize("result", [5, -1])
def test_refresh_once_closes_the_session(result: int, caplog: pytest.LogCaptureFixture) -> None:
    db = _session(result)

    with caplog.at_level("INFO", logger=ruolo_overview.__name__):
        _refresh_once(lambda: db)

    db.close.assert_called_once()
    assert ("ricalcolate: 5" in caplog.text) is (result == 5)


def test_refresh_once_survives_database_errors(caplog: pytest.LogCaptureFixture) -> None:
    db = MagicMock()
    db.execute.side_effect = RuntimeError("database non raggiungibile")

    _refresh_once(lambda: db)

    db.rollback.assert_called_once()
    db.close.assert_called_once()
    assert "non riuscito" in caplog.text


def test_the_refresher_waits_then_checks_periodically(monkeypatch: pytest.MonkeyPatch) -> None:
    delays: list[float] = []
    calls: list[object] = []

    async def fake_sleep(seconds: float) -> None:
        delays.append(seconds)
        if len(delays) == 3:
            raise asyncio.CancelledError

    async def fake_to_thread(function, *args):
        calls.append(args[0])
        return function(*args)

    db = _session(-1)
    factory = lambda: db  # noqa: E731 - factory minima per il test
    monkeypatch.setattr(ruolo_overview.asyncio, "sleep", fake_sleep)
    monkeypatch.setattr(ruolo_overview.asyncio, "to_thread", fake_to_thread)

    with pytest.raises(asyncio.CancelledError):
        asyncio.run(keep_ruolo_overview_fresh(factory, 900, first_delay_seconds=30))

    assert delays == [30, 900, 900]
    assert calls == [factory, factory]


def test_the_refresher_runs_only_while_the_application_is_up(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    events: list[str] = []

    async def fake_loop(_factory, interval: float) -> None:
        events.append(f"start {interval}")
        try:
            await asyncio.sleep(3600)
        except asyncio.CancelledError:
            events.append("stop")
            raise

    monkeypatch.setattr(ruolo_overview, "keep_ruolo_overview_fresh", fake_loop)

    async def run(enabled: bool) -> None:
        async with ruolo_overview_refresher(MagicMock, enabled=enabled):
            await asyncio.sleep(0)
            events.append("running")

    asyncio.run(run(False))
    assert events == ["running"]
    events.clear()
    asyncio.run(run(True))
    assert events == ["start 900", "running", "stop"]


def test_the_backend_composes_startup_and_refresher(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[object] = []

    @asynccontextmanager
    async def fake_lifespan(app):
        calls.append(app)
        yield

    @asynccontextmanager
    async def fake_refresher(factory, *, enabled: bool):
        calls.append((factory, enabled))
        yield

    monkeypatch.setattr(main_module, "lifespan", fake_lifespan)
    monkeypatch.setattr(main_module, "ruolo_overview_refresher", fake_refresher)

    async def run() -> None:
        async with main_module.lifespan_with_jobs(main_module.app):
            pass

    asyncio.run(run())
    # Nei test (APP_ENV=test) il ricalcolo periodico resta spento.
    assert calls == [main_module.app, (main_module.SessionLocal, False)]
    assert main_module.app.router.lifespan_context is not None


def test_martin_publishes_the_light_layer_far_from_the_ground() -> None:
    config = yaml.safe_load(
        (Path(__file__).resolve().parents[2] / "config" / "martin.toml").read_text()
    )
    source = config["postgres"]["tables"]["cat_particelle_ruolo_overview"]

    assert source["table"] == "cat_particelle_ruolo_overview"
    assert (source["minzoom"], source["maxzoom"]) == (8, 12)
    assert source["geometry_type"] == "POLYGON"
    assert source["properties"] == {"num_distretto": "text", "tipo": "text"}
    assert config["postgres"]["tables"]["cat_particelle_current"]["minzoom"] == 13


# --- PostGIS -------------------------------------------------------------------------


def _migrate(connection: Connection, operation_name: str) -> None:
    versions = Path(__file__).resolve().parents[1] / "alembic" / "versions"
    with Operations.context(MigrationContext.configure(connection)):
        getattr(load_python_file(str(versions), MIGRATION), operation_name)()


def _square(x: float, y: float, side: float = 0.001) -> str:
    return (
        f"ST_Multi(ST_GeomFromText('POLYGON(({x} {y},{x + side} {y},{x + side} {y + side},"
        f"{x} {y + side},{x} {y}))', 4326))"
    )


def _parcel(
    connection: Connection, x: float, distretto: str, *, ruolo: bool, inferito: bool = False
) -> uuid.UUID:
    parcel_id = uuid.uuid4()
    connection.execute(
        text(
            f"INSERT INTO cat_particelle (id, num_distretto, geometry) VALUES (:id, :d, {_square(x, 39.9)})"
        ),
        {"id": parcel_id, "d": distretto},
    )
    connection.execute(
        text(
            "INSERT INTO cat_particelle_gis_flags (particella_id, ha_ruolo, ha_ruolo_inferito) VALUES (:id, :r, :i)"
        ),
        {"id": parcel_id, "r": ruolo, "i": inferito},
    )
    return parcel_id


def _areas(connection: Connection) -> list[tuple[str, str]]:
    rows = connection.execute(
        text("SELECT num_distretto, tipo FROM cat_particelle_ruolo_overview ORDER BY 1, 2")
    )
    return [tuple(row) for row in rows]


def _refresh(connection: Connection, force: bool = False) -> int:
    return connection.execute(
        text("SELECT refresh_cat_particelle_ruolo_overview(:force)"), {"force": force}
    ).scalar_one()


@pytest.fixture
def connection() -> Iterator[Connection]:
    database_url = os.getenv("VERIFICHE_TEST_POSTGRES_URL", "").strip()
    if not database_url:
        pytest.skip("Richiede PostgreSQL isolato: VERIFICHE_TEST_POSTGRES_URL")
    admin: Engine = create_engine(database_url)
    assert admin.url.database == "verifiche_territoriali_test", "Solo database sintetico isolato"
    schema = f"test_ruolo_overview_{uuid.uuid4().hex}"
    with admin.begin() as setup:
        setup.execute(text("CREATE EXTENSION IF NOT EXISTS postgis"))
        setup.execute(CreateSchema(schema))
    engine = create_engine(database_url, connect_args={"options": f"-csearch_path={schema},public"})
    try:
        with engine.begin() as active:
            active.execute(
                text(
                    "CREATE TABLE cat_particelle (id uuid PRIMARY KEY, num_distretto text, "
                    "geometry geometry(MULTIPOLYGON, 4326), updated_at timestamptz NOT NULL DEFAULT now())"
                )
            )
            active.execute(
                text(
                    "CREATE TABLE cat_particelle_gis_flags (particella_id uuid PRIMARY KEY "
                    "REFERENCES cat_particelle(id) ON DELETE CASCADE, ha_ruolo boolean NOT NULL DEFAULT false, "
                    "ha_ruolo_inferito boolean NOT NULL DEFAULT false, "
                    "updated_at timestamptz NOT NULL DEFAULT now())"
                )
            )
            active.execute(
                text(
                    "CREATE VIEW cat_particelle_current AS SELECT p.id, p.num_distretto, p.geometry, "
                    "COALESCE(f.ha_ruolo, false) AS ha_ruolo, "
                    "COALESCE(f.ha_ruolo_inferito, false) AS ha_ruolo_inferito "
                    "FROM cat_particelle p LEFT JOIN cat_particelle_gis_flags f ON f.particella_id = p.id"
                )
            )
            yield active
    finally:
        engine.dispose()
        with admin.begin() as cleanup:
            cleanup.execute(DropSchema(schema, cascade=True))
        admin.dispose()


def test_migration_merges_neighbouring_ruolo_parcels(connection: Connection) -> None:
    # Due particelle a ruolo confinanti, una inferita lontana, una senza ruolo.
    _parcel(connection, 8.600, "8", ruolo=True)
    _parcel(connection, 8.601, "8", ruolo=True)
    _parcel(connection, 8.700, "8", ruolo=False, inferito=True)
    _parcel(connection, 8.800, "11", ruolo=False)

    _migrate(connection, "upgrade")

    assert _areas(connection) == [("8", "inferito"), ("8", "ruolo")]
    state = connection.execute(
        text(
            "SELECT aree, fingerprint IS NOT NULL, refreshed_at IS NOT NULL FROM cat_particelle_ruolo_overview_state"
        )
    ).one()
    assert tuple(state) == (2, True, True)
    covers = connection.execute(
        text(
            "SELECT bool_and(ST_Covers(ST_Buffer(o.geometry::geography, 2)::geometry, p.geometry)) "
            "FROM cat_particelle p JOIN cat_particelle_gis_flags f ON f.particella_id = p.id, "
            "cat_particelle_ruolo_overview o WHERE f.ha_ruolo AND o.tipo = 'ruolo'"
        )
    ).scalar_one()
    assert covers is True


def test_refresh_runs_only_when_the_ruolo_data_change(connection: Connection) -> None:
    _migrate(connection, "upgrade")
    assert _areas(connection) == []
    assert _refresh(connection) == -1

    parcel = _parcel(connection, 8.600, "8", ruolo=True)
    assert _refresh(connection) == 1
    assert _refresh(connection) == -1
    assert _refresh(connection, force=True) == 1

    connection.execute(
        text(
            "UPDATE cat_particelle_gis_flags SET ha_ruolo = false, updated_at = now() + interval '1 second'"
        )
    )
    assert _refresh(connection) == 0
    assert _areas(connection) == []

    connection.execute(text("DELETE FROM cat_particelle WHERE id = :id"), {"id": parcel})
    assert _refresh(connection) == 0
    assert _refresh(connection) == -1


def test_a_concurrent_refresh_is_skipped(connection: Connection) -> None:
    _parcel(connection, 8.600, "8", ruolo=True)
    other = connection.engine.connect()
    try:
        # Un altro worker sta ricalcolando: la migration non aspetta e non ricalcola.
        assert other.execute(text("SELECT pg_try_advisory_lock(2026121219)")).scalar_one()
        _migrate(connection, "upgrade")
        assert _areas(connection) == []
        other.execute(text("SELECT pg_advisory_unlock(2026121219)"))
    finally:
        other.close()
    assert _refresh(connection) == 1


def test_downgrade_removes_only_the_new_objects(connection: Connection) -> None:
    _migrate(connection, "upgrade")
    _migrate(connection, "downgrade")

    leftovers = connection.execute(
        text(
            "SELECT count(*) FROM pg_tables WHERE schemaname = current_schema() "
            "AND tablename LIKE 'cat_particelle_ruolo_overview%'"
        )
    ).scalar_one()
    assert leftovers == 0
    assert connection.execute(text("SELECT count(*) FROM cat_particelle_current")).scalar_one() == 0
