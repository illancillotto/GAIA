"""Mail di avviso anomalia chiesta dalla console GATE.

Decisa il 10/12/2026 insieme all'avviso WhatsApp: chi vede la giornata in GATE
(HR, capo operai, responsabile) sceglie WhatsApp, mail o entrambi. GATE mette in
coda ``send_email_anomaly``; il poller veloce la invia con l'SMTP delle notifiche
GAIA (``app.services.email``):
- l'autore deve vedere la giornata in GAIA, come per gli altri comandi GATE;
- una sola mail inviata o da verificare per collaboratore e giornata;
- l'email inserita dalla console va in ``presenze_notice_contacts`` e non
  modifica mai l'email dell'account, usata per inviti e accesso.

Ricevuta e riga ``SENDING`` sono salvate prima dell'invio: se il poller si ferma
durante l'invio la mail non viene ripetuta e l'esito resta da verificare.
"""

from __future__ import annotations

import hashlib
import json
import re
from datetime import UTC, datetime
from typing import Any
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.application_user import ApplicationUser
from app.modules.operazioni.models.gate_mobile_sync_run import GateMobileActionReceipt
from app.modules.presenze.models import PresenzeCollaborator, PresenzeDailyRecord
from app.modules.presenze.services.gate_whatsapp_command import _detail, _failure, _release
from app.modules.presenze.whatsapp_models import PresenzeAnomalyEmail, PresenzeNoticeContact
from app.services.email import send_email

ACTION_TYPE = "send_email_anomaly"
EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$")
UNCERTAIN = "Invio mail interrotto: verificare in GAIA prima di riprovare"


def run_email_command(db: Session, action: dict[str, Any]) -> tuple[str, dict]:
    """Returns the GATE completion: ``ack`` or ``fail`` with its body."""
    action_id = str(action["id"])
    receipt = db.get(GateMobileActionReceipt, action_id)
    if receipt is not None:  # the previous completion did not reach GATE
        if receipt.acknowledgement:
            return "ack", receipt.acknowledgement
        return "fail", _failure("GAIA_EMAIL_OUTCOME_UNCERTAIN", UNCERTAIN, False)
    try:
        row = _prepare(db, action)
    except HTTPException as exc:
        _release(db, action_id)
        code = "GAIA_CONTACT_EMAIL_MISSING" if exc.status_code == 422 else "GAIA_EMAIL_REFUSED"
        return "fail", _failure(code, _detail(exc.detail), False)
    except (ValueError, KeyError, TypeError) as exc:
        _release(db, action_id)
        return "fail", _failure("GAIA_EMAIL_INVALID", str(exc), False)
    digest = hashlib.sha256(
        json.dumps(action.get("payload_json") or {}, sort_keys=True).encode()
    ).hexdigest()
    db.add(GateMobileActionReceipt(action_id=action_id, payload_hash=digest, acknowledgement={}))
    db.commit()
    return _send(db, action_id, row)


def _send(db: Session, action_id: str, row: PresenzeAnomalyEmail) -> tuple[str, dict]:
    try:
        send_email(to_email=row.to_email, subject=row.subject, text_body=row.text_body)
    except HTTPException as exc:  # SMTP disattivato o rifiuto del server: nulla e partito
        row.status, row.error_message = "FAILED", _detail(exc.detail)
        _release_committed(db, action_id)
        return "fail", _failure("GAIA_EMAIL_FAILED", row.error_message, False)
    except OSError as exc:  # connessione caduta: la mail potrebbe essere partita
        row.status, row.error_message = "UNKNOWN", str(exc)
        db.commit()
        return "fail", _failure("GAIA_EMAIL_OUTCOME_UNCERTAIN", UNCERTAIN, False)
    row.status = "SENT"
    ack = {
        "gaia_entity_type": "presenze_anomaly_email",
        "gaia_entity_id": str(row.id),
        "message": "Avviso mail: SENT",
        "details": {"status": "SENT", "record_id": str(row.record_id), "to": _masked(row.to_email)},
    }
    db.get(GateMobileActionReceipt, action_id).acknowledgement = ack
    db.commit()
    return "ack", ack


