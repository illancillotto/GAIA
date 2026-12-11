"""Staging, provenance and atomic/idempotent import confirmation."""

from collections import Counter
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import String, cast, func, select
from sqlalchemy.orm import Session

from app.modules.ruolo.notice_import_models import NoticeImportBatch, NoticeImportRow
from app.modules.ruolo.notice_import_schemas import ImportRowFilters, ImportSnapshot
from app.modules.ruolo.notice_register_api_schemas import Pagination
from app.modules.ruolo.services.notice_import_excel import digest
from app.modules.ruolo.services.notice_import_rows import classify_row, publish_row
from app.modules.ruolo.services.notice_register import RegisterConflict, RegisterNotFound


def row_summary(summary: dict, rows) -> dict:
    """Recount anomalies only where the preview shows them: matching can change them."""
    counts = {"outcomes": dict(Counter(row.outcome for row in rows))}
    if "anomalies" in summary:
        names = Counter(name for row in rows for name in row.anomalies)
        counts["anomalies"] = dict(names.most_common())
    return {**summary, **counts}


def require_batch(db: Session, batch_id: UUID, *, lock: bool = False):
    query = select(NoticeImportBatch).where(NoticeImportBatch.id == batch_id)
    if lock:
        query = query.with_for_update().execution_options(populate_existing=True)
    batch = db.scalar(query)
    if batch is None:
        raise RegisterNotFound("Importazione non trovata")
    return batch


def stage_import(db: Session, snapshot: ImportSnapshot, actor_id: int):
    checksum = digest(snapshot.content)
    existing = db.scalar(
        select(NoticeImportBatch).where(
            NoticeImportBatch.source == snapshot.source, NoticeImportBatch.digest == checksum
        )
    )
    if existing is not None:
        return existing
    batch = NoticeImportBatch(
        source=snapshot.source,
        digest=checksum,
        filename=snapshot.filename[:255],
        content=snapshot.content,
        parser_version=snapshot.parser_version,
        actor_id=actor_id,
        summary=snapshot.summary,
    )
    db.add(batch)
    db.flush()
    seen = {}
    rows = []
    for values in snapshot.rows:
        row = NoticeImportRow(batch_id=batch.id, **values)
        row.outcome = classify_row(db, batch, row)
        if row.outcome == "new" and row.source_key in seen:
            row.outcome = "duplicate" if seen[row.source_key] == row.fingerprint else "conflict"
        seen.setdefault(row.source_key, row.fingerprint)
        rows.append(row)
        db.add(row)
    batch.summary = row_summary(snapshot.summary, rows)
    db.flush()
    return batch


def confirm_import(db: Session, batch_id: UUID, checksum: str, actor_id: int, reason: str):
    batch = require_batch(db, batch_id, lock=True)
    if checksum != batch.digest:
        raise RegisterConflict("Anteprima non corrispondente al file conservato")
    if batch.status == "confirmed":
        return batch
    batch.confirmed_by, batch.reason = actor_id, reason
    rows = db.scalars(
        select(NoticeImportRow)
        .where(NoticeImportRow.batch_id == batch.id)
        .order_by(NoticeImportRow.row_number)
    ).all()
    for row in rows:
        publish_row(db, batch, row)
    batch.status = "confirmed"
    batch.confirmed_at = datetime.now(UTC)
    batch.summary = row_summary(batch.summary, rows)
    db.flush()
    return batch


def _filter_rows(query, filters: ImportRowFilters):
    if filters.anomaly:
        # The stored list is JSON text: the quotes keep the match on the whole code.
        anomalies = cast(NoticeImportRow.anomalies, String)
        query = query.where(anomalies.contains(f'"{filters.anomaly}"', autoescape=True))
    if filters.review != "all":
        query = query.where(NoticeImportRow.outcome.in_(("conflict", "review")))
        # JSON null and SQL NULL must both count as an unresolved row.
        resolved = NoticeImportRow.resolution["decision"].as_string().is_not(None)
        query = query.where(resolved if filters.review == "resolved" else ~resolved)
    return query


def list_imports(db: Session, pagination: Pagination, batch_id: UUID | None = None):
    model = NoticeImportBatch if batch_id is None else NoticeImportRow
    query = select(model)
    if batch_id is not None:
        require_batch(db, batch_id)
        query = query.where(NoticeImportRow.batch_id == batch_id)
        if isinstance(pagination, ImportRowFilters):
            query = _filter_rows(query, pagination)
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    order = (
        (NoticeImportBatch.created_at.desc(), NoticeImportBatch.id)
        if batch_id is None
        else (NoticeImportRow.row_number,)
    )
    items = db.scalars(
        query.order_by(*order)
        .offset((pagination.page - 1) * pagination.page_size)
        .limit(pagination.page_size)
    ).all()
    return {"items": items, "total": total, **pagination.model_dump()}
