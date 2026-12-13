"""Characterization tests for the row-level helpers of the presenze XLSM export."""

from datetime import date
from types import SimpleNamespace

import pytest
from openpyxl import Workbook

from app.modules.presenze.services.xlsm_export import (
    ARCHIVE2_CLEAR_SPEC,
    build_archive_record_key,
    clear_sheet_rows,
    close_workbook_resources,
    find_archive_upsert_row,
    find_metadata_source_row,
    normalize_request_display_label,
    normalize_request_prefix,
    resolve_export_absence_code,
    upsert_archive2_row,
    upsert_archivio_row,
)
from app.modules.presenze.services.xlsm_metadata import OperaiMetadata

PERIOD_START = date(2026, 3, 1)
LABEL = "marzo 2026"
METADATA = OperaiMetadata(
    tax_code=None,
    qualifica="Operaio",
    mansione="Escavatorista",
    inquadramento="Q2",
    period_text="Dal 01-03-26",
)


def _collaborator(code: str = "101", *, tax_code: str | None = None, name: str = "Rossi Mario"):
    return SimpleNamespace(employee_code=code, name=name, tax_code=tax_code)


def _sheet(rows: dict[int, dict[int, object]]):
    ws = Workbook().active
    for row, cells in rows.items():
        for col, value in cells.items():
            ws.cell(row, col).value = value
    return ws


def _values(ws, row: int, last_col: int) -> list[object]:
    return [ws.cell(row, col).value for col in range(1, last_col + 1)]


def test_close_workbook_resources_swallows_vba_close_errors_and_closes_workbook():
    calls: list[str] = []

    class BrokenArchive:
        def close(self):
            calls.append("vba")
            raise OSError("already closed")

    workbook = SimpleNamespace(vba_archive=BrokenArchive(), close=lambda: calls.append("workbook"))

    close_workbook_resources(workbook)

    assert calls == ["vba", "workbook"]


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (None, None),
        ("   ", None),
        ("FERIE - Ferie godute ", "Ferie godute"),
        ("  Ferie  ", "Ferie"),
    ],
)
def test_normalize_request_display_label(value, expected):
    assert normalize_request_display_label(value) == expected


@pytest.mark.parametrize(
    ("value", "expected"), [(None, None), ("  ", None), ("ferie - x", "FERIE"), ("ferie", None)]
)
def test_normalize_request_prefix(value, expected):
    assert normalize_request_prefix(value) == expected


@pytest.mark.parametrize(
    ("request_description", "cause", "expected"),
    [
        ("FERIE - Ferie", None, "F"),
        ("SCONOSCIUTO - Altro", "malattia", "M"),
        ("SCONOSCIUTO - Altro", "sconosciuta", None),
        (None, None, None),
    ],
)
def test_resolve_export_absence_code(request_description, cause, expected):
    row = SimpleNamespace(request_description=request_description, resolved_absence_cause=cause)
    assert resolve_export_absence_code(row) == expected


@pytest.mark.parametrize(
    ("source_value", "expected"),
    [
        (None, "3/2026-101"),
        ("2/2026-ABC", "3/2026-ABC"),
        ("2/2026- ", "3/2026-2/2026-"),
        ("101", "3/2026-101"),
        ("RSSMRA80", "3/2026-RSSMRA80"),
    ],
)
def test_build_archive_record_key(source_value, expected):
    assert (
        build_archive_record_key(source_value, period_start=PERIOD_START, employee_code="101")
        == expected
    )


def test_find_metadata_source_row_skips_excluded_row_and_returns_none_when_absent():
    ws = _sheet({5: {2: 101}, 6: {2: 102}, 7: {2: 101}})

    assert find_metadata_source_row(ws, 101) == 5
    assert find_metadata_source_row(ws, 101, exclude_row=5) == 7
    assert find_metadata_source_row(ws, 999) is None


def test_clear_sheet_rows_clears_only_rows_with_a_key_value():
    ws = _sheet(
        {4: {2: 1, 9: "head"}, 5: {2: 101, 9: "x"}, 6: {1: "keep", 2: ""}, 7: {3: LABEL, 540: "y"}}
    )

    clear_sheet_rows(ws, ARCHIVE2_CLEAR_SPEC)

    assert ws.cell(4, 9).value == "head"
    assert ws.cell(5, 2).value is None and ws.cell(5, 9).value is None
    assert ws.cell(6, 1).value == "keep"
    assert ws.cell(7, 3).value is None and ws.cell(7, 540).value is None


