"""Read-only list of the 2023 act letters next to the Posta Online archive."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import require_module, require_section
from app.core.database import get_db
from app.modules.ruolo.registered_mail_atti_schemas import (
    AttiMailListResponse,
    AttiMailSummaryResponse,
)
from app.modules.ruolo.services.registered_mail_atti_2023 import (
    AttiMailFilters,
    atti_summary,
    list_atti_mails,
)

router = APIRouter(
    prefix="/tributi/raccomandate/atti-2023",
    tags=["ruolo-tributi"],
    dependencies=[Depends(require_module("ruolo")), Depends(require_section("ruolo.tributi.view"))],
)
Database = Annotated[Session, Depends(get_db)]


@router.get("", response_model=AttiMailListResponse)
def list_letters(
    db: Database,
    q: Annotated[str | None, Query(min_length=3, max_length=100)] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 25,
) -> AttiMailListResponse:
    items, total = list_atti_mails(db, AttiMailFilters(q=q, page=page, page_size=page_size))
    return AttiMailListResponse(items=items, total=total, page=page, page_size=page_size)


@router.get("/summary", response_model=AttiMailSummaryResponse)
def summary(db: Database) -> AttiMailSummaryResponse:
    return AttiMailSummaryResponse(**atti_summary(db))
