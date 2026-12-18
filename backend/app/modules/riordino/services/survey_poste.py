"""Summons letters of a survey through the Posta Online outbox, as Lettera Online.

Same queue, worker and checks as the Ruolo lots: GAIA prepares the drafts, an operator
presses INVIA on Poste. One person receives one letter per survey, for good: a sent
letter keeps its reservation.
"""

from __future__ import annotations

from collections import Counter
from io import BytesIO
from uuid import UUID

from pypdf import PdfReader, PdfWriter
from pypdf.errors import PyPdfError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.riordino.models import RiordinoSurvey, RiordinoSurveyContact
from app.modules.riordino.services.survey_access import address_complete, get_survey
from app.modules.riordino.services.survey_documents import render_letters
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem, PosteDispatchLot
from app.modules.ruolo.services import poste_dispatch as dispatch
from app.modules.ruolo.services import poste_dispatch_accounts as accounts
from app.modules.ruolo.services import poste_dispatch_recipient as recipients
from app.modules.ruolo.services.poste_dispatch_state import (
    LETTERA_ONLINE,
    DispatchConflict,
    DispatchNotFound,
    attach_artifact,
    get_lot,
    source_key,
    survey_lot_ids,
)

SOURCE = "riordino"
TITLE_LIMIT = 170
READY, DECEASED, INCOMPLETE, ALREADY = "ready", "deceased", "incomplete", "already_prepared"
_EXCLUDED_LABELS = {
    DECEASED: "deceduti",
    INCOMPLETE: "con indirizzo incompleto",
    ALREADY: "con lettera già preparata o spedita",
}


def letter_reference(contact: RiordinoSurveyContact) -> str:
    """Stable, unique and without personal data; "GAIA " + this is the name on Poste.

    A contact belongs to one survey only, so its random id identifies both.
    """
    return f"RIORDINO {contact.id.hex[:12].upper()}"


def letter_recipient(contact: RiordinoSurveyContact) -> dict[str, str]:
    name, extra = recipients.split_name(recipients.clean(contact.display_name))
    return recipients.normalize_recipient(
        {
            "name": name,
            "name_extra": extra,
            "address": contact.address,
            "cap": contact.cap,
            "city": contact.city,
            # Often missing in the registry: the Poste directory completes it.
            "province": contact.province,
        }
    )


def list_accounts(db: Session) -> list[dict]:
    return [account for account in accounts.list_accounts(db) if account["active"]]


def survey_lot(
    db: Session, survey_id: UUID, lot_id: UUID, *, lock: bool = False
) -> PosteDispatchLot:
    """The lot, only if it carries letters of this survey."""
    get_survey(db, survey_id)
    own = survey_lot_ids(survey_id).where(PosteDispatchItem.lot_id == lot_id).limit(1)
    if db.scalar(own) is None:
        raise DispatchNotFound("Lotto Poste non trovato nell'indagine")
    return get_lot(db, lot_id, lock=lock)


