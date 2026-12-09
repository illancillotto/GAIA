"""Riordino registered mails: search and link to registry subjects."""

from __future__ import annotations

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import require_module, require_section
from app.core.database import get_db
from app.models.application_user import ApplicationUser
from app.modules.riordino.schemas.registered_mail import (
    LinkStatus,
    RegistrySubject,
    RiordinoRegisteredMailItem,
    RiordinoRegisteredMailLinkRequest,
    RiordinoRegisteredMailList,
    RiordinoRegisteredMailSummary,
    TaxCodeLinkReport,
)
from app.modules.riordino.services import registered_mail_service as service

VIEW_SECTION = "riordino.raccomandate"
MANAGE_SECTION = "riordino.raccomandate.manage"

router = APIRouter(
    dependencies=[Depends(require_module("riordino")), Depends(require_section(VIEW_SECTION))]
)

Db = Annotated[Session, Depends(get_db)]
Manager = Annotated[ApplicationUser, Depends(require_section(MANAGE_SECTION))]


def _not_found(exc: LookupError) -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))


@router.get("", response_model=RiordinoRegisteredMailList)
def list_registered_mails(
    db: Db,
    q: Annotated[str | None, Query(max_length=120)] = None,
    sent_on: date | None = None,
    link_status: LinkStatus | None = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=200)] = 50,
) -> RiordinoRegisteredMailList:
    items, total = service.list_mails(
        db, q=q, sent_on=sent_on, link_status=link_status, page=page, page_size=page_size
    )
    return RiordinoRegisteredMailList(items=items, total=total, page=page, page_size=page_size)


@router.get("/summary", response_model=RiordinoRegisteredMailSummary)
def get_summary(db: Db) -> RiordinoRegisteredMailSummary:
    return service.summary(db)


@router.get("/subjects", response_model=list[RegistrySubject])
def search_subjects(db: Db, q: Annotated[str, Query(min_length=3, max_length=120)]):
    return service.search_subjects(db, q)


@router.get("/tax-code-links/preview", response_model=TaxCodeLinkReport)
def preview_tax_code_links(db: Db, current_user: Manager) -> TaxCodeLinkReport:
    report = service.link_by_tax_code(db, actor_id=current_user.id, apply=False)
    db.rollback()
    return report


@router.post("/tax-code-links", response_model=TaxCodeLinkReport)
def apply_tax_code_links(db: Db, current_user: Manager) -> TaxCodeLinkReport:
    report = service.link_by_tax_code(db, actor_id=current_user.id, apply=True)
    db.commit()
    return report


@router.put("/{mail_id}/link", response_model=RiordinoRegisteredMailItem)
def link_registered_mail(
    mail_id: UUID, payload: RiordinoRegisteredMailLinkRequest, db: Db, current_user: Manager
) -> RiordinoRegisteredMailItem:
    try:
        item = service.link_mail(db, mail_id, payload.subject_id, current_user.id)
    except LookupError as exc:
        raise _not_found(exc) from exc
    db.commit()
    return item


@router.delete("/{mail_id}/link", response_model=RiordinoRegisteredMailItem)
def unlink_registered_mail(
    mail_id: UUID, db: Db, current_user: Manager
) -> RiordinoRegisteredMailItem:
    try:
        item = service.unlink_mail(db, mail_id)
    except LookupError as exc:
        raise _not_found(exc) from exc
    db.commit()
    return item
