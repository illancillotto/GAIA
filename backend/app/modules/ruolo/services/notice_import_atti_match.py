"""Read-only comparison of the parsed acts with GAIA, shown in the preview.

The result is a proposal dated to the preview: it never links a position and it
stays out of the fingerprint, so a later registry change is not a conflict.
"""

from collections import Counter, defaultdict

from sqlalchemy import func, select, tuple_
from sqlalchemy.orm import Session

from app.modules.ruolo.models import RuoloAvviso
from app.modules.ruolo.services.incass_notice_match import CNC_PREFIX
from app.modules.utenze.models import AnagraficaCompany, AnagraficaPerson


def _subjects(db: Session, tax_codes: set[str]) -> dict[str, set]:
    person, company = AnagraficaPerson, AnagraficaCompany
    found = defaultdict(set)
    for column, subject_id in (
        (person.codice_fiscale, person.subject_id),
        (company.codice_fiscale, company.subject_id),
        (company.partita_iva, company.subject_id),
    ):
        key = func.upper(func.trim(column))
        for code, subject in db.execute(select(key, subject_id).where(key.in_(tax_codes))):
            found[code].add(subject)
    return found


def _cnc(position: dict) -> tuple[str, int]:
    # The 15th digit of an inCASS reference is the check digit, absent from the CNC.
    return CNC_PREFIX + position["source_reference"][:14], position["tax_year"]


def _notices(db: Session, rows: list[dict]) -> dict:
    keys = {_cnc(position) for row in rows for position in row["payload"]["positions"]}
    avviso = RuoloAvviso
    query = select(
        avviso.codice_cnc, avviso.anno_tributario, avviso.id, avviso.codice_fiscale_raw
    ).where(tuple_(avviso.codice_cnc, avviso.anno_tributario).in_(keys))
    return {(cnc, year): (identity, code) for cnc, year, identity, code in db.execute(query)}


def _propose_subject(row: dict, subjects: dict) -> str | None:
    tax_code = row["payload"]["tax_code"]
    if tax_code is None:
        return None
    found = subjects.get(tax_code, set())
    if len(found) == 1:
        return str(next(iter(found)))
    row["anomalies"].append("contribuente_non_univoco" if found else "contribuente_non_trovato")
    return None


def _propose_notice(row: dict, position: dict, notices: dict) -> dict:
    year = position["tax_year"]
    avviso_id, tax_code = notices.get(_cnc(position), (None, None))
    if avviso_id is None:
        row["anomalies"].append(f"avviso_{year}_non_presente")
    elif (tax_code or "").strip().upper() != row["payload"]["tax_code"]:
        row["anomalies"].append(f"avviso_{year}_altro_codice_fiscale")
    return {"tax_year": year, "avviso_id": str(avviso_id) if avviso_id else None}


def propose_links(db: Session, rows: list[dict], summary: dict) -> dict:
    tax_codes = {row["payload"]["tax_code"] for row in rows} - {None}
    subjects, notices = _subjects(db, tax_codes), _notices(db, rows)
    for row in rows:
        row["payload"]["proposed_links"] = {
            "subject_id": _propose_subject(row, subjects),
            "notices": [
                _propose_notice(row, position, notices) for position in row["payload"]["positions"]
            ],
        }
    anomalies = Counter(name for row in rows for name in row["anomalies"])
    return {**summary, "anomalies": dict(anomalies.most_common())}
