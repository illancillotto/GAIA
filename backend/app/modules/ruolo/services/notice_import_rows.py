"""Route each staged row: documents enter the register, events join an act."""

from sqlalchemy.orm import Session

from app.modules.ruolo.notice_import_models import NoticeImportBatch, NoticeImportRow
from app.modules.ruolo.services import notice_import_register as documents
from app.modules.ruolo.services.notice_import_events import (
    EVENT_SOURCES,
    Operator,
    classify_event,
    publish_event,
)


def classify_row(db: Session, batch: NoticeImportBatch, row: NoticeImportRow) -> str:
    if batch.source in EVENT_SOURCES:
        return classify_event(db, batch, row)
    return documents.classify_row(db, batch, row)


def publish_row(db: Session, batch: NoticeImportBatch, row: NoticeImportRow) -> None:
    if batch.source in EVENT_SOURCES:
        publish_event(db, batch, row, Operator(batch.confirmed_by, batch.reason))
    else:
        documents.publish_row(db, batch, row)
