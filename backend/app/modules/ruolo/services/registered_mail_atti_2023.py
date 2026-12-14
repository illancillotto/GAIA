"""Read-only view of the registered letters sent with the 2023 acts.

The letters come from the paper distinte imported in the notice register: each one
is a register attempt with its distinta evidence, the scanned act and the return
postcard. Nothing here links, matches or changes register data.
"""

import uuid
from collections import defaultdict
from dataclasses import dataclass

from sqlalchemy import Select, and_, func, or_, select
from sqlalchemy.orm import Session, aliased

from app.modules.ruolo.notice_register_models import (
    NoticeAttempt,
    NoticeDocument,
    NoticeEvidence,
    NoticeNotification,
)
from app.modules.ruolo.services.notice_import_events import (
    ACT_FILE,
    CARD_FILE,
    FILES_SOURCE,
    SHIPMENTS_SOURCE,
)

ORIGIN = "atti_2023"
DEFAULT_STATE = "da_verificare"
NOTIFIED = "perfezionata"


@dataclass(frozen=True)
class AttiMailFilters:
    q: str | None = None
    page: int = 1
    page_size: int = 25


def _shipment_evidence():
    return aliased(NoticeEvidence, name="shipment_evidence")


def _base_query(shipment) -> Select:
    state = func.coalesce(NoticeNotification.state, DEFAULT_STATE)
    return (
        select(
            NoticeAttempt,
            NoticeDocument.document_number,
            NoticeDocument.tax_code,
            NoticeDocument.original_json,
            shipment.original_json.label("shipment_json"),
            state.label("notification_state"),
            NoticeNotification.notified_on,
        )
        .join(NoticeDocument, NoticeDocument.id == NoticeAttempt.document_id)
        .outerjoin(
            shipment,
            and_(
                shipment.source_system == NoticeAttempt.source_system,
                shipment.source_key == NoticeAttempt.source_key,
            ),
        )
        .outerjoin(NoticeNotification, NoticeNotification.document_id == NoticeAttempt.document_id)
        .where(NoticeAttempt.source_system == SHIPMENTS_SOURCE)
    )


def _search(query: Select, shipment, text: str | None) -> Select:
    if not text:
        return query
    pattern = f"%{text.strip().lower()}%"
    columns = (
        NoticeAttempt.tracking_code,
        NoticeDocument.document_number,
        NoticeDocument.tax_code,
        shipment.original_json["name"].as_string(),
    )
    return query.where(or_(*(func.lower(column).like(pattern) for column in columns)))


def _files(db: Session, document_ids: set, attempt_ids: set) -> tuple[dict, dict]:
    """Scanned PDFs by act and postcards by letter, read from the register evidence."""
    acts: dict[uuid.UUID, list[dict]] = defaultdict(list)
    cards: dict[uuid.UUID, list[dict]] = defaultdict(list)
    if not document_ids:
        return acts, cards
    query = (
        select(NoticeEvidence)
        .where(
            NoticeEvidence.source_system == FILES_SOURCE,
            or_(
                and_(
                    NoticeEvidence.kind == ACT_FILE,
                    NoticeEvidence.document_id.in_(document_ids),
                ),
                and_(
                    NoticeEvidence.kind == CARD_FILE,
                    NoticeEvidence.attempt_id.in_(attempt_ids),
                ),
            ),
        )
        .order_by(NoticeEvidence.reference, NoticeEvidence.id)
    )
    for evidence in db.scalars(query):
        name = (evidence.original_json.get("file") or {}).get("name") or evidence.reference
        item = {"evidence_id": evidence.id, "document_id": evidence.document_id, "name": name}
        if evidence.kind == ACT_FILE:
            acts[evidence.document_id].append(item)
        else:
            cards[evidence.attempt_id].append(item)
    return acts, cards


def _recipient(shipment_json: dict | None, document_json: dict | None) -> str | None:
    name = (shipment_json or {}).get("name")
    if name:
        return name
    recipients = (document_json or {}).get("recipients") or []
    return next((item.get("name") for item in recipients if item.get("name")), None)


def _item(row, acts: dict, cards: dict) -> dict:
    attempt = row.NoticeAttempt
    shipment = row.shipment_json or {}
    return {
        "origin": ORIGIN,
        "attempt_id": attempt.id,
        "document_id": attempt.document_id,
        "act_number": row.document_number,
        "tax_code": row.tax_code,
        "recipient_name": _recipient(shipment, row.original_json),
        "channel": attempt.channel,
        "tracking_code": attempt.tracking_code,
        "sent_at": attempt.sent_at,
        "distinta": shipment.get("sheet"),
        "registered_mail_id": attempt.registered_mail_id,
        "notification_state": row.notification_state,
        "notified_on": row.notified_on,
        "act_files": acts.get(attempt.document_id, []),
        "card_files": cards.get(attempt.id, []),
    }


def list_atti_mails(db: Session, filters: AttiMailFilters) -> tuple[list[dict], int]:
    shipment = _shipment_evidence()
    query = _search(_base_query(shipment), shipment, filters.q)
    total = db.scalar(select(func.count()).select_from(query.order_by(None).subquery()))
    rows = db.execute(
        query.order_by(
            NoticeAttempt.sent_at.desc().nulls_last(),
            NoticeDocument.document_number,
            NoticeAttempt.id,
        )
        .offset((filters.page - 1) * filters.page_size)
        .limit(filters.page_size)
    ).all()
    acts, cards = _files(
        db,
        {row.NoticeAttempt.document_id for row in rows},
        {row.NoticeAttempt.id for row in rows},
    )
    return [_item(row, acts, cards) for row in rows], total


def atti_summary(db: Session) -> dict[str, int]:
    """Counted apart from the Posta Online archive: no anomaly queue here."""
    card = (
        select(NoticeEvidence.id)
        .where(
            NoticeEvidence.source_system == FILES_SOURCE,
            NoticeEvidence.kind == CARD_FILE,
            NoticeEvidence.attempt_id == NoticeAttempt.id,
        )
        .exists()
    )
    notified = NoticeNotification.state == NOTIFIED
    total, with_card, done = db.execute(
        select(
            func.count(NoticeAttempt.id),
            func.count(NoticeAttempt.id).filter(card),
            func.count(NoticeAttempt.id).filter(notified),
        )
        .outerjoin(NoticeNotification, NoticeNotification.document_id == NoticeAttempt.document_id)
        .where(NoticeAttempt.source_system == SHIPMENTS_SOURCE)
    ).one()
    return {"total": total, "with_card": with_card, "notified": done}
