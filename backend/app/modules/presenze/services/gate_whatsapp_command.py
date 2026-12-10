"""WhatsApp anomaly notice requested from the GATE console.

Decided on 10/12/2026. HR, team supervisors and area managers can ask GAIA,
from the GATE anomaly detail, to send the collaborator the manual WhatsApp
notice already available in GAIA. GATE queues ``send_whatsapp_anomaly``; this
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
import uuid
from typing import Any

import httpx
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.modules.operazioni.models.gate_mobile_sync_run import GateMobileActionReceipt
from app.modules.presenze.services.whatsapp_manual_preview import manual_preview
from app.modules.presenze.services.whatsapp_manual_send import (
    ManualSendRequest,
    SendDeferred,
    send_manual,
)

ACTION_TYPE = "send_whatsapp_anomaly"
PATH = "/api/mobile/connector/presenze/pending-actions"
UNCERTAIN = "Invio interrotto: verificare lo storico WhatsApp in GAIA prima di riprovare"


async def process_whatsapp_commands(db: Session, client: httpx.AsyncClient, headers: dict) -> None:
    response = await client.get(PATH, params={"action_type": ACTION_TYPE}, headers=headers)
    if response.status_code == 400:
        return  # GATE without this command yet
    response.raise_for_status()
    for action in response.json()["actions"]:
        if action.get("action_type") != ACTION_TYPE:
            continue
        outcome = run_whatsapp_command(db, action)
        if outcome is not None:
            result = await client.post(
                f"{PATH}/{action['id']}/{outcome[0]}", headers=headers, json=outcome[1]
            )
            result.raise_for_status()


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
        return "fail", _failure(
            "GAIA_WHATSAPP_REFUSED", _detail(exc.detail), exc.status_code >= 500
        )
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
    preview = manual_preview(db, record.id)
    request = ManualSendRequest(fingerprint=preview["fingerprint"], reason=reason)
    return record.id, request, actor.id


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
