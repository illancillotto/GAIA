"""Amounts already requested, loaded from a file. Every value is invented."""

from datetime import datetime
from decimal import Decimal
from hashlib import sha256
from io import BytesIO

import pytest
from openpyxl import Workbook, load_workbook
from sqlalchemy import func, select

from app.modules.ruolo.routes import scarichi_routes
from app.modules.ruolo.scarichi import requested
from app.modules.ruolo.scarichi.models import ScarichiAudit
from app.modules.ruolo.scarichi.workbook import WorkbookError

from .conftest import PERSON, ROADS, TOWN

HEADER = "CF/P.IVA;Anno;Importo;Riferimento"


def _csv(*lines, header=HEADER):
    return "\r\n".join([header, *lines]).encode()


def _xlsx(*sheets):
    book = Workbook()
    book.remove(book.active)
    for rows in sheets:
        sheet = book.create_sheet()
        for row in rows:
            sheet.append(row)
    output = BytesIO()
    book.save(output)
    return output.getvalue()


@pytest.fixture
def load(api):
    for year in (2021, 2022):
        api.call("POST", "/years", json={"year": year})
        for code in (TOWN, ROADS, PERSON):
            body = {"name": f"Finto {code}", "reason": "prova"}
            api.call("PUT", f"/years/{year}/payers/{code}", json=body)

    def send(step, content, expected=200, digest=None, user=2):
        data = {"sha256": digest or sha256(content).hexdigest()} if step == "confirm" else None
        files = {"file": ("importi.csv", content)}
        return api.call("POST", f"/requested/{step}", expected, user, files=files, data=data)

    return send


def _stored(api, year):
    rows = api.call("GET", f"/years/{year}")["payer_rows"]
    return {r["tax_code"]: (r["requested_amount"], r["requested_reference"]) for r in rows}


def _events(api):
    with api.session() as db:
        return db.scalar(select(func.count()).select_from(ScarichiAudit))


def test_preview_writes_nothing_and_confirmation_is_audited_and_repeatable(api, load):
    content = b"\xef\xbb\xbf" + _csv(
        f"{TOWN};2022;1.234,56;Prot. 10 del 12/05/2023",
        "",
        f"{PERSON.lower()};2021;80.5;Nota finta",
    )
    before = _events(api)
    shown = load("preview", content)
    assert shown["counts"] == {"rejected": 0, "conflict": 0, "valid": 2, "equal": 0}
    assert shown["total"] == "1315.06" and shown["sha256"] == sha256(content).hexdigest()
    assert [row["row"] for row in shown["rows"]] == [2, 4]
    assert _events(api) == before and _stored(api, 2022)[TOWN] == (None, None)

    assert "diverso" in load("confirm", content, 409, digest="0" * 64)["detail"]
    assert load("confirm", content)["counts"]["valid"] == 2
    assert _stored(api, 2022)[TOWN] == ("1234.56", "Prot. 10 del 12/05/2023")
    assert _stored(api, 2021)[PERSON] == ("80.5", "Nota finta")
    assert _events(api) == before + 2
    event = api.call("GET", "/years/2022/audit")["items"][0]
    assert (event["action"], event["entity"], event["actor_id"]) == ("update", f"payer:{TOWN}", 2)
    assert event["before"] == {"requested_amount": None, "requested_reference": None}
    assert event["after"]["requested_amount"] == "1234.56"
    assert "importi.csv" in event["reason"] and event["reason"].endswith("riga 2")

    api.call("PATCH", "/years/2022", json={"closed": True, "reason": "prova"})
    events = _events(api)
    assert load("confirm", content)["counts"]["equal"] == 2
    assert _events(api) == events


def test_conflicts_and_rejections_block_the_whole_file(api, load):
    def single(code, **values):
        body = {"name": "Finto", "reason": "prova", **values}
        api.call("PUT", f"/years/2021/payers/{code}", json=body)

    single(TOWN, requested_amount="10", requested_reference="Nota A")
    single(ROADS, requested_reference="Nota B")
    single(PERSON, requested_amount="30")
    content = _csv(
        f"{TOWN};2022;5;Nota",
        f"{TOWN};2021;10;Nota C",
        f"{ROADS};2021;10;Nota B",
        f"{PERSON};2021;30;Nota D",
    )
    shown = load("preview", content)
    assert [(row["status"], row["message"]) for row in shown["rows"]] == [
        ("conflict", "Già registrato: 10,00 €, Nota A"),
        ("conflict", "Già registrato: senza importo, Nota B"),
        ("conflict", "Già registrato: 30,00 €, senza riferimento"),
        ("valid", None),
    ]
    assert load("confirm", content, 409)["detail"].startswith("3 righe da correggere")
    mixed = _csv(f"{TOWN};2022;5;Nota", f"{ROADS};2022;-5;Nota")
    assert load("confirm", mixed, 409)["detail"].startswith("1 righe da correggere")
    assert _stored(api, 2022)[TOWN] == (None, None)
    assert _stored(api, 2021)[TOWN] == ("10", "Nota A")


