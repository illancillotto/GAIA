"""Amounts already requested outside GAIA, loaded from a file: preview, then all or nothing.

Nothing is staged: the confirmation receives the same file again and checks its hash.
"""

import csv
import re
from collections import defaultdict
from datetime import date
from decimal import Decimal
from hashlib import sha256
from io import BytesIO, StringIO

from openpyxl import Workbook
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.ruolo.scarichi import workbook
from app.modules.ruolo.scarichi.common import Conflict, change, lock_year, plain
from app.modules.ruolo.scarichi.models import ScarichiNoticePosition, ScarichiPayer, ScarichiYear

HEADER = ("CF/P.IVA", "Anno", "Importo", "Riferimento")
COLUMNS = tuple(name.lower() for name in HEADER)
# A group of three digits after a point is always thousands: amounts have two decimals at most.
ITALIAN = re.compile(r"([1-9][0-9]{0,2}(\.[0-9]{3})+|[0-9]+)(,[0-9]{1,2})?")
POINT = re.compile(r"[0-9]+\.[0-9]{1,2}")
# Same limits as the single entry (schemas.Amount and schemas.Text).
AMOUNT_LIMIT = Decimal(10) ** 12
REFERENCE_LIMIT = 4000
STATUSES = ("rejected", "conflict", "valid", "equal")


def template() -> bytes:
    """Text columns keep leading zeros and stop Excel from turning 12/2023 into a date."""
    book = Workbook()
    sheet = book.active
    sheet.title = "importi richiesti"
    sheet.append(HEADER)
    for letter, width in (("A", 22), ("B", 10), ("C", 16), ("D", 50)):
        sheet.column_dimensions[letter].width = width
    for letter in "AD":
        sheet.column_dimensions[letter].number_format = "@"
    output = BytesIO()
    book.save(output)
    return output.getvalue()


def _tables(content: bytes) -> list[list]:
    if content.startswith(b"PK"):
        book = workbook.load(content)
        return [list(sheet.iter_rows(values_only=True)) for sheet in book.worksheets]
    try:
        lines = StringIO(content.decode("utf-8-sig"), newline="")
        return [list(csv.reader(lines, delimiter=";", strict=True))]
    except (UnicodeDecodeError, csv.Error) as exc:
        raise workbook.WorkbookError("Il file deve essere .xlsx oppure .csv UTF-8") from exc


def _names(table: list) -> list[str]:
    return [(workbook.text(value) or "").lower() for value in table[0]] if table else []


def _code(value) -> str | None:
    if isinstance(value, float) and not value.is_integer():
        return None
    return workbook.tax_code(value)


def _year(value) -> int | None:
    cleaned = workbook.text(value) or ""
    return int(cleaned) if re.fullmatch("[0-9]{4}", cleaned) else None


def _amount(value) -> Decimal | None:
    if isinstance(value, str):
        value = workbook.text(value) or ""
        if ITALIAN.fullmatch(value):
            value = value.replace(".", "").replace(",", ".")
        elif not POINT.fullmatch(value):
            return None
    amount = workbook.decimal(value)
    if amount is None or not 0 < amount < AMOUNT_LIMIT or amount != round(amount, 2):
        return None
    return round(amount, 2)


def _reference(value) -> str | None:
    if isinstance(value, date):
        return f"{value:%d/%m/%Y}"
    cleaned = workbook.text(value) or "#"
    # A leading # is a broken Excel formula, such as #REF!.
    usable = cleaned[0] != "#" and cleaned.isprintable() and len(cleaned) <= REFERENCE_LIMIT
    return cleaned if usable else None


def _valid_code(row: dict) -> bool:
    return bool(workbook.TAX_CODE.fullmatch(row["tax_code"] or ""))


def _own_problems(row: dict, extra: bool):
    if not _valid_code(row):
        yield "CF/P.IVA non valido"
    if row["year"] is None:
        yield "Anno non valido"
    if row["amount"] is None:
        yield "Importo non valido: serve un valore positivo con al massimo due decimali"
    if row["reference"] is None:
        yield "Riferimento mancante o non valido"
    if extra:
        yield "Più valori che colonne: racchiudere tra virgolette i testi con punto e virgola"


def parse(content: bytes) -> list[dict]:
    tables = [
        table
        for table in _tables(content)
        if all(_names(table).count(column) == 1 for column in COLUMNS)
    ]
    if len(tables) != 1:
        raise workbook.WorkbookError(
            f"Serve un solo foglio con le colonne {'; '.join(HEADER)} (nel CSV separate da ;)"
        )
    names = _names(tables[0])
    places = [names.index(column) for column in COLUMNS]
    rows = []
    for position, values in enumerate(tables[0][1:], 2):
        cells = [values[place] if place < len(values) else None for place in places]
        if not any(workbook.text(cell) for cell in cells):
            continue
        code, year, amount, reference = cells
        row = {
            "row": position,
            "tax_code": _code(code),
            "year": _year(year),
            "amount": _amount(amount),
            "reference": _reference(reference),
        }
        extra = any(workbook.text(cell) for cell in values[len(names) :])
        rows.append({**row, "problems": list(_own_problems(row, extra))})
    if not rows:
        raise workbook.WorkbookError("Il file non contiene righe")
    return rows


