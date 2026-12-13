from __future__ import annotations

import pandas as pd
import pytest

import app.services.elaborazioni_batches as batches


@pytest.mark.parametrize(
    ("filename", "reader_name"),
    [
        ("rows.csv", "read_csv"),
        ("ROWS.CSV", "read_csv"),
        ("rows.xlsx", "read_excel"),
        ("Rows.XlSx", "read_excel"),
    ],
)
def test_load_upload_records_dispatches_on_case_insensitive_suffix(
    monkeypatch: pytest.MonkeyPatch, filename: str, reader_name: str
) -> None:
    calls: list[tuple[str, bytes, dict[str, object]]] = []

    def make_reader(name: str):
        def reader(buffer, **kwargs):
            calls.append((name, buffer.read(), kwargs))
            return pd.DataFrame({"Comune": [" Oristano "], "FG": ["1"], "Mapp": ["2"]})

        return reader

    monkeypatch.setattr(batches.pd, "read_csv", make_reader("read_csv"))
    monkeypatch.setattr(batches.pd, "read_excel", make_reader("read_excel"))

    records = batches.load_upload_records(filename, b"payload")

    assert calls == [(reader_name, b"payload", {"dtype": str, "keep_default_na": False})]
    assert records == [
        {
            "comune": "Oristano",
            "foglio": "1",
            "particella": "2",
            "sezione": "",
            "subalterno": "",
            "catasto": "Terreni",
            "tipo_visura": "Sintetica",
        }
    ]


@pytest.mark.parametrize("filename", ["rows.txt", "rows.xls", "rows", "rows.csv.bak"])
def test_load_upload_records_rejects_unsupported_suffix_without_reading(
    monkeypatch: pytest.MonkeyPatch, filename: str
) -> None:
    def forbidden_reader(*_args, **_kwargs):
        raise AssertionError("reader must not be called")

    monkeypatch.setattr(batches.pd, "read_csv", forbidden_reader)
    monkeypatch.setattr(batches.pd, "read_excel", forbidden_reader)

    with pytest.raises(batches.BatchValidationError) as exc_info:
        batches.load_upload_records(filename, b"comune\nA\n")

    assert exc_info.value.message == "Unsupported file format. Use CSV or XLSX."
    assert exc_info.value.errors == []
    assert exc_info.value.__cause__ is None
    assert exc_info.value.__context__ is None


def test_load_upload_records_maps_real_csv_and_xlsx_files(tmp_path) -> None:
    frame = pd.DataFrame(
        {"Citta": ["Uras", ""], "fg": ["3", ""], "particella": [" 7 ", ""], "Note": ["x", ""]}
    )
    xlsx_path = tmp_path / "rows.xlsx"
    frame.to_excel(xlsx_path, index=False)
    expected = [
        {
            "comune": "Uras",
            "foglio": "3",
            "particella": "7",
            "Note": "x",
            "sezione": "",
            "subalterno": "",
            "catasto": "Terreni",
            "tipo_visura": "Sintetica",
        },
        {
            "comune": "",
            "foglio": "",
            "particella": "",
            "Note": "",
            "sezione": "",
            "subalterno": "",
            "catasto": "Terreni",
            "tipo_visura": "Sintetica",
        },
    ]

    csv_records = batches.load_upload_records("rows.csv", frame.to_csv(index=False).encode("utf-8"))
    xlsx_records = batches.load_upload_records("rows.xlsx", xlsx_path.read_bytes())

    assert csv_records == expected
    # read_excel drops the fully blank row, read_csv keeps it as empty strings.
    assert xlsx_records == expected[:1]
