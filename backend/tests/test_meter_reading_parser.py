"""Characterization tests for the meter readings Excel parser (synthetic data only)."""

from __future__ import annotations

import re
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from io import BytesIO
from xml.etree import ElementTree
from zipfile import ZipFile

import pytest
from openpyxl import Workbook

from app.modules.catasto.services import meter_reading_parser as mrp

UNREADABLE_MESSAGE = "File Excel non leggibile. Salvare nuovamente il file come .xlsx da Excel o LibreOffice e riprovare."
STYLES_PATH = "xl/styles.xml"


def _workbook_bytes(workbook: Workbook) -> bytes:
    output = BytesIO()
    workbook.save(output)
    return output.getvalue()


def _rewrite_zip(file_bytes: bytes, transform: dict[str, object]) -> bytes:
    output = BytesIO()
    with ZipFile(BytesIO(file_bytes)) as source, ZipFile(output, "w") as target:
        for name in source.namelist():
            payload = source.read(name)
            if name in transform:
                payload = transform[name](payload)
            target.writestr(name, payload)
    return output.getvalue()


def _zip_with(entries: dict[str, bytes]) -> bytes:
    output = BytesIO()
    with ZipFile(output, "w") as target:
        for name, payload in entries.items():
            target.writestr(name, payload)
    return output.getvalue()


def _styles_xml(families: str) -> bytes:
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        f'<styleSheet xmlns="{mrp._SPREADSHEETML_NS}"><fonts count="1"><font>{families}</font></fonts></styleSheet>'
    ).encode()


@pytest.mark.parametrize(
    ("header", "target_year", "expected"),
    [
        ("Punto di consegna", None, "punto_consegna"),
        ("  matricola\ncontatore ", None, "matricola"),
        ("TARIFFA 2024", None, "tariffa"),
        ("Codice punto di consegna X", None, "punto_consegna"),
        ("TIPOLOGIA IDRANTE NUOVA", None, "tipologia_idrante"),
        ("TIPOLOGIA IDRTE X", None, "tipologia_idrante"),
        ("TIPOLOGIA ALTRO", None, None),
        ("NUOVO CODICE CONTATORE", None, "matricola"),
        ("LETTURA INIZIALE 2025", None, "lettura_iniziale"),
        ("LETTURE INIZIALI", None, "lettura_iniziale"),
        ("LETTURA INTERMEDIA", None, "lettura_iniziale"),
        ("LETTURA FINALE 2024", 2025, "lettura_iniziale"),
        ("LETTURA FINALE 2025", 2025, "lettura_finale"),
        ("LETTURA FINALE 2024", None, "lettura_finale"),
        ("LETTURA FINALE", 2025, "lettura_finale"),
        ("LETTURA", None, "lettura_finale"),
        ("TOTALE M3 2024", None, "consumo_mc"),
        ("DATA LETTURA FINALE", None, "data_lettura"),
        ("OPERATORE LETTURA FINALE", None, "operatore_lettura"),
        ("CODICE FISC. TITOLARE", None, "codice_fiscale"),
        ("CODICEF_X", None, "codice_fiscale"),
        ("UTENTE_X", None, "dui"),
        ("UTENTE24", None, "dui"),
        ("TARIFFA_X", None, "tariffa"),
        ("TITOLARE DUI X", None, "dui"),
        ("TITOLARE DOMANDA IRRIGUA X", None, "dui"),
        ("COLONNA SCONOSCIUTA", None, None),
        (None, None, None),
        # R924: exact aliases that also appear in the fallback chain.
        ("punto_cons", None, "punto_consegna"),
        ("PUNTO_CONS 2024", None, "punto_consegna"),
        ("Tipologia", None, "tipologia_idrante"),
        ("TIPOLOGIA 2025", None, "tipologia_idrante"),
        ("TIPOLOGIA IDRÀNTE", None, None),
        ("Operatore", None, "operatore_lettura"),
        ("OPERATORE 2024", None, "operatore_lettura"),
        ("OPERATORE X", None, None),
        ("OPERATORE INTERVENTO", None, "operatore_intervento"),
        ("MATRIC.", None, "matricola"),
        ("DATA LETTURA\n2025", None, "data_lettura"),
        # R924: header year versus target year on the final reading.
        ("LETTURA FINALE 2026", 2025, "lettura_finale"),
        ("Lettura finale  2024 x", 2025, "lettura_iniziale"),
        ("LETTURA FINALE 1999", 2025, "lettura_finale"),
        ("LETTURA FINALE20240", 2025, "lettura_finale"),
        ("LETTURA 2025", None, None),
        ("UTENTE2", None, None),
        ("UTENTE12345", None, None),
    ],
)
def test_resolve_header_alias(
    header: object, target_year: int | None, expected: str | None
) -> None:
    assert mrp.resolve_header_alias(header, target_year=target_year) == expected


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (None, None),
        ("", None),
        (Decimal("1.5"), Decimal("1.5")),
        (7, Decimal("7")),
        (2.5, Decimal("2.5")),
        ("   ", None),
        ("1.234,5", Decimal("1234.5")),
        ("12,5", Decimal("12.5")),
        ("12.5", Decimal("12.5")),
        ("abc", None),
    ],
)
def test_parse_decimal(value: object, expected: Decimal | None) -> None:
    assert mrp._parse_decimal(value) == expected


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("1.234.567,89", Decimal("1234567.89")),
        ("1,2,3", None),
        ("1.234.567", None),
        (" 1.5 ", Decimal("1.5")),
        (",5", Decimal("0.5")),
        ("5,", Decimal("5")),
        ("-1.000,25", Decimal("-1000.25")),
        (0, Decimal("0")),
        (0.0, Decimal("0.0")),
    ],
)
def test_parse_decimal_separator_shapes(value: object, expected: Decimal | None) -> None:
    result = mrp._parse_decimal(value)
    assert result == expected
    if expected is not None:
        assert str(result) == str(expected)


