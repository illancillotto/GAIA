from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import require_active_user
from app.core.database import get_db
from app.models.application_user import ApplicationUser
from app.modules.gis import user_maps
from app.modules.gis.user_maps_schemas import (
    GisPeopleMapsResponse,
    GisUserMapsResponse,
    GisUserMapsUpdate,
)

router = APIRouter()


@router.get("/users/maps", response_model=GisPeopleMapsResponse)
def list_people_maps(
    current_user: Annotated[ApplicationUser, Depends(require_active_user)],
    db: Annotated[Session, Depends(get_db)],
) -> GisPeopleMapsResponse:
    return user_maps.list_people_maps(db, current_user)


@router.get("/users/{user_id}/maps", response_model=GisUserMapsResponse)
def get_user_maps(
    user_id: int,
    current_user: Annotated[ApplicationUser, Depends(require_active_user)],
    db: Annotated[Session, Depends(get_db)],
) -> GisUserMapsResponse:
    return user_maps.get_user_maps(db, user_id, current_user)


@router.put("/users/{user_id}/maps", response_model=GisUserMapsResponse)
def update_user_maps(
    user_id: int,
    body: GisUserMapsUpdate,
    current_user: Annotated[ApplicationUser, Depends(require_active_user)],
    db: Annotated[Session, Depends(get_db)],
) -> GisUserMapsResponse:
    return user_maps.update_user_maps(db, user_id, body, current_user)
