"""Reader of the office workbook. It reports every oddity and fixes nothing silently."""

import re
from collections import Counter, defaultdict
from decimal import Decimal, InvalidOperation
from io import BytesIO
from zipfile import BadZipFile

from openpyxl import load_workbook
from openpyxl.utils.exceptions import InvalidFileException

from app.modules.ruolo.scarichi.engine import number

REQUIRED = {"Tipo", "Nome", "Competenza", "Superficie", "Indice", "Bacino", "Ind_Bac", "CF-PI"}
REFERENCES = {
    "CODI_FISC_": "cadastral_code",
    "SEZI_CENS": "section",
    "NUME_FOGL": "sheet",
    "NUME_PART": "parcel",
    "Scarico": "channel",
    "Codi_Scari": "channel_code",
    "Lavorato": "processed",
    "punto in": "point_from",
    "punto fine": "point_to",
    "Tratto": "stretch",
}
TAX_CODE = re.compile(r"\d{11}|[A-Z]{6}[A-Z0-9]{10}")
BASIN = re.compile(r"b\d+[A-Z]?")
MAILTO = re.compile(r"mailto:", re.IGNORECASE)


class WorkbookError(ValueError):
    pass


def text(value) -> str | None:
    """Excel stores codes as floats: 18.0 is sheet "18"."""
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    cleaned = " ".join(str(value).split()) if value is not None else ""
    return cleaned or None


def decimal(value) -> Decimal | None:
    try:
        # Four decimals absorb the binary noise of cells such as 115843.00000000001.
        return round(Decimal(str(value)), 4)
    except InvalidOperation:
        return None


def tax_code(value) -> str | None:
    if isinstance(value, int | float):
        value = f"{int(value):011d}"
    return (text(value) or "").upper().replace(" ", "") or None


def _table(sheet):
    rows = sheet.iter_rows(values_only=True)
    header = [text(value) for value in next(rows, ())]
    for position, values in enumerate(rows, 2):
        row = {name: value for name, value in zip(header, values, strict=False) if name}
        if any(value is not None for value in row.values()):
            yield position, row


def _find(book, required):
    for sheet in book.worksheets:
        header = next(sheet.iter_rows(max_row=1, values_only=True), ())
        if required <= {text(value) for value in header}:
            return sheet
    return None


class _Report:
    def __init__(self):
        self.items = []

    def add(self, severity, code, message, row=None):
        self.items.append({"severity": severity, "code": code, "message": message, "row": row})


def _pec(value, name, position, report) -> str | None:
    """A cell copied from a hyperlink keeps "mailto:", which no PEC server accepts."""
    address = text(value)
    if address and MAILTO.match(address):
        address = address[len("mailto:") :].strip() or None
        report.add("warning", "pec_mailto", f"Prefisso mailto: tolto dalla PEC di {name}", position)
    return address


def _recipients(book, report):
    sheet = _find(book, {"Competenza", "CF-PI", "Pec", "Indirizzo"})
    found = {}
    for position, row in _table(sheet) if sheet else ():
        code = tax_code(row["CF-PI"])
        if code is None:
            continue
        if isinstance(row["CF-PI"], int | float):
            report.add("warning", "numeric_tax_code", f"CF numerico ricostruito: {code}", position)
        pec = _pec(row["Pec"], row["Competenza"], position, report)
        if not pec:
            report.add("warning", "missing_pec", f"PEC assente: {row['Competenza']}", position)
        found[code] = {
            "name": text(row["Competenza"]) or code,
            "pec": pec,
            "address": text(row["Indirizzo"]),
            "city": text(row.get("Comune")),
            "cap": text(row.get("Cap")),
            "surface": number(decimal(row.get("Superficie (mq)")) or Decimal(0)),
        }
    return found


def _row_errors(values, code, basin):
    for name, value in values.items():
        if value is None or not value.is_finite() or value <= 0:
            yield "invalid_number", f"{name} mancante o non valido"
    if not code or not TAX_CODE.fullmatch(code):
        yield "invalid_tax_code", f"CF/P.IVA non valido: {code}"
    if not basin:
        yield "missing_basin", "Bacino mancante"


def _area(position, row, report):
    values = {name: decimal(row[name]) for name in ("Superficie", "Indice", "Ind_Bac")}
    code, basin = tax_code(row["CF-PI"]), text(row["Bacino"])
    errors = list(_row_errors(values, code, basin))
    for kind, message in errors:
        report.add("error", kind, message, position)
    if errors:
        return None
    if not BASIN.fullmatch(basin):
        report.add("warning", "unusual_basin", f"Codice bacino anomalo: {basin}", position)
    references = {target: text(row.get(source)) for source, target in REFERENCES.items()}
    return {
        "row": position,
        "category": text(row["Tipo"]),
        "name": text(row["Nome"]) or text(row["Tipo"]),
        "payer_name": text(row["Competenza"]),
        "tax_code": code,
        "basin": basin,
        "municipality": text(row.get("COMUNE")),
        "surface": number(values["Superficie"]),
        "category_index": number(values["Indice"]),
        "basin_index": number(values["Ind_Bac"]),
        "references": {key: value for key, value in references.items() if value},
    }


