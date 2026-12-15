"""«Modifica destinatario»: copies of a final scarichi notice for heirs and new holders.

The recipient is chosen in Utenze, so the module is required with the approve section.
"""

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.exc import OperationalError

from app.api.deps import require_module, require_section
from app.modules.ruolo.routes.poste_dispatch_routes import _command
from app.modules.ruolo.routes.scarichi_routes import PRIVATE, Approver, Database
from app.modules.ruolo.scarichi import recipient_copies as copies
from app.modules.ruolo.scarichi import schemas
from app.modules.ruolo.services import poste_dispatch_scarichi

router = APIRouter(
    prefix="/scarichi/notices/{notice_id}/modifica",
    tags=["ruolo-scarichi"],
    dependencies=[
        Depends(require_module("ruolo")),
        Depends(require_module("utenze")),
        Depends(require_section("ruolo.scarichi.view")),
        Depends(require_section("ruolo.scarichi.approve")),
    ],
)
# Another session holds the notice, a message or a Poste item: the operator retries.
BUSY = {"55P03", "40P01"}


@router.get("")
def source(notice_id: UUID, db: Database):
    return _command(db, lambda: copies.describe_source(db, copies.load_source(db, notice_id)))


@router.post("/anteprima")
def preview(notice_id: UUID, body: schemas.RecipientCopyInput, db: Database):
    copy = _command(db, lambda: copies.prepare(db, copies.load_source(db, notice_id), body))
    content = copies.preview(copy)
    headers = {
        **PRIVATE,
        # The approval binds the data of the copy, not the bytes of this render.
        "X-Notice-SHA256": copies.fingerprint(copy),
        "Access-Control-Expose-Headers": "X-Notice-SHA256",
    }
    return Response(content, media_type="application/pdf", headers=headers)


def _save(db, notice_id: UUID, body: schemas.RecipientCopyApproval, actor_id: int):
    source = copies.load_source(db, notice_id, lock=True)
    return copies.save(db, copies.prepare(db, source, body), body.sha256, actor_id)


@router.post("")
def save(notice_id: UUID, body: schemas.RecipientCopyApproval, db: Database, user: Approver):
    try:
        copy = _command(db, lambda: _save(db, notice_id, body, user.id))
    except OperationalError as exc:
        db.rollback()
        code = getattr(exc.orig, "sqlstate", None) or getattr(exc.orig, "pgcode", None)
        if code not in BUSY:
            raise
        raise HTTPException(409, detail="Invio o modifica in corso: aggiorna e riprova") from exc
    return {
        "notice_id": str(copy.id),
        "original_poste_pending": poste_dispatch_scarichi.original_pending(db, copy),
    }
