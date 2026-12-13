"""Characterization of ``_update_unit`` in the Capacitas consorzio grid import.

Differential on the unit state and on the return value: every case lists the
starting unit fields, the resolution inputs and the exact expected fields after
the call. No database is used: units are transient ORM instances.
"""

from __future__ import annotations

import uuid
from datetime import date
from types import SimpleNamespace
from typing import Any

import pytest

from app.models.catasto_phase1 import CatConsorzioUnit
from app.services import capacitas_consorzio_grid_import as grid_import
from app.services.capacitas_consorzio_grid_import import UnitResolution, _update_unit

FIXED_TODAY = date(2026, 3, 14)

PARTICELLA_ID = uuid.UUID("00000000-0000-0000-0000-0000000000a1")
CANONICAL_ID = uuid.UUID("00000000-0000-0000-0000-0000000000b2")
SOURCE_ID = uuid.UUID("00000000-0000-0000-0000-0000000000c3")
EXISTING_ID = uuid.UUID("00000000-0000-0000-0000-0000000000d4")

PARTICELLA = SimpleNamespace(id=PARTICELLA_ID)
CANONICAL = SimpleNamespace(id=CANONICAL_ID, cod_comune_capacitas=165)
SOURCE = SimpleNamespace(id=SOURCE_ID)

ROW = SimpleNamespace(
    source_cod_comune_capacitas=280,
    source_codice_catastale="A357",
    source_comune_label="Arborea",
)

FIELDS = (
    "particella_id",
    "comune_id",
    "cod_comune_capacitas",
    "source_comune_id",
    "source_cod_comune_capacitas",
    "source_codice_catastale",
    "source_comune_label",
    "comune_resolution_mode",
    "source_last_seen",
    "is_active",
)

EMPTY_UNIT: dict[str, Any] = {
    "particella_id": None,
    "comune_id": None,
    "cod_comune_capacitas": None,
    "source_comune_id": None,
    "source_cod_comune_capacitas": None,
    "source_codice_catastale": None,
    "source_comune_label": None,
    "comune_resolution_mode": None,
    "source_last_seen": None,
    "is_active": False,
}

FILLED_UNIT: dict[str, Any] = {
    "particella_id": EXISTING_ID,
    "comune_id": EXISTING_ID,
    "cod_comune_capacitas": 999,
    "source_comune_id": EXISTING_ID,
    "source_cod_comune_capacitas": 111,
    "source_codice_catastale": "B354",
    "source_comune_label": "Cabras",
    "comune_resolution_mode": "manual",
    "source_last_seen": date(2020, 1, 1),
    "is_active": False,
}

ALL_FROM_SOURCES: dict[str, Any] = {
    "particella_id": PARTICELLA_ID,
    "comune_id": CANONICAL_ID,
    "cod_comune_capacitas": 165,
    "source_comune_id": SOURCE_ID,
    "source_cod_comune_capacitas": 280,
    "source_codice_catastale": "A357",
    "source_comune_label": "Arborea",
    "comune_resolution_mode": "source_match",
    "source_last_seen": FIXED_TODAY,
    "is_active": True,
}

CASES: list[tuple[str, dict[str, Any], dict[str, Any], dict[str, Any]]] = [
    (
        "empty unit, every source present: all fields filled",
        EMPTY_UNIT,
        {"particella": PARTICELLA, "canonical": CANONICAL, "source": SOURCE},
        ALL_FROM_SOURCES,
    ),
    (
        "empty unit, no resolution objects: only row/mode fields and markers",
        EMPTY_UNIT,
        {"particella": None, "canonical": None, "source": None},
        {
            **EMPTY_UNIT,
            "source_cod_comune_capacitas": 280,
            "source_codice_catastale": "A357",
            "source_comune_label": "Arborea",
            "comune_resolution_mode": "source_match",
            "source_last_seen": FIXED_TODAY,
            "is_active": True,
        },
    ),
    (
        "filled unit is preserved, only markers change",
        FILLED_UNIT,
        {"particella": PARTICELLA, "canonical": CANONICAL, "source": SOURCE},
        {**FILLED_UNIT, "source_last_seen": FIXED_TODAY, "is_active": True},
    ),
    (
        "canonical present, comune_id set: only cod_comune_capacitas filled",
        {**EMPTY_UNIT, "comune_id": EXISTING_ID},
        {"particella": None, "canonical": CANONICAL, "source": None},
        {
            **EMPTY_UNIT,
            "comune_id": EXISTING_ID,
            "cod_comune_capacitas": 165,
            "source_cod_comune_capacitas": 280,
            "source_codice_catastale": "A357",
            "source_comune_label": "Arborea",
            "comune_resolution_mode": "source_match",
            "source_last_seen": FIXED_TODAY,
            "is_active": True,
        },
    ),
    (
        "canonical present, cod set: only comune_id filled",
        {**EMPTY_UNIT, "cod_comune_capacitas": 7},
        {"particella": None, "canonical": CANONICAL, "source": None},
        {
            **EMPTY_UNIT,
            "comune_id": CANONICAL_ID,
            "cod_comune_capacitas": 7,
            "source_cod_comune_capacitas": 280,
            "source_codice_catastale": "A357",
            "source_comune_label": "Arborea",
            "comune_resolution_mode": "source_match",
            "source_last_seen": FIXED_TODAY,
            "is_active": True,
        },
    ),
    (
        "is-None fields keep falsy values, or-fields replace falsy values",
        {
            **EMPTY_UNIT,
            "cod_comune_capacitas": 0,
            "source_cod_comune_capacitas": 0,
            "source_codice_catastale": "",
            "source_comune_label": "",
            "comune_resolution_mode": "",
        },
        {"particella": PARTICELLA, "canonical": CANONICAL, "source": SOURCE},
        {**ALL_FROM_SOURCES, "cod_comune_capacitas": 0},
    ),
    (
        "falsy row values do not replace existing or-fields",
        {**FILLED_UNIT, "source_comune_label": None},
        {
            "particella": None,
            "canonical": None,
            "source": None,
            "row": SimpleNamespace(
                source_cod_comune_capacitas=None,
                source_codice_catastale="",
                source_comune_label=None,
            ),
        },
        {
            **FILLED_UNIT,
            "source_comune_label": None,
            "source_last_seen": FIXED_TODAY,
            "is_active": True,
        },
    ),
]


@pytest.mark.parametrize(
    ("start", "inputs", "expected"),
    [case[1:] for case in CASES],
    ids=[case[0] for case in CASES],
)
def test_update_unit_state(
    monkeypatch: pytest.MonkeyPatch,
    start: dict[str, Any],
    inputs: dict[str, Any],
    expected: dict[str, Any],
) -> None:
    monkeypatch.setattr(grid_import, "date", SimpleNamespace(today=lambda: FIXED_TODAY))
    unit = CatConsorzioUnit(**start)
    resolution = UnitResolution(
        source_comune=inputs["source"],
        canonical_comune=inputs["canonical"],
        particella=inputs["particella"],
        resolution_mode="source_match",
        classification="unit_existing_exact",
    )

    result = _update_unit(unit, inputs.get("row", ROW), resolution)

    assert result is None
    assert {field: getattr(unit, field) for field in FIELDS} == expected
