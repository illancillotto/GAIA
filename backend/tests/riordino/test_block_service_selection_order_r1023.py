"""Characterization of riordino block AdE selection and snapshot ordering (R1023).

Pins the AdE query built by ``_ade_query_for_selection`` (WHERE clause and bound
parameters compiled for SQLite) for payloads produced by the request schemas,
plus the snapshot ordering shared by ``_build_block_wizard`` and
``_block_export_rows`` (``None`` foglio/particella sorted as empty strings).
No database, session or service: statements are only compiled.
"""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any
from uuid import UUID

import pytest
from fastapi import HTTPException
from sqlalchemy.dialects import sqlite

from app.modules.riordino.schemas.block import BlockCreate, BlockSelectionPreviewRequest
from app.modules.riordino.services import block_service

ADE_ID = UUID("00000000-0000-0000-0000-00000000a001")
COLUMN = "cat_ade_particelle"


def _where(data: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    compiled = block_service._ade_query_for_selection(None, data).compile(dialect=sqlite.dialect())
    return str(compiled).split("\nWHERE ", 1)[1], dict(compiled.params)


def _preview(**values: Any) -> dict[str, Any]:
    return BlockSelectionPreviewRequest(**values).model_dump()


def _create(**values: Any) -> dict[str, Any]:
    return BlockCreate(title="Blocco", coordinator_user_id=1, **values).model_dump()


REF_WITH_CODE = {"codice_catastale": "H501", "foglio": "1", "particella": "2"}
REF_WITHOUT_CODE = {"foglio": "3", "particella": "4"}
REF_WITH_BOTH = {
    "codice_catastale": "A001",
    "administrative_unit": "B002",
    "foglio": "5",
    "particella": "6",
}


@pytest.mark.parametrize(
    ("data", "where", "params"),
    [
        (
            _preview(selection_type="municipality", codice_catastale="H501"),
            f"{COLUMN}.codice_catastale = ?",
            {"codice_catastale_1": "H501"},
        ),
        (
            _create(
                selection_type="municipality", codice_catastale="H501", administrative_unit="X1"
            ),
            f"{COLUMN}.codice_catastale = ? OR {COLUMN}.administrative_unit = ?",
            {"codice_catastale_1": "H501", "administrative_unit_1": "X1"},
        ),
        (
            _preview(selection_type="lot", administrative_unit="X1", foglio="7"),
            f"{COLUMN}.administrative_unit = ? AND {COLUMN}.foglio = ?",
            {"administrative_unit_1": "X1", "foglio_1": "7"},
        ),
        (
            _create(
                selection_type="parcel_list",
                ade_particella_ids=[ADE_ID],
                parcel_refs=[REF_WITH_CODE],
            ),
            f"{COLUMN}.id IN (__[POSTCOMPILE_id_1])",
            {"id_1": [ADE_ID]},
        ),
        (
            _preview(selection_type="gis_selection", ade_particella_ids=[ADE_ID]),
            f"{COLUMN}.id IN (__[POSTCOMPILE_id_1])",
            {"id_1": [ADE_ID]},
        ),
        (
            _preview(selection_type="parcel_list", parcel_refs=[REF_WITH_CODE]),
            f"{COLUMN}.codice_catastale = ? AND {COLUMN}.foglio = ? AND {COLUMN}.particella = ?",
            {"codice_catastale_1": "H501", "foglio_1": "1", "particella_1": "2"},
        ),
        (
            _create(
                selection_type="parcel_list",
                parcel_refs=[REF_WITH_CODE, REF_WITHOUT_CODE, REF_WITH_BOTH],
            ),
            f"{COLUMN}.codice_catastale = ? AND {COLUMN}.foglio = ? AND {COLUMN}.particella = ?"
            f" OR ({COLUMN}.codice_catastale = ? OR {COLUMN}.administrative_unit = ?)"
            f" AND {COLUMN}.foglio = ? AND {COLUMN}.particella = ?",
            {
                "codice_catastale_1": "H501",
                "foglio_1": "1",
                "particella_1": "2",
                "codice_catastale_2": "A001",
                "administrative_unit_1": "B002",
                "foglio_2": "5",
                "particella_2": "6",
            },
        ),
    ],
    ids=[
        "municipality-code",
        "municipality-code-and-unit",
        "lot-unit",
        "parcel-list-ids-win-over-refs",
        "gis-ids",
        "parcel-list-single-ref",
        "parcel-list-skips-ref-without-code",
    ],
)
def test_ade_query_where_clause_and_params(
    data: dict[str, Any], where: str, params: dict[str, Any]
) -> None:
    assert _where(data) == (where, params)


@pytest.mark.parametrize(
    ("data", "detail"),
    [
        (
            _preview(selection_type="parcel_list", parcel_refs=[REF_WITHOUT_CODE]),
            "Invalid block parcel selection",
        ),
        (
            _create(selection_type="parcel_list", parcel_refs=[REF_WITHOUT_CODE]),
            "Invalid block parcel selection",
        ),
        (
            {"selection_type": "parcel_list", "ade_particella_ids": [], "parcel_refs": []},
            "Invalid block parcel selection",
        ),
        (
            {
                "selection_type": "gis_selection",
                "ade_particella_ids": [],
                "parcel_refs": [REF_WITH_CODE],
            },
            "Invalid block parcel selection",
        ),
        (
            {"selection_type": "municipality", "codice_catastale": "", "administrative_unit": None},
            "Missing municipality filter",
        ),
        ({"selection_type": "lot", "codice_catastale": "H501", "foglio": ""}, "Missing lot filter"),
        ({"selection_type": "lot", "codice_catastale": None, "foglio": "1"}, "Missing lot filter"),
        ({"selection_type": "other"}, "Invalid block parcel selection"),
    ],
    ids=[
        "preview-refs-without-code",
        "create-refs-without-code",
        "parcel-list-empty-lists",
        "gis-without-ids",
        "municipality-without-code",
        "lot-without-foglio",
        "lot-without-code",
        "unknown-type",
    ],
)
def test_ade_query_rejects_unusable_selection(data: dict[str, Any], detail: str) -> None:
    with pytest.raises(HTTPException) as exc_info:
        block_service._ade_query_for_selection(None, data)

    assert exc_info.value.status_code == 422
    assert exc_info.value.detail == detail


@pytest.mark.parametrize("schema", [BlockCreate, BlockSelectionPreviewRequest])
def test_schema_payload_always_carries_parcel_refs_list(schema: type) -> None:
    extra = {"title": "Blocco", "coordinator_user_id": 1} if schema is BlockCreate else {}
    data = schema(selection_type="parcel_list", ade_particella_ids=[ADE_ID], **extra).model_dump()

    assert data["parcel_refs"] == []


def _snapshot(snapshot_id: int, foglio: str | None, particella: str | None) -> SimpleNamespace:
    return SimpleNamespace(
        id=UUID(int=snapshot_id),
        foglio=foglio,
        particella=particella,
        national_cadastral_reference=f"REF-{snapshot_id}",
        codice_catastale=None,
        cat_particella_match_status="matched",
        cat_particella_match_reason=None,
        capacitas_payload_json={"match_status": "matched"},
        operator_review_status="pending",
        operator_review_notes=None,
        sister_visura_status="not_requested",
        sister_visura_error=None,
        sister_visura_request_id=None,
        sister_visura_document_ref=None,
        reviewed_by=None,
        reviewed_at=None,
    )


UNSORTED = [
    _snapshot(1, "2", "1"),
    _snapshot(2, None, "9"),
    _snapshot(3, "1", None),
    _snapshot(4, "1", "10"),
    _snapshot(5, None, None),
    _snapshot(6, "", "8"),
]
SORTED_IDS = [5, 6, 2, 3, 4, 1]
SORTED_LABELS = [
    "Fg.- Part.-",
    "Fg.- Part.8",
    "Fg.- Part.9",
    "Fg.1 Part.-",
    "Fg.1 Part.10",
    "Fg.2 Part.1",
]


def _block() -> SimpleNamespace:
    return SimpleNamespace(
        id=UUID(int=99),
        code="RIOB-2026-0001",
        title="Blocco",
        status="open",
        municipality=None,
        selection_type="parcel_list",
        parcel_snapshots=list(UNSORTED),
    )


def test_wizard_tasks_follow_snapshot_order_with_empty_fallbacks() -> None:
    wizard = block_service._build_block_wizard(_block())

    assert [task["snapshot_id"].int for task in wizard["tasks"]] == [
        snapshot_id for snapshot_id in SORTED_IDS for _ in range(2)
    ]
    assert [task["title"] for task in wizard["tasks"][::2]] == [
        f"Confronta AdE, Catasto consortile e Capacitas - {label}" for label in SORTED_LABELS
    ]


def test_export_rows_follow_same_snapshot_order() -> None:
    rows = block_service._block_export_rows(_block())

    assert [row["national_cadastral_reference"] for row in rows] == [
        f"REF-{item}" for item in SORTED_IDS
    ]
    assert [(row["foglio"], row["particella"]) for row in rows] == [
        ("", ""),
        ("", "8"),
        ("", "9"),
        ("1", ""),
        ("1", "10"),
        ("2", "1"),
    ]
