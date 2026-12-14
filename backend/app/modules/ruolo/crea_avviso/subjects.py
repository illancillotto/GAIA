"""Taxpayer of a hand-made avviso: an anagrafica subject, found or created."""

from uuid import UUID

from sqlalchemy import and_, case, func, or_, select
from sqlalchemy.orm import Session

from app.modules.catasto.services.validation import _check_digit_piva, _is_valid_cf_checksum
from app.modules.ruolo.crea_avviso import errors
from app.modules.ruolo.crea_avviso.schemas import SubjectCreate, SubjectOption
from app.modules.utenze.models import (
    AnagraficaCompany,
    AnagraficaPerson,
    AnagraficaSubject,
    AnagraficaSubjectStatus,
)
from app.modules.utenze.routes.support import _apply_subject_payload, _create_subject_audit
from app.modules.utenze.schemas import AnagraficaCompanyPayload, AnagraficaPersonPayload
from app.modules.utenze.services.nas_path_service import canonical_subject_nas_folder_path

MIN_QUERY_LENGTH = 3
SOURCE_SYSTEM = "gaia"
# Fictitious codice fiscale of a person without one, unique per subject: never a valid CF
# (letters where a real one has the birth year), so notices stay tied to their avviso and
# the real code can replace it later.
PROVISIONAL_PREFIX = "CODFISCASS"
PROVISIONAL_DIGITS = 6
_PROVISIONAL_LOCK = 0x6A1A_C0DE


def _subject_rows():
    return (
        select(AnagraficaSubject, AnagraficaPerson, AnagraficaCompany)
        .outerjoin(AnagraficaPerson, AnagraficaPerson.subject_id == AnagraficaSubject.id)
        .outerjoin(AnagraficaCompany, AnagraficaCompany.subject_id == AnagraficaSubject.id)
    )


def _token_filter(token: str):
    term = f"%{token}%"
    columns = (
        AnagraficaSubject.source_name_raw,
        AnagraficaPerson.cognome,
        AnagraficaPerson.nome,
        AnagraficaPerson.codice_fiscale,
        AnagraficaCompany.ragione_sociale,
        AnagraficaCompany.partita_iva,
        AnagraficaCompany.codice_fiscale,
    )
    return or_(*(func.lower(func.coalesce(column, "")).like(term) for column in columns))


def _to_option(
    subject: AnagraficaSubject,
    person: AnagraficaPerson | None,
    company: AnagraficaCompany | None,
) -> SubjectOption:
    if person is not None:
        return SubjectOption(
            subject_id=subject.id,
            subject_type=subject.subject_type,
            codice_fiscale=person.codice_fiscale,
            partita_iva=None,
            display_name=f"{person.cognome} {person.nome}".strip().upper(),
            indirizzo=person.indirizzo,
            comune=person.comune_residenza,
            cap=person.cap,
        )
    if company is not None:
        return SubjectOption(
            subject_id=subject.id,
            subject_type=subject.subject_type,
            codice_fiscale=company.codice_fiscale,
            partita_iva=company.partita_iva,
            display_name=company.ragione_sociale,
            indirizzo=company.sede_legale,
            comune=company.comune_sede,
            cap=company.cap,
        )
    return SubjectOption(
        subject_id=subject.id,
        subject_type=subject.subject_type,
        codice_fiscale=None,
        partita_iva=None,
        display_name=subject.source_name_raw,
        indirizzo=None,
        comune=None,
        cap=None,
    )


def search_subjects(db: Session, q: str, *, limit: int = 20) -> list[SubjectOption]:
    """Search by codice fiscale, partita IVA or name (min 3 chars, else []).

    Subjects without person and company data, still to be completed, come last."""
    text = (q or "").strip().lower()
    if len(text) < MIN_QUERY_LENGTH:
        return []
    query = _subject_rows()
    for token in text.split():
        query = query.where(_token_filter(token))
    incomplete = and_(AnagraficaPerson.subject_id.is_(None), AnagraficaCompany.subject_id.is_(None))
    query = query.order_by(
        case((incomplete, 1), else_=0),
        func.coalesce(
            AnagraficaPerson.cognome,
            AnagraficaCompany.ragione_sociale,
            AnagraficaSubject.source_name_raw,
        ),
        AnagraficaPerson.nome,
    ).limit(limit)
    return [_to_option(*row) for row in db.execute(query).all()]


def get_subject_option(db: Session, subject_id: UUID) -> SubjectOption:
    """Raise errors.NotFound when the subject does not exist."""
    row = db.execute(_subject_rows().where(AnagraficaSubject.id == subject_id)).first()
    if row is None:
        raise errors.NotFound("Soggetto non trovato", detail={"subject_id": str(subject_id)})
    return _to_option(*row)


def _valid_tax_code(code: str) -> bool:
    return _check_digit_piva(code) if code.isdigit() else _is_valid_cf_checksum(code)


def _validate_codes(data: SubjectCreate) -> None:
    cf = data.codice_fiscale
    if cf is not None and not _valid_tax_code(cf):
        raise errors.Invalid(f"Codice fiscale {cf} non valido: carattere di controllo errato")
    if data.partita_iva is not None and not _check_digit_piva(data.partita_iva):
        raise errors.Invalid(
            f"Partita IVA {data.partita_iva} non valida: cifra di controllo errata"
        )


def is_provisional(code: str | None) -> bool:
    text = (code or "").strip().upper()
    digits = text.removeprefix(PROVISIONAL_PREFIX)
    return (
        text.startswith(PROVISIONAL_PREFIX)
        and len(digits) == PROVISIONAL_DIGITS
        and digits.isdigit()
    )


