"""Characterization of the riordino block export rows (R375).

``_block_export_rows`` feeds the block summary CSV. These tests pin the column
order, the ``(foglio, particella)`` sort with ``None`` treated as ``""``, the
empty-string fallbacks, the Capacitas ``not_checked`` default and the
``reviewed_at`` ISO formatting.
"""

from __future__ import annotations

from datetime import datetime
from types import SimpleNamespace
from typing import Any

from app.modules.riordino.services.block_service import _block_export_rows

COLUMNS = [
    "block_code",
    "block_title",
    "block_status",
    "municipality",
    "selection_type",
    "national_cadastral_reference",
    "codice_catastale",
    "foglio",
    "particella",
    "catasto_match_status",
    "catasto_match_reason",
    "capacitas_match_status",
    "operator_review_status",
    "operator_review_notes",
    "sister_visura_status",
    "sister_visura_request_id",
    "sister_visura_document_ref",
    "reviewed_by",
    "reviewed_at",
]

EMPTY_SNAPSHOT: dict[str, Any] = {
    "national_cadastral_reference": None,
    "codice_catastale": None,
    "foglio": None,
    "particella": None,
    "cat_particella_match_status": None,
    "cat_particella_match_reason": None,
    "capacitas_payload_json": None,
    "operator_review_status": None,
    "operator_review_notes": None,
    "sister_visura_status": None,
    "sister_visura_request_id": None,
    "sister_visura_document_ref": None,
    "reviewed_by": None,
    "reviewed_at": None,
}


def _snapshot(**values: Any) -> SimpleNamespace:
    return SimpleNamespace(**{**EMPTY_SNAPSHOT, **values})


def _block(snapshots: list[SimpleNamespace], **values: Any) -> SimpleNamespace:
    base = {
        "code": "BLK-1",
        "title": "Blocco",
        "status": "open",
        "municipality": "Comune",
        "selection_type": "parcel_list",
    }
    return SimpleNamespace(parcel_snapshots=snapshots, **{**base, **values})


def test_empty_block_has_no_rows() -> None:
    assert _block_export_rows(_block([])) == []


def test_full_snapshot_row_values_and_column_order() -> None:
    reviewed_at = datetime(2026, 10, 1, 12, 30, 5)
    snapshot = _snapshot(
        national_cadastral_reference="H501-001-00001",
        codice_catastale="H501",
        foglio="1",
        particella="10",
        cat_particella_match_status="matched",
        cat_particella_match_reason="exact",
        capacitas_payload_json={"match_status": "found"},
        operator_review_status="approved",
        operator_review_notes="ok",
        sister_visura_status="downloaded",
        sister_visura_request_id="req-1",
        sister_visura_document_ref="doc-1",
        reviewed_by=7,
        reviewed_at=reviewed_at,
    )
    rows = _block_export_rows(_block([snapshot]))
    assert [list(row) for row in rows] == [COLUMNS]
    assert rows[0] == {
        "block_code": "BLK-1",
        "block_title": "Blocco",
        "block_status": "open",
        "municipality": "Comune",
        "selection_type": "parcel_list",
        "national_cadastral_reference": "H501-001-00001",
        "codice_catastale": "H501",
        "foglio": "1",
        "particella": "10",
        "catasto_match_status": "matched",
        "catasto_match_reason": "exact",
        "capacitas_match_status": "found",
        "operator_review_status": "approved",
        "operator_review_notes": "ok",
        "sister_visura_status": "downloaded",
        "sister_visura_request_id": "req-1",
        "sister_visura_document_ref": "doc-1",
        "reviewed_by": 7,
        "reviewed_at": "2026-10-01T12:30:05",
    }


def test_empty_snapshot_row_fallbacks() -> None:
    rows = _block_export_rows(_block([_snapshot()], municipality=None))
    assert [list(row) for row in rows] == [COLUMNS]
    assert rows[0] == {
        "block_code": "BLK-1",
        "block_title": "Blocco",
        "block_status": "open",
        "municipality": "",
        "selection_type": "parcel_list",
        "national_cadastral_reference": None,
        "codice_catastale": "",
        "foglio": "",
        "particella": "",
        "catasto_match_status": None,
        "catasto_match_reason": "",
        "capacitas_match_status": "not_checked",
        "operator_review_status": None,
        "operator_review_notes": "",
        "sister_visura_status": None,
        "sister_visura_request_id": "",
        "sister_visura_document_ref": "",
        "reviewed_by": "",
        "reviewed_at": "",
    }


def test_capacitas_payload_without_match_status_defaults_to_not_checked() -> None:
    rows = _block_export_rows(_block([_snapshot(capacitas_payload_json={"other": 1})]))
    assert rows[0]["capacitas_match_status"] == "not_checked"


def test_falsy_values_fall_back_to_empty_string() -> None:
    snapshot = _snapshot(
        codice_catastale="", operator_review_notes="", reviewed_by=0, capacitas_payload_json={}
    )
    row = _block_export_rows(_block([snapshot], municipality=""))[0]
    assert (
        row["municipality"],
        row["codice_catastale"],
        row["operator_review_notes"],
        row["reviewed_by"],
    ) == ("", "", "", "")
    assert row["capacitas_match_status"] == "not_checked"


def test_rows_sorted_by_foglio_then_particella_with_none_as_empty() -> None:
    snapshots = [
        _snapshot(foglio="2", particella="1", national_cadastral_reference="a"),
        _snapshot(foglio="1", particella="5", national_cadastral_reference="b"),
        _snapshot(foglio=None, particella="9", national_cadastral_reference="c"),
        _snapshot(foglio="1", particella=None, national_cadastral_reference="d"),
        _snapshot(foglio="1", particella="10", national_cadastral_reference="e"),
    ]
    rows = _block_export_rows(_block(snapshots))
    assert [row["national_cadastral_reference"] for row in rows] == ["c", "d", "e", "b", "a"]
