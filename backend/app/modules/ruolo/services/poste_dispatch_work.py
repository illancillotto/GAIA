"""State changes reported by the Poste worker, one item per transaction.

The worker observes the portal; these functions only write what it saw. A
draft becomes "sent" only through the archive reconciliation.
"""

from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.application_user import ApplicationUser
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem, PosteDispatchLot
from app.modules.ruolo.services.poste_dispatch_accounts import checked_job
from app.modules.ruolo.services.poste_dispatch_address import suggestion_label
from app.modules.ruolo.services.poste_dispatch_duplicates import allow_upload
from app.modules.ruolo.services.poste_dispatch_state import (
    DRAFT_STATUSES,
    LETTERA_ONLINE,
    RACCOMANDATA_AR,
    DispatchConflict,
    get_lot,
    lot_product,
    record_event,
    release,
    transition,
    verified_artifact,
)

DRAFT_READY_STATUSES = ("address_ok", "draft_error", "draft_missing")
PRICED_LABEL = "PREZZATO"


@dataclass(frozen=True)
class WorkItem:
    id: UUID
    shipment_name: str
    status: str
    recipient: dict[str, str]
    poste_address: dict[str, Any] | None
    poste_draft_id: str | None
    product: str = RACCOMANDATA_AR


@dataclass(frozen=True)
class DraftRow:
    """One row of the Poste "Verifica e invia" table."""

    # Poste lists newly uploaded documents before assigning their numeric id.
    draft_id: str | None
    name: str
    status: str
    price: Decimal | None


def _work_item(row: PosteDispatchItem, product: str) -> WorkItem:
    return WorkItem(
        row.id,
        row.shipment_name,
        row.status,
        dict(row.recipient),
        row.poste_address,
        row.poste_draft_id,
        product,
    )


def lot_items(db: Session, lot_id: UUID, statuses: tuple[str, ...]) -> list[WorkItem]:
    product = lot_product(get_lot(db, lot_id))
    rows = db.scalars(
        select(PosteDispatchItem)
        .where(PosteDispatchItem.lot_id == lot_id, PosteDispatchItem.status.in_(statuses))
        .order_by(PosteDispatchItem.created_at, PosteDispatchItem.shipment_name)
    )
    return [_work_item(row, product) for row in rows]


def _item(db: Session, item_id: UUID) -> PosteDispatchItem:
    return db.scalar(
        select(PosteDispatchItem).where(PosteDispatchItem.id == item_id).with_for_update()
    )


def artifact_for_upload(db: Session, item_id: UUID) -> bytes:
    return verified_artifact(_item(db, item_id))


def record_address(
    db: Session,
    item_id: UUID,
    *,
    job_id: int,
    suggestion: dict[str, str] | None,
    reason: str,
    labels: list[str],
) -> None:
    item = _item(db, item_id)
    if item.status != "address_pending":
        return
    if suggestion is None:
        item.address_review = {"reason": reason, "suggestions": labels[:5]}
        transition(
            db,
            item,
            "address_review",
            "address_not_found",
            job_id=job_id,
            detail=item.address_review,
        )
        return
    item.poste_address = {"mode": "directory", **suggestion, "label": suggestion_label(suggestion)}
    item.address_review = None
    transition(
        db,
        item,
        "address_ok",
        "address_found",
        job_id=job_id,
        detail={"label": item.poste_address["label"]},
    )


def mark_draft_creating(db: Session, item_id: UUID, *, job_id: int) -> bool:
    """Persisted before CONTINUA: an interrupted submission is never retried blindly."""
    item = _item(db, item_id)
    if item.status not in DRAFT_READY_STATUSES:
        return False
    job = checked_job(db, item.lot_id, job_id)
    if job.mode != "poste_dispatch_drafts":
        raise DispatchConflict("Job di caricamento non coerente con l'account dell'avviso")
    username = db.scalar(
        select(ApplicationUser.username).where(ApplicationUser.id == job.requested_by_user_id)
    )
    if username is None:
        raise DispatchConflict("Operatore GAIA del caricamento non disponibile")
    return allow_upload(db, item, job=job, username=username)


def _apply_row(db: Session, item: PosteDispatchItem, row: DraftRow, job_id: int) -> None:
    item.poste_draft_id, item.poste_status, item.price_amount = row.draft_id, row.status, row.price
    item.draft_created_at = item.draft_created_at or datetime.now(UTC)
    if item.status == "cancel_requested":
        return
    status = "draft_priced" if row.status.upper() == PRICED_LABEL else "draft_created"
    if status != item.status:
        transition(
            db,
            item,
            status,
            "draft_observed",
            job_id=job_id,
            detail={"draft_id": row.draft_id, "poste_status": row.status},
        )


def record_draft_row(db: Session, item_id: UUID, *, job_id: int, row: DraftRow) -> None:
    _apply_row(db, _item(db, item_id), row, job_id)


