"""Archive a never-sent GAIA notice that only repeats the positions of the notice kept.

The duplicate is never deleted: the item becomes ``archived`` and its Registro document
is reconciled into the kept one, with an audit entry on both documents.
"""

from datetime import UTC, datetime

from sqlalchemy import select

from app.modules.communications.models import CommunicationMessage
from app.modules.ruolo.models import RuoloTributiReminderBatch as Batch
from app.modules.ruolo.models import RuoloTributiReminderBatchItem as Item
from app.modules.ruolo.notice_register_models import (
    NoticeAttempt,
    NoticeDocument,
    NoticeEvidence,
    NoticeNotification,
    NoticePosition,
    active_attempt,
)
from app.modules.ruolo.notice_register_schemas import OperatorChange
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem
from app.modules.ruolo.services import notice_cumulative_ruolo_sources as ruolo
from app.modules.ruolo.services.notice_register import _audit
from app.modules.ruolo.services.poste_dispatch_state import DispatchConflict, DispatchNotFound

ACTION = "cancel_unsent_duplicate"
# Written by every generation: it proves the PDF exists, not that it was delivered.
GENERATED_EVIDENCE = "documento_generato"


def duplicates(db, kept_id):
    kept = _active_document(db, _active_item(db, kept_id))
    covered = _positions(db, kept.id)
    rows = db.execute(
        select(Item, NoticeDocument, Batch.title)
        .join(NoticeDocument, ruolo.registered_batch_item())
        .join(Batch, Batch.id == Item.batch_id)
        .where(
            Item.status == "generated",
            Item.id != kept_id,
            NoticeDocument.reconciled_into_id.is_(None),
            select(NoticePosition.id)
            .where(
                NoticePosition.document_id == NoticeDocument.id,
                NoticePosition.avviso_id.in_(covered),
            )
            .exists(),
        )
        .order_by(Item.created_at, Item.id)
    ).all()
    return [_view(db, item, document, title, covered) for item, document, title in rows]


def cancel(db, kept_id, duplicate_id, *, reason, actor_id):
    reason = (reason or "").strip()
    if not reason:
        raise ValueError("Indica il motivo dell'annullamento")
    if kept_id == duplicate_id:
        raise ValueError("Scegli un doppione diverso dall'avviso tenuto")
    _lock_items(db, kept_id, duplicate_id)
    kept = _active_document(db, _active_item(db, kept_id), lock=True)
    item = _active_item(db, duplicate_id)
    document = _active_document(db, item, lock=True)
    blocker = _blocker(db, item, document, _positions(db, kept.id))
    if blocker:
        raise DispatchConflict(blocker)
    marker = {
        "kept_item_id": str(kept_id),
        "actor_id": actor_id,
        "at": datetime.now(UTC).isoformat(),
        "reason": reason,
    }
    item.status = "archived"
    item.payload_json = {**item.payload_json, "duplicate_cancelled": marker}
    document.reconciled_into_id = kept.id
    event = {
        "action": ACTION,
        "before_json": {"item_id": str(item.id), "status": "generated", "reconciled_into_id": None},
        "after_json": {
            "item_id": str(item.id),
            "status": "archived",
            "reconciled_into_id": str(kept.id),
        },
    }
    for target in (document, kept):
        change = OperatorChange(actor_id=actor_id, reason=reason, expected_version=target.version)
        _audit(db, target, change, event)
    return {"id": str(item.id), "kept_item_id": str(kept_id)}


def _lock_items(db, *ids):
    found = db.scalars(
        select(Item.id).where(Item.id.in_(ids)).order_by(Item.id).with_for_update()
    ).all()
    if len(found) != len(set(ids)):
        raise DispatchNotFound("Avviso non trovato")


def _active_item(db, identity):
    item = db.get(Item, identity)
    if item is None:
        raise DispatchNotFound("Avviso non trovato")
    if item.status != "generated":
        raise DispatchConflict("L'avviso non è più attivo")
    return item


def _active_document(db, item, *, lock=False):
    query = select(NoticeDocument).where(
        ruolo.registered_batch_item(),
        Item.id == item.id,
        NoticeDocument.reconciled_into_id.is_(None),
    )
    document = db.scalar(query.with_for_update(of=NoticeDocument) if lock else query)
    if document is None:
        raise DispatchConflict("L'avviso non è registrato in Notifiche e recupero (STEP)")
    return document


def _positions(db, document_id):
    return set(
        db.scalars(
            select(NoticePosition.avviso_id).where(
                NoticePosition.document_id == document_id, NoticePosition.avviso_id.is_not(None)
            )
        )
    )


def _view(db, item, document, title, covered):
    payload = item.payload_json or {}
    blocker = _blocker(db, item, document, covered)
    return {
        "id": str(item.id),
        "number": payload.get("notice_number"),
        "name": item.display_name,
        "years": item.years_json,
        "created_at": item.created_at,
        "batch_title": title,
        "recipient_copy": "heir_delivery" in payload,
        "cancellable": blocker is None,
        "blocker": blocker,
    }


def _blocker(db, item, document, covered):
    if not _positions(db, document.id) <= covered:
        return "Contiene posizioni che l'avviso tenuto non riporta"
    if _exists(
        db,
        PosteDispatchItem,
        PosteDispatchItem.batch_item_id == item.id,
        PosteDispatchItem.status != "cancelled",
    ):
        return "È già in una spedizione Poste: annulla prima la pratica"
    if _exists(
        db,
        CommunicationMessage,
        CommunicationMessage.source_entity_id == item.id,
        CommunicationMessage.state != "cancelled",
    ):
        return "È già in un invio PEC o email"
    if _has_register_events(db, document.id):
        return "Ha tentativi o prove di notifica nel Registro"
    return None


def _has_register_events(db, document_id):
    notification = db.get(NoticeNotification, document_id)
    return (
        _exists(db, NoticeAttempt, NoticeAttempt.document_id == document_id, active_attempt())
        or _exists(
            db,
            NoticeEvidence,
            NoticeEvidence.document_id == document_id,
            NoticeEvidence.kind != GENERATED_EVIDENCE,
        )
        or (notification is not None and notification.state != "nessuna_evidenza")
    )


def _exists(db, model, *conditions):
    return db.scalar(select(model.id).where(*conditions).limit(1)) is not None
