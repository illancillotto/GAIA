"""Characterization of the bulk upload cell reading in `_parse_bulk_upload_file`.

Pins the per-column values (None vs "" vs stripped text, non-string Excel cells,
missing optional columns), row order, row_index and skipped count.
"""

from __future__ import annotations

from datetime import datetime
from io import BytesIO

import pytest
from fastapi import HTTPException
from openpyxl import Workbook

from app.modules.catasto.routes.anagrafica import uploads
from app.schemas.catasto_phase1 import CatAnagraficaBulkSearchRow

CADASTRAL = "COMUNE_FOGLIO_PARTICELLA_INTESTATARI"
TAX = "CF_PIVA_PARTICELLE"


def _xlsx(headers: list[object], rows: list[list[object]]) -> bytes:
    workbook = Workbook()
    sheet = workbook.active
    sheet.append(headers)
    for row in rows:
        sheet.append(row)
    buffer = BytesIO()
    workbook.save(buffer)
    workbook.close()
    return buffer.getvalue()


def _row(index: int, **fields: str) -> CatAnagraficaBulkSearchRow:
    return CatAnagraficaBulkSearchRow(row_index=index, **fields)


def test_csv_cadastral_without_optional_sezione_and_sub_columns() -> None:
    content = b"comune,foglio,particella\n Uras , 14 ,  10 \n,,\nArborea,,\n"

    kind, rows, skipped = uploads._parse_bulk_upload_file(content, "input.CSV")

    assert kind == CADASTRAL
    assert rows == [
        _row(2, comune="Uras", foglio="14", particella="10"),
        _row(4, comune="Arborea"),
    ]
    assert skipped == 1


def test_csv_short_rows_yield_none_cells_and_sub_only_row_is_kept() -> None:
    content = b"Comune,Sezione,Foglio,Particella,Sub\nUras\n,,,,7\n, ,  , , \n"

    kind, rows, skipped = uploads._parse_bulk_upload_file(content, "input.csv")

    assert kind == CADASTRAL
    assert rows == [_row(2, comune="Uras"), _row(3, sub="7")]
    assert skipped == 1


def test_csv_sezione_only_row_is_kept_and_foglio_extracts_sezione() -> None:
    content = b"comune,sez,foglio,mappale,subalterno\n,Sez. B,,,\n,,12 sez. C, 5 ,\n"

    _, rows, skipped = uploads._parse_bulk_upload_file(content, "input.csv")

    assert rows == [
        _row(2, sezione="B"),
        _row(3, sezione="C", foglio="12", particella="5"),
    ]
    assert skipped == 0


def test_csv_only_partita_iva_column() -> None:
    content = b"Partita IVA\n 01234567890 \n\n  \nIT999\n"

    kind, rows, skipped = uploads._parse_bulk_upload_file(content, "input.csv")

    assert kind == TAX
    assert rows == [
        _row(2, partita_iva="01234567890"),
        _row(4, partita_iva="IT999"),
    ]
    assert skipped == 1


def test_csv_only_cf_column() -> None:
    content = b"cf\n rssmra80a01h501u \n \n"

    kind, rows, skipped = uploads._parse_bulk_upload_file(content, "input.csv")

    assert kind == TAX
    assert rows == [_row(2, codice_fiscale="rssmra80a01h501u")]
    assert skipped == 1


def test_csv_cf_and_piva_both_kept_per_row() -> None:
    content = b"codice_fiscale,piva\nAAA, 111 \n,222\nBBB,\n"

    _, rows, skipped = uploads._parse_bulk_upload_file(content, "input.csv")

    assert rows == [
        _row(2, codice_fiscale="AAA", partita_iva="111"),
        _row(3, partita_iva="222"),
        _row(4, codice_fiscale="BBB"),
    ]
    assert skipped == 0


def test_xlsx_non_string_cells_are_stringified_and_stripped() -> None:
    content = _xlsx(
        ["Comune", "Foglio", "Particella", "Sub", "Sezione"],
        [
            [165, 14, "  10  ", 0, None],
            [None, 14.5, 3.0, None, None],
            [None, None, None, None, None],
            ["Uras", datetime(2024, 1, 2, 3, 4, 5), True, False, " A "],
        ],
    )

    kind, rows, skipped = uploads._parse_bulk_upload_file(content, "input.xlsx")

    assert kind == CADASTRAL
    assert rows == [
        _row(2, comune="165", foglio="14", particella="10", sub="0"),
        _row(3, foglio="14.5", particella="3"),
        _row(
            5,
            comune="Uras",
            sezione="A",
            foglio="2024-01-02 03:04:05",
            particella="True",
            sub="False",
        ),
    ]
    assert skipped == 1


