"""HTTP surface of the mail archive. No route talks to the server except the login check."""

import os
from typing import Annotated
from urllib.parse import quote
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from fastapi.responses import FileResponse
from sqlalchemy import select
from starlette.background import BackgroundTask

from . import exports, mailboxes, parser, storage, trash
from .access import Viewer, get_viewer, require_super_admin
from .errors import PostaFailure
from .models import PostaAttachment, PostaEvent, PostaMailbox, PostaMessage
from .schemas import (
    AttachmentView,
    DeleteRequest,
    EventView,
    ExportRequest,
    Grant,
    MailboxAdminView,
    MailboxCreate,
    MailboxUpdate,
    MailboxView,
    MessageDetail,
    MessageList,
    MessageQuery,
    PersonView,
    ReceiptView,
    safe_filename,
)
from .search import search

router = APIRouter(prefix="/posta", tags=["posta"])
Me = Annotated[Viewer, Depends(get_viewer)]
SuperAdmin = [Depends(require_super_admin)]


def _file(content: bytes, filename: str, media_type: str) -> Response:
    """Always a download: content sent by strangers never runs inside GAIA."""
    return Response(
        content,
        media_type=media_type,
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{quote(filename)}",
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
            "Content-Security-Policy": "sandbox",
        },
    )


def _original(message: PostaMessage) -> bytes:
    try:
        return storage.load(message.mailbox_id, message.sha256)
    except PostaFailure as exc:
        raise HTTPException(409, str(exc)) from exc


@router.get("/caselle", response_model=list[MailboxView])
def list_mailboxes(me: Me):
    count = mailboxes.totals(me.db)
    statement = (
        select(PostaMailbox)
        .where(PostaMailbox.id.in_(me.mailbox_ids()))
        .order_by(PostaMailbox.name)
    )
    return [
        MailboxView(
            id=box.id,
            name=box.name,
            address=box.address,
            kind=box.kind,
            messages=count.get(box.id, (0, 0))[0],
            last_sync_at=box.last_sync_at,
            can_delete=me.can_delete(box.id),
        )
        for box in me.db.scalars(statement)
    ]


@router.get("/messaggi", response_model=MessageList)
def list_messages(me: Me, filters: Annotated[MessageQuery, Query()]):
    return search(me, filters)


@router.get("/messaggi/{identity}", response_model=MessageDetail)
def read_message(identity: UUID, me: Me):
    message = me.message(identity)
    detail = MessageDetail.model_validate(message)
    attachments = me.db.scalars(
        select(PostaAttachment)
        .where(PostaAttachment.message_id == message.id)
        .order_by(PostaAttachment.position)
    )
    detail.attachments = [AttachmentView.model_validate(item) for item in attachments]
    same = select(PostaMessage).where(
        PostaMessage.mailbox_id == message.mailbox_id, PostaMessage.deleted_at.is_(None)
    )
    if message.kind == "ricevuta" and message.related_id:
        detail.original_id = me.db.scalar(
            same.where(
                PostaMessage.message_id == message.related_id, PostaMessage.kind != "ricevuta"
            )
            .with_only_columns(PostaMessage.id)
            .limit(1)
        )
    elif message.message_id:
        receipts = me.db.scalars(
            same.where(
                PostaMessage.related_id == message.message_id, PostaMessage.kind == "ricevuta"
            ).order_by(PostaMessage.sent_at)
        )
        detail.receipts = [ReceiptView.model_validate(item) for item in receipts]
    detail.can_delete = me.can_delete(message.mailbox_id)
    me.record("aperto", mailbox_id=message.mailbox_id, message_id=message.id)
    me.db.commit()
    return detail


@router.get("/messaggi/{identity}/html")
def read_html(identity: UUID, me: Me) -> dict[str, str]:
    """Formatted text as received: the page shows it in a frame without scripts or network."""
    raw = _original(me.message(identity))
    try:
        return {"html": parser.parse(raw).html}
    except Exception:  # Unreadable messages are archived too, and have no formatted text.
        return {"html": ""}


@router.get("/messaggi/{identity}/originale")
def download_original(identity: UUID, me: Me):
    message = me.message(identity)
    content = _original(message)
    me.record("scaricato", mailbox_id=message.mailbox_id, message_id=message.id)
    me.db.commit()
    name = f"{safe_filename(message.subject, 100)}.eml"
    return _file(content, name, "message/rfc822")


@router.get("/messaggi/{identity}/allegati/{position}")
def download_attachment(identity: UUID, position: int, me: Me):
    message = me.message(identity)
    if not 1 <= position <= message.attachment_count:
        raise HTTPException(404, "Allegato non trovato")
    item = parser.parse(_original(message)).attachments[position - 1]
    me.record(
        "allegato scaricato",
        mailbox_id=message.mailbox_id,
        message_id=message.id,
        allegato=position,
    )
    me.db.commit()
    media_type = "application/pdf" if item.content.startswith(b"%PDF-") else None
    return _file(
        item.content, safe_filename(item.filename), media_type or "application/octet-stream"
    )


