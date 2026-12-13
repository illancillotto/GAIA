"""Characterization of the Phase 2 practice payload built from a block (R1060).

Pins every fallback level of ``_phase2_practice_payload``: request data first,
then the block municipality, then the stored block selection (grid/lot codes,
cadastral code, administrative unit, foglio), and finally ``"N/D"`` or the
block code. Also pins key order, value types (codes are always ``str``) and
that zero-padded codes such as ``"08"`` and ``"8"`` stay distinct.
In-memory fakes only.
"""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any
from uuid import UUID

import pytest

from app.modules.riordino.services import block_service

BLOCK_ID = UUID("11111111-1111-1111-1111-111111111111")
KEYS = [
    "block_id",
    "title",
    "description",
    "municipality",
    "grid_code",
    "lot_code",
    "owner_user_id",
]
DEFAULT_TITLE = "Fase 2 - RIOB-2026-0007"
DEFAULT_DESCRIPTION = "Pratica Fase 2 generata dal blocco RIOB-2026-0007"


def _selection(**overrides: Any) -> dict[str, Any]:
    selection: dict[str, Any] = {
        "codice_catastale": None,
        "administrative_unit": None,
        "foglio": None,
        "grid_code": None,
        "lot_code": None,
        "ade_particella_ids": [],
        "parcel_refs": [],
    }
    selection.update(overrides)
    return selection


def _block(municipality: str | None, selection_json: dict[str, Any]) -> Any:
    return SimpleNamespace(
        id=BLOCK_ID,
        code="RIOB-2026-0007",
        municipality=municipality,
        selection_json=selection_json,
        coordinator_user_id=42,
    )


CASES = [
    pytest.param(
        {
            "title": "Titolo",
            "description": "Descrizione",
            "municipality": "Arborea",
            "grid_code": "08",
            "lot_code": "L1",
            "owner_user_id": 7,
        },
        "Oristano",
        _selection(codice_catastale="A357", grid_code="8", lot_code="L9", foglio="3"),
        ("Titolo", "Descrizione", "Arborea", "08", "L1", 7),
        id="request-data-wins",
    ),
    pytest.param(
        {},
        "Oristano",
        _selection(
            codice_catastale="A357",
            administrative_unit="AU",
            grid_code="8",
            lot_code="L9",
            foglio="3",
        ),
        (DEFAULT_TITLE, DEFAULT_DESCRIPTION, "Oristano", "8", "L9", 42),
        id="block-municipality-and-selection-codes",
    ),
    pytest.param(
        {},
        None,
        _selection(codice_catastale="A357", administrative_unit="AU", foglio="08"),
        (DEFAULT_TITLE, DEFAULT_DESCRIPTION, "A357", "A357", "08", 42),
        id="cadastral-code-and-foglio",
    ),
    pytest.param(
        {},
        None,
        _selection(administrative_unit="AU", foglio="8"),
        (DEFAULT_TITLE, DEFAULT_DESCRIPTION, "AU", "AU", "8", 42),
        id="administrative-unit-fallback",
    ),
    pytest.param(
        {},
        None,
        _selection(),
        (DEFAULT_TITLE, DEFAULT_DESCRIPTION, "N/D", "N/D", "RIOB-2026-0007", 42),
        id="all-missing-defaults",
    ),
    pytest.param(
        {},
        None,
        {},
        (DEFAULT_TITLE, DEFAULT_DESCRIPTION, "N/D", "N/D", "RIOB-2026-0007", 42),
        id="empty-selection-dict",
    ),
    pytest.param(
        {
            "title": "",
            "description": "",
            "municipality": "",
            "grid_code": "",
            "lot_code": "",
            "owner_user_id": 0,
        },
        "",
        _selection(
            codice_catastale="", administrative_unit="", grid_code="", lot_code="", foglio=""
        ),
        (DEFAULT_TITLE, DEFAULT_DESCRIPTION, "N/D", "N/D", "RIOB-2026-0007", 42),
        id="empty-strings-and-zero-fall-through",
    ),
    pytest.param(
        {
            "title": None,
            "description": None,
            "municipality": None,
            "grid_code": None,
            "lot_code": None,
            "owner_user_id": None,
        },
        None,
        _selection(codice_catastale=8, grid_code=None, lot_code=None, foglio=8),
        (DEFAULT_TITLE, DEFAULT_DESCRIPTION, "8", "8", "8", 42),
        id="explicit-none-and-non-string-selection",
    ),
    pytest.param(
        {"grid_code": "8", "lot_code": "08"},
        "Oristano",
        _selection(grid_code="08", lot_code="8"),
        (DEFAULT_TITLE, DEFAULT_DESCRIPTION, "Oristano", "8", "08", 42),
        id="zero-padded-codes-stay-distinct",
    ),
]


@pytest.mark.parametrize(("data", "municipality", "selection_json", "expected"), CASES)
def test_phase2_practice_payload_fallbacks(
    data: dict[str, Any],
    municipality: str | None,
    selection_json: dict[str, Any],
    expected: tuple[str, str, str, str, str, int],
) -> None:
    block = _block(municipality, selection_json)

    payload = block_service._phase2_practice_payload(block, data)

    title, description, municipality_out, grid_code, lot_code, owner = expected
    assert list(payload) == KEYS
    assert payload["block_id"] == BLOCK_ID
    assert payload["title"] == title
    assert payload["description"] == description
    assert payload["municipality"] == municipality_out
    assert payload["grid_code"] == grid_code
    assert payload["lot_code"] == lot_code
    assert payload["owner_user_id"] == owner
    assert type(payload["municipality"]) is str
    assert type(payload["grid_code"]) is str
    assert type(payload["lot_code"]) is str
