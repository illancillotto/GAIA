"""Additional PECs of a taxpayer: more recipients of the same notice PEC.

Decided by the office on 2026-12-14. They belong to the codice fiscale and hold for
every year; they never enter Utenze, where two active PECs would be ambiguous. The
notice is notified by delivery to the main PEC: these are additional evidence, and
the Register leaves the evaluation to the operator. An approver adds or revokes
them with a reason and a document reference; every change is audited.
"""

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.ruolo.scarichi.common import Conflict, NotFound, audit, fields
from app.modules.ruolo.scarichi.models import ScarichiExtraPec, ScarichiPayer
from app.modules.utenze.services.electronic_contacts import contact_values

MAX_ACTIVE = 3
FIELDS = (
    "id", "tax_code", "address", "label", "reference", "state", "reason", "actor_id",
    "created_at", "revoked_by", "revoked_at", "revoke_reason",
)  # fmt: skip


def describe(row: ScarichiExtraPec) -> dict:
    return fields(row, *FIELDS)


def active(db: Session, tax_code: str) -> list[ScarichiExtraPec]:
    query = select(ScarichiExtraPec).where(
        ScarichiExtraPec.tax_code == tax_code.upper(), ScarichiExtraPec.state == "active"
    )
    return list(db.scalars(query.order_by(ScarichiExtraPec.created_at, ScarichiExtraPec.address)))


def described(db: Session, tax_code: str) -> list[dict]:
    return [describe(row) for row in active(db, tax_code)]


def addresses(db: Session, tax_code: str) -> set[str]:
    return {row.address for row in active(db, tax_code)}


def listing(db: Session, tax_code: str) -> dict:
    """Active and revoked rows: a revoked one still explains the PECs already sent."""
    query = select(ScarichiExtraPec).where(ScarichiExtraPec.tax_code == tax_code.upper())
    rows = db.scalars(query.order_by(ScarichiExtraPec.created_at, ScarichiExtraPec.address))
    return {"items": [describe(row) for row in rows], "max_active": MAX_ACTIVE}


def _payers(db: Session, tax_code: str) -> list[ScarichiPayer]:
    """Every year of the taxpayer, locked: concurrent additions are counted one at a time."""
    query = select(ScarichiPayer).where(ScarichiPayer.tax_code == tax_code).with_for_update()
    payers = list(db.scalars(query.order_by(ScarichiPayer.year)))
    if not payers:
        raise NotFound("Contribuente non trovato")
    return payers


def main_pecs(db: Session, payers: list[ScarichiPayer]) -> set[str]:
    """The workbook PEC of every year and the Utenze PEC of every linked subject."""
    found = {payer.pec for payer in payers}
    for subject_id in {payer.subject_id for payer in payers if payer.subject_id}:
        found.add(contact_values(db, subject_id)["pec"])
    return {value.strip().lower() for value in found if value}


def add(db: Session, tax_code: str, body, actor_id: int) -> dict:
    code = tax_code.upper()
    payers = _payers(db, code)
    address = body.address.strip().lower()
    if address in main_pecs(db, payers):
        raise Conflict("È già la PEC principale del contribuente (Excel o Utenze)")
    current = addresses(db, code)
    if address in current:
        raise Conflict("PEC aggiuntiva già registrata per il contribuente")
    if len(current) >= MAX_ACTIVE:
        raise Conflict(f"Al massimo {MAX_ACTIVE} PEC aggiuntive attive per contribuente")
    row = ScarichiExtraPec(
        tax_code=code,
        address=address,
        label=body.label,
        reference=body.reference,
        reason=body.reason,
        actor_id=actor_id,
    )
    db.add(row)
    db.flush()
    after = {"id": str(row.id), "address": address, "label": row.label, "reference": row.reference}
    audit(db, actor_id, "extra_pec_add", f"payer:{code}", after=after, reason=body.reason)
    db.flush()
    return describe(row)


def revoke(db: Session, extra_id: UUID, reason: str, actor_id: int) -> dict:
    """The PECs already sent stay as they are; a message not yet sent is stopped by the worker."""
    query = select(ScarichiExtraPec).where(ScarichiExtraPec.id == extra_id).with_for_update()
    row = db.scalar(query)
    if row is None:
        raise NotFound("PEC aggiuntiva non trovata")
    if row.state != "active":
        raise Conflict("PEC aggiuntiva già ritirata")
    row.state, row.revoked_by, row.revoke_reason = "revoked", actor_id, reason
    row.revoked_at = datetime.now(UTC)
    before = {"id": str(row.id), "address": row.address, "label": row.label}
    audit(db, actor_id, "extra_pec_revoke", f"payer:{row.tax_code}", before=before, reason=reason)
    db.flush()
    return describe(row)
