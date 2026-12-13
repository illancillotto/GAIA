from decimal import Decimal

import pytest
from openpyxl import Workbook

from app.modules.ruolo.scarichi import engine, exports, workbook

from .conftest import HEADER, PERSON, RECIPIENTS, ROADS, ROWS, TOWN, workbook_bytes


def _areas(*rows):
    return [engine.AreaInput(k, t, "c", "b", Decimal(s)) for k, t, s in rows]


def test_allocation_is_proportional_reproducible_and_keeps_the_residual():
    areas = _areas(("1", "A", 1), ("2", "B", 1), ("3", "C", 1))
    indexes = {"c": Decimal("2")}, {"b": Decimal("1.5")}
    result = engine.allocate(Decimal("100"), *indexes, areas)
    assert [payer.amount for payer in result.payers] == [Decimal("33.33")] * 3
    assert result.residual == Decimal("0.01")
    assert result.weighted_total == 9
    assert result.coefficient == Decimal("11.1111111111111111")
    same = engine.allocate(
        Decimal("100.00"), {"c": Decimal("2.000")}, {"b": Decimal("1.50")}, areas[::-1]
    )
    assert same.input_hash == result.input_hash
    assert engine.allocate(Decimal("101"), *indexes, areas).input_hash != result.input_hash


def test_rounding_happens_once_on_the_payer_total():
    areas = _areas(("1", "A", 1), ("2", "A", 1), ("3", "B", 1))
    result = engine.allocate(Decimal("100"), {"c": Decimal(1)}, {"b": Decimal(1)}, areas)
    assert [payer.amount for payer in result.payers] == [Decimal("66.67"), Decimal("33.33")]


def test_every_invalid_input_is_listed():
    with pytest.raises(engine.AllocationError) as error:
        engine.allocate(None, {"x": Decimal(0)}, {}, _areas(("1", "A", 0)))
    for text in ("Importo", "Indice tipologia non valido: x", "non positiva: 1", "mancante: b"):
        assert text in str(error.value)
    with pytest.raises(engine.AllocationError, match="Nessuna superficie"):
        engine.allocate(Decimal(1), {}, {}, [])


def test_workbook_preserves_codes_and_reports_oddities():
    unused = ["Ente Assente", "00000000033", 5, 5, "x@example.test", "FINTO", "Via", "09170"]
    blank = [None, None, 1, None, None, None, None, None]
    wrong = [RECIPIENTS[0], [*RECIPIENTS[1][:2], 4500, *RECIPIENTS[1][3:]], unused, blank]
    odd = [*ROWS[2][:11], "Binari", *ROWS[2][12:15], None]
    parsed = workbook.parse(workbook_bytes([*ROWS, ROWS[2], odd], wrong))
    assert parsed["areas"][0]["references"]["sheet"] == "18"
    assert parsed["areas"][0]["category"] == "Centro Abitato (indice 12)"
    assert parsed["areas"][2]["tax_code"] == ROADS
    assert parsed["payers"][PERSON] == {"name": "#ERROR!"}
    assert parsed["suggested_amount"] == "2000"
    assert Decimal(parsed["expected"][TOWN]) == 1080
    assert {item["code"] for item in parsed["anomalies"]} == {
        "broken_name", "category_variants", "duplicate_rows", "missing_channel",
        "missing_expected", "numeric_tax_code", "recipient_missing", "recipient_unused",
        "surface_mismatch", "unusual_basin",
    }  # fmt: skip


def test_workbook_reports_each_unusable_row():
    def row(**changes):
        values = dict(zip(HEADER, ROWS[2], strict=True)) | changes
        return list(values.values())

    rows = [
        row(Superficie="abc"),
        row(**{"CF-PI": "123"}),
        row(**{"CF-PI": None}),
        row(Bacino=None),
        row(Tipo=None),
        row(**{"Tipo": None, "CF-PI": None, "Competenza": None}),
        row(),
        row(Ind_Bac=3),
        row(Scarico="C9"),
    ]
    parsed = workbook.parse(workbook_bytes(rows, None, amount=None))
    errors = [item["code"] for item in parsed["anomalies"] if item["severity"] == "error"]
    assert sorted(errors) == [
        "basin_conflict", "invalid_number", "invalid_tax_code", "invalid_tax_code",
        "missing_basin", "missing_category",
    ]  # fmt: skip
    assert parsed["suggested_amount"] is None


def test_workbook_rejects_other_files():
    with pytest.raises(workbook.WorkbookError, match="leggibile"):
        workbook.parse(b"not excel")
    from io import BytesIO

    output = BytesIO()
    Workbook().save(output)
    with pytest.raises(workbook.WorkbookError, match="Nessun foglio"):
        workbook.parse(output.getvalue())


def test_no_missing_channel_note_when_all_have_one():
    row = [*ROWS[2][:10], "C1", *ROWS[2][11:]]
    parsed = workbook.parse(workbook_bytes([row], [RECIPIENTS[1]]))
    assert parsed["anomalies"] == []


def test_hyperlink_prefix_is_removed_from_the_pec():
    linked = [*RECIPIENTS[1][:4], "MailTo:strade@example.test", *RECIPIENTS[1][5:]]
    empty = [*RECIPIENTS[0][:4], "mailto: ", *RECIPIENTS[0][5:]]
    parsed = workbook.parse(workbook_bytes(ROWS[:3], [linked, empty]))
    assert parsed["payers"][ROADS]["pec"] == "strade@example.test"
    assert parsed["payers"][TOWN]["pec"] is None
    codes = [item["code"] for item in parsed["anomalies"]]
    assert codes.count("pec_mailto") == 2
    assert "PEC assente: Comune Finto" in {item["message"] for item in parsed["anomalies"]}


def test_csv_neutralizes_formulas_but_keeps_numbers():
    text = exports.to_csv(["a", "b", "c", "d"], [{"a": "=1+1", "b": "-3.5", "c": None, "d": ""}])
    assert "'=1+1;-3.5;;" in text


def test_whole_floats_read_as_codes():
    assert workbook.text(18.0) == "18"