def test_parse_decimal_returns_same_decimal_instance_and_rejects_bool() -> None:
    original = Decimal("3.10")
    assert mrp._parse_decimal(original) is original
    with pytest.raises(InvalidOperation):
        mrp._parse_decimal(True)


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (None, None),
        ("", None),
        (datetime(2025, 6, 5, 10, 30), date(2025, 6, 5)),
        (date(2025, 6, 5), date(2025, 6, 5)),
        ("   ", None),
        ("05/06/2025", date(2025, 6, 5)),
        ("2025-06-05", date(2025, 6, 5)),
        ("05-06-2025", date(2025, 6, 5)),
        ("05.06.2025", date(2025, 6, 5)),
        ("31/02/2025", None),
    ],
)
def test_parse_date(value: object, expected: date | None) -> None:
    assert mrp._parse_date(value) == expected


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (" 05/06/2025 ", date(2025, 6, 5)),
        (0, None),
        (False, None),
        ("2025/06/05", None),
    ],
)
def test_parse_date_edge_values(value: object, expected: date | None) -> None:
    assert mrp._parse_date(value) == expected


@pytest.mark.parametrize(
    ("item", "expected"),
    [
        ({"record_type": " TIPO X "}, "TIPO X"),
        ({"tipologia_idrante": "Idrante dismesso"}, "DISMESSO"),
        ({"note": "contatore dismesso"}, "DISMESSO"),
        ({"tipologia_idrante": "Non trovato"}, "DA CENSIRE"),
        ({"tipologia_idrante": "da censire"}, "DA CENSIRE"),
        ({"tipologia_idrante": "da verificare"}, "DA CENSIRE"),
        ({"note": "da installare"}, "DA CENSIRE"),
        ({"tipologia_idrante": "inacessibile"}, "DA CENSIRE"),
        ({"tipologia_idrante": "inaccessibile"}, "DA CENSIRE"),
        ({"tipologia_idrante": "sfiato"}, "SFIATO"),
        ({"tipologia_idrante": "saracinesca"}, "SARACINESCA"),
        ({"tipologia_idrante": "predisposizione"}, "PREDISPOSIZIONE"),
        ({"tipologia_idrante": "idrovalvola"}, "IDROVALVOLA"),
        ({"tipologia_idrante": "linea sotterranea"}, "IDROVALVOLA"),
        ({"tipologia_idrante": "diramatore"}, "DIRAMATORE"),
        ({"tipologia_idrante": "vasca"}, "DIRAMATORE"),
        ({"punto_consegna": "Diramatore 4"}, "DIRAMATORE"),
        ({"tipologia_idrante": "flangiato DN 100", "matricola": "M1"}, "CHIUSURA_IDRANTE"),
        ({"tipologia_idrante": "colonnina flangiata"}, "CHIUSURA_IDRANTE"),
        ({"tipologia_idrante": "flangia cieca"}, "CHIUSURA_IDRANTE"),
        ({"tipologia_idrante": "flangia cieca", "dui": "D1"}, "CONT_NO_TES"),
        ({"lettura_finale": Decimal("1")}, "CONT_NO_TES"),
        ({"matricola": ""}, None),
        ({}, None),
    ],
)
def test_infer_record_type(item: dict[str, object], expected: str | None) -> None:
    assert mrp._infer_record_type(item) == expected


