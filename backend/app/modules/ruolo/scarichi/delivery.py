"""Delivery of a scarichi notice: PEC and email through communications, Poste bookings.

GAIA prepares drafts only. Verification, PDF reading attestation, approval and
queueing stay with the existing /communications commands. The recipient copies of a
final notice are sent instead of their original, without additional PECs.
"""

from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.communications import modes, outbox, registry, scarichi_source, store
from app.modules.communications.models import (
    CommunicationAccount,
    CommunicationAttempt,
    CommunicationEvent,
    CommunicationMessage,
    CommunicationReceipt,
    CommunicationTemplate,
)
from app.modules.communications.policy import Conflict as MessageConflict
from app.modules.communications.schemas import MessageCreate
from app.modules.ruolo.notice_register_models import NoticeNotification
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem
from app.modules.ruolo.scarichi import extra_pecs, pec_message, schemas, undelivered
from app.modules.ruolo.scarichi.common import Conflict, plain
from app.modules.ruolo.scarichi.models import ScarichiNotice

MODULE = scarichi_source.MODULE
ADDITIONAL = scarichi_source.ADDITIONAL
CLOSED = ("cancelled", "failed")
ACCOUNT_FIELDS = ("id", "name", "channel", "provider", "sender", "display_name", "paused", "max_bytes")


def _messages(db: Session, notice_id: UUID) -> list[CommunicationMessage]:
    query = select(CommunicationMessage).where(*modes.official_of(MODULE, notice_id))
    return list(db.scalars(query.order_by(CommunicationMessage.created_at)))


def _latest(db: Session, model, *conditions):
    query = select(model).where(*conditions).order_by(model.created_at.desc(), model.id.desc())
    return db.scalar(query.limit(1))


def _receipt(value: CommunicationReceipt | None) -> dict | None:
    if value is None:
        return None
    return {"kind": value.kind, "at": plain(value.occurred_at or value.created_at)}


def _message(db: Session, value: CommunicationMessage) -> dict:
    event = _latest(db, CommunicationEvent, CommunicationEvent.aggregate_id == value.id)
    receipt = _latest(db, CommunicationReceipt, CommunicationReceipt.message_id == value.id)
    return {
        "id": str(value.id),
        "channel": value.channel,
        "state": value.state,
        "outcome": undelivered.outcome(db, value),
        "recipient": value.recipient,
        "version": value.version,
        "created_at": plain(value.created_at),
        "last_event": {"kind": event.kind, "at": plain(event.created_at)} if event else None,
        "last_receipt": _receipt(receipt),
    }


def _poste(db: Session, notice_id: UUID) -> list[dict]:
    query = select(PosteDispatchItem).where(PosteDispatchItem.scarichi_notice_id == notice_id)
    return [
        {
            "id": str(item.id),
            "lot_id": str(item.lot_id),
            "status": item.status,
            "tracking_number": item.tracking_number,
            "sent_at": plain(item.sent_at),
        }
        for item in db.scalars(query.order_by(PosteDispatchItem.created_at))
    ]


def _pec_recipient(notice, found: dict) -> str:
    """The main PEC of a notice in force: an original replaced by its copies has none."""
    if notice.replaced_at is not None:
        raise MessageConflict("Sostituito dalle copie per destinatario")
    return scarichi_source.recipient_pec(found)


def _pec_state(db: Session, notice) -> dict:
    found = scarichi_source.contacts(db, notice)
    try:
        return {**found, "recipient": _pec_recipient(notice, found), "blocker": None}
    except MessageConflict as exc:
        return {**found, "recipient": None, "blocker": str(exc)}


def _sending(db: Session, value: CommunicationMessage) -> dict:
    """A PEC as the list of the notices shows it; «unverified»: told by an unsigned receipt."""
    attempt = CommunicationAttempt
    state = undelivered.outcome(db, value)
    sent_at = db.scalar(select(func.max(attempt.created_at)).where(attempt.message_id == value.id))
    return {
        "id": str(value.id),
        "state": state,
        "unverified": state != value.state,
        "recipient": value.recipient,
        "sent_at": plain(sent_at),
    }


def _extras(db: Session, notice, messages) -> list[dict]:
    """Each active additional PEC with its latest message: evidence beside the notice PEC.

    The additional PECs stay with the original: a recipient copy shows none.
    """
    if notice.copy_of_id is not None:
        return []
    sent = [row for row in messages if row.purpose == ADDITIONAL and row.state != "cancelled"]
    items = []
    for extra in extra_pecs.active(db, notice.tax_code):
        own = [row for row in sent if row.recipient.strip().lower() == extra.address]
        last = _sending(db, own[-1]) if own else None
        items.append(
            {"id": str(extra.id), "address": extra.address, "label": extra.label, "message": last}
        )
    return items


def _extra_state(db: Session, notice, messages) -> dict:
    """The additional PECs, and how many are still to write: none yet, or the last one failed."""
    extras = _extras(db, notice, messages)
    missing = [row for row in extras if row["message"] is None or row["message"]["state"] == "failed"]
    return {"extras": extras, "extras_missing": len(missing)}


def _notification(db: Session, notice) -> str | None:
    if notice.register_document_id is None:
        return None
    return db.scalar(
        select(NoticeNotification.state).where(
            NoticeNotification.document_id == notice.register_document_id
        )
    )


