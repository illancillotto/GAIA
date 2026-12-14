"""Assigning and revoking the holder of a taxpayer's notices.

An approver chooses the subject in Utenze, the qualification and the reason. One active
holder per codice fiscale: several heirs receive copies of the final notice instead.
Comuni and other public bodies need an explicit confirmation. The drafts of the
taxpayer are redrawn at once; the final notices keep their recipient.
"""

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.modules.ruolo.scarichi import holders, notices
from app.modules.ruolo.scarichi.common import Conflict, NotFound, audit
from app.modules.ruolo.scarichi.models import ScarichiHolder, ScarichiPayer
from app.modules.ruolo.services.payer_assignments import load_payer
from app.modules.utenze.models import AnagraficaSubject

PUBLIC = {"comune": "Comune", "ente": "altro ente"}


def _payers(db: Session, tax_code: str) -> list[ScarichiPayer]:
    """Every year of the taxpayer, locked: two holders are never assigned at once."""
    query = select(ScarichiPayer).where(ScarichiPayer.tax_code == tax_code).with_for_update()
    payers = list(db.scalars(query.order_by(ScarichiPayer.year)))
    if not payers:
        raise NotFound("Contribuente non trovato")
    return payers


def listing(db: Session, tax_code: str) -> dict:
    """The active holder and the revoked ones, newest first."""
    code = tax_code.upper()
    query = select(ScarichiHolder).where(ScarichiHolder.tax_code == code)
    rows = db.scalars(query.order_by(ScarichiHolder.created_at.desc(), ScarichiHolder.id))
    owner = db.scalar(
        select(ScarichiPayer.name)
        .where(ScarichiPayer.tax_code == code)
        .order_by(ScarichiPayer.year.desc())
        .limit(1)
    )
    items = [holders.describe(db, row, owner or "") for row in rows]
    active = next((row for row in items if row["state"] == "active"), None)
    return {"active": active, "items": items}


def _check_subject(db: Session, payers: list[ScarichiPayer], subject_id: UUID) -> None:
    subject = db.get(AnagraficaSubject, subject_id)
    payer = load_payer(db, subject_id)
    if subject is None or subject.status != "active" or payer is None:
        raise Conflict("Seleziona un destinatario attivo in Utenze")
    own = {row.subject_id for row in payers}
    if payer.tax_code == payers[0].tax_code or subject_id in own:
        raise Conflict("Seleziona un destinatario diverso dal contribuente")


def _check_category(payers: list[ScarichiPayer], confirmed: bool) -> None:
    """Meant for private payers: a Comune or another body needs an explicit confirmation."""
    public = sorted({PUBLIC[row.category] for row in payers if row.category in PUBLIC})
    if public and not confirmed:
        raise Conflict(
            f"Il contribuente è classificato come {', '.join(public)}: "
            "confermare esplicitamente l'intestazione a un altro destinatario"
        )


def assign(db: Session, tax_code: str, body, actor_id: int) -> dict:
    code = tax_code.upper()
    payers = _payers(db, code)
    if holders.active(db, code) is not None:
        raise Conflict("Il contribuente ha già un destinatario intestatario: ritirarlo prima")
    _check_subject(db, payers, body.subject_id)
    _check_category(payers, body.confirm_category)
    row = ScarichiHolder(
        tax_code=code, subject_id=body.subject_id, role=body.role, reason=body.reason,
        actor_id=actor_id,
    )  # fmt: skip
    db.add(row)
    try:
        db.flush()
    except IntegrityError as exc:
        raise Conflict("Il contribuente ha già un destinatario intestatario") from exc
    after = {"id": str(row.id), "subject_id": str(row.subject_id), "role": row.role}
    audit(db, actor_id, "holder_assign", f"payer:{code}", after=after, reason=body.reason)
    redrawn = notices.redraw(db, code)
    return {**holders.describe(db, row, payers[-1].name), "redrawn": redrawn}


def revoke(db: Session, holder_id: UUID, reason: str, actor_id: int) -> dict:
    """The drafts return to the taxpayer; the final notices keep their recipient."""
    row = db.scalar(select(ScarichiHolder).where(ScarichiHolder.id == holder_id).with_for_update())
    if row is None:
        raise NotFound("Destinatario intestatario non trovato")
    if row.state != "active":
        raise Conflict("Intestazione già ritirata")
    row.state, row.revoked_by, row.revoke_reason = "revoked", actor_id, reason
    row.revoked_at = datetime.now(UTC)
    db.flush()
    before = {"id": str(row.id), "subject_id": str(row.subject_id), "role": row.role}
    audit(db, actor_id, "holder_revoke", f"payer:{row.tax_code}", before=before, reason=reason)
    redrawn = notices.redraw(db, row.tax_code)
    return {**holders.describe(db, row), "redrawn": redrawn}
