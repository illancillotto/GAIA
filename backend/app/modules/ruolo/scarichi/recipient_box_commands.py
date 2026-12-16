"""Writing and revoking the recipient box of a taxpayer.

An approver writes the lines and the reason; the lines must carry the codice fiscale of
the taxpayer, so a box is never printed on another taxpayer's notice. A new box replaces
the active one. The drafts of the taxpayer are redrawn at once; every change is audited.
"""

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.ruolo.scarichi import notices, recipient_box
from app.modules.ruolo.scarichi.common import Conflict, NotFound, audit
from app.modules.ruolo.scarichi.models import ScarichiPayer, ScarichiRecipientBox


def _revoke(row: ScarichiRecipientBox, reason: str, actor_id: int) -> None:
    row.state, row.revoked_by, row.revoke_reason = "revoked", actor_id, reason
    row.revoked_at = datetime.now(UTC)


def listing(db: Session, tax_code: str) -> dict:
    query = select(ScarichiRecipientBox).where(ScarichiRecipientBox.tax_code == tax_code.upper())
    rows = db.scalars(query.order_by(ScarichiRecipientBox.created_at))
    items = [recipient_box.describe(row) for row in rows]
    return {"active": recipient_box.described(db, tax_code), "items": items}


def save(db: Session, tax_code: str, body, actor_id: int) -> dict:
    code = tax_code.upper()
    query = select(ScarichiPayer.tax_code).where(ScarichiPayer.tax_code == code)
    if not db.scalars(query.with_for_update()).first():
        raise NotFound("Contribuente non trovato")
    if code not in body.text.upper():
        raise Conflict("Il riquadro deve riportare il codice fiscale del contribuente")
    current = recipient_box.active(db, code)
    if current is not None and current.text == body.text:
        raise Conflict("Il riquadro è già questo")
    if current is not None:
        _revoke(current, body.reason, actor_id)
        db.flush()
    row = ScarichiRecipientBox(tax_code=code, text=body.text, reason=body.reason, actor_id=actor_id)
    db.add(row)
    db.flush()
    before = {"text": current.text} if current else None
    after = {"id": str(row.id), "text": row.text}
    audit(
        db,
        actor_id,
        "recipient_box_set",
        f"payer:{code}",
        before=before,
        after=after,
        reason=body.reason,
    )
    redrawn = notices.redraw(db, code)
    return {**recipient_box.describe(row), "redrawn": redrawn}


def revoke(db: Session, box_id: UUID, reason: str, actor_id: int) -> dict:
    query = select(ScarichiRecipientBox).where(ScarichiRecipientBox.id == box_id)
    row = db.scalar(query.with_for_update())
    if row is None:
        raise NotFound("Riquadro non trovato")
    if row.state != "active":
        raise Conflict("Riquadro già ritirato")
    _revoke(row, reason, actor_id)
    audit(
        db,
        actor_id,
        "recipient_box_revoke",
        f"payer:{row.tax_code}",
        before={"text": row.text},
        reason=reason,
    )
    db.flush()
    redrawn = notices.redraw(db, row.tax_code)
    return {**recipient_box.describe(row), "redrawn": redrawn}
