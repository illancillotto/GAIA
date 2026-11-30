"""Previously mailed copies of the same definitive notice may use each electronic channel."""

from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import or_, select

from app.modules.ruolo.notice_register_models import NoticeAttempt, NoticeDocument, NoticePosition
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem
from app.modules.ruolo.services.notice_eligibility import NoticeEligibility

from .models import CommunicationMessage
from .policy import Conflict


@dataclass(frozen=True)
class DeliveryRequest:
    source_id: UUID
    channel: str | None = None
    message_id: UUID | None = None


def _sent_item(db, item, number):
    sent = False
    for row in db.execute(
        select(
            PosteDispatchItem.batch_item_id,
            PosteDispatchItem.notice_number,
            PosteDispatchItem.status,
            PosteDispatchItem.active_key,
            PosteDispatchItem.registered_mail_id,
        ).where(
            or_(
                PosteDispatchItem.batch_item_id == item.id,
                PosteDispatchItem.notice_number == number,
            )
        )
    ):
        if (row.batch_item_id, row.notice_number, row.status) == (item.id, number, "sent"):
            sent = True
        elif row.active_key or row.registered_mail_id:
            raise Conflict(
                "Prenotazione Poste in corso o spedizione non riconciliata con questo avviso"
            )
    return sent


def _postal_attempts(db, item, number):
    positions = select(NoticePosition.document_id).where(
        NoticePosition.avviso_id.in_([UUID(value) for value in item.avviso_ids_json or []])
    )
    rows = db.execute(
        select(NoticeAttempt.id, NoticeAttempt.channel, NoticeDocument.document_number)
        .join(NoticeDocument, NoticeDocument.id == NoticeAttempt.document_id)
        .where(
            NoticeAttempt.document_id.in_(positions), NoticeAttempt.registered_mail_id.is_not(None)
        )
    )
    result = set()
    for row in rows:
        if row.document_number != number or row.channel not in {"raccomandata", "posta"}:
            raise Conflict("Raccomandata collegata a un documento diverso o non verificato")
        result.add(row.id)
    return result


def delivery_eligibility(db, item, document, request):
    number = document.document_number
    sent = _sent_item(db, item, number)
    allowed = _postal_attempts(db, item, number)
    reserved = select(CommunicationMessage.id).where(
        CommunicationMessage.notice_number == number,
        CommunicationMessage.active_key.is_not(None),
        CommunicationMessage.id.is_distinct_from(request.message_id),
    )
    mailed = sent or bool(allowed)
    if mailed:
        other = db.scalars(reserved.where(CommunicationMessage.channel != request.channel))
        allowed.update(
            db.scalars(
                select(NoticeAttempt.id).where(
                    NoticeAttempt.document_id == document.id,
                    NoticeAttempt.source_system == "gaia_communications",
                    NoticeAttempt.channel != request.channel,
                    NoticeAttempt.source_key.in_([str(identity) for identity in other]),
                )
            )
        )
        if request.channel is not None:
            reserved = reserved.where(CommunicationMessage.channel == request.channel)
    if db.scalar(reserved.limit(1)):
        raise Conflict("Avviso già prenotato o spedito da un canale GAIA")
    return NoticeEligibility(db, frozenset(allowed), document.id if mailed else None)