@pytest.mark.parametrize(
    ("item", "expected"),
    [
        ({"record_type": "  ", "tipologia_idrante": "sfiato"}, "SFIATO"),
        ({"record_type": "nan", "tipologia_idrante": "sfiato"}, "SFIATO"),
        ({"record_type": "X", "tipologia_idrante": "dismesso"}, "X"),
        ({"tipologia_idrante": "sfiato dismesso"}, "DISMESSO"),
        ({"tipologia_idrante": "da censire", "note": "dismesso"}, "DISMESSO"),
        ({"tipologia_idrante": "sfiato", "note": "da installare"}, "DA CENSIRE"),
        ({"tipologia_idrante": "inaccessibile sfiato"}, "DA CENSIRE"),
        ({"tipologia_idrante": "saracinesca sfiato"}, "SFIATO"),
        ({"tipologia_idrante": "predisposizione saracinesca"}, "SARACINESCA"),
        ({"tipologia_idrante": "idrovalvola predisposizione"}, "PREDISPOSIZIONE"),
        ({"tipologia_idrante": "vasca idrovalvola"}, "IDROVALVOLA"),
        ({"tipologia_idrante": "colonnina flangiata vasca"}, "DIRAMATORE"),
        ({"tipologia_idrante": "flangiato DN 100", "punto_consegna": "diramatore"}, "DIRAMATORE"),
        ({"tipologia_idrante": "sfiato", "punto_consegna": "diramatore"}, "SFIATO"),
        ({"tipologia_idrante": "da installare"}, None),
        ({"note": "sfiato non trovato"}, None),
        ({"punto_consegna": "vasca"}, None),
        ({"codice_fiscale": "X"}, "CONT_NO_TES"),
        ({"consumo_mc": 0}, "CONT_NO_TES"),
        ({"matricola": None, "dui": ""}, None),
    ],
)
def test_infer_record_type_rule_priority(item: dict[str, object], expected: str | None) -> None:
    assert mrp._infer_record_type(item) == expected


@pytest.mark.parametrize(
    ("filename", "expected"),
    [
        ("D02-Santa Maria letture 2024.xlsx", ("2", 2024)),
        ("Distretto 007b Letture.xlsx", ("7B", None)),
        ("Letture_D02_S.Maria.xlsx", ("2", None)),
        ("Letture 2025 lotto 012.xlsx", ("12", 2025)),
        ("Lotto 202 letture 2025.xlsx", ("202", 2025)),
        ("Letture 2025 lotto 2025.xlsx", (None, 2025)),
        ("Censimento idranti.xlsx", (None, None)),
        ("Lettüre lotto 3a.xlsx", ("3A", None)),
    ],
)
def test_extract_filename_metadata_keeps_distretto_shape(
    filename: str, expected: tuple[str | None, int | None]
) -> None:
    assert mrp._extract_filename_metadata(filename) == expected


def test_sanitize_stylesheet_font_family_branches() -> None:
    assert mrp._sanitize_stylesheet_font_family(b"not a zip") is None
    assert mrp._sanitize_stylesheet_font_family(_zip_with({"other.xml": b"<a/>"})) is None
    assert mrp._sanitize_stylesheet_font_family(_zip_with({STYLES_PATH: b"<broken"})) is None
    untouched = _styles_xml('<family/><family val="x"/><family val="2"/>')
    assert mrp._sanitize_stylesheet_font_family(_zip_with({STYLES_PATH: untouched})) is None

    source = _zip_with(
        {STYLES_PATH: _styles_xml('<family val="20"/><family val="3"/>'), "extra.bin": b"payload"}
    )
    repaired = mrp._sanitize_stylesheet_font_family(source)

    assert repaired is not None
    with ZipFile(BytesIO(repaired)) as archive:
        assert archive.namelist() == [STYLES_PATH, "extra.bin"]
        assert archive.read("extra.bin") == b"payload"
        families = re.findall(rb'family val="(\d+)"', archive.read(STYLES_PATH))
    assert families == [b"14", b"3"]


