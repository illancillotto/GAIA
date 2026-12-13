"""Avvisi morosi: consultazione. Nessuna route crea debiti, atti o invii."""

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.api.deps import require_module, require_section
from app.core.database import get_db
from app.modules.ruolo.morosi import read_model
from app.modules.ruolo.morosi.schemas import DebtorDetail, DebtorFilters, DebtorPage

router = APIRouter(
    prefix="/morosi",
    tags=["ruolo-morosi"],
    dependencies=[Depends(require_module("ruolo")), Depends(require_section("ruolo.tributi.view"))],
)
Database = Annotated[Session, Depends(get_db)]


@router.get("", response_model=DebtorPage)
def list_debtors(db: Database, filters: Annotated[DebtorFilters, Query()]):
    return read_model.debtors(db, filters, date.today())


@router.get("/{subject_id}", response_model=DebtorDetail)
def get_debtor(subject_id: UUID, db: Database):
    detail = read_model.debtor_detail(db, subject_id, date.today())
    if detail is None:
        raise HTTPException(status_code=404, detail="Nessun avviso aperto per il contribuente")
    return detail
