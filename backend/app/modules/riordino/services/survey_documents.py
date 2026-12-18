"""Documents of the Indagine: summons letters, declarations and their signed scans."""

from __future__ import annotations

from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.application_user import ApplicationUser
from app.modules.riordino.models import RiordinoSurveyContact, RiordinoSurveyDeclaration
from app.modules.riordino.schemas.survey import Declaration, DeclarationInput
from app.modules.riordino.services.survey_access import (
    address_complete,
    contact_parcels,
    get_contact,
    get_survey,
)
from app.modules.riordino.services.survey_declaration import (
    default_declaration_config,
    render_declaration,
)
from app.modules.riordino.services.survey_letter import (
    default_letter_config,
    render_letter,
    render_letters,
)
from app.modules.riordino.services.survey_signed_scan import signed_filename, signed_scan_to_pdf

__all__ = [
    "declaration_pdf",
    "default_declaration_config",
    "default_letter_config",
    "letter_pdf",
    "letters_pdf",
    "render_declaration",
    "render_letter",
    "render_letters",
    "save_declaration",
    "save_signed_scan",
    "signed_scan",
]


def _find_declaration(db: Session, contact_id: UUID) -> RiordinoSurveyDeclaration | None:
    return db.scalar(
        select(RiordinoSurveyDeclaration).where(RiordinoSurveyDeclaration.contact_id == contact_id)
    )


def _declaration_for_update(
    db: Session, survey_id: UUID, contact_id: UUID, user: ApplicationUser
) -> RiordinoSurveyDeclaration:
    contact = get_contact(db, survey_id, contact_id)
    # Two operators saving together must not create two declarations.
    db.refresh(contact, with_for_update=True)
    declaration = _find_declaration(db, contact_id)
    if declaration is None:
        declaration = RiordinoSurveyDeclaration(contact_id=contact_id)
        db.add(declaration)
    declaration.updated_by = user.id
    return declaration


def _saved(db: Session, declaration: RiordinoSurveyDeclaration) -> Declaration:
    db.commit()
    answer = Declaration.model_validate(declaration)
    answer.has_signed_pdf = declaration.signed_filename is not None
    return answer


def letter_pdf(db: Session, survey_id: UUID, contact_id: UUID | None) -> bytes:
    survey = get_survey(db, survey_id)
    contact = get_contact(db, survey_id, contact_id) if contact_id else None
    return render_letter(survey, contact)


def letters_pdf(db: Session, survey_id: UUID) -> bytes:
    """Letters of the selected people who can receive one."""
    survey = get_survey(db, survey_id)
    selected = db.scalars(
        select(RiordinoSurveyContact)
        .where(
            RiordinoSurveyContact.survey_id == survey_id,
            RiordinoSurveyContact.selected_for_letter.is_(True),
            RiordinoSurveyContact.deceased.is_(False),
        )
        .order_by(RiordinoSurveyContact.display_name, RiordinoSurveyContact.tax_code)
    )
    contacts = [contact for contact in selected if address_complete(contact)]
    if not contacts:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Nessuna persona selezionata con indirizzo completo."
        )
    return render_letters(survey, contacts)


def declaration_pdf(db: Session, survey_id: UUID, contact_id: UUID) -> bytes:
    survey = get_survey(db, survey_id)
    contact = get_contact(db, survey_id, contact_id)
    return render_declaration(
        survey, contact, contact_parcels(db, contact_id), _find_declaration(db, contact_id)
    )


def save_declaration(
    db: Session, survey_id: UUID, contact_id: UUID, data: DeclarationInput, user: ApplicationUser
) -> Declaration:
    declaration = _declaration_for_update(db, survey_id, contact_id, user)
    for name, value in data.model_dump().items():
        setattr(declaration, name, value)
    return _saved(db, declaration)


def save_signed_scan(
    db: Session,
    survey_id: UUID,
    contact_id: UUID,
    content: bytes,
    filename: str | None,
    user: ApplicationUser,
) -> Declaration:
    """Keep the scan; the declaration is created if the paper was printed without saving it."""
    get_contact(db, survey_id, contact_id)
    pdf = signed_scan_to_pdf(content)
    declaration = _declaration_for_update(db, survey_id, contact_id, user)
    declaration.signed_pdf = pdf
    declaration.signed_filename = signed_filename(filename)
    return _saved(db, declaration)


def signed_scan(db: Session, survey_id: UUID, contact_id: UUID) -> bytes:
    get_contact(db, survey_id, contact_id)
    pdf = db.scalar(
        select(RiordinoSurveyDeclaration.signed_pdf).where(
            RiordinoSurveyDeclaration.contact_id == contact_id
        )
    )
    if pdf is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Dichiarazione firmata non caricata.")
    return pdf
