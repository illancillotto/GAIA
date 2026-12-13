"""Characterization of ``_find_or_create_unit`` (R931): synthetic SQLite only.

No network and no Capacitas credential is used: the function under test only
reads and writes the in-memory database built by these fixtures.
"""

from __future__ import annotations

import uuid
from collections.abc import Callable, Generator
from dataclasses import dataclass, field
from datetime import date
from typing import Any

import pytest
from sqlalchemy import create_engine, event, func, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.catasto_phase1 import CatComune, CatConsorzioUnit, CatParticella
from app.modules.elaborazioni.capacitas.models import CapacitasTerrenoRow
from app.services import elaborazioni_capacitas_terreni as terreni

OLD_DAY = date(2020, 1, 1)
BACKFILL_FIELDS = (
    "particella_id",
    "comune_id",
    "cod_comune_capacitas",
    "source_comune_id",
    "source_cod_comune_capacitas",
    "source_codice_catastale",
    "source_comune_label",
    "comune_resolution_mode",
)
PRESET_UNIT_VALUES: dict[str, Any] = {
    "particella_id": uuid.UUID(int=1),
    "comune_id": uuid.UUID(int=2),
    "cod_comune_capacitas": 1,
    "source_comune_id": uuid.UUID(int=3),
    "source_cod_comune_capacitas": 2,
    "source_codice_catastale": "Z999",
    "source_comune_label": "Preset",
    "comune_resolution_mode": "preset",
}


@dataclass
class World:
    db: Session
    statements: list[tuple[str, Any]]
    refs: dict[str, Any] = field(default_factory=dict)


