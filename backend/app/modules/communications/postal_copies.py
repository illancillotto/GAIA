"""Previously mailed copies of the same definitive notice may use each electronic channel."""

from dataclasses import dataclass, field
from uuid import UUID

from sqlalchemy import or_, select

from app.modules.ruolo.notice_register_models import (
    NoticeAttempt,
    NoticeDocument,
    NoticePosition,
    active_attempt,
    mailed_attempt,
)
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem
from app.modules.ruolo.services.notice_eligibility import NoticeEligibility

from .models import CommunicationMessage
from .policy import Conflict
from .recipient_copies import reviewed_attempts


@dataclass(frozen=True)
class DeliveryRequest:
    source_id: UUID
    channel: str | None = None
    message_id: UUID | None = None
    blocks: dict[str, str] | None = None

    def block(self, key, description):
        if self.blocks is None:
            raise Conflict(description)
        self.blocks[key] = description


@dataclass
class DeliveryReview(NoticeEligibility):
    request: DeliveryRequest = field(kw_only=True)

    def position_block(self, avviso_id, reasons):
        description = "Sollecito non eleggibile: " + ", ".join(sorted(set(reasons)))
        if set(reasons) & {
            "destinatario_discordante",
            "destinatario_non_verificato",
            "annualita_discordante",
            "collegamenti_mancanti",
        }:
            raise Conflict(description)
        self.request.block(f"posizione:{avviso_id}", description)


def _postal_rows(db, source_id, number):
    return db.execute(
        select(
            PosteDispatchItem.id,
            PosteDispatchItem.batch_item_id,
            PosteDispatchItem.notice_number,
            PosteDispatchItem.status,
            PosteDispatchItem.active_key,
            PosteDispatchItem.registered_mail_id,
        ).where(
            or_(
                PosteDispatchItem.batch_item_id == source_id,
                PosteDispatchItem.notice_number == number,
            )
        )
    )


def _sent_item(db, request, number):
    sent = False
    for row in _postal_rows(db, request.source_id, number):
        if (row.batch_item_id, row.notice_number, row.status) == (
            request.source_id,
            number,
            "sent",
        ):
            sent = True
        elif row.active_key or row.registered_mail_id:
            request.block(
                f"poste:{row.id}:{row.status}",
                "Prenotazione Poste in corso o spedizione non riconciliata con questo avviso",
            )
    return sent


def _postal_attempts(db, item, number):
    positions = select(NoticePosition.document_id).where(
        NoticePosition.avviso_id.in_([UUID(value) for value in item.avviso_ids_json or []])
    )
    rows = db.execute(
        select(NoticeAttempt.id, NoticeAttempt.channel, NoticeDocument.document_number)
        .join(NoticeDocument, NoticeDocument.id == NoticeAttempt.document_id)
        .where(NoticeAttempt.document_id.in_(positions), mailed_attempt())
    )
    result = set()
    for row in rows:
        if row.document_number != number or row.channel not in {"raccomandata", "posta"}:
            raise Conflict("Raccomandata collegata a un documento diverso o non verificato")
        result.add(row.id)
    return result


def resolve_delivery_review(db, item, document, request):
    if (item.payload_json or {}).get("recipient_copy"):
        allowed = reviewed_attempts(db, item, document, request)
        return DeliveryReview(db, frozenset(allowed), document.id, request=request)
    return delivery_eligibility(db, item, document, request)


def delivery_eligibility(db, item, document, request):
    number = document.document_number
    sent = _sent_item(db, request, number)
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
                    active_attempt(NoticeAttempt.source_system == "gaia_communications"),
                    NoticeAttempt.channel != request.channel,
                    NoticeAttempt.source_key.in_([str(identity) for identity in other]),
                )
            )
        )
        if request.channel is not None:
            reserved = reserved.where(CommunicationMessage.channel == request.channel)
    _check_reservations(db, reserved, document, request)
    return DeliveryReview(db, frozenset(allowed), document.id if mailed else None, request=request)


def _check_reservations(db, reserved, document, request):
    for other in db.scalars(
        select(CommunicationMessage).where(CommunicationMessage.id.in_(reserved))
    ):
        reason = "Avviso già prenotato o spedito da un canale GAIA"
        if (
            other.channel == request.channel
            or other.document_id != document.id
            or other.state not in {"submitted", "accepted", "delivered", "not_delivered"}
        ):
            raise Conflict(reason)
        request.block(f"digital:{other.id}", reason)
