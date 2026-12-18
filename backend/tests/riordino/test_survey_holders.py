"""Holders of a district: the people of the accounts, and only the co-owners that are certain."""

import os
from uuid import uuid4

import pytest
from riordino.survey_dataset import (
    ANNA,
    CLARA,
    COMPANY,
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


def _by_parcel(db):
    return {(row.foglio, row.particella, row.sub): row for row in load_district(db, "28")}


def _codes(parcel):
    return {holder.tax_code for holder in parcel.holders}


def test_each_parcel_has_the_people_of_its_accounts(db):
    seed_district(db)
    parcels = _by_parcel(db)
    assert {key: _codes(parcel) for key, parcel in parcels.items()} == {
        ("8", "1", None): {MARIO, CLARA},
        ("9", "2", None): {LUCA},
        ("10", "3", None): {COMPANY},
        ("11", "4", "A"): {ANNA, MARIO, None},
        ("11", "4", "B"): set(),
        ("12", "5", None): set(),
    }
    clara = next(row for row in parcels["8", "1", None].holders if row.tax_code == CLARA)
    assert (clara.name, clara.address, clara.city) == ("BIANCHI CLARA", "VIA CERTIFICATO 1", "L122")
    assert parcels["10", "3", None].holders[0].name == "AGRICOLA PROVA SRL"
    assert (parcels["11", "4", "A"].riordino_code, parcels["11", "4", "A"].lotto) == ("R1", "L1")
    assert parcels["8", "1", None].maglia == "M1"
    assert float(parcels["11", "4", "A"].area_sqm) == 500


def test_owners_of_somebody_else_are_never_listed(db):
    """The portal answered with the owners of the request before: wrong people to summon."""
    district = District(db)
    parcel = district.parcel("8", "1")
    district.account(parcel, cco="0008", codice_fiscale=MARIO, denominazione="ROSSI MARIO")
    district.certificate("0007", (LUCA, "VERDI LUCA"))
    district.certificate("0008", (LUCA, "VERDI LUCA"))
    assert _codes(load_district(db, "28")[0]) == {MARIO}
    # Same number in another municipality or section, or no owner with a code.
    district.certificate("0008", (MARIO, "ROSSI MARIO"), (ANNA, "ALTRO COMUNE"), com="280")
    district.certificate("0008", (MARIO, "ROSSI MARIO"), (GIANNI, "ALTRA FRAZIONE"), fra="02")
    district.certificate("0008", (None, "SENZA CODICE"))
    assert _codes(load_district(db, "28")[0]) == {MARIO}


def test_a_repeated_answer_is_not_trusted_even_when_it_names_the_person(db):
    district = District(db)
    parcel = district.parcel("8", "1")
    district.account(parcel, cco="0008", codice_fiscale=MARIO)
    couple = ((MARIO, "ROSSI MARIO"), (ANNA, "DE MARTIS ANNA"))
    district.certificate("0007", *couple)
    district.certificate("0008", *couple)
    assert _codes(load_district(db, "28")[0]) == {MARIO}
    # A later answer of its own is good, and the latest good one wins.
    district.certificate("0008", (MARIO, "ROSSI MARIO"), (GIANNI, "PROVA GIANNI"))
    district.certificate("0008", (MARIO, "ROSSI MARIO"), (CLARA, "BIANCHI CLARA"))
    assert _codes(load_district(db, "28")[0]) == {MARIO, CLARA}


def test_accounts_and_units_that_count(db):
    district = District(db)
    long = district.parcel("14", "7")
    for year in range(2000, 2026):
        district.account(long, year, codice_fiscale=ANNA if year == 2000 else MARIO)
    parcel = district.parcel("13", "6")
    # The latest account of the number; a placeholder number is shared by strangers.
    district.occupancy(district.unit(parcel, "A"), "0003", ccs=None)
    elsewhere = district.parcel("1", "1", num_distretto="8")
    for year, code in ((2025, LUCA), (2026, GIANNI)):
        district.account(elsewhere, year, cco="0003", codice_fiscale=code)
    district.occupancy(district.unit(parcel, "B"), "01499999")
    district.account(elsewhere, cco="01499999", codice_fiscale=CLARA)
    district.occupancy(district.unit(parcel, "C"), "0004")
    district.unit(parcel, "D", is_active=False)
    # A parcel with its own sub uses its accounts, even when units exist for that number.
    own = district.parcel("13", "6", subalterno="Z")
    district.account(own, codice_fiscale=MARIO)
    assert {key: _codes(row) for key, row in _by_parcel(db).items()} == {
        ("14", "7", None): {MARIO},
        ("13", "6", "A"): {GIANNI},
        ("13", "6", "B"): set(),
        ("13", "6", "C"): set(),
        ("13", "6", "Z"): {MARIO},
    }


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
