"""Yearly configuration: creation in any order, selective copy, edits and verification."""

from uuid import UUID

from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import Session

from app.modules.ruolo.scarichi import schemas
from app.modules.ruolo.scarichi.common import Conflict, audit, change, fields, lock_year, require
from app.modules.ruolo.scarichi.models import (
    ScarichiArea,
    ScarichiAudit,
    ScarichiImport,
    ScarichiIndex,
    ScarichiPayer,
    ScarichiRun,
    ScarichiYear,
)
from app.modules.utenze.models import AnagraficaCompany, AnagraficaPerson

YEAR_FIELDS = (
    "year",
    "closed",
    "amount",
    "amount_source",
    "act_reference",
    "notice_text",
    "notice_text_ente",
    "notice_text_privato",
    "payment_text",
    "notices_cleared",
    "clearance_note",
    "scope",
)
PAYER_FIELDS = (
    "tax_code",
    "name",
    "subject_id",
    "pec",
    "address",
    "city",
    "cap",
    "province",
    "second_name",
    "second_address",
    "second_city",
    "second_cap",
    "second_province",
    "hold_reason",
    "requested_amount",
    "requested_reference",
    "category",
    "private",
)
AREA_FIELDS = (
    "id",
    "tax_code",
    "category",
    "basin",
    "name",
    "surface",
    "municipality",
    "references",
    "provenance",
    "source_year",
    "source_row",
    "verified",
    "excluded_reason",
)
RUN_FIELDS = (
    "id",
    "year",
    "version",
    "status",
    "rules_version",
    "input_hash",
    "amount",
    "weighted_total",
    "allocated",
    "anomalies",
    "reconciliation",
    "note",
    "created_at",
)
COPIED = {"indexes": ScarichiIndex, "areas": ScarichiArea, "payers": ScarichiPayer}


def count(db: Session, model, *where) -> int:
    return db.scalar(select(func.count()).select_from(model).where(*where))


def create(db: Session, year: int, actor_id: int) -> dict:
    if db.get(ScarichiYear, year):
        raise Conflict(f"Annualità {year} già presente")
    db.add(ScarichiYear(year=year, closed=False, notices_cleared=False))
    db.flush()
    audit(db, actor_id, "create", "year", year=year)
    return summary(db, year)


def summary(db: Session, year: int) -> dict:
    record = require(db, ScarichiYear, year, "Annualità")
    surface = select(func.sum(ScarichiArea.surface)).where(
        ScarichiArea.year == year, ScarichiArea.excluded_reason.is_(None)
    )
    runs = db.scalars(
        select(ScarichiRun).where(ScarichiRun.year == year).order_by(ScarichiRun.version.desc())
    ).all()
    approved = next((run for run in runs if run.status == "approved"), None)
    return {
        **fields(record, *YEAR_FIELDS),
        "areas": count(db, ScarichiArea, ScarichiArea.year == year),
        "unverified": count(
            db, ScarichiArea, ScarichiArea.year == year, ScarichiArea.verified.is_(False)
        )
        + count(db, ScarichiIndex, ScarichiIndex.year == year, ScarichiIndex.verified.is_(False)),
        "surface": str(db.scalar(surface) or 0),
        **_payer_counts(db, year),
        "runs": [fields(run, "id", "version", "status", "amount", "allocated") for run in runs],
        "approved_run_id": str(approved.id) if approved else None,
    }


def _payer_counts(db: Session, year: int) -> dict:
    """All payers, those on hold and those not yet classified as Comune, ente or privato."""
    where = ScarichiPayer.year == year
    return {
        "payers": count(db, ScarichiPayer, where),
        "held": count(db, ScarichiPayer, where, ScarichiPayer.hold_reason.is_not(None)),
        "unclassified": count(db, ScarichiPayer, where, ScarichiPayer.category.is_(None)),
    }


def listing(db: Session) -> dict:
    years = db.scalars(select(ScarichiYear.year).order_by(ScarichiYear.year.desc())).all()
    return {"items": [summary(db, year) for year in years]}


