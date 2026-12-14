"""Completion of an existing taxpayer whose codice fiscale, partita IVA or address is missing."""

from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.ruolo.crea_avviso import errors, subjects
from app.modules.ruolo.crea_avviso.schemas import SubjectDetail, SubjectOption, SubjectUpdate
from app.modules.utenze.models import (
    AnagraficaAuditLog,
    AnagraficaCompany,
    AnagraficaPerson,
    AnagraficaSubject,
)
from app.modules.utenze.routes.support import _apply_subject_payload, _create_subject_audit
from app.modules.utenze.services.xlsx_import_service import ANOMALIA_EXTERNAL_ID

IMPORT_ACTION = "xlsx_import_anomaly"
PLACEHOLDER = "da assegnare"
Record = AnagraficaPerson | AnagraficaCompany


def _load(db: Session, subject_id: UUID) -> tuple[AnagraficaSubject, Record | None]:
    subject = db.get(AnagraficaSubject, subject_id)
    if subject is None:
        raise errors.NotFound("Soggetto non trovato", detail={"subject_id": str(subject_id)})
    record = db.get(AnagraficaPerson, subject_id) or db.get(AnagraficaCompany, subject_id)
    return subject, record


def _import_row(db: Session, subject_id: UUID) -> dict[str, Any]:
    """Spreadsheet row that the import could not turn into a person or a company."""
    diff = db.scalar(
        select(AnagraficaAuditLog.diff_json)
        .where(
            AnagraficaAuditLog.subject_id == subject_id,
            AnagraficaAuditLog.action == IMPORT_ACTION,
        )
        .order_by(AnagraficaAuditLog.changed_at)
        .limit(1)
    )
    raw = (diff or {}).get("raw") or {}
    return {key: _text(value) for key, value in raw.items()}


def _text(value: Any) -> str | None:
    text = str(value if value is not None else "").strip()
    return None if text.lower() in ("", PLACEHOLDER) else text


def _suggested(subject: AnagraficaSubject, row: dict[str, Any]) -> SubjectDetail:
    """The codes of the row were refused by the import, so they are not proposed."""
    is_person = bool(row.get("cognome") and row.get("nome"))
    address = (row.get("topon_res"), row.get("indirizzo_res"), row.get("civico_res"))
    return SubjectDetail(
        subject_id=subject.id,
        subject_type="person" if is_person else "company",
        type_locked=False,
        cognome=row.get("cognome") if is_person else None,
        nome=row.get("nome") if is_person else None,
        ragione_sociale=None if is_person else subject.source_name_raw,
        # A street type without the street name is not an address.
        indirizzo=" ".join(filter(None, address)) if row.get("indirizzo_res") else None,
        comune=row.get("citta_res"),
        cap=row.get("cap_res"),
        email=row.get("email"),
        pec=row.get("pec"),
    )


def get_detail(db: Session, subject_id: UUID) -> SubjectDetail:
    """Raise errors.NotFound when the subject does not exist."""
    subject, record = _load(db, subject_id)
    if record is None:
        return _suggested(subject, _import_row(db, subject_id))
    common = {"subject_id": subject.id, "type_locked": True, "cap": record.cap}
    if isinstance(record, AnagraficaPerson):
        return SubjectDetail(
            **common,
            subject_type="person",
            codice_fiscale=record.codice_fiscale,
            cognome=record.cognome,
            nome=record.nome,
            indirizzo=record.indirizzo,
            comune=record.comune_residenza,
            email=record.email,
        )
    return SubjectDetail(
        **common,
        subject_type="company",
        codice_fiscale=record.codice_fiscale,
        partita_iva=record.partita_iva,
        ragione_sociale=record.ragione_sociale,
        indirizzo=record.sede_legale,
        comune=record.comune_sede,
        pec=record.email_pec,
    )


def _refuse_identity_change(record: Record, data: SubjectUpdate) -> None:
    """Type and valid codes identify the avvisi already issued: they are not replaced from here."""
    if isinstance(record, AnagraficaPerson) != (data.subject_type == "person"):
        raise errors.Invalid("Il tipo di soggetto non si può cambiare da qui")
    for field, label in (
        ("codice_fiscale", "Il codice fiscale"),
        ("partita_iva", "La partita IVA"),
    ):
        current = (getattr(record, field, None) or "").replace(" ", "").upper()
        new = getattr(data, field)
        if field == "codice_fiscale" and data.codice_provvisorio:
            new = current if subjects.is_provisional(current) else subjects.PROVISIONAL_PREFIX
        if new and current and new != current and subjects._valid_tax_code(current):
            raise errors.Invalid(
                f"{label} {current} è già valido in anagrafica: correggilo da Utenze"
            )


def _merged(record: Record | None, payload: Any) -> Any:
    """Fields left empty or not handled by the form keep the value already in anagrafica."""
    if payload is None or record is None:
        return payload
    kept = {
        field: getattr(record, field)
        for field, value in payload.model_dump().items()
        if value is None
    }
    return payload.model_copy(update=kept)


def _identify(db: Session, subject: AnagraficaSubject, data: SubjectUpdate) -> None:
    """First identification of an unknown subject; a NAS folder already linked is kept."""
    subject.subject_type = data.subject_type
    subject.source_name_raw = subjects._source_name(data)
    subject.requires_review = False
    if subject.source_external_id == ANOMALIA_EXTERNAL_ID:
        subject.source_external_id = None  # Utenze shows this marker as «Anomalia».
    if subject.nas_folder_path is None:
        subject.nas_folder_path, subject.nas_folder_letter = subjects._nas_folder(
            db, subject.source_name_raw
        )


def complete_subject(
    db: Session, subject_id: UUID, data: SubjectUpdate, *, actor_id: int
) -> SubjectOption:
    """Fill in an existing subject with audit; flushes, caller commits.

    Raise errors.Invalid on wrong codes or on a change of type, errors.Conflict with
    detail={"subject_id": ...} when another subject already owns the codes."""
    subject, record = _load(db, subject_id)
    before = get_detail(db, subject_id)
    if record is not None:
        _refuse_identity_change(record, data)
    subjects._validate_codes(data)
    subjects._refuse_duplicates(db, data, exclude=subject_id)
    data = subjects.with_provisional_code(db, data, getattr(record, "codice_fiscale", None))
    if record is None:
        _identify(db, subject, data)
    person, company = (_merged(record, payload) for payload in subjects._payloads(data))
    _apply_subject_payload(db, subject, data.subject_type, person, company)
    _create_subject_audit(
        db,
        subject_id,
        actor_id,
        "manual_updated",
        {
            "origin": "ruolo_crea_avviso",
            "identified": record is None,
            "before": before.model_dump(mode="json"),
            "after": get_detail(db, subject_id).model_dump(mode="json"),
        },
    )
    return subjects.get_subject_option(db, subject_id)
