"""Confirmation: re-check the rules under lock, write the avviso, number and print it."""

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.modules.ruolo import tributi_repositories as repo
from app.modules.ruolo.crea_avviso import confirmation_document, confirmation_records, drafts
from app.modules.ruolo.crea_avviso.confirmation_notice import GenerationFailed, generate
from app.modules.ruolo.crea_avviso.errors import Conflict, NotFound
from app.modules.ruolo.crea_avviso.models import RuoloCreatedNotice
from app.modules.ruolo.crea_avviso.schemas import DraftIn, DraftOut

__all__ = ["GenerationFailed", "confirm_draft", "document"]


def confirm_draft(db: Session, draft_id: UUID, *, actor_id: int) -> DraftOut:
    """Flushes only: the caller commits, or rolls back everything if any step fails."""
    row = _locked_draft(db, draft_id)
    out = drafts.preview(db, DraftIn.model_validate(row.input_json), exclude_draft_id=row.id)
    avviso = confirmation_records.write_avviso(db, row, out, actor_id=actor_id)
    item = generate(db, avviso, actor_id=actor_id)
    row.calculation_json = out.model_dump(mode="json")
    row.totale = out.totale
    row.status = "confirmed"
    row.avviso_id = avviso.id
    row.batch_item_id = item.id
    row.notice_number = item.payload_json["notice_number"]
    row.confirmed_by = actor_id
    row.confirmed_at = datetime.now(UTC)
    db.flush()
    return drafts.draft_out(db, row)


def document(db: Session, draft_id: UUID) -> tuple[bytes, str]:
    """PDF bytes and filename of a confirmed avviso; errors.NotFound otherwise."""
    row = db.get(RuoloCreatedNotice, draft_id)
    path = confirmation_document.document_path(db, row) if row is not None else None
    if path is None:
        raise NotFound("Documento dell'avviso non disponibile")
    if not repo.is_remote_reminder_document_path(path):
        return path.read_bytes(), path.name
    try:
        return repo.read_remote_reminder_document(path), path.name
    except Exception as exc:
        raise NotFound("Documento dell'avviso non leggibile dall'archivio NAS") from exc


def _locked_draft(db: Session, draft_id: UUID) -> RuoloCreatedNotice:
    """One confirmation per tax year at a time, then the draft row itself."""
    lock_year(db, drafts.load(db, draft_id).anno_tributario)
    row = drafts.load(db, draft_id, for_update=True)
    if row.status != "draft":
        raise Conflict(f"La bozza non è confermabile: stato {row.status}")
    return row


def lock_year(db: Session, anno: int) -> None:
    """Serialise confirmations of a year on PostgreSQL; SQLite has a single writer anyway."""
    if db.get_bind().dialect.name != "postgresql":
        return
    db.execute(
        text("SELECT pg_advisory_xact_lock(hashtext(:key))"),
        {"key": f"ruolo-crea-avviso:{anno}"},
    )
