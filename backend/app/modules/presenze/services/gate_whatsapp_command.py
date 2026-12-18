"""WhatsApp anomaly notice requested from the GATE console.

Decided on 10/12/2026, restricted on 18/12/2026: only HR (role
``hr_manager``) can ask GAIA, from the GATE anomaly detail, to send the
collaborator the manual WhatsApp notice; requests from team supervisors, area
managers and administrators fail with ``GAIA_WHATSAPP_HR_ONLY``. GATE queues ``send_whatsapp_anomaly``; this
poller sends it through ``send_manual`` with the same checks as the GAIA UI:
- the author must see the day in GAIA, as for the other GATE commands;
- busy lock, pause between messages and time window keep the command queued;
- every other refusal fails the command with the reason shown in GATE.

The receipt is committed before the send. A receipt without acknowledgement
means the poller stopped during a send: the command fails instead of sending
again, and the outcome is checked in the GAIA WhatsApp history.
"""

from __future__ import annotations

import hashlib
import json
import re
import uuid
from typing import Any

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.modules.operazioni.models.gate_mobile_sync_run import GateMobileActionReceipt
from app.modules.presenze.models import PresenzeCollaborator
from app.modules.presenze.services.whatsapp_admin import update_phone
from app.modules.presenze.services.whatsapp_manual_preview import manual_preview
from app.modules.presenze.services.whatsapp_manual_send import (
    ManualSendRequest,
    SendDeferred,
    send_manual,
)

ACTION_TYPE = "send_whatsapp_anomaly"
CONTACT_CODES = {"operator_profile_missing", "phone_missing", "phone_invalid"}
PHONE = re.compile(r"^\+?[1-9]\d{7,14}$")
HR_ONLY = "Gli avvisi WhatsApp li invia solo HR: chiedi all'ufficio personale"
UNCERTAIN = "Invio interrotto: verificare lo storico WhatsApp in GAIA prima di riprovare"


def run_whatsapp_command(db: Session, action: dict[str, Any]) -> tuple[str, dict] | None:
    """Returns the GATE completion (``ack``/``fail``, body), or None to keep it queued."""
    action_id = str(action["id"])
    digest = hashlib.sha256(
        json.dumps(action.get("payload_json") or {}, sort_keys=True).encode()
    ).hexdigest()
    receipt = db.get(GateMobileActionReceipt, action_id)
    if receipt is not None:  # the previous completion did not reach GATE
        if receipt.acknowledgement:
            return "ack", receipt.acknowledgement
        return "fail", _failure("GAIA_WHATSAPP_OUTCOME_UNCERTAIN", UNCERTAIN, False)
    if not _requested_by_hr(db, action):
        return "fail", _failure("GAIA_WHATSAPP_HR_ONLY", HR_ONLY, False)
    try:
        record_id, request, actor_id = _send_request(db, action)
        receipt = GateMobileActionReceipt(
            action_id=action_id, payload_hash=digest, acknowledgement={}
        )
        db.add(receipt)
        db.commit()
        result = send_manual(db, record_id, request, actor_id)
    except SendDeferred:
        _release(db, action_id)
        return None
    except HTTPException as exc:
        _release(db, action_id)
        return "fail", _failure(_refusal_code(exc), _detail(exc.detail), exc.status_code >= 500)
    except (ValueError, KeyError, TypeError) as exc:
        _release(db, action_id)
        return "fail", _failure("GAIA_WHATSAPP_INVALID", str(exc), False)
    ack = {
        "gaia_entity_type": "presenze_whatsapp_message",
        "gaia_entity_id": result["message_id"],
        "message": f"Avviso WhatsApp: {result['status']}",
        "details": {"status": result["status"], "record_id": str(record_id)},
    }
    receipt = db.get(GateMobileActionReceipt, action_id)
    receipt.acknowledgement = ack
    db.commit()
    return "ack", ack


def _send_request(db: Session, action: dict[str, Any]) -> tuple[uuid.UUID, ManualSendRequest, int]:
    from app.services.gate_mobile_sync import _pending_action_record, _pending_action_user

    payload = action.get("payload_json") or {}
    actor = _pending_action_user(db, payload)
    record = _pending_action_record(db, payload, actor)
    reason = str(payload.get("reason") or "").strip()
    if payload.get("phone"):
        _save_phone(db, record.collaborator_id, str(payload["phone"]))
    preview = manual_preview(db, record.id)
    request = ManualSendRequest(fingerprint=preview["fingerprint"], reason=reason)
    return record.id, request, actor.id


def _requested_by_hr(db: Session, action: dict[str, Any]) -> bool:
    from app.services.gate_mobile_sync import _pending_action_user

    try:
        actor = _pending_action_user(db, action.get("payload_json") or {})
    except (ValueError, KeyError, TypeError):
        return False
    return actor.role == "hr_manager"


def _save_phone(db: Session, collaborator_id: uuid.UUID, phone: str) -> None:
    """Numero inserito dalla console GATE da chi vede la giornata (HR o capo squadra)."""
    normalized = re.sub(r"[\s().-]", "", phone)
    normalized = "+" + normalized[2:] if normalized.startswith("00") else normalized
    if not PHONE.fullmatch(normalized):
        raise ValueError("Numero di telefono non valido: usa il prefisso internazionale (es. +39)")
    collaborator = db.get(PresenzeCollaborator, collaborator_id)
    if collaborator is None or collaborator.application_user_id is None:
        raise HTTPException(409, "Collaboratore senza utente GAIA: il numero va inserito in GAIA")
    update_phone(db, collaborator.application_user_id, normalized)


def _refusal_code(exc: HTTPException) -> str:
    detail = exc.detail if isinstance(exc.detail, dict) else {}
    return (
        "GAIA_CONTACT_PHONE_MISSING"
        if detail.get("code") in CONTACT_CODES
        else "GAIA_WHATSAPP_REFUSED"
    )


def _release(db: Session, action_id: str) -> None:
    db.rollback()
    receipt = db.get(GateMobileActionReceipt, action_id)
    if receipt is not None and not receipt.acknowledgement:
        db.delete(receipt)
        db.commit()


def _detail(detail: Any) -> str:
    return str(detail.get("message") or detail) if isinstance(detail, dict) else str(detail)


def _failure(code: str, message: str, retryable: bool) -> dict[str, Any]:
    return {"error_code": code, "message": message[:2000], "retryable": retryable, "details": {}}
