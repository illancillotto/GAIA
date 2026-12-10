"""Where the printed avviso of a confirmed «Crea avviso» draft lives."""

from pathlib import Path

from sqlalchemy.orm import Session

from app.modules.ruolo import tributi_repositories as repo
from app.modules.ruolo.crea_avviso.models import RuoloCreatedNotice
from app.modules.ruolo.models import RuoloTributiReminderBatchItem


def document_path(db: Session, row: RuoloCreatedNotice) -> Path | None:
    """The generated PDF of a confirmed avviso: a NAS path, or a local file that still exists.

    Read straight from the batch item: «Crea avviso» documents are definitive for every
    year, including the years the ordinary reminder flow keeps as private drafts.
    """
    stored = _stored_path(db, row)
    if stored is None:
        return None
    path = Path(stored)
    if repo.is_remote_reminder_document_path(path) or path.is_file():
        return path
    return None


def _stored_path(db: Session, row: RuoloCreatedNotice) -> str | None:
    if row.status != "confirmed" or row.batch_item_id is None:
        return None
    item = db.get(RuoloTributiReminderBatchItem, row.batch_item_id)
    return item.generated_document_path if item is not None else None
