"""Correzione del datum di particelle e distretti su PostGIS reale, in uno schema isolato."""

from __future__ import annotations

import json
import os
import runpy
import uuid

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.schema import CreateSchema, DropSchema

from app.modules.catasto.services import datum_correction
from app.scripts import fix_catasto_datum

BATCH = uuid.UUID(int=1)
OTHER_BATCH = uuid.UUID(int=2)
# Gauss-Boaga fuso Ovest senza datum: riproduce la conversione sbagliata di aprile.
NO_DATUM = (
    "+proj=tmerc +lat_0=0 +lon_0=9 +k=0.9996 +x_0=1500000 +y_0=0 +ellps=intl +units=m +no_defs"
)
DEGENERATE = (
    "ST_GeomFromText('MULTIPOLYGON(((8.61 40, 8.611 40.001, 8.611 40.001, 8.61 40)))', 4326)"
)
TABLES = """
CREATE TABLE cat_particelle (
    id uuid PRIMARY KEY, comune_id uuid, national_code varchar(25),
    cod_comune_capacitas integer NOT NULL DEFAULT 186, codice_catastale varchar(4),
    foglio varchar(10) NOT NULL DEFAULT '7', particella varchar(20) NOT NULL DEFAULT '1',
    subalterno varchar(10), superficie_mq numeric(12,2), superficie_grafica_mq numeric(12,2),
    num_distretto varchar(10), geometry geometry(MULTIPOLYGON, 4326),
    source_type varchar(20) NOT NULL, import_batch_id uuid,
    valid_from date NOT NULL DEFAULT CURRENT_DATE, is_current boolean NOT NULL DEFAULT true,
    updated_at timestamptz NOT NULL DEFAULT '2026-04-28'
);
CREATE TABLE cat_particelle_history (
    history_id uuid PRIMARY KEY, particella_id uuid NOT NULL, comune_id uuid,
    national_code varchar(25), cod_comune_capacitas integer NOT NULL, codice_catastale varchar(4),
    foglio varchar(10) NOT NULL, particella varchar(20) NOT NULL, subalterno varchar(10),
    superficie_mq numeric(12,2), superficie_grafica_mq numeric(12,2), num_distretto varchar(10),
    geometry geometry(MULTIPOLYGON, 4326), valid_from date NOT NULL, valid_to date NOT NULL,
    changed_at timestamptz NOT NULL DEFAULT now(), change_reason varchar(50)
);
CREATE TABLE cat_ade_particelle (id uuid PRIMARY KEY, geometry geometry(MULTIPOLYGON, 4326));
CREATE TABLE cat_distretti (
    id uuid PRIMARY KEY, num_distretto varchar(10) NOT NULL, nome_distretto varchar(200),
    geometry geometry(MULTIPOLYGON, 4326), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE cat_distretti_geometry_versions (
    id uuid PRIMARY KEY, distretto_id uuid NOT NULL, source_filename varchar(255),
    num_distretto varchar(10) NOT NULL, nome_distretto varchar(200),
    geometry geometry(MULTIPOLYGON, 4326) NOT NULL, valid_from date NOT NULL, valid_to date,
    is_current boolean NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ON cat_distretti_geometry_versions (distretto_id) WHERE is_current;
CREATE FUNCTION refresh_cat_particelle_ruolo_overview(force boolean) RETURNS integer
LANGUAGE sql AS 'SELECT 7';
"""


def _square(column: int, row: int = 0) -> str:
    """Quadrato di circa 200 m nella posizione vera."""
    x, y = 8.60 + column * 0.003, 40.00 + row * 0.003
    return f"ST_Multi(ST_MakeEnvelope({x}, {y}, {x + 0.002}, {y + 0.002}, 4326))"


def _shifted(geometry: str) -> str:
    """La conversione sbagliata di aprile: Gauss-Boaga letto senza cambio di datum."""
    return f"ST_Transform(ST_Transform({geometry}, 3003), '{NO_DATUM}', 4326)"


@pytest.fixture
def factory(monkeypatch):
    url = os.getenv("GAIA_TEST_POSTGRES_URL", "").strip()
    if not url:
        pytest.skip("GAIA_TEST_POSTGRES_URL non configurato")
    schema = f"test_datum_{uuid.uuid4().hex}"
    admin = create_engine(url)
    with admin.begin() as setup:
        setup.execute(text("CREATE EXTENSION IF NOT EXISTS postgis"))
        setup.execute(CreateSchema(schema))
    engine = create_engine(url, connect_args={"options": f"-csearch_path={schema},public"})
    try:
        with engine.begin() as connection:
            connection.exec_driver_sql(TABLES)
            _seed(connection)
        session_factory = sessionmaker(bind=engine, autoflush=False)
        monkeypatch.setattr(fix_catasto_datum, "SessionLocal", session_factory)
        yield session_factory
    finally:
        engine.dispose()
        with admin.begin() as teardown:
            teardown.execute(DropSchema(schema, cascade=True))
        admin.dispose()