def test_sanitize_stylesheet_font_family_rewrites_only_oversized_values() -> None:
    no_styles = _zip_with({"xl/workbook.xml": b"<w/>", "docProps/app.xml": b"<a/>"})
    assert mrp._sanitize_stylesheet_font_family(no_styles) is None
    boundary = _styles_xml('<family val="14"/><family val="-3"/><family val="1.5"/>')
    assert mrp._sanitize_stylesheet_font_family(_zip_with({STYLES_PATH: boundary})) is None

    styles = _styles_xml(
        '<family val="15"/><family/><family val=" 16 "/><family val="abc"/><family val="14"/>'
    )
    source = _zip_with(
        {"[Content_Types].xml": b"<t/>", STYLES_PATH: styles, "xl/workbook.xml": b"<w/>"}
    )
    repaired = mrp._sanitize_stylesheet_font_family(source)

    assert repaired is not None
    with ZipFile(BytesIO(repaired)) as archive:
        assert archive.namelist() == ["[Content_Types].xml", STYLES_PATH, "xl/workbook.xml"]
        assert archive.read("[Content_Types].xml") == b"<t/>"
        assert archive.read("xl/workbook.xml") == b"<w/>"
        repaired_styles = archive.read(STYLES_PATH)
    assert repaired_styles.startswith(b"<?xml version='1.0' encoding='utf-8'?>")
    root = ElementTree.fromstring(repaired_styles)
    family_tag = f"{{{mrp._SPREADSHEETML_NS}}}family"
    assert [family.get("val") for family in root.iter(family_tag)] == [
        "14",
        None,
        "14",
        "abc",
        "14",
    ]


def test_load_workbook_with_fallback_errors() -> None:
    with pytest.raises(mrp.MeterReadingsParseError) as exc_info:
        mrp.parse_meter_readings_excel(b"not an excel file", "D01 2025.xlsx")
    assert str(exc_info.value) == UNREADABLE_MESSAGE

    repaired_but_invalid = _zip_with({STYLES_PATH: _styles_xml('<family val="20"/>')})
    with pytest.raises(mrp.MeterReadingsParseError) as exc_info:
        mrp._load_workbook_with_fallback(repaired_but_invalid)
    assert str(exc_info.value) == UNREADABLE_MESSAGE


class _LoadWorkbookSpy:
    def __init__(self, real_load_workbook: object) -> None:
        self.real_load_workbook = real_load_workbook
        self.payloads: list[bytes] = []
        self.options: list[dict[str, object]] = []
        self.errors: list[Exception] = []

    def __call__(self, *, filename: BytesIO, **kwargs: object) -> object:
        self.payloads.append(filename.getvalue())
        self.options.append(kwargs)
        try:
            return self.real_load_workbook(filename=filename, **kwargs)
        except Exception as exc:
            self.errors.append(exc)
            raise


def _spy_load_workbook(monkeypatch: pytest.MonkeyPatch) -> _LoadWorkbookSpy:
    spy = _LoadWorkbookSpy(mrp.load_workbook)
    monkeypatch.setattr(mrp, "load_workbook", spy)
    return spy


