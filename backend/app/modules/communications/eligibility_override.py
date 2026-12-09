"""Operator confirmation of the warnings on one definitive notice and channel.

Warnings never stop an electronic copy: the operator who manages the notices
reviews them and confirms. Identity and document mismatches stay blocking.
"""

import os
from pathlib import Path

from app.core.config import settings

from . import recipient_copies, ruolo_source
from .pdf_access import WORKER_UID, ensure_worker_access
from .policy import Conflict, digest
from .postal_copies import DeliveryRequest


def review_source(db, source_id, channel, message_id=None):
    blocks = {}
    result = ruolo_source.inspect(db, DeliveryRequest(source_id, channel, message_id, blocks))
    fingerprint = digest([result[3], channel, blocks])
    return result, blocks, fingerprint


def preview(db, source_id, channel):
    _, blocks, fingerprint = review_source(db, source_id, channel)
    warnings = sorted(set(blocks.values()))
    return {"warnings": warnings, "fingerprint": fingerprint if blocks else None}


def locked_draft_source(db, payload, actor_id):
    recipient_copies.lock_source(db, payload.source_entity_id)
    return draft_source(db, payload, actor_id)


def draft_source(db, payload, actor_id):
    override = payload.eligibility_override
    if override is None:
        return ruolo_source.inspect(
            db, DeliveryRequest(payload.source_entity_id, payload.channel)
        ), None
    result, blocks, fingerprint = review_source(db, payload.source_entity_id, payload.channel)
    if not blocks or fingerprint != override.fingerprint:
        raise Conflict("Avvisi cambiati: rileggerli e confermare di nuovo")
    return result, {"reason": override.reason, "blocks": blocks, "fingerprint": fingerprint}


def verify_source(db, value, actor_id):
    if value.eligibility_override is None:
        return ruolo_source.inspect(
            db, DeliveryRequest(value.source_entity_id, value.channel, value.id)
        )
    result, _, fingerprint = review_source(db, value.source_entity_id, value.channel, value.id)
    if fingerprint != value.eligibility_override["fingerprint"]:
        raise Conflict("Dati o avvisi cambiati: creare una nuova bozza e confermare di nuovo")
    return result


def verify_delivery_source(db, value, actor_id):
    result = verify_source(db, value, actor_id)
    item, _, _, _ = result
    recipient_copies.validate_recipient(db, item, value)
    _allow_worker_read(item)
    return result


def _allow_worker_read(item):
    if settings.app_env == "production" and os.geteuid() != WORKER_UID:
        path = Path(item.generated_document_path)
        if not ruolo_source.repo.is_remote_reminder_document_path(path):
            ensure_worker_access(path, Path(settings.ruolo_reminder_storage_path))