@router.post("/esporta")
def export(body: ExportRequest, me: Me):
    try:
        path, count = exports.build(me, body)
    except PostaFailure as exc:
        raise HTTPException(409, str(exc)) from exc
    me.record("esportazione", mailbox_id=body.mailbox_id, messaggi=count, ricerca=body.q)
    me.db.commit()
    return FileResponse(
        path,
        media_type="application/zip",
        filename="posta-gaia.zip",
        headers={"Cache-Control": "no-store"},
        background=BackgroundTask(os.unlink, path),
    )


def _deletable(me: Viewer, identity: UUID) -> PostaMessage:
    message = me.message(identity)
    if not me.can_delete(message.mailbox_id):
        raise HTTPException(403, "Non sei autorizzato a eliminare messaggi di questa casella")
    return message


@router.post("/messaggi/{identity}/elimina", status_code=204)
def discard(identity: UUID, body: DeleteRequest, me: Me):
    message = _deletable(me, identity)
    if message.deleted_at:
        raise HTTPException(409, "Il messaggio è già nel cestino")
    trash.discard(message, me.user.id, body.reason)
    me.record("eliminato", mailbox_id=message.mailbox_id, message_id=message.id, motivo=body.reason)
    me.db.commit()


@router.post("/messaggi/{identity}/ripristina", status_code=204)
def restore(identity: UUID, me: Me):
    message = _deletable(me, identity)
    if not message.deleted_at:
        raise HTTPException(409, "Il messaggio non è nel cestino")
    trash.restore(message)
    me.record("ripristinato", mailbox_id=message.mailbox_id, message_id=message.id)
    me.db.commit()


@router.get(
    "/messaggi/{identity}/cronologia", response_model=list[EventView], dependencies=SuperAdmin
)
def history(identity: UUID, me: Me):
    return me.db.scalars(
        select(PostaEvent)
        .where(PostaEvent.message_id == identity)
        .order_by(PostaEvent.created_at.desc())
        .limit(200)
    ).all()


@router.get("/gestione/caselle", response_model=list[MailboxAdminView], dependencies=SuperAdmin)
def admin_mailboxes(me: Me):
    return mailboxes.admin_views(me.db)


@router.post("/gestione/caselle", status_code=204, dependencies=SuperAdmin)
def create_mailbox(body: MailboxCreate, me: Me):
    mailbox = mailboxes.create(me.db, body, me.user)
    me.record("casella aggiunta", mailbox_id=mailbox.id)
    me.db.commit()


@router.patch("/gestione/caselle/{identity}", status_code=204, dependencies=SuperAdmin)
def change_mailbox(identity: UUID, body: MailboxUpdate, me: Me):
    mailbox = mailboxes.get(me.db, identity)
    mailboxes.change(me.db, mailbox, body)
    me.record("casella modificata", mailbox_id=mailbox.id, campi=sorted(body.model_fields_set))
    me.db.commit()


@router.post("/gestione/caselle/{identity}/avvia", status_code=204, dependencies=SuperAdmin)
def start_mailbox(identity: UUID, me: Me):
    mailbox = mailboxes.get(me.db, identity)
    mailboxes.start(mailbox)
    me.record("casella avviata", mailbox_id=mailbox.id)
    me.db.commit()


@router.post("/gestione/caselle/{identity}/pausa", status_code=204, dependencies=SuperAdmin)
def pause_mailbox(identity: UUID, me: Me):
    mailbox = mailboxes.get(me.db, identity)
    mailboxes.pause(mailbox)
    me.record("casella in pausa", mailbox_id=mailbox.id)
    me.db.commit()


@router.get(
    "/gestione/caselle/{identity}/accessi", response_model=list[Grant], dependencies=SuperAdmin
)
def read_grants(identity: UUID, me: Me):
    return mailboxes.grants(me.db, mailboxes.get(me.db, identity))


@router.put("/gestione/caselle/{identity}/accessi", status_code=204, dependencies=SuperAdmin)
def write_grants(identity: UUID, body: list[Grant], me: Me):
    mailbox = mailboxes.get(me.db, identity)
    mailboxes.set_grants(me.db, mailbox, body)
    me.record(
        "accessi modificati",
        mailbox_id=mailbox.id,
        persone=[grant.model_dump() for grant in body],
    )
    me.db.commit()


@router.get("/gestione/persone", response_model=list[PersonView], dependencies=SuperAdmin)
def list_people(me: Me):
    return mailboxes.people(me.db)
