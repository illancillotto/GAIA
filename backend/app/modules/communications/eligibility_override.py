"""Super-admin review of the business blockers on one definitive notice and channel."""

import os
from pathlib import Path

from sqlalchemy import select

from app.core.config import settings
from app.models.application_user import ApplicationUser, ApplicationUserRole

from . import recipient_copies, ruolo_source
from .pdf_access import WORKER_UID, ensure_worker_access
from .policy import Conflict, digest
from .postal_copies import DeliveryRequest


class OverrideForbidden(Conflict):
    """Only an active super administrator can operate this draft."""


def require_override_actor(db, actor_id):
    authorized = select(ApplicationUser.id).where(
        ApplicationUser.id == actor_id,
        ApplicationUser.is_active.is_(True),
        ApplicationUser.role == ApplicationUserRole.SUPER_ADMIN.value,
    )
    if db.scalar(authorized) is None:
        raise OverrideForbidden("Invio in deroga riservato al super admin")


def review_source(db, source_id, channel, message_id=None):
    blocks = {}
    result = ruolo_source.inspect(db, DeliveryRequest(source_id, channel, message_id, blocks))
    fingerprint = digest([result[3], channel, blocks])
    return result, blocks, fingerprint


def preview(db, source_id, channel):
    _, blocks, fingerprint = review_source(db, source_id, channel)
    if not blocks:
        raise Conflict("Avviso già eleggibile sul canale selezionato")
    return {"blockers": sorted(set(blocks.values())), "fingerprint": fingerprint}


def locked_draft_source(db, payload, actor_id):
    recipient_copies.lock_source(db, payload.source_entity_id)
    return draft_source(db, payload, actor_id)


def draft_source(db, payload, actor_id):
    override = payload.eligibility_override
    if override is None:
        return ruolo_source.inspect(
            db, DeliveryRequest(payload.source_entity_id, payload.channel)
        ), None
    require_override_actor(db, actor_id)
    result, blocks, fingerprint = review_source(db, payload.source_entity_id, payload.channel)
    if not blocks or fingerprint != override.fingerprint:
        raise Conflict("Blocchi cambiati: verificare nuovamente la deroga")
    return result, {"reason": override.reason, "blocks": blocks, "fingerprint": fingerprint}


def verify_source(db, value, actor_id):
    if value.eligibility_override is None:
        return ruolo_source.inspect(
            db, DeliveryRequest(value.source_entity_id, value.channel, value.id)
        )
    require_override_actor(db, actor_id)
    result, _, fingerprint = review_source(db, value.source_entity_id, value.channel, value.id)
    if fingerprint != value.eligibility_override["fingerprint"]:
        raise Conflict("Dati o blocchi cambiati: creare una nuova bozza in deroga")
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