def test_xlsx_tax_numeric_cells_and_missing_trailing_values() -> None:
    content = _xlsx(
        ["Codice Fiscale", "Partita-IVA"],
        [[None, 1234567890], ["  ABC  "], [0, None], [None, None]],
    )

    kind, rows, skipped = uploads._parse_bulk_upload_file(content, "input.xlsx")

    assert kind == TAX
    assert rows == [
        _row(2, partita_iva="1234567890"),
        _row(3, codice_fiscale="ABC"),
        _row(4, codice_fiscale="0"),
    ]
    assert skipped == 1


def test_cadastral_missing_required_column_message_is_unchanged() -> None:
    with pytest.raises(HTTPException) as excinfo:
        uploads._parse_bulk_upload_file(b"comune,foglio\nUras,1\n", "input.csv")

    assert excinfo.value.status_code == 400
    assert excinfo.value.detail.startswith(
        "Colonne minime mancanti. Richieste: comune, foglio, particella"
    )


CADASTRAL_MISSING_DETAIL = (
    "Colonne minime mancanti. Richieste: comune, foglio, particella "
    "(opzionali: sezione, sub). Nel campo comune puoi usare nome comune, "
    "codice Capacitas numerico o codice catastale/Belfiore."
)
# header -> (cell value, DTO field); "Note" is an unrecognized column.
HEADER_POOL = {
    "Nome Comune": (" Uras ", "comune"),
    "Sezione": (" A ", "sezione"),
    "Foglio": (" 14 ", "foglio"),
    "Mappale": (" 10 ", "particella"),
    "Subalterno": (" 3 ", "sub"),
    "Codice Fiscale": (" RSSMRA ", "codice_fiscale"),
    "Partita IVA": (" 0123 ", "partita_iva"),
    "Note": (" x ", None),
}
TAX_FIELDS = {"codice_fiscale", "partita_iva"}
CADASTRAL_FIELDS = {"comune", "sezione", "foglio", "particella", "sub"}


@pytest.mark.parametrize("mask", range(1, 2 ** len(HEADER_POOL)))
def test_every_header_combination_parses_or_raises_cadastral_error(mask: int) -> None:
    selected = [name for bit, name in enumerate(HEADER_POOL) if mask >> bit & 1]
    content = (
        ",".join(selected) + "\n" + ",".join(HEADER_POOL[name][0] for name in selected) + "\n"
    ).encode()
    present = {HEADER_POOL[name][1]: HEADER_POOL[name][0].strip() for name in selected}
    has_tax = bool(TAX_FIELDS & present.keys())
    has_cadastral = {"comune", "foglio", "particella"} <= present.keys()

    if not has_cadastral and not has_tax:
        with pytest.raises(HTTPException) as excinfo:
            uploads._parse_bulk_upload_file(content, "input.csv")
        assert excinfo.value.status_code == 400
        assert excinfo.value.detail == CADASTRAL_MISSING_DETAIL
        return

    kind, rows, skipped = uploads._parse_bulk_upload_file(content, "input.csv")

    expected_kind, fields = (
        (TAX, TAX_FIELDS) if not has_cadastral else (CADASTRAL, CADASTRAL_FIELDS)
    )
    assert kind == expected_kind
    assert rows == [_row(2, **{k: v for k, v in present.items() if k in fields})]
    assert skipped == 0


def test_unsupported_extension_error_precedes_column_check() -> None:
    with pytest.raises(HTTPException) as excinfo:
        uploads._parse_bulk_upload_file(b"foo\nbar\n", "input.txt")

    assert excinfo.value.status_code == 400
    assert excinfo.value.detail == "Formato file non supportato. Usa .xlsx o .csv."


def test_tax_kind_header_inference_always_has_a_tax_column() -> None:
    aliases = [
        "codice_fiscale",
        "cf",
        "partita_iva",
        "piva",
        "iva",
        "comune",
        "foglio",
        "particella",
    ]
    tax_kinds = 0
    for mask in range(2 ** len(aliases)):
        headers = [name for bit, name in enumerate(aliases) if mask >> bit & 1]
        if uploads._infer_bulk_kind_from_headers(headers) == TAX:
            tax_kinds += 1
            assert uploads._pick_bulk_column(headers, ["codice_fiscale", "cf"]) or (
                uploads._pick_bulk_column(headers, ["partita_iva", "piva", "iva"])
            )
    assert tax_kinds > 0
