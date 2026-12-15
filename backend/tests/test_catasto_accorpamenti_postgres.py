"""Calcolo degli accorpamenti su PostGIS reale, in uno schema isolato."""

from __future__ import annotations

import json
import os
import runpy
import uuid

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.schema import CreateSchema, DropSchema

from app.scripts import aggiorna_accorpamenti

TABLES = """
CREATE TABLE cat_particelle (
    id uuid PRIMARY KEY, nome_comune varchar(100), codice_catastale varchar(4),
    foglio varchar(10), particella varchar(20) NOT NULL, source_type varchar(20) NOT NULL,
    is_current boolean NOT NULL DEFAULT true, suppressed boolean NOT NULL DEFAULT false,
    geometry geometry(MULTIPOLYGON, 4326)
);
CREATE TABLE cat_particelle_history (
    history_id uuid PRIMARY KEY, particella_id uuid NOT NULL,
    geometry geometry(MULTIPOLYGON, 4326), changed_at timestamptz NOT NULL
);
CREATE TABLE catasto_sister_extractions (
    id uuid PRIMARY KEY, document_id uuid NOT NULL, observed_at date, payload_json json NOT NULL
);
CREATE TABLE catasto_sister_parcels (
    id uuid PRIMARY KEY, extraction_id uuid NOT NULL, comune_codice varchar(10),
    foglio varchar(20), particella varchar(30)
);
CREATE TABLE cat_accorpamenti (
    id uuid PRIMARY KEY, particella_id uuid NOT NULL UNIQUE, assorbente_id uuid NOT NULL,
    certezza varchar(20) NOT NULL, soppressa_dal date, documento_id uuid,
    quota numeric(5,4) NOT NULL, superficie_mq numeric(12,2) NOT NULL,
    superficie_assorbente_mq numeric(12,2) NOT NULL,
    calcolato_il timestamptz NOT NULL DEFAULT now()
);
"""
CRESCIUTA, FERMA, PROVATA, ISOLATA = 1, 2, 3, 4
APPLY = ("--apply", "--expected-visura", "3", "--expected-probabile", "2")


def _box(x: float, width: float, y: float = 0, height: float = 1) -> str:
    """Rettangolo in unità di circa 100 m."""
    west, south, size = 8.6 + x * 0.001, 40 + y * 0.001, 0.001
    return (
        f"ST_Multi(ST_MakeEnvelope({west}, {south}, {west + width * size}, "
        f"{south + height * size}, 4326))"
    )


def _parcel(connection, number: int, name: str, geometry: str, source: str = "shapefile") -> None:
    connection.execute(
        text(
            "INSERT INTO cat_particelle VALUES "
            f"(:id, 'Marrubiu', 'E972', '4', :name, :source, true, false, {geometry})"
        ),
        {"id": uuid.UUID(int=number), "name": name, "source": source},
    )


def _visura(connection, number: int, particella: str, *lines: str) -> None:
    extraction = uuid.UUID(int=number)
    connection.execute(
        text("INSERT INTO catasto_sister_extractions VALUES (:id, :doc, '2026-08-01', :payload)"),
        {
            "id": extraction,
            "doc": uuid.UUID(int=number + 1000),
            "payload": json.dumps({"raw_lines": ["Intestazione", *lines]}),
        },
    )
    connection.execute(
        text("INSERT INTO catasto_sister_parcels VALUES (:id, :extraction, 'E972', '4', :name)"),
        {"id": uuid.uuid4(), "extraction": extraction, "name": particella},
    )


def _soppressa(*destinazioni: str) -> tuple[str, ...]:
    return (
        "Numero di mappa soppresso dal 03/11/2025",
        *(f"Foglio:4 Particella:{numero} ;" for numero in destinazioni),
        "Situazione dell'unità immobiliare dal 01/01/2000",
    )


def _seed(connection) -> None:
    _parcel(connection, CRESCIUTA, "1000", _box(0, 10), "ade_wfs")
    _parcel(connection, FERMA, "2000", _box(20, 10), "ade_wfs")
    _parcel(connection, PROVATA, "3000", _box(40, 10), "ade_wfs")
    _parcel(connection, ISOLATA, "4000", _box(50, 10), "ade_wfs")
    # La 1000 si è ingrandita; la 2000 aveva già l'area attuale.
    for number, geometry in ((CRESCIUTA, _box(0, 2)), (FERMA, _box(20, 10))):
        connection.execute(
            text(
                "INSERT INTO cat_particelle_history "
                f"VALUES (gen_random_uuid(), :id, {geometry}, '2026-04-28')"
            ),
            {"id": uuid.UUID(int=number)},
        )
    _parcel(connection, 10, "101", _box(3, 1))  # probabile: dentro una AdE cresciuta
    _parcel(connection, 11, "102", _box(5, 1))  # propria visura, non soppressa
    _parcel(connection, 12, "1000", _box(0, 2))  # stesso numero
    _parcel(connection, 13, "STRADA1", _box(7, 1))
    _parcel(connection, 14, "ACQUA2", _box(8, 1))
    _parcel(connection, 20, "201", _box(21, 1))  # AdE né cresciuta né provata
    _parcel(connection, 30, "301", _box(41, 1))  # provata dalla propria visura
    _parcel(connection, 31, "302", _box(43, 1))  # provata dalla visura della 3000
    _parcel(connection, 32, "303", _box(45, 1))  # probabile: sorella di particelle provate
    _parcel(connection, 33, "304", _box(48, 5))  # divisa, la visura nomina la 4000
    _parcel(connection, 34, "305", _box(47, 6, 0.5, 0.5))  # divisa, destinazione non nominata
    _parcel(connection, 40, "401", _box(59.5, 1))  # coperta solo a metà
    _visura(connection, 1, "102", "Catasto Terreni Foglio: 4 Particella: 102")
    _visura(connection, 2, "301", *_soppressa("3000"))
    _visura(
        connection,
        3,
        "3000",
        "Nella variazione sono stati soppressi i seguenti immobili:",
        "Foglio:4 Particella:302 ;",
    )
    _visura(connection, 4, "304", *_soppressa("3000", "4000"))
    _visura(connection, 5, "305", *_soppressa("9999"))