def status(db: Session, notice_id: UUID) -> dict:
    notice = scarichi_source.notice(db, notice_id)
    rows = _messages(db, notice.id)
    messages = [_message(db, value) for value in rows]
    return {
        "notice_id": str(notice.id),
        "notice_number": notice.notice_number,
        "status": notice.status,
        "protocol_reference": notice.protocol_reference,
        "register_document_id": plain(notice.register_document_id),
        "notification_state": _notification(db, notice),
        "pec": _pec_state(db, notice),
        **_extra_state(db, notice, rows),
        "channels": {
            "pec": [row for row in messages if row["channel"] == "pec"],
            "email": [row for row in messages if row["channel"] == "email"],
            "poste": _poste(db, notice.id),
        },
    }


def _main(db: Session, notice, messages) -> dict:
    """The last main PEC; one that came back may be written again to a corrected address."""
    if not messages:
        return {"message": None, "rewritable": False}
    last = messages[-1]
    return {
        "message": _sending(db, last),
        "rewritable": undelivered.rewritable(db, notice, last),
    }


def _outcome(db: Session, notice: ScarichiNotice) -> dict:
    """The state of the notice follows its main PEC only; additional PECs travel apart."""
    rows = _messages(db, notice.id)
    messages = [
        row
        for row in rows
        if row.channel == "pec" and row.purpose != ADDITIONAL and row.state != "cancelled"
    ]
    poste = [row for row in _poste(db, notice.id) if row["status"] != "cancelled"]
    last = poste[-1] if poste else {}
    return {
        "notice_id": str(notice.id),
        **_main(db, notice, messages),
        "poste": last.get("status"),
        "poste_sent_at": last.get("sent_at"),
        "poste_tracking": last.get("tracking_number"),
        "blocker": _pec_state(db, notice)["blocker"],
        "extras": _extras(db, notice, rows),
    }


def overview(db: Session) -> dict:
    """Where the sending of every final notice stands, for the last step of the procedure.

    An original replaced by its recipient copies is left out: its copies are listed.
    """
    query = select(ScarichiNotice).where(
        ScarichiNotice.status == "final", ScarichiNotice.replaced_at.is_(None)
    )
    return {
        "message_saved": pec_message.describe(db)["saved"],
        "items": [_outcome(db, notice) for notice in db.scalars(query.order_by(ScarichiNotice.id))],
    }


def _slot(channel: str, purpose: str, recipient: str) -> tuple:
    """What an open message holds: its channel, and the address of an additional PEC."""
    return channel, recipient.strip().lower() if purpose == ADDITIONAL else None


def _purpose(body: schemas.PecInput) -> str:
    if body.additional:
        if body.channel != "pec" or not body.recipient:
            raise Conflict("Per una PEC aggiuntiva indicare l'indirizzo PEC registrato")
        return ADDITIONAL
    return "pec_notice" if body.channel == "pec" else "courtesy"


def _open_slot(db: Session, notice, body: schemas.PecInput, purpose: str) -> list:
    """Refuses a second open message; returns the PECs that came back, to be replaced."""
    slot = _slot(body.channel, purpose, body.recipient or "")
    rows = [r for r in _messages(db, notice.id) if r.state not in CLOSED]
    held = [r for r in rows if _slot(r.channel, r.purpose, r.recipient) == slot]
    refused = [r for r in held if undelivered.rewritable(db, notice, r)]
    if len(refused) < len(held):
        raise Conflict("Esiste già una comunicazione aperta per questo avviso e destinatario")
    return refused


def _recipient(db: Session, notice, body: schemas.PecInput, purpose: str) -> str:
    if purpose != ADDITIONAL:
        return body.recipient or scarichi_source.default_recipient(db, notice, body.channel)
    try:
        scarichi_source.check_additional(db, notice, body.recipient)
    except MessageConflict as exc:
        raise Conflict(str(exc)) from exc
    return body.recipient


def create_draft(db: Session, notice_id: UUID, body: schemas.PecInput, actor_id: int):
    """One open message per notice and channel, or per additional PEC; closed or refused: redone."""
    notice = scarichi_source.notice(db, notice_id)
    purpose = _purpose(body)
    refused = _open_slot(db, notice, body, purpose)
    payload = MessageCreate(
        source_module=MODULE,
        source_entity_id=notice.id,
        channel=body.channel,
        account_id=body.account_id,
        recipient=_recipient(db, notice, body, purpose),
        subject=body.subject,
        body=body.body,
        template_id=pec_message.template_id(db, body),
        purpose=purpose,
    )
    value = outbox.create(db, payload, actor_id)
    undelivered.release(db, refused, value.id, actor_id)
    return store.detail(db, value)


def options(db: Session, actor_id: int) -> dict:
    """Accounts and approved templates the actor may use for scarichi messages."""
    accounts = db.scalars(select(CommunicationAccount).order_by(CommunicationAccount.priority))
    templates = select(CommunicationTemplate).where(
        CommunicationTemplate.status == "approved", CommunicationTemplate.module == MODULE
    )
    return {
        "accounts": [
            {name: plain(getattr(account, name)) for name in ACCOUNT_FIELDS}
            for account in accounts
            if registry.module_allowed(account, account.channel, actor_id, MODULE)
        ],
        "templates": [
            {name: plain(value) for name, value in store.public_model(template).items()}
            for template in db.scalars(templates.order_by(CommunicationTemplate.code))
        ],
    }