@pytest.fixture()
def world() -> Generator[World, None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    statements: list[tuple[str, Any]] = []

    @event.listens_for(engine, "before_cursor_execute")
    def _capture(
        conn: Any, cursor: Any, statement: str, parameters: Any, context: Any, executemany: bool
    ) -> None:
        statements.append((statement, parameters))

    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    try:
        yield World(db=session, statements=statements)
    finally:
        session.close()
        engine.dispose()


def _comune(world: World, key: str, *, nome: str, belfiore: str, cod: int) -> None:
    comune = CatComune(nome_comune=nome, codice_catastale=belfiore, cod_comune_capacitas=cod)
    world.db.add(comune)
    world.db.flush()
    world.refs[key] = comune


def _particella(world: World, key: str, comune_key: str, *, subalterno: str | None) -> None:
    comune = world.refs[comune_key]
    particella = CatParticella(
        comune_id=comune.id,
        cod_comune_capacitas=comune.cod_comune_capacitas,
        codice_catastale=comune.codice_catastale,
        foglio="1",
        particella="680",
        subalterno=subalterno,
        is_current=True,
    )
    world.db.add(particella)
    world.db.flush()
    world.refs[key] = particella


def _uras(world: World) -> None:
    _comune(world, "uras", nome="Uras", belfiore="L496", cod=289)


def _uras_with_particella(world: World) -> None:
    _uras(world)
    _particella(world, "particella", "uras", subalterno="2")


def _particella_found_by_belfiore(world: World, subalterno: str | None = None) -> None:
    _comune(world, "other", nome="Other", belfiore="X001", cod=300)
    particella = CatParticella(
        comune_id=world.refs["other"].id,
        cod_comune_capacitas=300,
        codice_catastale="Q111",
        foglio="1",
        particella="680",
        subalterno=subalterno,
        is_current=True,
    )
    world.db.add(particella)
    world.db.flush()
    world.refs["particella"] = particella


def _sub2_particella_found_by_belfiore(world: World) -> None:
    _particella_found_by_belfiore(world, "2")


def _nothing(world: World) -> None:
    return None


def _resolve(world: World, expected: dict[str, Any]) -> dict[str, Any]:
    resolved: dict[str, Any] = {}
    for name, value in expected.items():
        if isinstance(value, tuple):
            ref_key, attribute = value
            resolved[name] = getattr(world.refs[ref_key], attribute)
        else:
            resolved[name] = value
    return resolved


SOURCE_MATCH = {
    "particella_id": ("particella", "id"),
    "comune_id": ("uras", "id"),
    "cod_comune_capacitas": 289,
    "source_comune_id": ("uras", "id"),
    "source_cod_comune_capacitas": 289,
    "source_codice_catastale": "L496",
    "source_comune_label": "Uras",
    "comune_resolution_mode": "source_match",
}
SOURCE_ONLY_WITH_COMUNE = {
    "particella_id": None,
    "comune_id": ("uras", "id"),
    "cod_comune_capacitas": 289,
    "source_comune_id": ("uras", "id"),
    "source_cod_comune_capacitas": 289,
    "source_codice_catastale": "L496",
    "source_comune_label": "Uras",
    "comune_resolution_mode": "source_only",
}
NO_COMUNE = {
    "particella_id": None,
    "comune_id": None,
    "cod_comune_capacitas": None,
    "source_comune_id": None,
    "source_cod_comune_capacitas": None,
    "source_codice_catastale": None,
    "source_comune_label": None,
    "comune_resolution_mode": "source_only",
}
NO_COMUNE_WITH_BELFIORE = {**NO_COMUNE, "source_codice_catastale": "Q000"}
RESOLVED_FROM_PARTICELLA = {
    "particella_id": ("particella", "id"),
    "comune_id": ("other", "id"),
    "cod_comune_capacitas": 300,
    "source_comune_id": None,
    "source_cod_comune_capacitas": None,
    "source_codice_catastale": "Q111",
    "source_comune_label": None,
    "comune_resolution_mode": "resolved_from_particella",
}
URAS_ROW = {"Belfiore": "L496", "COM": "289"}


CREATE_CASES = [
    pytest.param(
        _uras_with_particella,
        {**URAS_ROW, "Sub": " 2 ", "Sez": "A"},
        SOURCE_MATCH,
        "2",
        "A",
        "Capacitas 1/680/ 2 ",
        id="source-match-raw-sub-in-descrizione",
    ),
    pytest.param(
        _uras,
        {**URAS_ROW, "Sub": "2"},
        SOURCE_ONLY_WITH_COMUNE,
        "2",
        None,
        "Capacitas 1/680/2",
        id="source-only-with-comune",
    ),
    pytest.param(_nothing, {}, NO_COMUNE, None, None, "Capacitas 1/680", id="no-comune-no-sub"),
    pytest.param(
        _nothing,
        {"Belfiore": "Q000", "Sub": "   "},
        NO_COMUNE_WITH_BELFIORE,
        None,
        None,
        "Capacitas 1/680/   ",
        id="blank-sub-normalized-but-in-descrizione",
    ),
    pytest.param(_nothing, {"Sub": ""}, NO_COMUNE, None, None, "Capacitas 1/680", id="empty-sub"),
    pytest.param(
        _particella_found_by_belfiore,
        {"Belfiore": "Q111"},
        RESOLVED_FROM_PARTICELLA,
        None,
        None,
        "Capacitas 1/680",
        id="resolved-from-particella",
    ),
]


@pytest.mark.parametrize(
    ("setup", "row_values", "expected", "subalterno", "sezione", "descrizione"), CREATE_CASES
)
def test_creates_unit_with_resolved_fields_and_flushes(
    world: World,
    setup: Callable[[World], None],
    row_values: dict[str, str],
    expected: dict[str, Any],
    subalterno: str | None,
    sezione: str | None,
    descrizione: str,
) -> None:
    setup(world)
    world.statements.clear()

    unit = terreni._find_or_create_unit(
        world.db, CapacitasTerrenoRow(Foglio="1", Partic="680", **row_values)
    )

    assert unit is not None
    inserts = [
        statement
        for statement, _ in world.statements
        if statement.startswith("INSERT INTO cat_consorzio_units")
    ]
    assert len(inserts) == 1
    for column in (
        *BACKFILL_FIELDS,
        "sezione_catastale",
        "subalterno",
        "descrizione",
        "source_first_seen",
    ):
        assert column in inserts[0]
    assert unit in world.db and unit not in world.db.new
    assert {name: getattr(unit, name) for name in BACKFILL_FIELDS} == _resolve(world, expected)
    assert (unit.foglio, unit.particella, unit.subalterno, unit.sezione_catastale) == (
        "1",
        "680",
        subalterno,
        sezione,
    )
    assert unit.descrizione == descrizione
    assert (unit.source_first_seen, unit.source_last_seen, unit.is_active) == (
        date.today(),
        date.today(),
        True,
    )

    world.statements.clear()
    again = terreni._find_or_create_unit(
        world.db, CapacitasTerrenoRow(Foglio="1", Partic="680", **row_values)
    )

    assert again is unit
    assert not [statement for statement, _ in world.statements if statement.startswith("INSERT")]
    assert world.db.scalar(select(func.count()).select_from(CatConsorzioUnit)) == 1


BACKFILL_CASES = [
    pytest.param(
        _uras_with_particella,
        {**URAS_ROW, "Sub": " 2 ", "Sez": "A"},
        None,
        SOURCE_MATCH,
        id="empty-unit-source-match",
    ),
    pytest.param(
        _uras_with_particella,
        {**URAS_ROW, "Sub": "2", "Sez": "A"},
        PRESET_UNIT_VALUES,
        PRESET_UNIT_VALUES,
        id="preset-unit-never-overwritten",
    ),
    pytest.param(
        _uras,
        {**URAS_ROW, "Sub": "2", "Sez": "A"},
        None,
        SOURCE_ONLY_WITH_COMUNE,
        id="empty-unit-source-only",
    ),
    pytest.param(_nothing, {"Sub": "2", "Sez": "A"}, None, NO_COMUNE, id="empty-unit-no-comune"),
    pytest.param(
        _nothing,
        {"Belfiore": "Q000", "Sub": "2", "Sez": "A"},
        None,
        NO_COMUNE_WITH_BELFIORE,
        id="empty-unit-belfiore-without-comune",
    ),
    pytest.param(
        _particella_found_by_belfiore,
        {"Belfiore": "Q111", "Sub": "2", "Sez": "A"},
        None,
        {**NO_COMUNE, "source_codice_catastale": "Q111"},
        id="sub-mismatch-no-particella",
    ),
    pytest.param(
        _sub2_particella_found_by_belfiore,
        {"Belfiore": "Q111", "Sub": "2", "Sez": "A"},
        None,
        RESOLVED_FROM_PARTICELLA,
        id="empty-unit-resolved-from-particella",
    ),
    pytest.param(
        _nothing,
        {"Sub": "2", "Sez": "A"},
        {"source_codice_catastale": "Z999"},
        {**NO_COMUNE, "source_codice_catastale": "Z999"},
        id="belfiore-kept-when-set",
    ),
    pytest.param(
        _uras,
        {**URAS_ROW, "Sub": "2", "Sez": "A"},
        {"comune_id": uuid.UUID(int=9), "source_comune_label": "Kept"},
        {**SOURCE_ONLY_WITH_COMUNE, "comune_id": uuid.UUID(int=9), "source_comune_label": "Kept"},
        id="partial-preset-mixed",
    ),
]


@pytest.mark.parametrize(("setup", "row_values", "preset", "expected"), BACKFILL_CASES)
def test_backfills_only_missing_fields_on_existing_unit(
    world: World,
    setup: Callable[[World], None],
    row_values: dict[str, str],
    preset: dict[str, Any] | None,
    expected: dict[str, Any],
) -> None:
    setup(world)
    existing = CatConsorzioUnit(
        foglio="1",
        particella="680",
        subalterno="2",
        sezione_catastale="A",
        descrizione="Kept description",
        source_first_seen=OLD_DAY,
        source_last_seen=OLD_DAY,
        **(preset or {}),
    )
    world.db.add(existing)
    world.db.flush()
    world.statements.clear()

    unit = terreni._find_or_create_unit(
        world.db, CapacitasTerrenoRow(Foglio="1", Partic="680", **row_values)
    )

    assert unit is existing
    assert not [
        statement for statement, _ in world.statements if not statement.startswith("SELECT")
    ]
    assert {name: getattr(unit, name) for name in BACKFILL_FIELDS} == _resolve(world, expected)
    assert (unit.descrizione, unit.source_first_seen, unit.source_last_seen) == (
        "Kept description",
        OLD_DAY,
        date.today(),
    )
    assert world.db.scalar(select(func.count()).select_from(CatConsorzioUnit)) == 1


def test_untouched_backfill_fields_are_not_in_the_update(world: World) -> None:
    existing = CatConsorzioUnit(
        foglio="1",
        particella="680",
        subalterno="2",
        sezione_catastale="A",
        source_last_seen=OLD_DAY,
    )
    world.db.add(existing)
    world.db.flush()
    world.statements.clear()

    terreni._find_or_create_unit(
        world.db, CapacitasTerrenoRow(Foglio="1", Partic="680", Sub="2", Sez="A")
    )
    world.db.flush()

    updates = [
        statement
        for statement, _ in world.statements
        if statement.startswith("UPDATE cat_consorzio_units")
    ]
    assert len(updates) == 1
    set_clause = updates[0].split(" SET ", 1)[1].split(" WHERE ", 1)[0]
    assert [part.split("=")[0] for part in set_clause.split(", ")] == [
        "comune_resolution_mode",
        "source_last_seen",
        "updated_at",
    ]


LOOKUP_MISS_CASES = [
    pytest.param({"Sub": "3", "Sez": "A"}, id="different-sub"),
    pytest.param({"Sez": "A"}, id="missing-sub"),
    pytest.param({"Sub": "2"}, id="missing-sezione"),
    pytest.param({"Sub": "2", "Sez": "B"}, id="different-sezione"),
]


@pytest.mark.parametrize("row_values", LOOKUP_MISS_CASES)
def test_lookup_keys_must_all_match_otherwise_a_new_unit_is_created(
    world: World, row_values: dict[str, str]
) -> None:
    existing = CatConsorzioUnit(foglio="1", particella="680", subalterno="2", sezione_catastale="A")
    world.db.add(existing)
    world.db.flush()

    unit = terreni._find_or_create_unit(
        world.db, CapacitasTerrenoRow(Foglio="1", Partic="680", **row_values)
    )

    assert unit is not None and unit is not existing
    assert world.db.scalar(select(func.count()).select_from(CatConsorzioUnit)) == 2


@pytest.mark.parametrize(
    "row_values",
    [
        pytest.param({"Partic": "680"}, id="missing-foglio"),
        pytest.param({"Foglio": "1"}, id="missing-particella"),
        pytest.param({"Foglio": "", "Partic": "680"}, id="empty-foglio"),
        pytest.param({"Foglio": "1", "Partic": ""}, id="empty-particella"),
    ],
)
def test_rows_without_foglio_or_particella_are_skipped_without_queries(
    world: World, row_values: dict[str, str]
) -> None:
    world.statements.clear()

    assert terreni._find_or_create_unit(world.db, CapacitasTerrenoRow(**row_values)) is None
    assert world.statements == []
