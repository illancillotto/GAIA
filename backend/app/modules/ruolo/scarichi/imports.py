"""Staged workbook import: preview, explicit confirmation and rollback."""

from decimal import Decimal
from hashlib import sha256
from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.modules.ruolo.scarichi import workbook
from app.modules.ruolo.scarichi.common import Conflict, audit, fields, lock_year, require
from app.modules.ruolo.scarichi.models import (
    ScarichiArea,
    ScarichiImport,
    ScarichiIndex,
    ScarichiPayer,
    ScarichiRun,
)
from app.modules.ruolo.scarichi.years import count, find_subject

AREA_COLUMNS = ("tax_code", "category", "basin", "name", "municipality", "references")


def preview(record: ScarichiImport) -> dict:
    parsed = record.parsed
    return {
        **fields(record, "id", "year", "filename", "sha256", "status", "created_at"),
        "sheet": parsed["sheet"],
        "areas": len(parsed["areas"]),
        "payers": len(parsed["payers"]),
        "surface": str(sum(Decimal(area["surface"]) for area in parsed["areas"])),
        "suggested_amount": parsed["suggested_amount"],
        "indexes": parsed["indexes"],
        "anomalies": parsed["anomalies"],
        "sample": parsed["areas"][:20],
    }


def stage(db: Session, year: int, filename: str, content: bytes, actor_id: int) -> dict:
    lock_year(db, year)
    digest = sha256(content).hexdigest()
    record = db.scalar(
        select(ScarichiImport).where(ScarichiImport.year == year, ScarichiImport.sha256 == digest)
    )
    if record is None:
        record = ScarichiImport(
            year=year,
            filename=filename[:255],
            sha256=digest,
            content=content,
            status="staged",
            parsed=workbook.parse(content),
            actor_id=actor_id,
        )
        db.add(record)
        db.flush()
        audit(db, actor_id, "stage", f"import:{record.id}", year=year, after={"sha256": digest})
    return preview(record)


def get(db: Session, import_id: UUID) -> dict:
    return preview(require(db, ScarichiImport, import_id, "Importazione"))


def _save_payers(db: Session, year: int, payers: dict) -> None:
    for code, values in payers.items():
        record = db.get(ScarichiPayer, (year, code))
        if record is None:
            db.add(
                ScarichiPayer(year=year, tax_code=code, subject_id=find_subject(db, code), **values)
            )
            continue
        # What an operator already wrote for the year wins over the file.
        for name, value in values.items():
            if getattr(record, name) is None:
                setattr(record, name, value)


def confirm(db: Session, import_id: UUID, actor_id: int) -> dict:
    record = require(db, ScarichiImport, import_id, "Importazione")
    year = lock_year(db, record.year)
    db.refresh(record)
    if record.status == "confirmed":
        return preview(record)
    parsed = record.parsed
    errors = [item for item in parsed["anomalies"] if item["severity"] == "error"]
    if errors:
        raise Conflict(f"{len(errors)} errori da correggere nel file prima della conferma")
    for model in (ScarichiArea, ScarichiIndex):
        if count(db, model, model.year == year.year):
            raise Conflict(f"L'annualità {year.year} contiene già superfici o indici")
    source = f"{record.filename} ({record.sha256[:12]})"
    for kind, values in parsed["indexes"].items():
        for code, value in values.items():
            db.add(
                ScarichiIndex(
                    year=year.year, kind=kind, code=code, value=Decimal(value), source=source
                )
            )
    _save_payers(db, year.year, parsed["payers"])
    for area in parsed["areas"]:
        db.add(
            ScarichiArea(
                year=year.year,
                surface=Decimal(area["surface"]),
                provenance="DOCUMENT_IMPORT",
                import_id=record.id,
                source_row=area["row"],
                **{name: area[name] for name in AREA_COLUMNS},
            )
        )
    if year.amount is None and parsed["suggested_amount"]:
        year.amount = Decimal(parsed["suggested_amount"])
        year.amount_source = source
    record.status = "confirmed"
    db.flush()
    audit(db, actor_id, "confirm", f"import:{record.id}", year=year.year)
    return preview(record)


def rollback(db: Session, import_id: UUID, reason: str, actor_id: int) -> dict:
    record = require(db, ScarichiImport, import_id, "Importazione")
    lock_year(db, record.year)
    db.refresh(record)
    if record.status != "confirmed":
        raise Conflict("L'importazione non è confermata")
    if count(db, ScarichiRun, ScarichiRun.year == record.year, ScarichiRun.status == "approved"):
        raise Conflict("Esiste un riparto approvato: correggere con una revisione")
    other = count(
        db,
        ScarichiArea,
        ScarichiArea.year == record.year,
        ScarichiArea.import_id.is_distinct_from(record.id),
    )
    if other:
        raise Conflict(f"{other} superfici inserite dopo l'importazione: rollback non sicuro")
    db.execute(delete(ScarichiArea).where(ScarichiArea.import_id == record.id))
    db.execute(delete(ScarichiIndex).where(ScarichiIndex.year == record.year))
    record.status = "rolled_back"
    audit(db, actor_id, "rollback", f"import:{record.id}", year=record.year, reason=reason)
    db.flush()
    return preview(record)