def _locked_contacts(
    db: Session, survey_id: UUID, contact_ids: list[UUID] | None
) -> list[RiordinoSurveyContact]:
    """Locked until commit: the same person cannot enter two lots at once."""
    query = select(RiordinoSurveyContact).where(RiordinoSurveyContact.survey_id == survey_id)
    if contact_ids is None:
        query = query.where(RiordinoSurveyContact.selected_for_letter.is_(True))
    else:
        query = query.where(RiordinoSurveyContact.id.in_(contact_ids))
    contacts = list(
        db.scalars(
            query.order_by(RiordinoSurveyContact.id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
    )
    if contact_ids is not None and len(contacts) != len(set(contact_ids)):
        raise DispatchNotFound("Una o più persone non sono nell'indagine")
    return sorted(contacts, key=lambda row: (row.display_name, str(row.id)))


def _prepared(db: Session, survey_id: UUID) -> set[UUID]:
    return set(
        db.scalars(
            select(PosteDispatchItem.riordino_contact_id)
            .join(
                RiordinoSurveyContact,
                RiordinoSurveyContact.id == PosteDispatchItem.riordino_contact_id,
            )
            .where(
                RiordinoSurveyContact.survey_id == survey_id,
                PosteDispatchItem.status != "cancelled",
            )
        )
    )


def _outcome(contact: RiordinoSurveyContact, prepared: set[UUID]) -> str:
    if contact.id in prepared:
        return ALREADY
    if contact.deceased:
        return DECEASED
    return READY if address_complete(contact) else INCOMPLETE


def _sendable(
    db: Session, survey_id: UUID, contact_ids: list[UUID] | None
) -> tuple[list[RiordinoSurveyContact], dict[str, int]]:
    contacts = _locked_contacts(db, survey_id, contact_ids)
    # Read after the lock: a lot created meanwhile by someone else counts.
    prepared = _prepared(db, survey_id)
    outcomes = [(contact, _outcome(contact, prepared)) for contact in contacts]
    counts = Counter(outcome for _, outcome in outcomes)
    excluded = {reason: counts[reason] for reason in _EXCLUDED_LABELS}
    ready = [contact for contact, outcome in outcomes if outcome == READY]
    if not ready:
        detail = ", ".join(f"{excluded[key]} {label}" for key, label in _EXCLUDED_LABELS.items())
        raise DispatchConflict(f"Nessuna lettera da preparare: {detail}")
    return ready, excluded


def split_letters(document: bytes, expected: int) -> list[bytes]:
    """One PDF per letter, in order. As many pages as people means one page each: any
    letter running over would shift the following ones onto the wrong person."""
    try:
        pages = list(PdfReader(BytesIO(document)).pages)
    except PyPdfError as exc:
        raise DispatchConflict(f"PDF delle lettere non leggibile: {exc}") from exc
    if len(pages) != expected:
        raise DispatchConflict(
            f"Le {expected} lettere occupano {len(pages)} pagine: ogni lettera deve stare "
            "in una pagina sola, accorciare il testo"
        )
    letters = []
    for page in pages:
        writer, output = PdfWriter(), BytesIO()
        writer.add_page(page)
        writer.write(output)
        letters.append(output.getvalue())
    return letters


def _new_item(
    lot: PosteDispatchLot, contact: RiordinoSurveyContact, letter: bytes
) -> PosteDispatchItem:
    if len(letter) > dispatch.MAX_ARTIFACT_BYTES:
        raise DispatchConflict("Lettera oltre 7 MB (limite Poste)")
    reference = letter_reference(contact)
    name = recipients.shipment_name(reference)
    item = PosteDispatchItem(
        lot_id=lot.id,
        riordino_contact_id=contact.id,
        notice_number=reference,
        shipment_name=name,
        active_key=name,
        status="address_pending",
        recipient=letter_recipient(contact),
    )
    item.active_source_key = source_key(item)
    attach_artifact(item, letter)
    return item


def _require_protocol(survey: RiordinoSurvey) -> None:
    config = survey.letter_config or {}
    if not (config.get("protocol_number") and config.get("protocol_date")):
        raise DispatchConflict(
            "Registrare numero e data di protocollo della lettera prima di preparare l'invio"
        )


def create_lots(
    db: Session,
    survey_id: UUID,
    *,
    credential_id: int,
    contact_ids: list[UUID] | None,
    actor_id: int,
) -> list[PosteDispatchLot]:
    """Freeze the letters and queue their address check, 50 per lot, in one transaction.

    The letters of a lot are printed by one Chromium run: hundreds of separate runs would
    outlast the request, a single one for everybody could exceed the limit of one print.
    Who was left out, and why, is in ``postal_options.excluded``.
    """
    survey = get_survey(db, survey_id)
    _require_protocol(survey)
    accounts.selected_account(db, credential_id)
    contacts, excluded = _sendable(db, survey_id, contact_ids)
    size = dispatch.MAX_LOT_ITEMS
    groups = [contacts[start : start + size] for start in range(0, len(contacts), size)]
    lots = []
    for number, group in enumerate(groups, start=1):
        pairs = list(
            zip(group, split_letters(render_letters(survey, group), len(group)), strict=True)
        )
        lot = dispatch.open_lot(
            db,
            title=f"{survey.title[:TITLE_LIMIT]} - lettere {number}/{len(groups)}",
            credential_id=credential_id,
            actor_id=actor_id,
            options={
                "product": LETTERA_ONLINE,
                "source": SOURCE,
                "survey_id": str(survey_id),
                "excluded": excluded,
            },
        )
        lots.append(
            dispatch.fill_lot(
                db,
                lot,
                lambda lot=lot, pairs=pairs: [_new_item(lot, *pair) for pair in pairs],
                actor_id=actor_id,
                conflict="Una persona ha già una lettera attiva o spedita in questa indagine",
            )
        )
    return lots
