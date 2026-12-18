"""Holders of a district: same people as the Catasto export, with a fixed number of queries."""

import os
from datetime import date
from uuid import uuid4

import pytest
from riordino.survey_dataset import (
    ANNA,
    CLARA,
    COMPANY,
    EARLIER,
    GIANNI,
    LUCA,
    MARIO,
    District,
    add_person,
    seed_district,
)
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import Session
from sqlalchemy.schema import CreateSchema, DropSchema

from app.db.base import Base
from app.modules.catasto.routes.anagrafica.distretto_routes import _build_distretto_export_results
from app.modules.catasto.routes.anagrafica.exports import _build_bulk_export_rows
from app.modules.riordino.services.survey_holders import CHUNK, chunks, load_district

TABLES = [name for name in Base.metadata.tables if name.startswith(("cat_", "ana_"))]


@pytest.fixture(scope="module", params=["sqlite", "postgresql"])
def engine(request):
    if request.param == "sqlite":
        engine = create_engine("sqlite://")
        Base.metadata.create_all(engine)
        yield engine
        engine.dispose()
        return
    url = os.getenv("GAIA_TEST_POSTGRES_URL")
    if not url:
        pytest.skip("GAIA_TEST_POSTGRES_URL non configurato")
    admin = create_engine(url)
    schema = f"test_survey_{uuid4().hex}"
    with admin.begin() as connection:
        connection.execute(text("CREATE EXTENSION IF NOT EXISTS postgis"))
        connection.execute(CreateSchema(schema))
    engine = create_engine(url, connect_args={"options": f"-csearch_path={schema},public"})
    try:
        Base.metadata.create_all(engine, tables=_needed_tables())
        yield engine
    finally:
        engine.dispose()
        with admin.begin() as connection:
            connection.execute(DropSchema(schema, cascade=True))
        admin.dispose()


def _needed_tables():
    """What these tests touch: PostgreSQL refuses a constraint name of an unrelated table."""
    wanted, pending = set(), [Base.metadata.tables[name] for name in TABLES]
    while pending:
        table = pending.pop()
        if table not in wanted:
            wanted.add(table)
            pending.extend(key.column.table for key in table.foreign_keys)
    return list(wanted)


@pytest.fixture
def db(engine):
    with engine.connect() as connection:
        transaction = connection.begin()
        with Session(connection, autoflush=False) as session:
            yield session
        transaction.rollback()


def _pairs(parcels):
    return {
        (*parcel.key, holder.tax_code)
        for parcel in parcels
        for holder in parcel.holders
        if holder.tax_code
    }


def _exported(db, code="28"):
    results, _ = _build_distretto_export_results(db, code)
    rows = _build_bulk_export_rows("COMUNE_FOGLIO_PARTICELLA_INTESTATARI", results)
    keys = ("comune", "sezione", "foglio", "particella", "sub")
    return {
        (*(str(row[key] or "").strip().casefold() for key in keys), row["cf"])
        for row in rows
        if row["cf"] not in ("", "UNKNOWN")
    }


def _by_parcel(db):
    return {(row.foglio, row.particella, row.sub): row for row in load_district(db, "28")}


def test_people_are_those_of_the_catasto_export(db):
    district = seed_district(db)
    extra_cases(db, district)
    parcels = load_district(db, "28")
    assert _pairs(parcels) == _exported(db)
    assert {code for *_, code in _pairs(parcels)} == {MARIO, CLARA, LUCA, COMPANY, ANNA, GIANNI}


