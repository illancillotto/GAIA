"""Bounded parser for the pre-GAIA "Atti 2023" register (years 2018-2020).

One document per act number: the debtor row leads, the assignees (aventi causa)
stay listed as recipients. Outcomes and notes are copied, never interpreted as
a completed notification.
"""

import csv
import re
from collections import Counter
from datetime import date, datetime
from decimal import Decimal
from io import StringIO

from app.modules.ruolo.services.notice_import_excel import (
    MAX_BYTES,
    MAX_ROWS,
    _row_summary,
    digest,
    json_bytes,
    reference,
)

ATTI_SOURCE = "atti_2023"
ATTI_PARSER_VERSION = "atti-2023-v1"
YEARS = {2018: (13, 43), 2019: (22, 44), 2020: (31, 45)}
AMOUNTS = (
    "t648",
    "t668",
    "t985",
    "emesso",
    "incassato",
    "residuo",
    "maggiorazione_pct",
    "maggiorazione",
    "totale",
)
_YEAR_HEADERS = (
    "T648-18,T668-18,T985-18,Emesso-18,Incassato-18,Residuo-18,Magg,Imp_Magg18,Tot.-18,"
    "T648-19,T668-19,T985-19,Emesso-19,Incassato-19,Residuo-19,Magg19,Imp_Magg19,Tot.-19,"
    "T648-20,T668-20,T985-20,Emesso-20,Incassato-20,Residuo-20,Magg-20,Imp_Magg20,Tot.-20"
)
HEADERS = (
    "Atto n.,Distinta del,note1,A/D,CodFisc,PEC,Stato,Denominazione,Notifica,Indirizzo,CAP,"
    f"Com_Resid,PR,{_YEAR_HEADERS},Spese,Tot Da Pagare,N.Ruoli,Avv18,Avv19,Avv20,Ruoli pagati,"
    "Stato pagamenti,Note,Invio del,Notifica,Motivazione,data,xx,yy"
).split(",")
PLACEHOLDER = "2023_9999"
TOLERANCE = Decimal("0.02")


def _decode(content: bytes) -> str:
    if not content or len(content) > MAX_BYTES:
        raise ValueError("File vuoto o oltre il limite di 12 MiB")
    try:
        return content.decode("utf-8-sig")
    except UnicodeDecodeError:
        return content.decode("latin-1")


def _read(content: bytes) -> list[tuple[int, list[str]]]:
    try:
        records = list(csv.reader(StringIO(_decode(content), newline="")))
    except csv.Error as exc:
        raise ValueError("CSV degli atti 2023 non valido") from exc
    if not records or [label.strip() for label in records[0]] != HEADERS:
        raise ValueError("Tracciato diverso dal file Atti 2023 approvato")
    if len(records) > MAX_ROWS:
        raise ValueError("File Atti 2023 oltre il limite di 10000 righe")
    if any(record and len(record) != len(HEADERS) for record in records):
        raise ValueError("Righe del file Atti 2023 con un numero di colonne diverso")
    return [(number, record) for number, record in enumerate(records[1:], 2) if any(record)]


def _excluded(values: list[str]) -> str | None:
    number = values[0].strip()
    if number == PLACEHOLDER:
        return "numero_segnaposto"
    if re.fullmatch(r"2023_\d{4}", number):
        return None
    return "numero_non_standard" if number else "senza_numero"


def _date(raw: str, pattern: str) -> str | None:
    try:
        parsed = datetime.strptime(raw.strip(), pattern).date()
    except ValueError:
        return None
    return parsed.isoformat() if 2023 <= parsed.year and parsed <= date.today() else None


def _amount(raw: str) -> str | None:
    value = raw.strip().replace(",", "")
    return value if re.fullmatch(r"-?\d+(\.\d+)?", value) else None


def _tax_code(raw: str) -> str | None:
    value = raw.strip().upper()
    return value if re.fullmatch(r"[A-Z0-9]{16}|\d{11}", value) else None


def _recipient(row_number: int, values: list[str]) -> dict:
    return {
        "row_number": row_number,
        "role": {"D": "debitore", "A": "avente_causa"}.get(values[3].strip()),
        "tax_code": _tax_code(values[4]),
        "name": reference(values[7]),
        "pec": reference(values[5]),
        "life_status": reference(values[6]),
        "shipped_on": _date(values[1], "%d.%m.%Y"),
        "outcome": reference(values[8]),
        "outcome_date": _date(values[8], "%m/%d/%Y"),
        "motivation": reference(values[51]),
        "later_date": _date(values[52], "%m/%d/%Y"),
        "note": reference(values[48]),
    }


def _outcome_anomaly(recipient: dict) -> str | None:
    outcome = (recipient["outcome"] or "").lower()
    if recipient["outcome_date"]:
        early = recipient["shipped_on"] and recipient["outcome_date"] < recipient["shipped_on"]
        return "esito_precedente_alla_distinta" if early else None
    if not outcome:
        return "esito_assente"
    if outcome.startswith("comp"):
        return "compiuta_giacenza_da_verificare"
    return "esito_non_interpretabile" if re.search(r"^no$|[?/]", outcome) else "mancato_recapito"