def test_load_workbook_with_fallback_tries_original_then_repaired_bytes(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    workbook = Workbook()
    workbook.active.append(["MATRICOLA"])
    valid = _workbook_bytes(workbook)
    broken = _rewrite_zip(
        valid,
        {STYLES_PATH: lambda payload: re.sub(rb'<family val="\d+"', b'<family val="99"', payload)},
    )
    real_sanitize = mrp._sanitize_stylesheet_font_family
    sanitized: list[bytes] = []

    def sanitize_spy(file_bytes: bytes) -> bytes | None:
        sanitized.append(file_bytes)
        return real_sanitize(file_bytes)

    monkeypatch.setattr(mrp, "_sanitize_stylesheet_font_family", sanitize_spy)
    spy = _spy_load_workbook(monkeypatch)
    options = {"read_only": True, "data_only": True}

    assert mrp._load_workbook_with_fallback(valid).sheetnames == ["Sheet"]
    assert (spy.payloads, spy.options, spy.errors, sanitized) == ([valid], [options], [], [])

    spy = _spy_load_workbook(monkeypatch)
    assert mrp._load_workbook_with_fallback(broken).sheetnames == ["Sheet"]
    assert sanitized == [broken]
    assert spy.payloads == [broken, real_sanitize(broken)]
    assert spy.options == [options, options]
    assert len(spy.errors) == 1


@pytest.mark.parametrize(
    ("payload", "expected_loads"),
    [
        (b"not an excel file", 1),
        (_zip_with({STYLES_PATH: _styles_xml('<family val="20"/>')}), 2),
    ],
)
def test_load_workbook_with_fallback_chains_the_first_load_error(
    monkeypatch: pytest.MonkeyPatch, payload: bytes, expected_loads: int
) -> None:
    spy = _spy_load_workbook(monkeypatch)

    with pytest.raises(mrp.MeterReadingsParseError) as exc_info:
        mrp._load_workbook_with_fallback(payload)

    assert str(exc_info.value) == UNREADABLE_MESSAGE
    assert spy.payloads[0] == payload
    assert len(spy.payloads) == len(spy.errors) == expected_loads
    assert exc_info.value.__cause__ is spy.errors[0]
    assert exc_info.value.__suppress_context__ is True


def test_parse_repairs_out_of_range_font_family() -> None:
    workbook = Workbook()
    sheet = workbook.active
    sheet.append(["MATRICOLA", "LETTURA"])
    sheet.append(["M-1", 10])
    broken = _rewrite_zip(
        _workbook_bytes(workbook),
        {STYLES_PATH: lambda payload: re.sub(rb'<family val="\d+"', b'<family val="99"', payload)},
    )

    parsed = mrp.parse_meter_readings_excel(broken, "D05 2025.xlsx")

    assert [(row.row_number, row.data) for row in parsed.rows] == [
        (
            2,
            {
                "sheet_name": "Sheet",
                "matricola": "M-1",
                "lettura_finale": Decimal("10"),
                "record_type": "CONT_NO_TES",
            },
        )
    ]


def _full_workbook_bytes() -> bytes:
    workbook = Workbook()
    workbook.active.title = "Vuoto"
    workbook.create_sheet("SenzaDimensione")["A1"] = "MATRICOLA"
    workbook.create_sheet("Note").append(["foo", "MATRICOLA"])
    letture = workbook.create_sheet("Letture")
    letture.append(["Consorzio di bonifica - sintetico"])
    letture.append([])
    letture.append(
        [
            "PUNTO DI CONSEGNA",
            "MATRICOLA",
            "CODICE",
            "TIPOLOGIA IDRANTE",
            "LETTURA FINALE 2024",
            "LETTURA FINALE 2025",
            "TOT. M3",
            "DATA LETTURA",
            "DATA INTERVENTO",
            "NOTE",
            "ignorata",
        ]
    )
    letture.append(
        [
            "PDC-1",
            "M-001",
            None,
            "Hydropass Acmo bi-flangia DN 150",
            "100,5",
            1200,
            "1.234,5",
            "05.06.2025",
            datetime(2025, 7, 1),
            " nota ",
            "x",
        ]
    )
    letture.append([])
    letture.append(["PDC-2", None, "C-9"])
    letture.append(["Diramatore 3", None, None, None, None, None, None, None, None, "nan"])
    letture.append(
        ["PDC-4", "M-004", "  ", "Saracinesca", "abc", None, None, "31/02/2025", "", None, None]
    )
    letture.append(["PDC-5", None, None, "Hydropass Acmo bi-flangia DN 150"])
    letture.append(
        [None, None, None, None, None, None, None, None, None, None, "solo colonna ignorata"]
    )
    tipo = workbook.create_sheet("ConTipo")
    tipo.append(["MATRICOLA", "TIPO", "LETTURA"])
    tipo.append(["M-9", "Dismesso", "7"])
    return _rewrite_zip(
        _workbook_bytes(workbook),
        {"xl/worksheets/sheet2.xml": lambda payload: re.sub(rb"<dimension [^>]*/>", b"", payload)},
    )


def test_parse_meter_readings_excel_full_workbook() -> None:
    parsed = mrp.parse_meter_readings_excel(_full_workbook_bytes(), "Letture D07 campagna.xlsx")

    assert parsed.filename == "Letture D07 campagna.xlsx"
    assert parsed.distretto_code == "7"
    assert parsed.anno == 2025
    actual = [(row.row_number, list(row.data.items())) for row in parsed.rows]
    common_empty = [
        ("lettura_iniziale", None),
        ("lettura_finale", None),
        ("consumo_mc", None),
        ("data_lettura", None),
        ("data_intervento", None),
        ("note", None),
    ]
    assert actual == [
        (
            4,
            [
                ("sheet_name", "Letture"),
                ("punto_consegna", "PDC-1"),
                ("matricola", "M-001"),
                ("tipologia_idrante", "Hydropass Acmo bi-flangia DN 150"),
                ("lettura_iniziale", Decimal("100.5")),
                ("lettura_finale", Decimal("12000")),
                ("consumo_mc", Decimal("1234.5")),
                ("data_lettura", date(2025, 6, 5)),
                ("data_intervento", date(2025, 7, 1)),
                ("note", "nota"),
                ("record_type", "CONT_NO_TES"),
            ],
        ),
        (
            6,
            [
                ("sheet_name", "Letture"),
                ("punto_consegna", "PDC-2"),
                ("matricola", "C-9"),
                ("tipologia_idrante", None),
                *common_empty,
                ("record_type", "CONT_NO_TES"),
            ],
        ),
        (
            7,
            [
                ("sheet_name", "Letture"),
                ("punto_consegna", "Diramatore 3"),
                ("matricola", None),
                ("tipologia_idrante", None),
                *common_empty,
                ("record_type", "DIRAMATORE"),
            ],
        ),
        (
            8,
            [
                ("sheet_name", "Letture"),
                ("punto_consegna", "PDC-4"),
                ("matricola", "M-004"),
                ("tipologia_idrante", "Saracinesca"),
                *common_empty,
                ("record_type", "SARACINESCA"),
            ],
        ),
        (
            9,
            [
                ("sheet_name", "Letture"),
                ("punto_consegna", "PDC-5"),
                ("matricola", None),
                ("tipologia_idrante", "Hydropass Acmo bi-flangia DN 150"),
                *common_empty,
                ("record_type", "CHIUSURA_IDRANTE"),
            ],
        ),
        (
            2,
            [
                ("sheet_name", "ConTipo"),
                ("matricola", "M-9"),
                ("record_type", "Dismesso"),
                ("lettura_finale", Decimal("7")),
            ],
        ),
    ]


def test_parse_takes_year_from_first_sheet_header_even_when_sheet_is_skipped() -> None:
    workbook = Workbook()
    workbook.active.append(["Riepilogo 2023", "MATRICOLA"])
    letture = workbook.create_sheet("Letture")
    letture.append(["MATRICOLA", "LETTURA FINALE 2024", "LETTURA FINALE 2025"])
    letture.append(["M-1", 5, 9])

    parsed = mrp.parse_meter_readings_excel(_workbook_bytes(workbook), "D010 letture.xlsx")

    assert parsed.distretto_code == "10"
    assert parsed.anno == 2023
    assert [(row.row_number, row.data) for row in parsed.rows] == [
        (
            2,
            {
                "sheet_name": "Letture",
                "matricola": "M-1",
                "lettura_finale": Decimal("9"),
                "record_type": "CONT_NO_TES",
            },
        )
    ]


def test_parse_filename_year_wins_over_header_year() -> None:
    workbook = Workbook()
    workbook.active.append(["MATRICOLA", "LETTURA FINALE 2024", "LETTURA FINALE 2025"])
    workbook.active.append(["M-1", 5, 9])

    parsed = mrp.parse_meter_readings_excel(_workbook_bytes(workbook), "D3 2025.xlsx")

    assert parsed.anno == 2025
    assert parsed.distretto_code == "3"
    assert [row.data for row in parsed.rows] == [
        {
            "sheet_name": "Sheet",
            "matricola": "M-1",
            "lettura_iniziale": Decimal("5"),
            "lettura_finale": Decimal("9"),
            "record_type": "CONT_NO_TES",
        }
    ]
