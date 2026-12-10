"""Invio di prova degli avvisi chiesto da HR dalla console GATE.

Deciso il 10/12/2026. HR e super admin GATE scrivono un numero o una mail e GAIA
manda un messaggio di prova, per verificare WhatsApp e mail prima di avvisare i
collaboratori. GATE mette in coda ``send_notice_test``; il poller degli avvisi lo
esegue:
- WhatsApp parte sempre via WAHA, anche con il provider in ``dry_run``: e l'unico
  modo di provare il canale prima di accenderlo per tutti;
- numero e mail non vengono salvati su nessun collaboratore;
- con un invio WhatsApp gia in corso (promemoria) il comando resta in coda.

La ricevuta e salvata prima dell'invio: se il poller si ferma durante l'invio la
prova non viene ripetuta e l'esito resta da verificare.
"""

from __future__ import annotations

import hashlib
import json
import re
from dataclasses import replace
from typing import Any

from fastapi import HTTPException

from app.modules.operazioni.models.gate_mobile_sync_run import GateMobileActionReceipt
from app.modules.presenze.services.gate_email_command import EMAIL, _masked
from app.modules.presenze.services.gate_whatsapp_command import PHONE, _failure, _release
from app.modules.presenze.services.punch_reminder_job import _advisory_lock
from app.modules.presenze.services.whatsapp_config import load_whatsapp_config
from app.modules.presenze.services.whatsapp_waha import (
    PROVIDER_WAHA,
    WhatsAppSendError,
    build_whatsapp_sender,
)
from app.services.email import send_email

ACTION_TYPE = "send_notice_test"
SUBJECT = "Prova avvisi presenze GAIA"
UNCERTAIN = "Prova interrotta: verificare sul telefono o nella casella prima di riprovare"


def run_test_command(db, action: dict[str, Any]) -> tuple[str, dict] | None:
    """Returns the GATE completion (``ack``/``fail``, body), or None to keep it queued."""
    action_id = str(action["id"])
    receipt = db.get(GateMobileActionReceipt, action_id)
    if receipt is not None:  # the previous completion did not reach GATE
        if receipt.acknowledgement:
            return "ack", receipt.acknowledgement
        return "fail", _failure(_uncertain_code(action), UNCERTAIN, False)
    try:
        channel, address, actor = _request(db, action.get("payload_json") or {})
    except ValueError as exc:
        return "fail", _failure("GAIA_TEST_INVALID", str(exc), False)
    if channel == "email":
        return _complete(db, action, address, _send_email, actor)
    with _advisory_lock(db) as acquired:
        return _complete(db, action, address, _send_whatsapp, actor) if acquired else None


def _request(db, payload: dict[str, Any]) -> tuple[str, str, Any]:
    from app.services.gate_mobile_sync import _pending_action_user

    actor = _pending_action_user(db, payload)
    if not actor.module_presenze and not actor.is_super_admin:
        raise ValueError("Utente non abilitato al modulo Presenze")
    if payload.get("channel") == "email":
        address = str(payload.get("email") or "").strip()
        if not EMAIL.fullmatch(address):
            raise ValueError("Indirizzo email non valido")
        return "email", address, actor
    if payload.get("channel") != "whatsapp":
        raise ValueError("Canale della prova non previsto")
    phone = re.sub(r"[\s().-]", "", str(payload.get("phone") or ""))
    phone = "+" + phone[2:] if phone.startswith("00") else phone
    if not PHONE.fullmatch(phone):
        raise ValueError("Numero di telefono non valido: usa il prefisso internazionale (es. +39)")
    return "whatsapp", "+" + phone.lstrip("+"), actor


def _complete(db, action: dict[str, Any], address: str, send, actor) -> tuple[str, dict]:
    action_id = str(action["id"])
    digest = hashlib.sha256(
        json.dumps(action.get("payload_json") or {}, sort_keys=True).encode()
    ).hexdigest()
    db.add(GateMobileActionReceipt(action_id=action_id, payload_hash=digest, acknowledgement={}))
    db.commit()
    text = (
        f"Messaggio di prova degli avvisi presenze, chiesto da {actor.full_name or actor.username}.\n"
        "Se lo leggi, il canale funziona. Non serve rispondere."
    )
    outcome = send(db, address, text)
    if outcome[0] == "fail":
        if not outcome[1]["error_code"].endswith("_OUTCOME_UNCERTAIN"):
            _release(db, action_id)
        return outcome
    ack = {
        "gaia_entity_type": "presenze_notice_test",
        "gaia_entity_id": action_id,
        "message": f"Prova: {outcome[1]}",
        "details": {"status": outcome[1], "to": _shown(address)},
    }
    db.get(GateMobileActionReceipt, action_id).acknowledgement = ack
    db.commit()
    return "ack", ack


def _send_email(db, address: str, text: str) -> tuple[str, Any]:
    try:
        send_email(to_email=address, subject=SUBJECT, text_body=text)
    except HTTPException as exc:  # SMTP disattivato o rifiuto del server: nulla e partito
        return "fail", _failure("GAIA_EMAIL_FAILED", str(exc.detail), False)
    except OSError:  # connessione caduta: la mail potrebbe essere partita
        return "fail", _failure("GAIA_EMAIL_OUTCOME_UNCERTAIN", UNCERTAIN, False)
    return "ack", "SENT"


def _send_whatsapp(db, phone: str, text: str) -> tuple[str, Any]:
    try:
        sender = build_whatsapp_sender(replace(load_whatsapp_config(db), provider=PROVIDER_WAHA))
        if not sender.check_number(phone):
            return "fail", _failure("GAIA_WHATSAPP_REFUSED", "Numero senza WhatsApp", False)
        result = sender.send_text(phone, text)
    except ValueError:
        return "fail", _failure("GAIA_WHATSAPP_REFUSED", "WAHA non configurato in GAIA", False)
    except WhatsAppSendError as exc:
        if exc.uncertain:
            return "fail", _failure("GAIA_WHATSAPP_OUTCOME_UNCERTAIN", UNCERTAIN, False)
        return "fail", _failure("GAIA_WHATSAPP_REFUSED", str(exc), exc.retryable)
    return "ack", result.status


def _uncertain_code(action: dict[str, Any]) -> str:
    email = (action.get("payload_json") or {}).get("channel") == "email"
    return "GAIA_EMAIL_OUTCOME_UNCERTAIN" if email else "GAIA_WHATSAPP_OUTCOME_UNCERTAIN"


def _shown(address: str) -> str:
    return _masked(address) if "@" in address else address[:4] + "***" + address[-3:]