def _read_areas(sheet, report):
    areas, expected, amount = [], defaultdict(Decimal), None
    for position, row in _table(sheet):
        if not text(row["Tipo"]):
            if "Somma da ripartire" in row.values():
                amount = decimal(row.get("Sup con Indici"))
            elif text(row["CF-PI"]) or text(row["Competenza"]):
                report.add("error", "missing_category", "Tipo mancante", position)
            continue
        area = _area(position, row, report)
        if area is None:
            continue
        areas.append(area)
        try:
            # Amounts computed by Excel stay an independent term of comparison.
            expected[area["tax_code"]] += Decimal(str(row.get("Somma dovuta €")))
        except InvalidOperation:
            report.add("warning", "missing_expected", "Importo Excel assente", position)
    return areas, expected, amount


def _indexes(areas, report):
    """A category used with two indexes becomes two codes; a basin cannot."""
    seen = {"category": defaultdict(Counter), "basin": defaultdict(Counter)}
    for area in areas:
        for kind, values in seen.items():
            values[area[kind]][area[f"{kind}_index"]] += 1
    for basin, values in seen["basin"].items():
        if len(values) > 1:
            report.add("error", "basin_conflict", f"Bacino {basin} con indici {sorted(values)}")
    for category, values in seen["category"].items():
        if len(values) > 1:
            report.add("warning", "category_variants", f"{category}: indici diversi {dict(values)}")
    for area in areas:
        if len(seen["category"][area["category"]]) > 1:
            area["category"] = f"{area['category']} (indice {area['category_index']})"
    return {
        kind: {area[kind]: area[f"{kind}_index"] for area in areas}
        for kind in ("category", "basin")
    }


def _duplicates(areas, report):
    groups = defaultdict(list)
    for area in areas:
        groups[repr({key: value for key, value in area.items() if key != "row"})].append(
            area["row"]
        )
    for rows in groups.values():
        if len(rows) > 1:
            report.add("warning", "duplicate_rows", f"Righe identiche: {rows}", rows[0])


def _payer(area, recipient, report):
    code, name, row = area["tax_code"], area["payer_name"], area["row"]
    if not name or name.startswith("#"):
        report.add("warning", "broken_name", f"Competenza illeggibile per {code}", row)
    if recipient is None:
        report.add("warning", "recipient_missing", f"{code} ({name}) senza recapiti", row)
        return {"name": name or code}
    return {key: value for key, value in recipient.items() if key != "surface"}


def _check_recipients(recipients, surfaces, report):
    for code, recipient in recipients.items():
        name, declared = recipient["name"], recipient["surface"]
        if code not in surfaces:
            report.add("warning", "recipient_unused", f"{name} ({code}) senza superfici")
        elif Decimal(declared) != surfaces[code]:
            report.add(
                "warning",
                "surface_mismatch",
                f"{name}: {declared} mq nei recapiti, {surfaces[code]} nel riparto",
            )


def _payers(areas, recipients, report):
    payers, surfaces = {}, defaultdict(Decimal)
    for area in areas:
        code = area["tax_code"]
        surfaces[code] += Decimal(area["surface"])
        if code not in payers:
            payers[code] = _payer(area, recipients.get(code), report)
        del area["payer_name"]
    _check_recipients(recipients, surfaces, report)
    return payers


def load(content: bytes):
    try:
        return load_workbook(BytesIO(content), data_only=True, read_only=False)
    except (BadZipFile, InvalidFileException, KeyError, ValueError) as exc:
        raise WorkbookError("Il file non è un workbook Excel leggibile") from exc


def parse(content: bytes) -> dict:
    book = load(content)
    sheet = _find(book, REQUIRED)
    if sheet is None:
        raise WorkbookError(f"Nessun foglio con le colonne {', '.join(sorted(REQUIRED))}")
    report = _Report()
    areas, expected, amount = _read_areas(sheet, report)
    indexes = _indexes(areas, report)
    _duplicates(areas, report)
    payers = _payers(areas, _recipients(book, report), report)
    without_channel = sum("channel" not in area["references"] for area in areas)
    if without_channel:
        report.add("info", "missing_channel", f"{without_channel} superfici senza scarico indicato")
    return {
        "sheet": sheet.title,
        "areas": areas,
        "payers": payers,
        "indexes": indexes,
        "expected": {code: str(value) for code, value in expected.items()},
        "suggested_amount": None if amount is None else number(amount),
        "anomalies": report.items,
    }