def _existing(db: Session, rows: list[dict]) -> dict[int, bool]:
    """Years of the file known to GAIA, in ascending order, with their closed flag."""
    years = {row["year"] for row in rows}
    query = select(ScarichiYear.year, ScarichiYear.closed).where(ScarichiYear.year.in_(years))
    return dict(db.execute(query.order_by(ScarichiYear.year)).tuples().all())


def _position_problems(row, lines, years, payers, active):
    """Checks on year and payer; they say nothing useful when either is unreadable."""
    key = year, code = row["year"], row["tax_code"]
    if year is None or not _valid_code(row):
        return
    if len(lines[key]) > 1:
        yield f"Doppione nel file: righe {', '.join(map(str, lines[key][:5]))}"
    if year not in years:
        yield f"Annualità {year} non trovata"
    elif key not in payers:
        yield f"CF/P.IVA assente nel {year}"
    elif f"{year}:{code}" in active:
        yield "Avviso GAIA attivo per questa annualità"


def _compare(row: dict, payer: ScarichiPayer, closed: bool) -> tuple[str, str | None]:
    current = (payer.requested_amount, workbook.text(payer.requested_reference))
    if current == (row["amount"], row["reference"]):
        return "equal", None
    if current != (None, None):
        amount = "senza importo" if current[0] is None else f"{current[0]:.2f} €".replace(".", ",")
        return "conflict", f"Già registrato: {amount}, {current[1] or 'senza riferimento'}"
    if closed:
        return "rejected", f"Annualità {payer.year} chiusa"
    return "valid", None


def _evaluate(db: Session, rows: list[dict]) -> tuple[list[dict], dict]:
    years = _existing(db, rows)
    found = db.scalars(select(ScarichiPayer).where(ScarichiPayer.year.in_(years)))
    payers = {(payer.year, payer.tax_code): payer for payer in found}
    keys = select(ScarichiNoticePosition.active_key).where(
        ScarichiNoticePosition.year.in_(years), ScarichiNoticePosition.active_key.is_not(None)
    )
    active = set(db.scalars(keys))
    lines = defaultdict(list)
    for row in rows:
        lines[(row["year"], row["tax_code"])].append(row["row"])
    result = []
    for row in rows:
        problems = [*row["problems"], *_position_problems(row, lines, years, payers, active)]
        payer = payers.get((row["year"], row["tax_code"]))
        status, message = (
            ("rejected", "; ".join(problems))
            if problems
            else _compare(row, payer, years[row["year"]])
        )
        values = {name: plain(value) for name, value in row.items() if name != "problems"}
        name = payer.name if payer else None
        result.append({**values, "name": name, "status": status, "message": message})
    return result, payers


def _describe(digest: str, result: list[dict]) -> dict:
    """Rows to fix come first."""
    counts = {name: sum(row["status"] == name for row in result) for name in STATUSES}
    total = sum((Decimal(row["amount"]) for row in result if row["status"] == "valid"), Decimal(0))
    rows = sorted(result, key=lambda row: STATUSES.index(row["status"]))
    return {"sha256": digest, "counts": counts, "total": plain(total), "rows": rows}


def preview(db: Session, content: bytes) -> dict:
    return _describe(sha256(content).hexdigest(), _evaluate(db, parse(content))[0])


def confirm(db: Session, filename: str, content: bytes, expected: str, actor_id: int) -> dict:
    digest = sha256(content).hexdigest()
    if digest != expected:
        raise Conflict("Il file è diverso da quello in anteprima: ripetere l'anteprima")
    rows = parse(content)
    for year in _existing(db, rows):
        lock_year(db, year, editable=False)
    result, payers = _evaluate(db, rows)
    outcome = _describe(digest, result)
    wrong = outcome["counts"]["rejected"] + outcome["counts"]["conflict"]
    if wrong:
        raise Conflict(
            f"{wrong} righe da correggere, nulla è stato registrato: ripetere l'anteprima"
        )
    for row in result:
        if row["status"] == "valid":
            values = {
                "requested_amount": Decimal(row["amount"]),
                "requested_reference": row["reference"],
            }
            payer = payers[(row["year"], row["tax_code"])]
            reason = f"Importi già richiesti: {filename[:255]} ({digest[:12]}), riga {row['row']}"
            change(db, payer, values, actor_id, f"payer:{payer.tax_code}", reason)
    return outcome
