"""Bounded parser for the 2023 "distinte analitiche": one row per registered letter."""

import re
from collections import Counter
from datetime import datetime
from io import BytesIO
from zipfile import BadZipFile

from openpyxl import load_workbook

from app.modules.ruolo.services.notice_import_excel import (
    MAX_ROWS,
    _validate_archive,
    cell_value,
    digest,
    json_bytes,
    reference,
)

SHIPMENTS_PARSER_VERSION = "atti-2023-invii-v1"
HEADERS = ["N.", "N. ATTO", "DENOMINAZIONE", "INDIRIZZO", "CAP", "LOCALITA", "PROV", "PROT"]
WIDTH = 12


def _tracking(values: list) -> str | None:
    # "20177445077-3" and "201774450773" are the same code, with or without check dash.
    for value in values[8:10]:
        digits = re.sub(r"[\s-]", "", reference(value) or "")
        if re.fullmatch(r"\d{12}", digits):
            return digits
    return None


def _sheet_date(title: str) -> str:
    try:
        return datetime.strptime(title.strip(), "%d%m%Y").date().isoformat()
    except ValueError as exc:
        raise ValueError(f"Foglio della distinta senza data riconoscibile: {title}") from exc


def _parse_row(title: str, number: int, values: list) -> dict | str | None:
    act = reference(values[1])
    if act is None:
        return "senza_numero" if reference(values[2]) else None
    match = re.fullmatch(r"2023_(\d{3,4})", act)
    if match is None:
        return "numero_non_standard"
    act_number = f"2023_{match[1].zfill(4)}"
    tracking, name = _tracking(values), reference(values[2])
    checks = {
        "numero_atto_normalizzato": act_number != act,
        "raccomandata_senza_numero": tracking is None,
    }
    original = [cell_value(value) for value in values]
    return {
        "source_key": f"{act_number}:{tracking or f'{title}:{name}'}"[:200],
        "fingerprint": digest(json_bytes([title, original])),
        "payload": {
            "document_number": act_number,
            "act_number": act_number,
            "tax_code": None,
            "positions": [],
            "name": name,
            "tracking_code": tracking,
            "shipped_on": _sheet_date(title),
            "sheet": f"Distinta {title}",
            "sheet_row": number,
            "original": original,
        },
        "anomalies": [key for key, present in checks.items() if present],
    }


def _read_sheet(sheet):
    _sheet_date(sheet.title)
    header = None
    for number, raw in enumerate(sheet.iter_rows(values_only=True, max_col=WIDTH), 1):
        values = [*raw, *[None] * (WIDTH - len(raw))]
        if header is None:
            labels = [reference(value) or "" for value in values[: len(HEADERS)]]
            header = number if labels == HEADERS else None
            continue
        parsed = _parse_row(sheet.title, number, values)
        if parsed is not None:
            yield parsed
    if header is None:
        raise ValueError(f"Tracciato della distinta non riconosciuto: {sheet.title}")


def parse_shipments(content: bytes) -> tuple[list[dict], dict]:
    try:
        _validate_archive(content)
        workbook = load_workbook(BytesIO(content), read_only=True, data_only=True, keep_links=False)
    except (BadZipFile, KeyError, OSError, SyntaxError) as exc:
        raise ValueError("Cartella XLSX delle distinte non valida") from exc
    try:
        parsed = [row for sheet in workbook.worksheets for row in _read_sheet(sheet)]
    finally:
        workbook.close()
    rows = [row for row in parsed if isinstance(row, dict)]
    excluded = Counter(row for row in parsed if isinstance(row, str))
    if not rows or len(rows) > MAX_ROWS:
        raise ValueError("Distinte vuote o oltre il limite di 10000 raccomandate")
    for number, row in enumerate(rows, 1):
        row["row_number"] = number
    return rows, {
        "rows": len(rows),
        "ignored_non_operational": excluded.total(),
        "ignored_reasons": dict(excluded),
        "anomalies": {},
    }
