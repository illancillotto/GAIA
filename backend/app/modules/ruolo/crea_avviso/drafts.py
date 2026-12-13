"""Draft lifecycle of «Crea avviso»: validate, save, update, discard, read."""

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.modules.ruolo.crea_avviso import (
    calculation,
    confirmation_document,
    eligibility,
    rates,
    subjects,
)
from app.modules.ruolo.crea_avviso.errors import Conflict, Invalid, NotFound
from app.modules.ruolo.crea_avviso.models import RuoloCreatedNotice
from app.modules.ruolo.crea_avviso.schemas import (
    DraftIn,
    DraftOut,
    DraftSummary,
    ParcelOption,
    SubjectOption,
)
from app.modules.ruolo.models import RuoloAvviso

DUPLICATE_MESSAGE = "Esiste già una bozza o un avviso creato per il contribuente in quell'anno"


def preview(db: Session, data: DraftIn, *, exclude_draft_id: UUID | None = None) -> DraftOut:
    """All rules checked (errors.Conflict / Invalid / NotFound); nothing written."""
    anno = data.anno_tributario
    subject = subjects.get_subject_option(db, data.subject_id)
    _check_subject_year(db, _tax_key(subject), anno, exclude_draft_id)
    rate = rates.get_rate(db, anno)
    if rate is None:
        raise Invalid(f"Aliquote dell'anno {anno} non configurate")
    if rate.aliquota_0985 is None:
        raise Invalid(f"Aliquota 0985 dell'anno {anno} non configurata")
    parcels = eligibility.load_parcels(db, anno, [line.cat_particella_id for line in data.lines])
    _check_parcels(db, anno, parcels, exclude_draft_id)
    return calculation.compute(
        anno=anno, subject=subject, rate=rate, lines=data.lines, parcels=parcels
    )


def create_draft(db: Session, data: DraftIn, *, actor_id: int) -> DraftOut:
    out = preview(db, data)
    row = RuoloCreatedNotice(status="draft", created_by=actor_id)
    _apply(row, data, out)
    _save(db, row, add=True)
    return draft_out(db, row)


def update_draft(db: Session, draft_id: UUID, data: DraftIn, *, actor_id: int) -> DraftOut:
    """Replace input and amounts of a draft; ``actor_id`` is kept for the API contract."""
    row = _editable(db, draft_id)
    out = preview(db, data, exclude_draft_id=row.id)
    _apply(row, data, out)
    _save(db, row, add=False)
    return draft_out(db, row)


def discard_draft(db: Session, draft_id: UUID, *, actor_id: int) -> DraftOut:
    row = _editable(db, draft_id)
    row.status = "discarded"
    db.flush()
    return draft_out(db, row)


def get_draft(db: Session, draft_id: UUID) -> DraftOut:
    return draft_out(db, load(db, draft_id))


def list_drafts(
    db: Session, *, status: str | None = None, anno: int | None = None, limit: int = 100
) -> list[DraftSummary]:
    query = select(RuoloCreatedNotice).order_by(RuoloCreatedNotice.created_at.desc())
    if status is not None:
        query = query.where(RuoloCreatedNotice.status == status)
    if anno is not None:
        query = query.where(RuoloCreatedNotice.anno_tributario == anno)
    return [_summary(row) for row in db.scalars(query.limit(limit))]


def load(db: Session, draft_id: UUID, *, for_update: bool = False) -> RuoloCreatedNotice:
    query = select(RuoloCreatedNotice).where(RuoloCreatedNotice.id == draft_id)
    if for_update:
        query = query.with_for_update().execution_options(populate_existing=True)
    row = db.scalar(query)
    if row is None:
        raise NotFound("Bozza non trovata")
    return row


def draft_out(db: Session, row: RuoloCreatedNotice) -> DraftOut:
    """The saved calculation with the draft's own state on top."""
    avviso = db.get(RuoloAvviso, row.avviso_id) if row.avviso_id else None
    return DraftOut.model_validate(
        {
            **row.calculation_json,
            "id": row.id,
            "status": row.status,
            "avviso_id": row.avviso_id,
            "codice_cnc": avviso.codice_cnc if avviso else None,
            "notice_number": row.notice_number,
            "batch_item_id": row.batch_item_id,
            "document_available": confirmation_document.document_path(db, row) is not None,
            "created_by": row.created_by,
            "created_at": row.created_at,
            "confirmed_at": row.confirmed_at,
        }
    )


def _tax_key(subject: SubjectOption) -> str:
    key = subjects.tax_key(subject)
    if key is None:
        raise Invalid("Il soggetto non ha codice fiscale né partita IVA")
    return key


def _check_subject_year(db: Session, key: str, anno: int, exclude_draft_id: UUID | None) -> None:
    check = eligibility.check_subject_year(db, key, anno, exclude_draft_id=exclude_draft_id)
    if not check.allowed:
        message = "; ".join(issue.message for issue in check.issues)
        raise Conflict(
            message or f"Il contribuente ha già un avviso per l'anno {anno}",
            detail={"issues": [issue.model_dump(mode="json") for issue in check.issues]},
        )


def _check_parcels(
    db: Session, anno: int, parcels: dict[UUID, ParcelOption], exclude_draft_id: UUID | None
) -> None:
    conflicts = [
        {"cat_particella_id": str(parcel_id), **conflict.model_dump(mode="json")}
        for parcel_id, parcel in parcels.items()
        for conflict in eligibility.parcel_conflicts(
            db, anno, parcel, exclude_draft_id=exclude_draft_id
        )
    ]
    if conflicts:
        raise Conflict(
            "Alcune particelle sono già a ruolo o in un'altra bozza dell'anno",
            detail={"conflicts": conflicts},
        )


def _apply(row: RuoloCreatedNotice, data: DraftIn, out: DraftOut) -> None:
    row.anno_tributario = data.anno_tributario
    row.subject_id = data.subject_id
    row.codice_fiscale = _tax_key(out.subject)
    row.input_json = data.model_dump(mode="json")
    row.calculation_json = out.model_dump(mode="json")
    row.totale = out.totale


def _save(db: Session, row: RuoloCreatedNotice, *, add: bool) -> None:
    try:
        with db.begin_nested():
            if add:
                db.add(row)
            db.flush()
    except IntegrityError as exc:
        raise Conflict(DUPLICATE_MESSAGE) from exc


def _editable(db: Session, draft_id: UUID) -> RuoloCreatedNotice:
    row = load(db, draft_id, for_update=True)
    if row.status != "draft":
        raise Conflict(f"La bozza non è modificabile: stato {row.status}")
    return row


def _summary(row: RuoloCreatedNotice) -> DraftSummary:
    return DraftSummary(
        id=row.id,
        status=row.status,
        anno_tributario=row.anno_tributario,
        codice_fiscale=row.codice_fiscale,
        display_name=row.calculation_json["subject"]["display_name"],
        totale=row.totale,
        notice_number=row.notice_number,
        avviso_id=row.avviso_id,
        created_at=row.created_at,
        confirmed_at=row.confirmed_at,
    )