def test_upsert_archive2_row_updates_existing_period_row_copying_source_metadata():
    ws = _sheet(
        {
            5: {
                1: "1/2026-RSSMRA80",
                2: 101,
                3: "febbraio 2026",
                5: "mans",
                6: "inq",
                7: "periodo",
            },
            6: {2: 102, 3: LABEL},
            7: {1: "old", 2: 101, 3: LABEL, 5: "stale"},
        }
    )

    row = upsert_archive2_row(ws, _collaborator(), LABEL, period_start=PERIOD_START)

    assert row == 7
    assert _values(ws, 7, 7) == [
        "3/2026-RSSMRA80",
        101,
        LABEL,
        "Rossi Mario",
        "mans",
        "inq",
        "periodo",
    ]


def test_upsert_archive2_row_fills_first_blank_row_from_operai_metadata():
    ws = _sheet({5: {2: 102, 3: LABEL}, 6: {1: "note"}, 7: {2: 103, 3: LABEL}})

    row = upsert_archive2_row(
        ws,
        _collaborator(tax_code="RSSMRA80"),
        LABEL,
        period_start=PERIOD_START,
        operai_metadata_by_employee={101: METADATA},
    )

    assert row == 6
    assert _values(ws, 6, 7) == [
        "3/2026-RSSMRA80",
        101,
        LABEL,
        "Rossi Mario",
        "Escavatorista",
        "Q2",
        "Dal 01-03-26",
    ]


def test_upsert_archive2_row_appends_after_last_row_without_metadata():
    ws = _sheet({5: {2: 102, 3: LABEL}, 6: {2: 103, 3: LABEL}})

    row = upsert_archive2_row(ws, _collaborator(), LABEL, period_start=PERIOD_START)

    assert row == 7
    assert _values(ws, 7, 7) == ["3/2026-101", 101, LABEL, "Rossi Mario", None, None, None]


def test_upsert_archive2_row_on_empty_sheet_starts_at_row_five():
    ws = Workbook().active

    assert upsert_archive2_row(ws, _collaborator(), LABEL, period_start=PERIOD_START) == 5
    assert _values(ws, 5, 4) == ["3/2026-101", 101, LABEL, "Rossi Mario"]


def test_upsert_archivio_row_updates_existing_month_row_copying_source_metadata():
    ws = _sheet(
        {
            2: {2: date(2026, 2, 1), 3: 101, 5: "periodo", 6: "Operaio", 7: "2/2026-ABC"},
            3: {2: PERIOD_START, 3: 101, 5: "stale"},
        }
    )

    row = upsert_archivio_row(ws, _collaborator(), period_start=PERIOD_START)

    assert row == 3
    assert _values(ws, 3, 7) == [
        "=+A2+1",
        PERIOD_START,
        101,
        "Rossi Mario",
        "periodo",
        "Operaio",
        "3/2026-ABC",
    ]


def test_upsert_archivio_row_fills_first_blank_row_from_operai_metadata():
    ws = _sheet({2: {2: PERIOD_START, 3: 102}, 3: {1: "note"}})

    row = upsert_archivio_row(
        ws,
        _collaborator(),
        period_start=PERIOD_START,
        operai_metadata_by_employee={101: METADATA},
    )

    assert row == 3
    assert _values(ws, 3, 7) == [
        "=+A2+1",
        PERIOD_START,
        101,
        "Rossi Mario",
        "Dal 01-03-26",
        "Operaio",
        "3/2026-101",
    ]


def test_upsert_archivio_row_on_empty_sheet_starts_at_row_two():
    ws = Workbook().active

    row = upsert_archivio_row(ws, _collaborator(), period_start=PERIOD_START)

    assert row == 2
    assert _values(ws, 2, 7) == [1, PERIOD_START, 101, "Rossi Mario", None, None, "3/2026-101"]


@pytest.mark.parametrize(
    ("rows", "expected"),
    [
        # The matching key wins over an earlier blank row.
        ({3: {1: "note"}, 4: {2: 101, 3: LABEL}}, 4),
        # Without a match, the first row with both key cells blank (None or "").
        ({2: {2: 101, 3: "aprile 2026"}, 3: {2: "", 3: None}, 4: {2: None, 3: None}}, 3),
        # A half-filled key is not blank: the row is appended after the sheet.
        ({2: {2: 101, 3: ""}, 3: {2: None, 3: LABEL}}, 4),
        # Rows above first_row are never considered.
        ({1: {2: 101, 3: LABEL}}, 2),
    ],
)
def test_find_archive_upsert_row_prefers_match_then_blank_then_append(rows, expected):
    assert find_archive_upsert_row(_sheet(rows), 2, (2, 3), (101, LABEL)) == expected