def test_each_rejected_row_has_its_number_and_reason(api, load):
    api.call("PATCH", "/years/2022", json={"closed": True, "reason": "prova"})
    amount = "Importo non valido: serve un valore positivo con al massimo due decimali"
    content = _csv(
        "123;2021;1;Nota",
        f"{TOWN};21;1;Nota",
        f"{TOWN};1999;1;Nota",
        "00000000099;2021;1;Nota",
        f"{ROADS};2021;0;",
        f"{PERSON};2021;1;Nota",
        f"{PERSON};2021;2;Altra",
        f"{TOWN};2022;1;Nota",
        f"{TOWN};2021;1;Nota;del 2022",
        ";2021",
    )
    shown = load("preview", content)
    assert shown["counts"]["rejected"] == len(shown["rows"]) == 10
    missing = "Riferimento mancante o non valido"
    assert {row["row"]: row["message"] for row in shown["rows"]} == {
        2: "CF/P.IVA non valido",
        3: "Anno non valido",
        4: "Annualità 1999 non trovata",
        5: "CF/P.IVA assente nel 2021",
        6: f"{amount}; {missing}",
        7: "Doppione nel file: righe 7, 8",
        8: "Doppione nel file: righe 7, 8",
        9: "Annualità 2022 chiusa",
        10: "Più valori che colonne: racchiudere tra virgolette i testi con punto e virgola",
        11: f"CF/P.IVA non valido; {amount}; {missing}",
    }
    assert api.call("GET", "/years")["items"][-1]["year"] == 2021
    assert api.call("GET", "/years/2021")["payers"] == 3


def test_active_notices_reject_the_row_and_loaded_amounts_block_new_ones(api, load):
    api.approved(2024)
    request = {"tax_code": TOWN, "years": [2024], "layout": "separate"}
    notice = api.call("POST", "/notices", json=request)["items"][0]
    content = _csv(f"{TOWN};2024;1;Nota")
    assert load("preview", content)["rows"][0]["message"].startswith("Avviso GAIA attivo")
    load("confirm", content, 409)
    api.call("POST", f"/notices/{notice['id']}/cancel", json={"reason": "prova"})
    load("confirm", content)
    assert "già richiesto" in api.call("POST", "/notices", 409, json=request)["detail"]


def test_years_are_locked_in_ascending_order(load, monkeypatch):
    locked, original = [], requested.lock_year

    def spy(db, year, **options):
        locked.append(year)
        return original(db, year, **options)

    monkeypatch.setattr(requested, "lock_year", spy)
    load("confirm", _csv(f"{TOWN};2022;1;Nota", f"{TOWN};2021;1;Nota"))
    assert locked == [2021, 2022]


def test_permissions_size_and_unreadable_files(api, load, monkeypatch):
    content = _csv(f"{TOWN};2021;1;Nota")
    for step in ("preview", "confirm"):
        load(step, content, 403, user=3)
    api.call("GET", "/requested/template.xlsx", 403, user=3)
    load("preview", b"\xff\xfe", 409)
    monkeypatch.setattr(scarichi_routes, "MAX_UPLOAD", 1)
    for step in ("preview", "confirm"):
        load(step, content, 413)


def test_template_is_accepted_and_keeps_codes_as_text(api):
    book = load_workbook(BytesIO(api.call("GET", "/requested/template.xlsx", user=2).content))
    sheet = book.active
    assert [sheet.column_dimensions[letter].number_format for letter in "AD"] == ["@", "@"]
    sheet.append([ROADS, 2021, 12.5, "12/2023"])
    output = BytesIO()
    book.save(output)
    row = requested.parse(output.getvalue())[0]
    assert (row["tax_code"], row["reference"], row["problems"]) == (ROADS, "12/2023", [])


def test_workbook_cells_are_read_by_type():
    rows = [
        ["Note", " riferimento ", "IMPORTO", "Anno", "CF/P.IVA"],
        ["x", datetime(2022, 5, 12), 115.30000000000001, 2021.0, 22],
        ["solo una nota", None, None, None, None],
        [None, "#REF!", 1.005, datetime(2021, 1, 1), 22.5],
        [None, 77, True, 2021, ROADS],
    ]
    first, second, third = requested.parse(_xlsx([["altro"]], rows, []))
    assert first == {
        "row": 2, "tax_code": ROADS, "year": 2021, "amount": Decimal("115.30"),
        "reference": "12/05/2022", "problems": [],
    }  # fmt: skip
    assert second["row"] == 4 and len(second["problems"]) == 4
    assert third["reference"] == "77" and third["amount"] is None


@pytest.mark.parametrize(
    ("written", "expected"),
    [
        ("1.234,56", "1234.56"), ("1.234.567", "1234567"), ("1.234", "1234"), ("1234,5", "1234.5"),
        ("1234.56", "1234.56"), ("12", "12"), (" 7,00 ", "7"), ("999999999999,99", "999999999999.99"),
        ("1000000000000", None), ("0,00", None), ("-5", None), ("1,234", None), ("1,234.56", None),
        ("0.123", None), ("12.34,5", None), ("1e3", None), ("NaN", None), ("", None),
        ("9" * 40, None), (-5, None), (None, None), (float("inf"), None),
    ],
)  # fmt: skip
def test_amounts_are_read_without_guessing(written, expected):
    assert requested._amount(written) == (expected and Decimal(expected))


def test_references_must_be_printable_and_short():
    assert requested._reference("Nota\x00") is None
    assert requested._reference("x" * 4001) is None
    assert requested._reference(" Nota \n finta ") == "Nota finta"


@pytest.mark.parametrize(
    ("content", "error"),
    [
        (b"", "Serve un solo foglio"),
        (_csv("1,2,3,4", header=HEADER.replace(";", ",")), "Serve un solo foglio"),
        (_csv(header=f"{HEADER};Importo"), "Serve un solo foglio"),
        (_xlsx([HEADER.split(";")], [HEADER.split(";")]), "Serve un solo foglio"),
        (_csv(";;;"), "non contiene righe"),
        (_csv('"aperta;2021;1;Nota'), "UTF-8"),
        (_csv("x;2021;1;Città").decode().encode("cp1252"), "UTF-8"),
        (b"PK rotto", "leggibile"),
    ],
)
def test_unusable_files_are_refused(content, error):
    with pytest.raises(WorkbookError, match=error):
        requested.parse(content)