def record_draft_failure(
    db: Session, item_id: UUID, *, job_id: int, submitted: bool, error: str
) -> None:
    item = _item(db, item_id)
    if item.status not in ("draft_creating", *DRAFT_READY_STATUSES):
        return
    item.error_detail = error[:1000]
    status = "draft_uncertain" if submitted else "draft_error"
    transition(db, item, status, "draft_failed", job_id=job_id, detail={"submitted": submitted})


def _foreign(rows: list[DraftRow], names: set[str]) -> list[dict[str, Any]]:
    return [
        {"draft_id": row.draft_id, "name": row.name, "status": row.status}
        for row in rows
        if row.name not in names
    ]


def apply_drafts_snapshot(
    db: Session, lot_id: UUID, *, job_id: int, rows: list[DraftRow]
) -> list[UUID]:
    """Update the lot from "Verifica e invia"; return the items no longer among the drafts."""
    lot: PosteDispatchLot = get_lot(db, lot_id, lock=True)
    by_name: dict[str, list[DraftRow]] = {}
    for row in rows:
        by_name.setdefault(row.name, []).append(row)
    lot_items_query = select(PosteDispatchItem).where(PosteDispatchItem.lot_id == lot_id)
    items = db.scalars(lot_items_query.where(PosteDispatchItem.status.in_(DRAFT_STATUSES))).all()
    missing, duplicates = [], []
    for item in items:
        matches = by_name.get(item.shipment_name, [])
        if len(matches) == 1:
            _apply_row(db, item, matches[0], job_id)
        elif matches:
            item.error_detail = (
                "Più bozze Poste con lo stesso nome: eliminare quelle in più prima di INVIA"
            )
            duplicates.append(item.shipment_name)
        else:
            missing.append(item.id)
    gaia_names = set(db.scalars(lot_items_query.with_only_columns(PosteDispatchItem.shipment_name)))
    lot.portal_snapshot = {
        "checked_at": datetime.now(UTC).isoformat(),
        "job_id": job_id,
        "drafts_total": len(rows),
        "drafts": _foreign(rows, set()),
        "foreign_drafts": _foreign(rows, gaia_names),
        "duplicate_names": duplicates,
    }
    db.flush()
    return missing


def _mark_missing(db: Session, item: PosteDispatchItem, job_id: int) -> None:
    """A letter has no tracking number to prove it left, so it is never uploaded again by
    itself: "letter_missing" waits for the operator, and for the archive to catch up."""
    letter = lot_product(get_lot(db, item.lot_id)) == LETTERA_ONLINE
    status = "letter_missing" if letter else "draft_missing"
    if item.status != status:
        transition(db, item, status, status, job_id=job_id)


def record_missing(db: Session, item_id: UUID, *, job_id: int) -> None:
    """Neither among the drafts nor in the archive: expired after 7 days or deleted on Poste."""
    item = _item(db, item_id)
    item.poste_draft_id, item.poste_status = None, None
    if item.status == "cancel_requested":
        release(item)
        transition(db, item, "cancelled", "draft_gone_cancelled", job_id=job_id)
        return
    _mark_missing(db, item, job_id)


def record_letter_sent(
    db: Session,
    item_id: UUID,
    *,
    job_id: int,
    id_invio: str,
    archived_at: datetime | None,
    price: Decimal | None,
) -> None:
    """A Lettera Online found in the archive by name: not registered mail, so no tracking,
    no import among the raccomandate and no entry in the notice register."""
    item = _item(db, item_id)
    checked_job(db, item.lot_id, job_id)
    item.sent_at = archived_at or datetime.now(UTC)
    item.price_amount = item.price_amount if price is None else price
    item.poste_draft_id, item.error_detail = id_invio, None
    release(item, sent=True)
    transition(
        db,
        item,
        "sent",
        "sent_by_operator",
        job_id=job_id,
        detail={
            "poste_shipment_id": id_invio,
            "sent_at": item.sent_at.isoformat(),
            # Without a readable archive date, the time is only when GAIA saw the shipment.
            "sent_at_source": "archivio" if archived_at else "osservazione",
        },
    )


def record_deleted(db: Session, item_id: UUID, *, job_id: int) -> None:
    item = _item(db, item_id)
    release(item)
    transition(
        db,
        item,
        "cancelled",
        "draft_deleted",
        job_id=job_id,
        detail={"draft_id": item.poste_draft_id},
    )


def record_anomaly(db: Session, item_id: UUID, *, job_id: int, message: str) -> None:
    """Keep the status: the operator must look at Poste before anything else happens."""
    item = _item(db, item_id)
    item.error_detail = message[:1000]
    record_event(db, None, item, "portal_anomaly", job_id=job_id, detail={"message": message})