def _prepare(db: Session, action: dict[str, Any]) -> PresenzeAnomalyEmail:
    from app.services.gate_mobile_sync import _pending_action_record, _pending_action_user

    payload = action.get("payload_json") or {}
    actor = _pending_action_user(db, payload)
    record = _pending_action_record(db, payload, actor)
    reason = str(payload.get("reason") or "").strip()
    if not 5 <= len(reason) <= 1500:
        raise ValueError("Motivo dell'avviso mancante o troppo lungo")
    collaborator = _open_day(db, record)
    to_email = _recipient(db, collaborator, payload.get("email"), actor.id)
    subject = f"Anomalia presenze del {record.work_date:%d/%m/%Y}"
    row = PresenzeAnomalyEmail(
        collaborator_id=collaborator.id,
        work_date=record.work_date,
        record_id=record.id,
        to_email=to_email,
        subject=subject,
        text_body=email_text(collaborator.name, record.work_date, reason),
        status="SENDING",
        requested_by_user_id=actor.id,
        gate_action_id=str(action["id"]),
    )
    db.add(row)
    return row


def _open_day(db: Session, record: PresenzeDailyRecord) -> PresenzeCollaborator:
    collaborator = db.get(PresenzeCollaborator, record.collaborator_id)
    if collaborator is None or not collaborator.is_active:
        raise HTTPException(409, "Collaboratore non attivo")
    today = datetime.now(UTC).astimezone(ZoneInfo("Europe/Rome")).date()
    if record.work_date >= today:
        raise HTTPException(409, "Giornata non ancora chiusa")
    sent = db.scalar(
        select(PresenzeAnomalyEmail.id).where(
            PresenzeAnomalyEmail.collaborator_id == collaborator.id,
            PresenzeAnomalyEmail.work_date == record.work_date,
            PresenzeAnomalyEmail.status.in_(("SENT", "UNKNOWN")),
        )
    )
    if sent is not None:
        raise HTTPException(409, "Giornata gia avvisata via mail o invio da verificare")
    return collaborator


def _recipient(
    db: Session, collaborator: PresenzeCollaborator, entered: object, actor_id: int
) -> str:
    user = db.get(ApplicationUser, collaborator.application_user_id or 0)
    if user is None:
        raise HTTPException(409, "Collaboratore senza utente GAIA: l'email va inserita in GAIA")
    contact = db.get(PresenzeNoticeContact, user.id)
    if entered:
        address = str(entered).strip()
        if not EMAIL.fullmatch(address):
            raise ValueError("Indirizzo email non valido")
        if contact is None:
            contact = PresenzeNoticeContact(application_user_id=user.id, email=address)
            db.add(contact)
        contact.email, contact.updated_by_user_id = address, actor_id
    address = contact.email if contact else user.email
    if not address or not EMAIL.fullmatch(address):
        raise HTTPException(422, "Email del collaboratore mancante o non valida: inseriscila")
    return address


def email_text(name: str, work_date: Any, reason: str) -> str:
    return (
        f"Ciao {name},\n\nper la giornata del {work_date:%d/%m/%Y} risulta questa anomalia:\n"
        f"{reason}\n\n"
        "Accedi a INAZ, apri la giornata indicata e verifica le timbrature e i giustificativi. "
        "Inserisci la richiesta di correzione appropriata in base alle ore effettivamente "
        "lavorate o all'assenza. Se non riesci, contatta il tuo responsabile.\n\n"
        "Messaggio inviato da GAIA, ufficio del personale."
    )


def _release_committed(db: Session, action_id: str) -> None:
    receipt = db.get(GateMobileActionReceipt, action_id)
    db.delete(receipt)
    db.commit()


def _masked(address: str) -> str:
    local, _, domain = address.partition("@")
    return f"{local[:2]}***@{domain}"
