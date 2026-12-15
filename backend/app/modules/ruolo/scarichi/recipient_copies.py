"""Copies of a final scarichi notice for an heir, a coobligor or a new holder.

Decided by the office on 2026-12-14 («Modifica destinatario»). A copy is a new notice
row pointing to the final original: same number, taxpayer, total, positions and frozen
attachments in the same order; its own recipient and qualification from Utenze, its own
PDF, protocol and Register entry. Saving the first copy retires the original on every
channel: Poste items and messages not yet sent are cancelled, those already sent stay
as history. More recipients can be added to the same original later.
"""

from dataclasses import dataclass
from datetime import UTC, datetime
from hashlib import sha256
from uuid import NAMESPACE_URL, UUID, uuid5

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.modules.communications import modes
from app.modules.ruolo.scarichi import document, holder_commands, holders, notices
from app.modules.ruolo.scarichi.common import Conflict, NotFound, audit, fields
from app.modules.ruolo.scarichi.models import (
    ScarichiNotice,
    ScarichiNoticeAttachment,
    ScarichiNoticePosition,
    ScarichiPayer,
)
from app.modules.ruolo.services import poste_dispatch_recipient as postal
from app.modules.ruolo.services import poste_dispatch_scarichi
from app.modules.ruolo.services.notice_recipient_retirement import cancel_digital, cancel_postal
from app.modules.ruolo.services.payer_assignments import load_payer
from app.modules.utenze.models import AnagraficaSubject

MODULE = "scarichi"
# Copied from the original: the debt does not change with the recipient.
COPIED = ("notice_number", "tax_code", "name", "total")
SUMMARY = ("id", "recipient_name", "recipient_tax_code", "recipient_role", "status")


@dataclass(frozen=True)
class RecipientCopy:
    source: ScarichiNotice
    notice: ScarichiNotice
    pages: list

    @property
    def id(self) -> UUID:
        return self.notice.id


def copy_id(number: str, subject_id: UUID) -> UUID:
    """One copy per notice number and recipient, whoever saves it."""
    return uuid5(NAMESPACE_URL, f"gaia:scarichi-recipient-copy:{number}:{subject_id}")


def _get(db: Session, notice_id: UUID, lock: bool) -> ScarichiNotice | None:
    query = select(ScarichiNotice).where(ScarichiNotice.id == notice_id)
    query = query.with_for_update() if lock else query
    return db.scalar(query.execution_options(populate_existing=True))


def load_source(db: Session, notice_id: UUID, *, lock: bool = False) -> ScarichiNotice:
    """The final original; a copy leads to its original."""
    notice = _get(db, notice_id, lock)
    if notice is None:
        raise NotFound("Avviso non trovato")
    if notice.copy_of_id is not None:
        notice = _get(db, notice.copy_of_id, lock)
    if notice.status == "cancelled":
        raise Conflict("Avviso annullato: nessuna copia per destinatario")
    if notice.status != "final":
        raise Conflict("Solo un avviso definitivo: la bozza si intesta con «Intestazione»")
    return notice


def copies(db: Session, source: ScarichiNotice) -> list[ScarichiNotice]:
    query = select(ScarichiNotice).where(ScarichiNotice.copy_of_id == source.id)
    return list(db.scalars(query.order_by(ScarichiNotice.created_at, ScarichiNotice.id)))


def describe_source(db: Session, source: ScarichiNotice) -> dict:
    """What the «Modifica destinatario» page shows of the original."""
    payers = _payers(db, source.tax_code)
    return {
        "notice_id": str(source.id),
        "number": source.notice_number,
        "name": source.name,
        "tax_code": source.tax_code,
        "category": payers[-1].category if payers else None,
        "replaced_at": fields(source, "replaced_at")["replaced_at"],
        "copies": [fields(row, *SUMMARY) for row in copies(db, source)],
    }


def _payers(db: Session, tax_code: str) -> list[ScarichiPayer]:
    query = select(ScarichiPayer).where(ScarichiPayer.tax_code == tax_code)
    return list(db.scalars(query.order_by(ScarichiPayer.year)))


def _check_subject(db: Session, source: ScarichiNotice, subject_id: UUID) -> None:
    """An active Utenze subject other than the taxpayer and the recipients already copied."""
    subject = db.get(AnagraficaSubject, subject_id)
    if subject is None or subject.status != "active" or load_payer(db, subject_id) is None:
        raise Conflict("Seleziona un destinatario attivo in Utenze")
    own = {row.subject_id for row in _payers(db, source.tax_code)}
    if subject_id in own:
        raise Conflict("Seleziona un destinatario diverso dal contribuente")