def _insert_parcel(connection, number: int, geometry: str, source: str, batch: uuid.UUID) -> None:
    connection.execute(
        text(
            "INSERT INTO cat_particelle (id, geometry, source_type, import_batch_id) "
            f"VALUES (:id, {geometry}, :source, :batch)"
        ),
        {"id": uuid.UUID(int=number), "source": source, "batch": batch},
    )


def _seed(connection) -> None:
    # 100-124: riallineate all'AdE, con la posizione sbagliata conservata nello storico.
    for column in range(25):
        _insert_parcel(connection, 100 + column, _square(column), "ade_wfs", BATCH)
        connection.execute(
            text(
                "INSERT INTO cat_particelle_history (history_id, particella_id, "
                "cod_comune_capacitas, foglio, particella, geometry, valid_from, valid_to, "
                "change_reason) VALUES (gen_random_uuid(), :id, 186, '7', '1', "
                f"{_shifted(_square(column))}, CURRENT_DATE, CURRENT_DATE, 'ade_wfs_alignment')"
            ),
            {"id": uuid.UUID(int=100 + column)},
        )
        connection.execute(
            text(f"INSERT INTO cat_ade_particelle VALUES (gen_random_uuid(), {_square(column)})")
        )
    # 200-202: rimaste spostate, la 202 senza area. 300: di un altro import, senza prove di spostamento.
    _insert_parcel(connection, 200, _shifted(_square(0, 1)), "shapefile", BATCH)
    _insert_parcel(connection, 201, _shifted(_square(1, 1)), "shapefile", BATCH)
    _insert_parcel(connection, 202, DEGENERATE, "shapefile", BATCH)
    _insert_parcel(connection, 300, _square(2, 1), "shapefile", OTHER_BATCH)
    # Distretto 5 spostato, con versione corrente collassata; distretto 6 già corretto.
    for number, geometry in ((5, _shifted(_square(3))), (6, _square(4))):
        connection.execute(
            text(
                "INSERT INTO cat_distretti (id, num_distretto, nome_distretto, geometry) "
                f"VALUES (:id, :num, 'Prova', {geometry})"
            ),
            {"id": uuid.UUID(int=number), "num": str(number)},
        )
    connection.execute(
        text(
            "INSERT INTO cat_distretti_geometry_versions VALUES (:version, :district, "
            "'distretti.shp', '5', 'Prova', ST_Multi(ST_MakeEnvelope(0, 0, 0.1, 0.1, 4326)), "
            "'2026-04-30', NULL, true, '2026-04-30')"
        ),
        {"version": uuid.UUID(int=50), "district": uuid.UUID(int=5)},
    )


def _offset(session, table: str, number: int, expected: str) -> float:
    return session.execute(
        text(
            f"SELECT ST_Distance(ST_Transform(ST_Centroid(geometry), 32632), "
            f"ST_Transform(ST_Centroid({expected}), 32632)) FROM {table} WHERE id = :id"
        ),
        {"id": uuid.UUID(int=number)},
    ).scalar_one()


def _snapshot(session) -> list:
    queries = (
        "SELECT id::text, ST_AsEWKT(geometry), '' FROM cat_particelle ORDER BY 1",
        "SELECT id::text, ST_AsEWKT(geometry), '' FROM cat_distretti ORDER BY 1",
        "SELECT id::text, is_current::text, valid_to::text "
        "FROM cat_distretti_geometry_versions ORDER BY 1",
        "SELECT history_id::text, change_reason, '' FROM cat_particelle_history ORDER BY 1",
    )
    return [tuple(row) for query in queries for row in session.execute(text(query))]


def _main(capsys, *args: str) -> tuple[int, dict]:
    code = fix_catasto_datum.main(list(args))
    return code, json.loads(capsys.readouterr().out)


APPLY = ("--apply", "--expected-parcels", "3", "--expected-districts", "1")