@pytest.fixture
def factory(monkeypatch):
    url = os.getenv("GAIA_TEST_POSTGRES_URL", "").strip()
    if not url:
        pytest.skip("GAIA_TEST_POSTGRES_URL non configurato")
    schema = f"test_accorpamenti_{uuid.uuid4().hex}"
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
        monkeypatch.setattr(aggiorna_accorpamenti, "SessionLocal", session_factory)
        yield session_factory
    finally:
        engine.dispose()
        with admin.begin() as teardown:
            teardown.execute(DropSchema(schema, cascade=True))
        admin.dispose()


def _main(capsys, *args: str) -> tuple[int, dict]:
    code = aggiorna_accorpamenti.main(list(args))
    return code, json.loads(capsys.readouterr().out)


def _rows(factory) -> dict[int, tuple]:
    with factory() as session:
        rows = session.execute(
            text(
                "SELECT particella_id, assorbente_id, certezza, soppressa_dal::text, "
                "documento_id, quota, superficie_mq, superficie_assorbente_mq "
                "FROM cat_accorpamenti"
            )
        ).all()
    return {row[0].int: (row[1].int, *row[2:]) for row in rows}


def test_exam_then_apply_then_clear(factory, capsys) -> None:
    attesi = {"visura": 3, "probabile": 2, "assorbenti": 3, "divise": 1}
    assert _main(capsys) == (0, attesi)
    assert _rows(factory) == {}

    assert _main(capsys, *APPLY) == (0, {**attesi, "sostituite": 0})
    rows = _rows(factory)
    assert set(rows) == {10, 30, 31, 32, 33}
    assert rows[10][:5] == (CRESCIUTA, "probabile", None, None, 1)
    assert rows[30][:5] == (PROVATA, "visura", "2025-11-03", uuid.UUID(int=1002), 1)
    # Nominata dalla visura della 3000: la prova c'è, la data no.
    assert rows[31][:5] == (PROVATA, "visura", None, uuid.UUID(int=1003), 1)
    assert rows[32][:3] == (PROVATA, "probabile", None)
    assert rows[33][0] == ISOLATA and float(rows[33][4]) == pytest.approx(0.6, abs=0.001)
    assert float(rows[10][6]) == pytest.approx(float(rows[10][5]) * 10, rel=0.001)

    # Un ricalcolo sostituisce tutto senza duplicare.
    assert _main(capsys, *APPLY) == (0, {**attesi, "sostituite": 5})
    assert len(_rows(factory)) == 5
    assert _main(capsys, "--svuota") == (0, {"tolte": 5})
    assert _rows(factory) == {}


def test_nothing_is_written_when_counts_differ(factory, capsys) -> None:
    args = ("--apply", "--expected-visura", "3", "--expected-probabile", "9")
    code, report = _main(capsys, *args)
    assert code == 1
    assert report["errore"] == "Attesi 3 con visura e 9 probabili, trovati 3 e 2"
    assert _rows(factory) == {}


def test_apply_with_no_merger_leaves_the_table_empty(factory, capsys) -> None:
    with factory() as session:
        session.execute(text("DELETE FROM cat_particelle WHERE source_type = 'ade_wfs'"))
        session.commit()
    args = ("--apply", "--expected-visura", "0", "--expected-probabile", "0")
    code, report = _main(capsys, *args)
    assert (code, report["assorbenti"], _rows(factory)) == (0, 0, {})


def test_apply_requires_the_expected_counts(capsys) -> None:
    with pytest.raises(SystemExit):
        aggiorna_accorpamenti.main(["--apply", "--expected-visura", "3"])
    assert "--expected-probabile" in capsys.readouterr().err


def test_script_entrypoint_returns_the_exit_code(monkeypatch) -> None:
    monkeypatch.setattr("sys.argv", ["aggiorna_accorpamenti", "--help"])
    with pytest.raises(SystemExit) as caught:
        runpy.run_path(aggiorna_accorpamenti.__file__, run_name="__main__")
    assert caught.value.code == 0
