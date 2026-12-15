"""The recipient box written by the office for a taxpayer: read side.

Decided by the office on 2026-12-15 for Sarbit (liquidator) and the Casa Circondariale
(Ministry «per conoscenza»): the drafts print these lines in the «Destinatario avviso»
box. A notice addressed to a holder ignores them; final notices keep their frozen PDF.
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.ruolo.scarichi.common import fields
from app.modules.ruolo.scarichi.models import ScarichiRecipientBox

FIELDS = (
    "id", "tax_code", "text", "state", "reason", "actor_id", "created_at", "revoked_by",
    "revoked_at", "revoke_reason",
)  # fmt: skip


def describe(row: ScarichiRecipientBox) -> dict:
    return fields(row, *FIELDS)


def active(db: Session, tax_code: str) -> ScarichiRecipientBox | None:
    query = select(ScarichiRecipientBox).where(
        ScarichiRecipientBox.tax_code == tax_code.upper(), ScarichiRecipientBox.state == "active"
    )
    return db.scalar(query)


def described(db: Session, tax_code: str) -> dict | None:
    row = active(db, tax_code)
    return describe(row) if row else None


def lines(db: Session, tax_code: str) -> tuple[str, ...]:
    row = active(db, tax_code)
    return tuple(row.text.split("\n")) if row else ()
