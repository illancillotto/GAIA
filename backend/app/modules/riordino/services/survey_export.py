"""Excel registry of a survey."""

from __future__ import annotations

from collections import defaultdict
from io import BytesIO
from uuid import UUID

from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.styles import Font
from openpyxl.utils import get_column_letter
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.riordino.models import (
    RiordinoSurveyContact,
    RiordinoSurveyContactParcel,
    RiordinoSurveyParcel,
)
from app.modules.riordino.schemas.survey import ContactFilter, ContactRow
from app.modules.riordino.services.survey_access import get_survey, parcel_order
from app.modules.riordino.services.survey_contacts import contact_rows, contacts_query

COLUMNS = (
    ("Cognome / Denominazione", 34),
    ("Nome", 24),
    ("Codice fiscale", 19),
    ("Indirizzo", 38),
    ("CAP", 8),
    ("Comune", 22),
    ("Provincia", 10),
    ("Telefono", 16),
    ("Email", 28),
    ("Particelle", 60),
    ("Selezionato per la lettera", 14),
    ("Deceduto", 10),
    ("Stato lettera", 28),
)
LETTER_LABELS = {
    "address_pending": "Indirizzo da controllare",
    "address_review": "Indirizzo da correggere",
    "address_ok": "Pronta per la bozza",
    "draft_creating": "Bozza in creazione",
    "draft_created": "Bozza in lavorazione su Poste",
    "draft_priced": "Pronta per INVIA",
    "draft_uncertain": "Bozza da controllare su Poste",
    "draft_error": "Bozza non riuscita",
    "draft_missing": "Bozza scaduta o eliminata",
    "cancel_requested": "Bozza da eliminare su Poste",
    "sent": "Spedita",
}
CELL_LIMIT = 32_767


def parcel_label(parcel: RiordinoSurveyParcel) -> str:
    place = f"{parcel.comune} sez. {parcel.sezione}" if parcel.sezione else parcel.comune
    sub = f" sub {parcel.sub}" if parcel.sub else ""
    return f"{place} fg. {parcel.foglio} part. {parcel.particella}{sub}"


def _parcel_texts(db: Session, survey_id: UUID) -> dict[UUID, str]:
    parcels: dict[UUID, list[RiordinoSurveyParcel]] = defaultdict(list)
    for contact_id, parcel in db.execute(
        select(RiordinoSurveyContactParcel.contact_id, RiordinoSurveyParcel)
        .join(
            RiordinoSurveyParcel, RiordinoSurveyParcel.id == RiordinoSurveyContactParcel.parcel_id
        )
        .where(RiordinoSurveyParcel.survey_id == survey_id)
    ):
        parcels[contact_id].append(parcel)
    return {
        contact_id: "; ".join(parcel_label(row) for row in sorted(rows, key=parcel_order))
        for contact_id, rows in parcels.items()
    }


def _yes(value: bool) -> str:
    return "Sì" if value else "No"


def _values(row: ContactRow, parcels: str) -> tuple[str | None, ...]:
    status = row.letter_status or ""
    return (
        row.last_name or row.display_name,
        row.first_name,
        row.tax_code,
        row.address,
        row.cap,
        row.city,
        row.province,
        row.phone,
        row.email,
        parcels[:CELL_LIMIT],
        _yes(row.selected_for_letter),
        _yes(row.deceased),
        LETTER_LABELS.get(status, status),
    )


def contacts_workbook(db: Session, survey_id: UUID, name: ContactFilter) -> bytes:
    get_survey(db, survey_id)
    contacts = db.scalars(
        contacts_query(survey_id, name).order_by(
            RiordinoSurveyContact.display_name, RiordinoSurveyContact.id
        )
    ).all()
    parcels = _parcel_texts(db, survey_id)
    workbook = Workbook(write_only=True)
    sheet = workbook.create_sheet("Anagrafica")
    sheet.freeze_panes = "A2"
    header = []
    for position, (title, width) in enumerate(COLUMNS, start=1):
        sheet.column_dimensions[get_column_letter(position)].width = width
        cell = WriteOnlyCell(sheet, value=title)
        cell.font = Font(bold=True)
        header.append(cell)
    sheet.append(header)
    for row in contact_rows(db, contacts):
        cells = [
            WriteOnlyCell(sheet, value=value) for value in _values(row, parcels.get(row.id, ""))
        ]
        for cell in cells:
            # Pasted text starting with "=" stays text, never a formula.
            cell.data_type = "s"
        sheet.append(cells)
    sheet.auto_filter.ref = f"A1:{get_column_letter(len(COLUMNS))}{len(contacts) + 1}"
    output = BytesIO()
    workbook.save(output)
    return output.getvalue()
