"""Letters of a survey on Posta Online. The operator presses INVIA on Poste, never GAIA.

Only the Riordino permissions are needed: the commands are those of the Ruolo outbox,
run on lots that belong to the survey.
"""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.api.deps import require_module, require_section
from app.core.database import get_db
from app.models.application_user import ApplicationUser
from app.modules.riordino.services import survey_poste as service
from app.modules.ruolo.poste_dispatch_schemas import (
    PosteDispatchAccountOut,
    PosteDispatchItemOut,
    PosteDispatchJobOut,
    PosteDispatchJobRequest,
    PosteDispatchLotDetail,
    PosteDispatchLotList,
    PosteDispatchRecipientUpdate,
)
from app.modules.ruolo.routes.poste_dispatch_routes import _command, document_response
from app.modules.ruolo.services import poste_dispatch as dispatch
from app.modules.ruolo.services import poste_dispatch_views as views

VIEW_SECTION = "riordino.indagini"
MANAGE_SECTION = "riordino.indagini.manage"
ITEM = "/{survey_id}/poste/lots/{lot_id}/items/{item_id}"

router = APIRouter(
    dependencies=[Depends(require_module("riordino")), Depends(require_section(VIEW_SECTION))]
)
Db = Annotated[Session, Depends(get_db)]
Manager = Annotated[ApplicationUser, Depends(require_section(MANAGE_SECTION))]


class SurveyPosteLotsCreate(BaseModel):
    """Without ``contact_ids``: everybody selected for the letter."""

    model_config = ConfigDict(extra="forbid")

    credential_id: int = Field(gt=0)
    contact_ids: list[UUID] | None = Field(default=None, min_length=1)


def _own_lot(survey_id: UUID, lot_id: UUID, db: Db) -> UUID:
    return _command(db, lambda: service.survey_lot(db, survey_id, lot_id).id)


OwnLot = Annotated[UUID, Depends(_own_lot)]


@router.get("/{survey_id}/poste/accounts", response_model=list[PosteDispatchAccountOut])
def list_accounts(survey_id: UUID, db: Db):
    service.get_survey(db, survey_id)
    return service.list_accounts(db)


@router.post("/{survey_id}/poste/lots", response_model=list[PosteDispatchLotDetail])
def create_lots(survey_id: UUID, body: SurveyPosteLotsCreate, db: Db, user: Manager):
    lots = _command(
        db,
        lambda: [
            lot.id
            for lot in service.create_lots(
                db,
                survey_id,
                credential_id=body.credential_id,
                contact_ids=body.contact_ids,
                actor_id=user.id,
            )
        ],
    )
    return [views.lot_detail(db, lot_id) for lot_id in lots]


@router.get("/{survey_id}/poste/lots", response_model=PosteDispatchLotList)
def list_lots(
    survey_id: UUID,
    db: Db,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=200)] = 50,
):
    service.get_survey(db, survey_id)
    items, total = views.list_survey_lots(db, survey_id, page=page, page_size=page_size)
    return PosteDispatchLotList(items=items, total=total, page=page, page_size=page_size)


@router.get("/{survey_id}/poste/lots/{lot_id}", response_model=PosteDispatchLotDetail)
def get_lot(lot_id: OwnLot, db: Db):
    return views.lot_detail(db, lot_id)


@router.post("/{survey_id}/poste/lots/{lot_id}/jobs", response_model=PosteDispatchJobOut)
def request_job(lot_id: OwnLot, body: PosteDispatchJobRequest, db: Db, user: Manager):
    job = _command(db, lambda: dispatch.request_job(db, lot_id, body.kind, actor_id=user.id))
    return PosteDispatchJobOut.model_validate(job, from_attributes=True)


@router.put(f"{ITEM}/recipient", response_model=PosteDispatchItemOut)
def update_recipient(
    lot_id: OwnLot, item_id: UUID, body: PosteDispatchRecipientUpdate, db: Db, user: Manager
):
    fields = body.model_dump()
    return _command(
        db, lambda: dispatch.update_recipient(db, lot_id, item_id, fields, actor_id=user.id)
    )


@router.post(f"{ITEM}/manual-address", response_model=PosteDispatchItemOut)
def accept_manual_address(lot_id: OwnLot, item_id: UUID, db: Db, user: Manager):
    return _command(
        db, lambda: dispatch.accept_manual_address(db, lot_id, item_id, actor_id=user.id)
    )


@router.post(f"{ITEM}/cancel", response_model=PosteDispatchItemOut)
def cancel_item(lot_id: OwnLot, item_id: UUID, db: Db, user: Manager):
    return _command(db, lambda: dispatch.cancel_item(db, lot_id, item_id, actor_id=user.id))


@router.get(f"{ITEM}/document")
def item_document(lot_id: OwnLot, item_id: UUID, db: Db):
    return document_response(item_id, views.item_document(db, lot_id, item_id))
