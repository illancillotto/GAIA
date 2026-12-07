"""Authenticated preview and publication of a recipient copy."""

from hashlib import sha256
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, StringConstraints
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.api.deps import require_module, require_section
from app.core.database import get_db
from app.models.application_user import ApplicationUser
from app.modules.ruolo.notice_qualification import NoticeRole
from app.modules.ruolo.routes.poste_dispatch_routes import _command
from app.modules.ruolo.services import notice_recipient_copy as copies
from app.modules.ruolo.services.notice_recipient_pending import original_poste_pending

router = APIRouter(
    prefix="/tributi/solleciti/items/{item_id}/modifica",
    tags=["ruolo-tributi"],
    dependencies=[
        Depends(require_module("ruolo")),
        Depends(require_module("utenze")),
        Depends(require_section("ruolo.tributi.view")),
        Depends(require_section("ruolo.tributi.manage_status")),
    ],
)


class CopyInput(BaseModel):
    subject_id: UUID
    role: NoticeRole


class CopyApproval(CopyInput):
    sha256: Annotated[str, StringConstraints(pattern=r"^[a-f0-9]{64}$")]


@router.get("")
def get_source(item_id: UUID, db: Session = Depends(get_db)):
    source = _command(db, lambda: copies.load_source(db, item_id))
    return {
        "number": source.payload_json["notice_number"],
        "name": copies.original_taxpayer(source)[0],
    }


@router.post("/anteprima")
def preview(item_id: UUID, body: CopyInput, db: Session = Depends(get_db)):
    content = _command(
        db,
        lambda: copies.preview(
            copies.prepare(db, copies.load_source(db, item_id), body.subject_id, body.role)
        ),
    )
    return Response(
        content,
        media_type="application/pdf",
        headers={
            "X-Notice-SHA256": sha256(content).hexdigest(),
            "Access-Control-Expose-Headers": "X-Notice-SHA256",
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        },
    )


@router.post("")
def save(
    item_id: UUID,
    body: CopyApproval,
    actor: Annotated[ApplicationUser, Depends(require_section("ruolo.tributi.manage_status"))],
    db: Session = Depends(get_db),
):
    try:
        copy = _command(
            db,
            lambda: copies.save(
                db,
                copies.prepare(
                    db, copies.load_source(db, item_id, lock=True), body.subject_id, body.role
                ),
                body.sha256,
                actor.id,
            ),
        )
    except OperationalError as exc:
        db.rollback()
        if (getattr(exc.orig, "sqlstate", None) or getattr(exc.orig, "pgcode", None)) not in {
            "55P03",
            "40P01",
        }:
            raise
        raise HTTPException(409, detail="Invio o modifica in corso: aggiorna e riprova") from exc
    return {
        "item_id": copy.id,
        "original_poste_pending": original_poste_pending(db, copy.payload_json["notice_number"]),
    }
