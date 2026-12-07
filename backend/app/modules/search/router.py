from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import require_active_user
from app.core.database import get_db
from app.models.application_user import ApplicationUser
from app.modules.search.schemas import OperationalSearchQuery, OperationalSearchResponse
from app.modules.search.service import search_operational

router = APIRouter(prefix="/search", tags=["search"])


@router.get("", response_model=OperationalSearchResponse)
def operational_search(
    query: Annotated[OperationalSearchQuery, Query()],
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[ApplicationUser, Depends(require_active_user)],
) -> OperationalSearchResponse:
    return search_operational(db, current_user, query)
