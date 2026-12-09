"""Scarichi notices sent by registered mail through the Posta Online outbox.

Only the lot creation is specific: addresses, drafts, checks and the manual INVIA
follow the existing lot commands under /ruolo/tributi/poste-dispatch.
"""

from fastapi import APIRouter, Depends

from app.api.deps import require_module, require_section
from app.modules.ruolo.poste_dispatch_schemas import PosteDispatchLotDetail, ScarichiPosteLotCreate
from app.modules.ruolo.routes.poste_dispatch_routes import _command
from app.modules.ruolo.routes.scarichi_routes import Approver, Database
from app.modules.ruolo.services import poste_dispatch_scarichi as service
from app.modules.ruolo.services import poste_dispatch_views as views

router = APIRouter(
    prefix="/scarichi/poste",
    tags=["ruolo-scarichi"],
    dependencies=[
        Depends(require_module("ruolo")),
        Depends(require_section("ruolo.scarichi.view")),
    ],
)


@router.post("/lots", response_model=PosteDispatchLotDetail)
def create_lot(body: ScarichiPosteLotCreate, db: Database, user: Approver):
    lot = _command(
        db,
        lambda: service.create_lot(
            db,
            notice_ids=body.notice_ids,
            title=body.title,
            credential_id=body.credential_id,
            include_maps=body.include_maps,
            actor_id=user.id,
        ),
    )
    return views.lot_detail(db, lot.id)
