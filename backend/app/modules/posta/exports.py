"""ZIP with the original messages and an index that opens in Excel."""

import csv
import io
import os
import tempfile
import zipfile

from fastapi import HTTPException
from sqlalchemy import func, select

from . import storage
from .access import Viewer
from .models import PostaMailbox, PostaMessage
from .schemas import ExportRequest, safe_filename
from .search import query
from .settings import EXPORT_MAX_BYTES, EXPORT_MAX_MESSAGES
from .sync import ROME

HEADER = ["File", "Casella", "Data", "Verso", "Mittente", "Destinatari", "Oggetto", "Allegati"]


def _cell(value: str) -> str:
    """A subject starting with = or + must stay text when opened in Excel."""
    return f"'{value}" if value[:1] in {"=", "+", "-", "@", "\t"} else value


def _statement(viewer: Viewer, request: ExportRequest):
    statement = query(viewer, request)
    return statement.where(PostaMessage.id.in_(request.ids)) if request.ids else statement


def _check_size(viewer: Viewer, statement) -> None:
    rows = statement.subquery()
    count, size = viewer.db.execute(
        select(func.count(), func.coalesce(func.sum(rows.c.size), 0)).select_from(rows)
    ).one()
    if not count:
        raise HTTPException(404, "Nessun messaggio da esportare")
    if count > EXPORT_MAX_MESSAGES or size > EXPORT_MAX_BYTES:
        raise HTTPException(
            422,
            f"Troppi messaggi da esportare insieme ({count}): restringere la ricerca a un massimo "
            f"di {EXPORT_MAX_MESSAGES} messaggi e {EXPORT_MAX_BYTES // 1024**2} MB",
        )


def _row(name: str, message: PostaMessage, mailboxes: dict) -> list[str]:
    values = [
        name,
        mailboxes[message.mailbox_id],
        message.sent_at.astimezone(ROME).strftime("%d/%m/%Y %H:%M"),
        "inviata" if message.direction == "out" else "ricevuta",
        message.sender,
        message.recipients,
        message.subject,
        str(message.attachment_count),
    ]
    return [_cell(value) for value in values]


def build(viewer: Viewer, request: ExportRequest) -> tuple[str, int]:
    """Path of a temporary file, to be removed by the caller after sending it."""
    statement = _statement(viewer, request)
    _check_size(viewer, statement)
    mailboxes = dict(viewer.db.execute(select(PostaMailbox.id, PostaMailbox.address)).all())
    messages = viewer.db.scalars(statement.order_by(PostaMessage.sent_at, PostaMessage.id)).all()
    index = io.StringIO()
    writer = csv.writer(index, delimiter=";")
    writer.writerow(HEADER)
    handle, path = tempfile.mkstemp(prefix="gaia-posta-", suffix=".zip")
    try:
        with (
            os.fdopen(handle, "wb") as target,
            zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as archive,
        ):
            for number, message in enumerate(messages, 1):
                day = message.sent_at.astimezone(ROME).strftime("%Y-%m-%d")
                subject = safe_filename(message.subject, 80)
                name = f"{number:04d}_{day}_{subject}.eml"
                archive.writestr(name, storage.load(message.mailbox_id, message.sha256))
                writer.writerow(_row(name, message, mailboxes))
            archive.writestr("indice.csv", "\ufeff" + index.getvalue())
    except BaseException:
        os.unlink(path)
        raise
    return path, len(messages)
