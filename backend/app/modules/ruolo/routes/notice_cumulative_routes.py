"""Cumulative notice preview and approval from Modifica avviso."""

from datetime import datetime
from decimal import Decimal
from hashlib import sha256
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy.orm import Session

from app.api.deps import require_module, require_section
from app.core.database import get_db
from app.models.application_user import ApplicationUser
from app.modules.ruolo.notice_cumulative_schemas import DraftInput
from app.modules.ruolo.routes.poste_dispatch_routes import _command
from app.modules.ruolo.services import notice_cumulative as cumulative
from app.modules.ruolo.services import notice_cumulative_payment as payments
from app.modules.ruolo.services import notice_cumulative_sources as sources
from app.modules.ruolo.services import notice_duplicate_cancellation as duplicates
from app.modules.ruolo.services import notice_holder_link as holders

router = APIRouter(
    prefix="/tributi/solleciti/cumulativi",
    tags=["ruolo-tributi"],
    dependencies=[
        Depends(require_module("ruolo")),
        Depends(require_module("utenze")),
        Depends(require_section("ruolo.tributi.view")),
    ],
)
Editor = Annotated[ApplicationUser, Depends(require_section("ruolo.tributi.manage_status"))]
Cashier = Annotated[ApplicationUser, Depends(require_section("ruolo.tributi.manage_payments"))]
Database = Annotated[Session, Depends(get_db)]
Hash = Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{64}$")]


class ApprovalInput(BaseModel):
    hashes: dict[UUID, Hash] = Field(min_length=1, max_length=12)


@router.get("/avvisi")
def list_sources(
    db: Database, user: Editor, q: Annotated[str, Query(min_length=2, max_length=100)]
):
    return sources.search(db, q.strip())


@router.get("/avvisi/{identity}")
def source_details(identity: UUID, db: Database, user: Editor):
    return _command(db, lambda: sources.load(db, [identity])[0])


class HolderInput(BaseModel):
    subject_id: UUID


@router.post("/avvisi/{identity}/intestatario")
def link_holder(identity: UUID, body: HolderInput, db: Database, user: Editor):
    """Link a notice with an invalid tax code to the anagrafica chosen by the operator."""
    return _command(db, lambda: holders.link(db, identity, body.subject_id, actor_id=user.id))


class CancellationInput(BaseModel):
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=500)]


@router.get("/avvisi/{identity}/doppioni")
def duplicate_notices(identity: UUID, db: Database, user: Editor):
    return _command(db, lambda: duplicates.duplicates(db, identity))


@router.post("/avvisi/{identity}/doppioni/{duplicate}/annulla")
def cancel_duplicate(
    identity: UUID, duplicate: UUID, body: CancellationInput, db: Database, user: Editor
):
    return _command(
        db,
        lambda: duplicates.cancel(db, identity, duplicate, reason=body.reason, actor_id=user.id),
    )


@router.post("")
def prepare(body: DraftInput, db: Database, user: Editor):
    return _command(db, lambda: cumulative.prepare(db, body, user.id))


@router.get("/{identity}/anteprima/{item_id}")
def preview(identity: UUID, item_id: UUID, db: Database, user: Editor):
    pdf = _command(db, lambda: cumulative.render(cumulative.get(db, identity, user.id), item_id))
    return Response(
        pdf,
        media_type="application/pdf",
        headers={
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
            "X-Notice-SHA256": sha256(pdf).hexdigest(),
            "Access-Control-Expose-Headers": "X-Notice-SHA256",
        },
    )


@router.post("/{identity}/pubblica")
def publish(identity: UUID, body: ApprovalInput, db: Database, user: Editor):
    hashes = {str(key): value for key, value in body.hashes.items()}
    return _command(
        db, lambda: cumulative.publish(db, cumulative.get(db, identity, user.id, lock=True), hashes)
    )


class PaymentInput(BaseModel):
    amount: Decimal = Field(gt=0, decimal_places=2, max_digits=12)
    reference: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)
    ]
    paid_at: datetime


@router.post("/{number}/pagamento")
def register_payment(number: str, body: PaymentInput, db: Database, user: Cashier):
    return _command(
        db,
        lambda: payments.register(
            db,
            number=number,
            amount=body.amount,
            reference=body.reference,
            paid_at=body.paid_at,
            actor_id=user.id,
        ),
    )
