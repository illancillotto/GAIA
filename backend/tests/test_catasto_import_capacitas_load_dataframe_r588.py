"""Characterization of the Capacitas workbook loader (sheet selection, column cleaning, anno)."""

import hashlib
import math
from io import BytesIO

import pandas as pd
import pytest

from app.modules.catasto.services.import_capacitas import _load_capacitas_dataframe

FULL_NUMERIC_DTYPES = {
    "anno_campagna": "float64",
    "cod_provincia": "float64",
    "cod_comune_capacitas": "float64",
    "cod_frazione": "float64",
    "num_distretto": "int64",
    "sup_catastale_mq": "float64",
    "sup_irrigabile_mq": "float64",
    "ind_spese_fisse": "float64",
    "imponibile_sf": "int64",
    "aliquota_0648": "float64",
    "importo_0648": "int64",
    "aliquota_0985": "float64",
    "importo_0985": "int64",
}


def _workbook(sheets: dict[str, pd.DataFrame]) -> bytes:
    buffer = BytesIO()
    with pd.ExcelWriter(buffer, engine="openpyxl") as writer:
        for name, frame in sheets.items():
            frame.to_excel(writer, sheet_name=name, index=False)
    return buffer.getvalue()


def _full_source() -> pd.DataFrame:
    return pd.DataFrame(
        {
            "ANNO": ["2025", None],
            "PVC": ["95", "x"],
            "COM": ["165", ""],
            "CCO": [" C001 ", "nan"],
            "FRA": ["3", None],
            "DISTRETTO": ["08", "291"],
            "Unnamed: 7": ["Distretto 8", None],
            "COMUNE": ["Arborea", "  "],
            "SEZIONE": [None, "A"],
            "FOGLIO": [" 12 ", None],
            "PARTIC": ["345", " 7"],
            "SUB": ["1", None],
            "SUP.CATA.": ["100.5", "abc"],
            "SUP.IRRIGABILE": ["90", None],
            "Ind. Spese Fisse": ["1,5", "2"],
            "Imponibile s.f.": ["10", "11"],
            "ESENTE 0648": ["X", None],
            "ALIQUOTA 0648": ["0.1", "0.2"],
            "IMPORTO 0648": ["1", "2"],
            "ALIQUOTA 0985": ["0.3", None],
            "IMPORTO 0985": ["3", "4"],
            "DENOMINAZIONE": ["Rossi Mario", None],
            "CODICE FISCALE": ["RSSMRA80A01H501U", "nan"],
            "EXTRA": ["keep", None],
        }
    )


def _assert_cells(series: pd.Series, expected: list[object]) -> None:
    for actual, wanted in zip(series.tolist(), expected, strict=True):
        if isinstance(wanted, float) and math.isnan(wanted):
            assert isinstance(actual, float) and math.isnan(actual)
        else:
            assert actual == wanted
            assert type(actual) is type(wanted)