def next_provisional_code(db: Session) -> str:
    """Next free GAIA code; a transaction lock serializes concurrent assignments on PostgreSQL."""
    if db.get_bind().dialect.name == "postgresql":
        db.execute(select(func.pg_advisory_xact_lock(_PROVISIONAL_LOCK)))
    pattern = f"{PROVISIONAL_PREFIX}{'_' * PROVISIONAL_DIGITS}"
    used = [
        code
        for column in (AnagraficaPerson.codice_fiscale, AnagraficaCompany.codice_fiscale)
        for code in db.scalars(select(column).where(func.upper(column).like(pattern)))
    ]
    last = max(
        (int(code[len(PROVISIONAL_PREFIX) :]) for code in used if is_provisional(code)), default=0
    )
    return f"{PROVISIONAL_PREFIX}{last + 1:0{PROVISIONAL_DIGITS}d}"


def with_provisional_code(db: Session, data: SubjectCreate, current: str | None = None):
    """The form data with its provisional code: the one already assigned, else a new one."""
    if not data.codice_provvisorio:
        return data
    code = current if is_provisional(current) else next_provisional_code(db)
    return data.model_copy(update={"codice_fiscale": code})


def _normalized(column):
    return func.upper(func.replace(func.coalesce(column, ""), " ", ""))


def _find_duplicate(db: Session, code: str, exclude: UUID | None) -> UUID | None:
    for column, owner in (
        (AnagraficaPerson.codice_fiscale, AnagraficaPerson.subject_id),
        (AnagraficaCompany.codice_fiscale, AnagraficaCompany.subject_id),
        (AnagraficaCompany.partita_iva, AnagraficaCompany.subject_id),
    ):
        query = select(owner).where(_normalized(column) == code).limit(1)
        if exclude is not None:
            query = query.where(owner != exclude)
        found = db.scalar(query)
        if found is not None:
            return found
    return None


def _refuse_duplicates(db: Session, data: SubjectCreate, *, exclude: UUID | None = None) -> None:
    labels = (("codice fiscale", data.codice_fiscale), ("partita IVA", data.partita_iva))
    for label, code in labels:
        existing = code and _find_duplicate(db, code.replace(" ", "").upper(), exclude)
        if existing:
            raise errors.Conflict(
                f"Esiste gia un soggetto con {label} {code}",
                detail={"subject_id": str(existing)},
            )


def _source_name(data: SubjectCreate) -> str:
    if data.subject_type == "person":
        return f"{data.cognome} {data.nome}".upper()
    return str(data.ragione_sociale).upper()


def _nas_folder(db: Session, source_name: str) -> tuple[str | None, str | None]:
    """Canonical NAS folder, dropped when a homonym already owns it (unique path)."""
    letter = next((char for char in source_name if char.isalpha()), None)
    path = canonical_subject_nas_folder_path(source_name_raw=source_name, nas_folder_letter=letter)
    if path is not None:
        taken = db.scalar(
            select(AnagraficaSubject.id).where(AnagraficaSubject.nas_folder_path == path).limit(1)
        )
        path = None if taken is not None else path
    return path, letter


def _payloads(data: SubjectCreate):
    if data.subject_type == "person":
        person = AnagraficaPersonPayload(
            cognome=data.cognome,
            nome=data.nome,
            codice_fiscale=data.codice_fiscale,
            indirizzo=data.indirizzo,
            comune_residenza=data.comune,
            cap=data.cap,
            email=data.email or data.pec,
        )
        return person, None
    company = AnagraficaCompanyPayload(
        ragione_sociale=data.ragione_sociale,
        partita_iva=data.partita_iva,
        codice_fiscale=data.codice_fiscale,
        sede_legale=data.indirizzo,
        comune_sede=data.comune,
        cap=data.cap,
        email_pec=data.pec or data.email,
    )
    return None, company


def create_subject(db: Session, data: SubjectCreate, *, actor_id: int) -> SubjectOption:
    """Validate CF/P.IVA check digits (errors.Invalid), refuse duplicates (errors.Conflict
    with detail={"subject_id": ...}), create the subject with audit; flushes, caller commits."""
    _validate_codes(data)
    _refuse_duplicates(db, data)
    data = with_provisional_code(db, data)
    source_name = _source_name(data)
    nas_path, letter = _nas_folder(db, source_name)
    subject = AnagraficaSubject(
        subject_type=data.subject_type,
        status=AnagraficaSubjectStatus.ACTIVE.value,
        source_system=SOURCE_SYSTEM,
        source_name_raw=source_name,
        nas_folder_path=nas_path,
        nas_folder_letter=letter,
        requires_review=False,
    )
    db.add(subject)
    db.flush()
    person, company = _payloads(data)
    _apply_subject_payload(db, subject, data.subject_type, person, company)
    _create_subject_audit(
        db,
        subject.id,
        actor_id,
        "manual_created",
        {
            "subject_type": data.subject_type,
            "source_name_raw": source_name,
            "origin": "ruolo_crea_avviso",
            "codice_provvisorio": data.codice_provvisorio,
        },
    )
    return get_subject_option(db, subject.id)


def tax_key(subject: SubjectOption) -> str | None:
    """Upper-cased codice fiscale, else partita IVA: the key of the one-avviso-per-year rule."""
    for code in (subject.codice_fiscale, subject.partita_iva):
        normalized = (code or "").replace(" ", "").upper()
        if normalized:
            return normalized
    return None