def _check_recipient(db: Session, source: ScarichiNotice, snapshot: dict) -> None:
    code = (snapshot["recipient_tax_code"] or "").upper()
    if code == source.tax_code.upper():
        raise Conflict("Seleziona un destinatario diverso dal contribuente")
    subject_id = snapshot["recipient_subject_id"]
    others = [row for row in copies(db, source) if row.recipient_subject_id != subject_id]
    if any((row.recipient_tax_code or "").upper() == code for row in others):
        raise Conflict("Il destinatario ha già una copia di questo avviso")
    recipient = snapshot["recipient"]
    if not recipient["pec"] and postal.recipient_problems(recipient, manual=True):
        raise Conflict(
            "Il destinatario non ha una PEC in Utenze e l'indirizzo postale è incompleto "
            "(serve anche la provincia): completare Utenze"
        )


def prepare(db: Session, source: ScarichiNotice, body) -> RecipientCopy:
    """The copy as it would be saved, not yet in the database."""
    _check_subject(db, source, body.subject_id)
    holder_commands.check_category(_payers(db, source.tax_code), body.confirm_category)
    # The qualification names the taxpayer, even when the original was already addressed
    # to a holder by «Intestazione»: the debt is the taxpayer's.
    snapshot = holders.addressed(db, body.subject_id, body.role, source.name)
    _check_recipient(db, source, snapshot)
    notice = ScarichiNotice(
        id=copy_id(source.notice_number, body.subject_id),
        copy_of_id=source.id,
        status="final",
        template_version=document.version(document.layout(source)),
        **{name: getattr(source, name) for name in COPIED},
        **snapshot,
    )
    return RecipientCopy(source, notice, notices.pages(db, source))


def preview(copy: RecipientCopy) -> bytes:
    """The copy's PDF: the recipient box of the holder notices, «Intestatario» below."""
    return document.render(copy.notice, copy.pages)


def _fingerprint(notice: ScarichiNotice, pages: list) -> str:
    return sha256(document.html(notice, pages).encode()).hexdigest()


def fingerprint(copy: RecipientCopy) -> str:
    """What the operator approved: the document drawn from these data.

    Chromium stamps each PDF with its creation time and its own node ids, so two renders
    of the same copy never share a hash: the approval binds the HTML they come from.
    """
    return _fingerprint(copy.notice, copy.pages)


def _same(existing: ScarichiNotice, pages: list, digest: str) -> bool:
    return existing.status != "cancelled" and _fingerprint(existing, pages) == digest


def save(db: Session, copy: RecipientCopy, digest: str, actor_id: int) -> ScarichiNotice:
    """Idempotent: the same recipient with the same data returns the copy already saved."""
    existing = db.get(ScarichiNotice, copy.id)
    if existing is not None:
        if _same(existing, copy.pages, digest):
            return existing
        raise Conflict("Esiste già una copia di questo avviso per il destinatario")
    if fingerprint(copy) != digest:
        raise Conflict("Dati o PDF aggiornati: genera una nuova anteprima")
    content = preview(copy)
    retire_original(db, copy.source, actor_id)
    notice = _publish(db, copy, content, actor_id)
    after = {
        "copy_of": str(copy.source.id),
        "notice_number": notice.notice_number,
        "subject_id": str(notice.recipient_subject_id),
        "role": notice.recipient_role,
        "sha256": notice.sha256,
    }
    year = copy.pages[-1][0].year
    audit(db, actor_id, "recipient_copy", f"notice:{notice.id}", year=year, after=after)
    return notice


def _publish(db: Session, copy: RecipientCopy, content: bytes, actor_id: int) -> ScarichiNotice:
    notice = copy.notice
    notice.pdf, notice.sha256 = content, sha256(content).hexdigest()
    notice.actor_id, notice.created_at = actor_id, datetime.now(UTC)
    db.add(notice)
    owned = select(ScarichiNoticePosition).where(ScarichiNoticePosition.notice_id == copy.source.id)
    for row in db.scalars(owned.order_by(ScarichiNoticePosition.year)):
        db.add(
            ScarichiNoticePosition(
                notice_id=notice.id, year=row.year, run_id=row.run_id, amount=row.amount
            )
        )
    frozen = select(ScarichiNoticeAttachment).where(
        ScarichiNoticeAttachment.notice_id == copy.source.id
    )
    for row in db.scalars(frozen.order_by(ScarichiNoticeAttachment.position)):
        db.add(
            ScarichiNoticeAttachment(
                notice_id=notice.id, attachment_id=row.attachment_id, position=row.position
            )
        )
    try:
        db.flush()
    except IntegrityError as exc:
        raise Conflict("Copia già salvata da un altro operatore: aggiornare la pagina") from exc
    return notice


def retire_original(db: Session, source: ScarichiNotice, actor_id: int) -> None:
    """Unsent letters and messages of the original are cancelled; an uncertain one refuses."""
    letters = poste_dispatch_scarichi.unsent(source.id).with_for_update()
    cancel_postal(db, db.scalars(letters).all(), actor_id)
    cancel_digital(db, modes.official_of(MODULE, source.id), actor_id)
    if source.replaced_at is None:
        source.replaced_at, source.replaced_by = datetime.now(UTC), actor_id
    db.flush()