def test_load_full_workbook_maps_cleans_and_coerces_columns() -> None:
    file_bytes = _workbook({"Note": pd.DataFrame({"a": ["1"]}), "RUOLI 2025": _full_source()})

    dataframe, anno, file_hash = _load_capacitas_dataframe(file_bytes)

    assert file_hash == hashlib.sha256(file_bytes).hexdigest()
    assert anno == 2025
    assert list(dataframe.columns) == [
        "anno_campagna",
        "cod_provincia",
        "cod_comune_capacitas",
        "cco",
        "cod_frazione",
        "num_distretto",
        "nome_distretto_loc",
        "nome_comune",
        "sezione_catastale",
        "foglio",
        "particella",
        "subalterno",
        "sup_catastale_mq",
        "sup_irrigabile_mq",
        "ind_spese_fisse",
        "imponibile_sf",
        "esente_0648",
        "aliquota_0648",
        "importo_0648",
        "aliquota_0985",
        "importo_0985",
        "denominazione",
        "codice_fiscale",
        "EXTRA",
    ]
    assert {
        column: str(dataframe[column].dtype) for column in FULL_NUMERIC_DTYPES
    } == FULL_NUMERIC_DTYPES
    assert (
        dataframe.dtypes[
            [column for column in dataframe.columns if column not in FULL_NUMERIC_DTYPES]
        ]
        .eq(object)
        .all()
    )
    nan = float("nan")
    _assert_cells(dataframe["anno_campagna"], [2025.0, nan])
    _assert_cells(dataframe["cod_provincia"], [95.0, nan])
    _assert_cells(dataframe["cod_comune_capacitas"], [165.0, nan])
    _assert_cells(dataframe["num_distretto"], [8, 291])
    _assert_cells(dataframe["imponibile_sf"], [10, 11])
    _assert_cells(dataframe["sup_catastale_mq"], [100.5, nan])
    _assert_cells(dataframe["ind_spese_fisse"], [nan, 2.0])
    _assert_cells(dataframe["aliquota_0985"], [0.3, nan])
    _assert_cells(dataframe["foglio"], ["12", ""])
    _assert_cells(dataframe["particella"], ["345", "7"])
    assert dataframe["cco"].tolist() == ["C001", None]
    assert dataframe["nome_comune"].tolist() == ["Arborea", None]
    assert dataframe["sezione_catastale"].tolist() == [None, "A"]
    assert dataframe["subalterno"].tolist() == ["1", None]
    assert dataframe["codice_fiscale"].tolist() == ["RSSMRA80A01H501U", None]
    assert dataframe["denominazione"].tolist() == ["Rossi Mario", None]
    assert dataframe["nome_distretto_loc"].tolist() == ["Distretto 8", None]
    _assert_cells(dataframe["esente_0648"], ["X", nan])
    _assert_cells(dataframe["EXTRA"], ["keep", nan])


def test_load_workbook_with_aliases_and_without_optional_columns() -> None:
    source = pd.DataFrame({"DENOMINAZ": [" Bianchi "], "CODFISC": [None], "FOGLIO": ["5"]})

    dataframe, anno, _ = _load_capacitas_dataframe(_workbook({"ruoli": source}))

    assert anno is None
    assert list(dataframe.columns) == ["denominazione", "codice_fiscale", "foglio"]
    assert dataframe["denominazione"].tolist() == ["Bianchi"]
    assert dataframe["codice_fiscale"].tolist() == [None]
    assert dataframe["foglio"].tolist() == ["5"]


def test_load_workbook_with_empty_anno_column_returns_no_anno() -> None:
    source = pd.DataFrame({"ANNO": [None, None], "PVC": ["95", "x"]})

    dataframe, anno, _ = _load_capacitas_dataframe(_workbook({"Ruoli 2024": source}))

    assert anno is None
    assert dataframe["anno_campagna"].dtype == "float64"
    _assert_cells(dataframe["cod_provincia"], [95.0, float("nan")])


def test_load_workbook_picks_first_ruoli_sheet() -> None:
    first = pd.DataFrame({"ANNO": ["2023"]})
    second = pd.DataFrame({"ANNO": ["2024"]})

    _, anno, _ = _load_capacitas_dataframe(
        _workbook({"Altro": second, "Ruoli 2023": first, "Ruoli 2024": second})
    )

    assert anno == 2023


def test_load_workbook_without_ruoli_sheet_raises() -> None:
    with pytest.raises(ValueError, match=r"^Sheet 'Ruoli ANNO' non trovato nel file Excel\.$"):
        _load_capacitas_dataframe(_workbook({"Dati": pd.DataFrame({"ANNO": ["2025"]})}))


def test_load_non_excel_bytes_propagates_reader_error() -> None:
    with pytest.raises(ValueError, match="Excel file format cannot be determined"):
        _load_capacitas_dataframe(b"ANNO;PVC\n2025;95\n")


def test_load_workbook_with_both_alias_headers_fails_on_duplicate_target_column() -> None:
    source = pd.DataFrame({"DENOMINAZIONE": ["x"], "DENOMINAZ": ["y"], "ANNO": ["2024"]})

    with pytest.raises(ValueError, match="truth value of a Series is ambiguous"):
        _load_capacitas_dataframe(_workbook({"Ruoli": source}))
