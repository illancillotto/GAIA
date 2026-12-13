"""Review and confirm that two INAZ employee codes are the same person."""

from __future__ import annotations

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.application_user import ApplicationUser
from app.modules.presenze.router.common import RequirePresenzeAdmin, RequirePresenzeModule
from app.modules.presenze.services.collaborator_mapping import (
    CollaboratorMappingConflictError,
    commit_staged_collaborator_mappings,
)
from app.modules.presenze.services.dashboard_snapshot_store import (
    invalidate_all_dashboard_snapshots,
)
from app.modules.presenze.services.previous_employments import (
    EmploymentLink,
    PreviousEmploymentError,
    link_previous_employment,
    propose_previous_employments,
)

router = APIRouter(prefix="/presenze/previous-employments", dependencies=[RequirePresenzeModule])


class EmployeeCode(BaseModel):
    id: UUID
    name: str
    employee_code: str
    company_code: str | None
    birth_date: date | None


class EmploymentProposal(BaseModel):
    successor: EmployeeCode
    successor_first_punch: date | None
    candidates: list[EmployeeCode]


class EmploymentLinkRequest(BaseModel):
    previous_id: UUID
    successor_id: UUID
    ended_on: date
    successor_started_on: date
    reason: str = Field(min_length=3, max_length=500)


@router.get("/proposals", response_model=list[EmploymentProposal])
def list_proposals(
    db: Annotated[Session, Depends(get_db)],
    _: Annotated[ApplicationUser, RequirePresenzeAdmin],
):
    return propose_previous_employments(db)


@router.post("", response_model=dict[str, int])
def confirm_link(
    payload: EmploymentLinkRequest,
    db: Annotated[Session, Depends(get_db)],
    actor: Annotated[ApplicationUser, RequirePresenzeAdmin],
):
    link = EmploymentLink(
        payload.previous_id, payload.successor_id, payload.ended_on, payload.successor_started_on
    )
    try:
        report = link_previous_employment(db, link, actor=actor, reason=payload.reason)
        invalidate_all_dashboard_snapshots(db)
        commit_staged_collaborator_mappings(db)
    except PreviousEmploymentError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except CollaboratorMappingConflictError as exc:
        raise HTTPException(
            status_code=409, detail="Collegamento già modificato: ricarica"
        ) from exc
    return report
