"""Indagine documents: summons letters, declarations and signed scans."""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, File, Response, UploadFile
from sqlalchemy.orm import Session

from app.api.deps import require_module, require_section
from app.core.database import get_db
from app.models.application_user import ApplicationUser
from app.modules.riordino.schemas.survey import Declaration, DeclarationInput
from app.modules.riordino.services import survey_documents as service
from app.modules.riordino.services.survey_signed_scan import MAX_BYTES

VIEW_SECTION = "riordino.indagini"
MANAGE_SECTION = "riordino.indagini.manage"

router = APIRouter(
    dependencies=[Depends(require_module("riordino")), Depends(require_section(VIEW_SECTION))]
)

Db = Annotated[Session, Depends(get_db)]
Manager = Annotated[ApplicationUser, Depends(require_section(MANAGE_SECTION))]


class PdfResponse(Response):
    media_type = "application/pdf"


def _pdf(content: bytes, filename: str) -> PdfResponse:
    return PdfResponse(
        content,
        headers={
            "Content-Disposition": f'inline; filename="{filename}.pdf"',
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        },
    )


@router.get("/{survey_id}/letter.pdf", response_class=PdfResponse)
def preview_letter(survey_id: UUID, db: Db, contact_id: UUID | None = None) -> PdfResponse:
    return _pdf(service.letter_pdf(db, survey_id, contact_id), "lettera")


@router.get("/{survey_id}/letters.pdf", response_class=PdfResponse)
def print_letters(survey_id: UUID, db: Db) -> PdfResponse:
    return _pdf(service.letters_pdf(db, survey_id), "lettere")


@router.put("/{survey_id}/contacts/{contact_id}/declaration", response_model=Declaration)
def save_declaration(
    survey_id: UUID, contact_id: UUID, data: DeclarationInput, db: Db, user: Manager
) -> Declaration:
    return service.save_declaration(db, survey_id, contact_id, data, user)


@router.get("/{survey_id}/contacts/{contact_id}/declaration.pdf", response_class=PdfResponse)
def print_declaration(survey_id: UUID, contact_id: UUID, db: Db) -> PdfResponse:
    return _pdf(service.declaration_pdf(db, survey_id, contact_id), "dichiarazione")


@router.post("/{survey_id}/contacts/{contact_id}/declaration/signed", response_model=Declaration)
def upload_signed_declaration(
    survey_id: UUID,
    contact_id: UUID,
    db: Db,
    user: Manager,
    file: Annotated[UploadFile, File()],
) -> Declaration:
    content = file.file.read(MAX_BYTES + 1)
    return service.save_signed_scan(db, survey_id, contact_id, content, file.filename, user)


@router.get("/{survey_id}/contacts/{contact_id}/declaration/signed", response_class=PdfResponse)
def download_signed_declaration(survey_id: UUID, contact_id: UUID, db: Db) -> PdfResponse:
    return _pdf(service.signed_scan(db, survey_id, contact_id), "dichiarazione-firmata")