def detail(db: Session, year: int) -> dict:
    payers = db.scalars(
        select(ScarichiPayer).where(ScarichiPayer.year == year).order_by(ScarichiPayer.name)
    )
    indexes = db.scalars(
        select(ScarichiIndex)
        .where(ScarichiIndex.year == year)
        .order_by(ScarichiIndex.kind, ScarichiIndex.code)
    )
    imports = db.scalars(select(ScarichiImport).where(ScarichiImport.year == year))
    return {
        **summary(db, year),
        "indexes": [fields(i, "kind", "code", "value", "source", "verified") for i in indexes],
        "payer_rows": [fields(payer, *PAYER_FIELDS) for payer in payers],
        "imports": [fields(i, "id", "filename", "sha256", "status", "created_at") for i in imports],
    }


def update_year(db: Session, year: int, body: schemas.YearUpdate, actor_id: int) -> dict:
    values = body.model_dump(exclude_unset=True, exclude={"reason"})
    record = lock_year(db, year, editable=values.get("closed") is not False)
    if None in (values.get("closed", 0), values.get("scope", 0)):
        raise Conflict("Stato dell'annualità non valido")
    change(db, record, values, actor_id, "year", body.reason)
    return summary(db, year)


def classify(db: Session, year: int, body: schemas.ClassificationInput, actor_id: int) -> dict:
    """Comune, ente or privato is an operator decision: GAIA only records it.

    A payer keeps its nature from year to year, so the decision also reaches the open
    years where the same payer is still unclassified or had the same earlier decision.
    """
    lock_year(db, year)
    open_years = select(ScarichiYear.year).where(
        ScarichiYear.year != year, ScarichiYear.closed.is_(False)
    )
    others = [
        lock_year(db, other).year for other in db.scalars(open_years.order_by(ScarichiYear.year))
    ]
    for item in body.items:
        record = require(db, ScarichiPayer, (year, item.tax_code), "Contribuente")
        previous = record.category
        rows = [record] + [
            row
            for other in others
            if (row := db.get(ScarichiPayer, (other, item.tax_code)))
            and row.category in (None, previous)
        ]
        for row in rows:
            values = {"category": item.category, "private": item.category == "privato"}
            change(db, row, values, actor_id, f"payer:{item.tax_code}", body.reason)
    return summary(db, year)


def clear_notices(db: Session, year: int, body: schemas.ClearanceInput, actor_id: int) -> dict:
    """Records the office decision; GAIA does not assess whether a claim is still due."""
    values = {"notices_cleared": body.cleared, "clearance_note": body.note}
    change(db, lock_year(db, year), values, actor_id, "clearance", body.note)
    return summary(db, year)


def _clone(record, year: int, source_year: int):
    values = {c.key: getattr(record, c.key) for c in type(record).__table__.columns}
    values["year"] = year
    if isinstance(record, ScarichiPayer):
        # Holds and past requests belong to their own year.
        values.update(hold_reason=None, requested_amount=None, requested_reference=None)
        return ScarichiPayer(**values)
    values["verified"] = False
    if isinstance(record, ScarichiIndex):
        values["source"] = f"Copiato dal {source_year}, da verificare"
        return ScarichiIndex(**values)
    for name in ("id", "import_id", "source_row"):
        values.pop(name)
    return ScarichiArea(**{**values, "provenance": "COPIED_FROM_YEAR", "source_year": source_year})


def copy(db: Session, year: int, body: schemas.CopyInput, actor_id: int) -> dict:
    """Copies structure, forwards or backwards. Amounts and acts are never inherited."""
    lock_year(db, year)
    require(db, ScarichiYear, body.source_year, "Annualità di origine")
    for part in sorted(body.parts):
        model = COPIED[part]
        if count(db, model, model.year == year):
            raise Conflict(f"L'annualità {year} contiene già dati: {part}")
        rows = db.scalars(select(model).where(model.year == body.source_year)).all()
        if not rows:
            raise Conflict(f"L'annualità {body.source_year} non contiene dati: {part}")
        db.add_all([_clone(row, year, body.source_year) for row in rows])
    db.flush()
    after = {"source_year": body.source_year, "parts": sorted(body.parts)}
    audit(db, actor_id, "copy", "year", year=year, after=after)
    return summary(db, year)