def test_audit_accepts_only_data_with_proof_of_the_shift(factory, capsys) -> None:
    with factory() as session:
        before = _snapshot(session)
    code, report = _main(capsys)
    assert code == 0
    assert (report["particelle_da_correggere"], report["distretti_da_correggere"]) == (3, 1)
    proven, unproven = report["batches"]
    assert proven["batch_id"] == str(BATCH) and proven["campione"] == 25
    assert 70 < proven["scarto_m"] < 80 and proven["residuo_m"] < 0.01
    assert unproven["batch_id"] == str(OTHER_BATCH) and not unproven["da_correggere"]
    assert {d["num_distretto"]: d["da_correggere"] for d in report["distretti"]} == {
        "5": True,
        "6": False,
    }
    with factory() as session:
        assert _snapshot(session) == before


def test_apply_moves_geometries_and_rollback_restores_them(factory, capsys) -> None:
    with factory() as session:
        before = _snapshot(session)
        assert _offset(session, "cat_particelle", 200, _square(0, 1)) > 70
    code, report = _main(capsys, *APPLY)
    assert code == 0
    assert report["applicato"] == {"particelle": 3, "distretti": 1, "aree_ruolo": 7}
    with factory() as session:
        assert _offset(session, "cat_particelle", 200, _square(0, 1)) < 0.01
        assert _offset(session, "cat_particelle", 201, _square(1, 1)) < 0.01
        assert _offset(session, "cat_particelle", 300, _square(2, 1)) < 0.01
        points = "SELECT ST_NPoints(geometry) FROM cat_particelle WHERE id = :id"
        assert session.execute(text(points), {"id": uuid.UUID(int=202)}).scalar_one() == 4
        assert _offset(session, "cat_distretti", 5, _square(3)) < 0.01
        assert _offset(session, "cat_distretti", 6, _square(4)) < 0.01
        current = session.execute(
            text(
                "SELECT v.source_filename, v.geometry = d.geometry "
                "FROM cat_distretti_geometry_versions v JOIN cat_distretti d "
                "ON d.id = v.distretto_id WHERE v.is_current"
            )
        ).all()
        assert [tuple(row) for row in current] == [(datum_correction.REASON, True)]

    # Un secondo giro non trova altro da correggere.
    code, report = _main(capsys)
    assert (report["particelle_da_correggere"], report["distretti_da_correggere"]) == (0, 0)

    code, report = _main(capsys, "--rollback")
    assert code == 0
    assert report["ripristinato"] == {"particelle": 3, "distretti": 1, "aree_ruolo": 7}
    with factory() as session:
        assert _snapshot(session) == before


def test_rollback_keeps_geometries_changed_after_the_correction(factory, capsys) -> None:
    _main(capsys, *APPLY)
    with factory() as session:
        for table, number in (("cat_particelle", 200), ("cat_distretti", 5)):
            session.execute(
                text(f"UPDATE {table} SET geometry = {_square(9, 9)} WHERE id = :id"),
                {"id": uuid.UUID(int=number)},
            )
        session.commit()
    _, report = _main(capsys, "--rollback")
    assert report["ripristinato"] == {"particelle": 2, "distretti": 0, "aree_ruolo": 7}
    with factory() as session:
        assert _offset(session, "cat_particelle", 200, _square(9, 9)) < 0.01
        assert _offset(session, "cat_distretti", 5, _square(9, 9)) < 0.01


def test_apply_writes_nothing_when_counts_differ(factory, capsys, monkeypatch) -> None:
    with factory() as session:
        before = _snapshot(session)
    code, report = _main(capsys, "--apply", "--expected-parcels", "4", "--expected-districts", "1")
    assert code == 1 and report["errore"].endswith("trovati 3 e 1")

    original = datum_correction.apply_correction
    monkeypatch.setattr(
        datum_correction,
        "apply_correction",
        lambda db, report: {**original(db, report), "particelle": 1},
    )
    code, report = _main(capsys, *APPLY)
    assert code == 1 and report["errore"] == "Corretti 1 e 1 invece di 3 e 1"
    with factory() as session:
        assert _snapshot(session) == before


def test_apply_requires_the_expected_counts(capsys) -> None:
    with pytest.raises(SystemExit):
        fix_catasto_datum.main(["--apply", "--expected-parcels", "2"])
    assert "--expected-districts" in capsys.readouterr().err


def test_script_entrypoint_returns_the_exit_code(monkeypatch) -> None:
    monkeypatch.setattr("sys.argv", ["fix_catasto_datum", "--help"])
    with pytest.raises(SystemExit) as caught:
        runpy.run_path(fix_catasto_datum.__file__, run_name="__main__")
    assert caught.value.code == 0
