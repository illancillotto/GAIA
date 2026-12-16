"""Recipient identity and reviewed history for a GAIA notice copy."""

from uuid import UUID

from sqlalchemy import String, cast, func, or_, select

from app.modules.ruolo.models import RuoloTributiReminderBatchItem
from app.modules.ruolo.notice_register_models import (
    NoticeAttempt,
    NoticeDocument,
    active_attempt,
    mailed_attempt,
)
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem
from app.modules.ruolo.services.notice_recipient_pending import source_poste_pending
from app.modules.utenze.services.electronic_contacts import contact_values

from .models import CommunicationMessage
from .policy import Conflict, sha256


def matches_tax_code(item, term):
    return or_(
        item.codice_fiscale.ilike(term, escape="\\"),
        item.payload_json["recipient_copy"]["tax_code"].as_string().ilike(term, escape="\\"),
    )


def lock_source(db, identity):
    db.scalar(
        select(RuoloTributiReminderBatchItem.id)
        .where(RuoloTributiReminderBatchItem.id == identity)
        .with_for_update(read=True)
    )


def check_snapshot(item, content):
    payload = item.payload_json or {}
    if payload.get("recipient_copy") and sha256(content) != payload["heir_delivery"]["pdf_sha256"]:
        raise Conflict("PDF della copia destinatario alterato")


def recipient_id(item):
    copy = (item.payload_json or {}).get("recipient_copy")
    return UUID(copy["subject_id"]) if copy else item.subject_id


def delivery_key(item, original_key):
    return str(item.id) if (item.payload_json or {}).get("recipient_copy") else original_key


def recipient_join(item, subject):
    key = item.payload_json["recipient_copy"]["subject_id"].as_string()
    recipient = func.coalesce(
        func.replace(key, "-", ""), func.replace(cast(item.subject_id, String), "-", "")
    )
    return func.replace(cast(subject.id, String), "-", "") == recipient


def validate_recipient(db, source, value):
    if (source.payload_json or {}).get("recipient_copy"):
        expected = contact_values(db, recipient_id(source)).get(value.channel)
        if not expected or expected.strip().lower() != value.recipient.lower():
            raise Conflict("Usa il recapito del destinatario registrato in Utenze")


def reviewed_attempts(db, item, document, request):
    number = document.document_number
    copy = item.payload_json["recipient_copy"]
    payload = NoticeDocument.original_json["payload"]
    siblings = select(NoticeDocument.id).where(
        NoticeDocument.document_number == number,
        NoticeDocument.source_system == "gaia_batch_item",
        NoticeDocument.reconciled_into_id.is_(None),
        or_(
            NoticeDocument.source_key == copy["source_item_id"],
            payload["recipient_copy"]["source_item_id"].as_string() == copy["source_item_id"],
        ),
    )
    old_attempts = select(NoticeAttempt.id).where(
        NoticeAttempt.document_id.in_(_related_documents(item, siblings)),
        NoticeAttempt.document_id != document.id,
        active_attempt(NoticeAttempt.sent_at.is_not(None)),
    )
    own_postal = select(NoticeAttempt.id).where(
        NoticeAttempt.document_id == document.id,
        mailed_attempt(),
        NoticeAttempt.channel.in_(("raccomandata", "posta")),
        NoticeAttempt.sent_at.is_not(None),
    )
    result = set(db.scalars(old_attempts.union(own_postal)))
    _other_work(db, item, request)
    return result


def _related_documents(item, siblings):
    payload = item.payload_json
    cumulative = payload.get("cumulative_id")
    if not cumulative:
        return siblings
    related = select(NoticeDocument.id).where(
        NoticeDocument.document_number.in_(payload["cumulative_original_numbers"]),
        NoticeDocument.reconciled_into_id.is_(None),
    )
    copies = select(NoticeDocument.id).where(
        NoticeDocument.original_json["payload"]["cumulative_id"].as_string() == cumulative,
    )
    return siblings.union(related, copies)


def _other_work(db, item, request):
    payload = item.payload_json
    if source_poste_pending(db, payload):
        raise Conflict("Attendi la rimozione della bozza originale su Poste")
    name = payload["heir_delivery"]["reference"]
    pending = db.scalar(
        select(PosteDispatchItem.id)
        .where(
            PosteDispatchItem.shipment_name == name,
            PosteDispatchItem.status.not_in(("sent", "cancelled")),
        )
        .limit(1)
    )
    if pending:
        raise Conflict("Prenotazione Poste in corso per questo destinatario")
    reserved = db.scalar(
        select(CommunicationMessage.id)
        .where(
            CommunicationMessage.source_entity_id == item.id,
            CommunicationMessage.active_key.is_not(None),
            CommunicationMessage.id.is_distinct_from(request.message_id),
        )
        .limit(1)
    )
    if reserved:
        raise Conflict("Copia già prenotata o spedita da un canale GAIA")