def extra_cases(db, district: District) -> None:
    """Certificates chosen among several, placeholders and accounts beyond the latest 25."""
    # The usable snapshot wins over a more recent error page; other places do not count.
    parcel = district.parcel("13", "6")
    district.occupancy(district.unit(parcel, "A"), "0003", ccs=None)
    district.certificate("0003", (LUCA, "ALTRO LUOGO"), com="280")
    district.certificate("0003", parsed_json={"raw_text": "Deadlock", "intestatari": [1]})
    district.certificate("0003", (GIANNI, "PROVA GIANNI"), ccs=None, collected_at=EARLIER)
    # Placeholder account number, shared by strangers.
    district.occupancy(district.unit(parcel, "B"), "01499999")
    district.certificate("01499999", (CLARA, "BIANCHI CLARA"))
    # No usable snapshot: the latest one is still read; holders only in its JSON.
    district.occupancy(district.unit(parcel, "C"), "0004")
    district.certificate(
        "0004",
        parsed_json={
            "intestatari": [
                {"codice_fiscale": GIANNI, "denominazione": "PROVA GIANNI", "indirizzo": "VIA J 3"},
                {"denominazione": "SENZA CODICE"},
            ]
        },
    )
    district.occupancy(district.unit(parcel, "D"), "0005")
    district.certificate("0005", (ANNA, "DE MARTIS ANNA"), parsed_json={})
    district.occupancy(district.unit(parcel, "E"), "0006")
    # An inactive unit, and an account older than the latest 25.
    district.unit(parcel, "F", is_active=False)
    long = district.parcel("14", "7")
    for year in range(2000, 2026):
        district.account(long, year, codice_fiscale=ANNA if year == 2000 else MARIO)
    # A parcel with its own sub uses its accounts, even when units exist for that number.
    own = district.parcel("11", "4", subalterno="Z")
    district.account(own, codice_fiscale=MARIO, denominazione="ROSSI MARIO")


def test_each_source_fills_the_holder(db):
    seed_district(db)
    parcels = _by_parcel(db)
    mario, clara = sorted(parcels["8", "1", None].holders, key=lambda row: row.name, reverse=True)
    assert (mario.tax_code, mario.address, mario.birth_date) == (
        MARIO, "VIA PROVA 1", date(1980, 1, 1),
    )  # fmt: skip
    assert (clara.name, clara.city, clara.subject_id) == ("BIANCHI CLARA", "TERRALBA", None)
    assert parcels["9", "2", None].holders[0].last_name == "VERDI"
    assert parcels["10", "3", None].holders[0].name == "AGRICOLA PROVA SRL"
    assert parcels["11", "4", "A"].holders[0].address == "VIA CERTIFICATO 1"
    assert parcels["11", "4", "B"].holders == parcels["12", "5", None].holders == []
    assert (parcels["11", "4", "A"].riordino_code, parcels["11", "4", "A"].lotto) == ("R1", "L1")
    assert parcels["8", "1", None].maglia == "M1"
    assert float(parcels["11", "4", "A"].area_sqm) == 500


def test_two_records_of_one_parcel_become_one(db):
    district = District(db)
    add_person(db, MARIO, "ROSSI", "MARIO")
    add_person(db, LUCA, "VERDI", "LUCA")
    twins = [district.parcel("8", "1", nome_comune=None, sezione_catastale=" ") for _ in range(2)]
    for twin, code in zip(twins, (MARIO, LUCA), strict=True):
        district.account(twin, codice_fiscale=code)
        unit = district.unit(twin, None, particella_id=twin.id)
        district.segment(unit, riordino_code="R9")
    (parcel,) = load_district(db, "28")
    assert {holder.tax_code for holder in parcel.holders} == {MARIO, LUCA}
    assert (parcel.comune, parcel.sezione, parcel.riordino_code) == ("Uras", None, "R9")


def test_the_second_record_may_carry_the_reorganisation_reference(db):
    district = District(db)
    twins = sorted((district.parcel("8", "1") for _ in range(2)), key=lambda row: row.id.hex)
    unit = district.unit(twins[1], None, particella_id=twins[1].id)
    district.segment(unit, riordino_maglia="M2", riordino_lotto="L2")
    district.segment(district.unit(twins[1], None, particella_id=twins[1].id, is_active=False),
                     riordino_code="VECCHIO")  # fmt: skip
    (parcel,) = load_district(db, "28")
    assert (parcel.riordino_code, parcel.maglia, parcel.lotto) == (None, "M2", "L2")


def test_an_unknown_municipality_shows_its_number(db):
    district = District(db)
    district.parcel("8", "1", nome_comune=None, comune_id=None)
    assert load_district(db, "28")[0].comune == "289"


def test_the_number_of_queries_does_not_depend_on_the_parcels(db, engine):
    district = seed_district(db)
    counted = []
    event.listen(engine, "before_cursor_execute", lambda *args: counted.append(args[2]))
    load_district(db, "28")
    few = len(counted)
    for number in range(50):
        district.parcel("20", str(number))
    counted.clear()
    assert len(load_district(db, "28")) == 56
    assert len(counted) == few


def test_long_lists_are_read_in_parts():
    assert [len(part) for part in chunks(range(CHUNK + 1))] == [CHUNK, 1]
    assert list(chunks([])) == []