def verify(db: Session, year: int, reason: str, actor_id: int) -> dict:
    lock_year(db, year)
    for model in (ScarichiArea, ScarichiIndex):
        db.execute(update(model).where(model.year == year).values(verified=True))
    audit(db, actor_id, "verify", "year", year=year, reason=reason)
    return summary(db, year)


def save_index(db: Session, year: int, body: schemas.IndexInput, actor_id: int) -> dict:
    lock_year(db, year)
    record = db.get(ScarichiIndex, (year, body.kind, body.code))
    entity = f"index:{body.kind}:{body.code}"[:80]
    if record is None:
        record = ScarichiIndex(year=year, verified=False, **body.model_dump())
        db.add(record)
        audit(db, actor_id, "create", entity, year=year, after={"value": str(body.value)})
    elif change(
        db,
        record,
        {"value": body.value, "source": body.source},
        actor_id,
        entity,
        body.source,
    ):
        record.verified = False
    db.flush()
    return fields(record, "kind", "code", "value", "source", "verified")


def find_subject(db: Session, code: str) -> UUID | None:
    """Exact fiscal identity only; an ambiguous match stays unlinked."""
    company = select(AnagraficaCompany.subject_id).where(
        or_(AnagraficaCompany.partita_iva == code, AnagraficaCompany.codice_fiscale == code)
    )
    person = select(AnagraficaPerson.subject_id).where(AnagraficaPerson.codice_fiscale == code)
    found = set(db.scalars(company)) | set(db.scalars(person))
    return found.pop() if len(found) == 1 else None


def save_payer(
    db: Session, year: int, tax_code: str, body: schemas.PayerInput, actor_id: int
) -> dict:
    lock_year(db, year)
    record = db.get(ScarichiPayer, (year, tax_code))
    values = body.model_dump(exclude_unset=True, exclude={"reason"})
    entity = f"payer:{tax_code}"
    if record is None:
        record = ScarichiPayer(
            year=year, tax_code=tax_code, subject_id=find_subject(db, tax_code), **values
        )
        db.add(record)
        audit(db, actor_id, "create", entity, year=year, reason=body.reason)
    else:
        change(db, record, values, actor_id, entity, body.reason)
    db.flush()
    return fields(record, *PAYER_FIELDS)


def areas(db: Session, year: int, q: str, page: int, page_size: int) -> dict:
    where = [ScarichiArea.year == year]
    if q:
        columns = ("tax_code", "name", "category", "basin", "municipality")
        where.append(
            or_(*(getattr(ScarichiArea, c).icontains(q, autoescape=True) for c in columns))
        )
    query = (
        select(ScarichiArea)
        .where(*where)
        .order_by(ScarichiArea.tax_code, ScarichiArea.name, ScarichiArea.id)
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    return {
        "items": [fields(area, *AREA_FIELDS) for area in db.scalars(query)],
        "total": count(db, ScarichiArea, *where),
    }


def save_area(
    db: Session, year: int, area_id: UUID | None, body: schemas.AreaInput, actor_id: int
) -> dict:
    lock_year(db, year)
    values = body.model_dump(exclude={"reason"})
    if db.get(ScarichiPayer, (year, body.tax_code)) is None:
        raise Conflict(f"Contribuente {body.tax_code} assente nel {year}")
    if area_id is None:
        record = ScarichiArea(year=year, verified=False, references={}, **values)
        db.add(record)
        db.flush()
        audit(db, actor_id, "create", f"area:{record.id}", year=year, reason=body.reason)
    else:
        record = require(db, ScarichiArea, area_id, "Superficie")
        if record.year != year:
            raise Conflict("La superficie appartiene a un'altra annualità")
        if change(db, record, values, actor_id, f"area:{area_id}", body.reason):
            record.verified = False
    db.flush()
    return fields(record, *AREA_FIELDS)


def history(db: Session, year: int, page: int, page_size: int) -> dict:
    where = ScarichiAudit.year == year
    rows = db.scalars(
        select(ScarichiAudit)
        .where(where)
        .order_by(ScarichiAudit.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    names = ("id", "action", "entity", "before", "after", "reason", "actor_id", "created_at")
    return {"items": [fields(r, *names) for r in rows], "total": count(db, ScarichiAudit, where)}