def _recipient_anomalies(recipients: list[dict]) -> list[str]:
    notes = " ".join(item["note"] or "" for item in recipients).lower()
    states = {(item["life_status"] or "").lower()[:4] for item in recipients}
    checks = {
        "debitore_deceduto": "dece" in states,
        "aventi_causa_presenti": any(item["role"] == "avente_causa" for item in recipients),
        "ruolo_destinatario_assente": any(item["role"] is None for item in recipients),
        "distinta_assente": all(item["shipped_on"] is None for item in recipients),
        "invio_pec": any("@" in (item["pec"] or "") for item in recipients),
        "atto_annullato_o_sostituito": bool(re.search(r"annul|rettific|sostitui", notes)),
        "pagamento_in_nota": bool(re.search(r"\bpagat|\bpagam|\bpag\b|rateizz", notes)),
    }
    return [name for name, present in checks.items() if present]


def _positions(values: list[str], anomalies: list[str]) -> list[dict]:
    positions = []
    for year, (_, index) in YEARS.items():
        ref = reference(values[index])
        if ref in {None, "0"}:
            continue
        if not re.fullmatch(r"\d{15}", ref):
            anomalies.append(f"riferimento_{year}_non_valido")
            continue
        positions.append({"source_namespace": "incass", "source_reference": ref, "tax_year": year})
    if not positions:
        anomalies.append("posizioni_assenti")
    return positions


def _amounts(values: list[str], anomalies: list[str]) -> dict:
    years = {
        str(year): {
            name: _amount(values[start + offset].removesuffix("%"))
            for offset, name in enumerate(AMOUNTS)
        }
        for year, (start, _) in YEARS.items()
    }
    fees, total = _amount(values[40]), _amount(values[41])
    if total is None:
        anomalies.append("totale_assente")
    else:
        parts = [fees, *(year["totale"] for year in years.values())]
        if abs(sum(Decimal(part or 0) for part in parts) - Decimal(total)) > TOLERANCE:
            anomalies.append("totale_non_coerente")
    return {"years": years, "spese": fees, "totale": total}


def _leader(rows: list[tuple[int, list[str]]], anomalies: list[str]):
    debtors = [row for row in rows if row[1][3].strip() == "D"]
    if not debtors:
        anomalies.append("debitore_assente")
    if len(debtors or rows) > 1:
        anomalies.append("debitore_non_univoco")
        return (debtors or rows)[0], None
    leader = (debtors or rows)[0]
    tax_code = _tax_code(leader[1][4])
    if tax_code is None:
        anomalies.append("codice_fiscale_assente_o_non_valido")
    return leader, tax_code


def parse_act(number: str, rows: list[tuple[int, list[str]]]) -> dict:
    anomalies = ["notifica_da_verificare", "step_da_verificare"]
    (row_number, values), tax_code = _leader(rows, anomalies)
    recipients = [_recipient(*row) for row in rows]
    leading = next(item for item in recipients if item["row_number"] == row_number)
    positions = _positions(values, anomalies)
    amounts = _amounts(values, anomalies)
    if any(row[1][43:46] != values[43:46] for row in rows):
        anomalies.append("riferimenti_discordanti_fra_righe")
    anomalies.extend(_recipient_anomalies(recipients))
    outcome = _outcome_anomaly(leading)
    if outcome:
        anomalies.append(outcome)
    # Columns as pairs: the approved layout has two different "Notifica" columns.
    original = [list(zip(HEADERS, row[1], strict=True)) for row in rows]
    return {
        "row_number": row_number,
        "source_key": number,
        # Row numbers are left out: a filtered copy of the file stays a duplicate.
        "fingerprint": digest(json_bytes(original)),
        "payload": {
            "document_number": number,
            "tax_code": tax_code,
            "positions": positions,
            "original": original,
            "dates": {
                "Distinta del": leading["shipped_on"],
                "Notifica": leading["outcome_date"],
                "data": leading["later_date"],
            },
            "sheet": "Atti 2023",
            "motivation": leading["motivation"],
            "recipients": recipients,
            "amounts": amounts,
        },
        "anomalies": anomalies,
    }


def parse_atti(content: bytes) -> tuple[list[dict], dict]:
    acts: dict[str, list[tuple[int, list[str]]]] = {}
    excluded = Counter()
    for row_number, values in _read(content):
        reason = _excluded(values)
        if reason:
            excluded[reason] += 1
            continue
        acts.setdefault(values[0].strip(), []).append((row_number, values))
    if not acts:
        raise ValueError("Nessun atto 2023 nel file")
    rows = [parse_act(number, act_rows) for number, act_rows in acts.items()]
    summary = _row_summary(rows, excluded.total())
    return rows, {**summary, "ignored_reasons": dict(excluded)}
