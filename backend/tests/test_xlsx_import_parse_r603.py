"""Characterization of ``_parse_xlsx`` with synthetic workbooks only (R603)."""

from datetime import datetime
from io import BytesIO
from typing import Any

import pytest
from openpyxl import Workbook

from app.modules.utenze.services import xlsx_import_service as service


def _xlsx_bytes(rows: list[list[Any]]) -> bytes:
    workbook = Workbook()
    sheet = workbook.active
    for row in rows:
        sheet.append(row)
    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


class _FakeSheet:
    def __init__(self, rows: list[tuple[Any, ...]]) -> None:
        self._rows = rows

    def iter_rows(self, values_only: bool) -> Any:
        assert values_only is True
        return iter(self._rows)


class _FakeWorkbook:
    def __init__(self, rows: list[tuple[Any, ...]]) -> None:
        self.active = _FakeSheet(rows)
        self.closed = False

    def close(self) -> None:
        self.closed = True


def test_parse_xlsx_maps_known_headers_in_column_map_order() -> None:
    rows = service._parse_xlsx(
        _xlsx_bytes(
            [
                ["Nome", "Ignota", "Cod.Fisc.", "Cognome"],
                ["Mario", "x", "RSSMRA80A01H501U", "Rossi"],
            ]
        )
    )

    assert rows == [{"cognome": "Rossi", "nome": "Mario", "codice_fiscale": "RSSMRA80A01H501U"}]
    assert list(rows[0]) == ["cognome", "nome", "codice_fiscale"]


def test_parse_xlsx_uses_first_occurrence_of_duplicated_and_padded_headers() -> None:
    rows = service._parse_xlsx(
        _xlsx_bytes(
            [
                [None, "  Nome ", "Nome", "Cognome", "Cognome"],
                ["vuoto", "Primo", "Secondo", "Bianchi", "Verdi"],
            ]
        )
    )

    assert rows == [{"cognome": "Bianchi", "nome": "Primo"}]


@pytest.mark.parametrize(
    ("cell", "expected"),
    [
        ("  Anna  ", "Anna"),
        ("   ", None),
        (42, 42),
        (1.5, 1.5),
        (True, True),
        (datetime(1980, 1, 2, 3, 4, 5), datetime(1980, 1, 2, 3, 4, 5)),
        (None, None),
    ],
)
def test_parse_xlsx_normalizes_cells(cell: Any, expected: Any) -> None:
    rows = service._parse_xlsx(_xlsx_bytes([["Nome"], [cell]]))

    assert len(rows) == 1
    assert rows[0] == {"nome": expected}
    assert type(rows[0]["nome"]) is type(expected)


def test_parse_xlsx_fills_missing_cells_of_short_rows_and_keeps_empty_rows(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    workbook = _FakeWorkbook(
        [
            ("Cognome", "Nome", "Email"),
            ("Rossi",),
            (),
            (" Neri ", "", "a@b.it"),
        ]
    )
    monkeypatch.setattr(service.openpyxl, "load_workbook", lambda *args, **kwargs: workbook)

    rows = service._parse_xlsx(b"synthetic")

    assert rows == [
        {"cognome": "Rossi", "nome": None, "email": None},
        {"cognome": None, "nome": None, "email": None},
        {"cognome": "Neri", "nome": None, "email": "a@b.it"},
    ]
    assert workbook.closed is True


def test_parse_xlsx_without_known_headers_returns_empty_dicts() -> None:
    rows = service._parse_xlsx(_xlsx_bytes([["Ignota", None], ["a", "b"], ["c", "d"]]))

    assert rows == [{}, {}]


def test_parse_xlsx_header_only_returns_no_rows() -> None:
    assert service._parse_xlsx(_xlsx_bytes([["Nome", "Cognome"]])) == []


def test_parse_xlsx_without_rows_raises_header_error() -> None:
    with pytest.raises(ValueError, match=r"^File Excel privo di intestazione$"):
        service._parse_xlsx(_xlsx_bytes([]))
