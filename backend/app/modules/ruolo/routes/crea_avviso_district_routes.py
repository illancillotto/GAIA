"""HTTP layer of the register of district changes, under «Crea avviso»."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import require_module, require_section
from app.core.database import get_db
from app.models.application_user import ApplicationUser
from app.modules.ruolo.crea_avviso import district_changes
from app.modules.ruolo.crea_avviso.schemas import (
    ChangeStatus,
    DistrictChangeDecision,
    DistrictChangeGroup,
    DistrictChangePage,
    DistrictChangeRefresh,
)
from app.modules.ruolo.routes.crea_avviso_routes import _domain

router = APIRouter(
    prefix="/crea-avviso/eccezioni-distretto",
    tags=["ruolo-crea-avviso"],
    dependencies=[Depends(require_module("ruolo")), Depends(require_section("ruolo.tributi.view"))],
)
Database = Annotated[Session, Depends(get_db)]
Editor = Annotated[ApplicationUser, Depends(require_section("ruolo.tributi.manage_status"))]
Filter = Annotated[str | None, Query(max_length=100)]


def _filters(
    stato: ChangeStatus | None = None, comune: Filter = None, da: Filter = None, a: Filter = None
) -> district_changes.ChangeFilter:
    return district_changes.ChangeFilter(stato, comune, da, a)


Filters = Annotated[district_changes.ChangeFilter, Depends(_filters)]


@router.get("", response_model=DistrictChangePage)
def list_changes(
    db: Database,
    where: Filters,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    return district_changes.list_changes(db, where, limit=limit, offset=offset)


@router.get("/gruppi", response_model=list[DistrictChangeGroup])
def list_groups(db: Database, stato: ChangeStatus | None = None):
    return district_changes.list_groups(db, stato=stato)


@router.post("/aggiorna", response_model=DistrictChangeRefresh)
def refresh(db: Database, user: Editor):
    """Read the ruoli again: new changes become pending, decided ones stay as they are."""
    result = district_changes.refresh(db)
    db.commit()
    return result


@router.post("/decisioni", response_model=dict[str, int])
def decide(payload: DistrictChangeDecision, db: Database, user: Editor):
    with _domain(db):
        count = district_changes.decide(db, payload, actor_id=user.id)
        db.commit()
    return {"decise": count}
