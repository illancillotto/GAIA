"""Authenticated operator API; commands only persist work, never perform network I/O."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Form, HTTPException, Query, Response, UploadFile
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import require_active_user, require_module, require_section
from app.core.database import get_db
from app.models.application_user import ApplicationUser
from app.services.permission_resolver import can_access_section

from . import (
    eligibility_override,
    modes,
    outbox,
    receipt_view,
    registry,
    resend,
    ruolo_source,
    sources,
    store,
)
from .delivery_register import message_router as register_message_router
from .delivery_register import router as register_router
from .models import (
    CommunicationAccount,
    CommunicationEvent,
    CommunicationJob,
    CommunicationMessage,
    CommunicationReceipt,
    CommunicationTemplate,
)
from .policy import Conflict, Missing, sha256
from .receipt_details import readable
from .schemas import (
    Approval,
    CandidateFilters,
    Channel,
    MessageChange,
    MessageCreate,
    Rendered,
    VersionCommand,
)
from .source_preview import router as source_preview_router

MANAGE = "ruolo.tributi.manage_status"
# Ruolo resources keep the Ruolo sections; a message follows its source module.
Viewer = Depends(require_section("ruolo.tributi.view"))
router = APIRouter(
    prefix="/communications",
    tags=["communications"],
    dependencies=[Depends(require_module("ruolo"))],
)

router.include_router(source_preview_router)
router.include_router(register_router, dependencies=[Viewer])


def _sections(source, command):
    if source is None:
        return ()
    return (source.view, source.command) if command else (source.view,)


def _message_access(command):
    """Read: the view section of the message's module. Commands: view and command."""

    def dependency(
        identity: UUID,
        db: Session = Depends(get_db),
        user: ApplicationUser = Depends(require_active_user),
    ):
        module = db.scalar(
            select(CommunicationMessage.source_module).filter_by(id=identity, mode=modes.OFFICIAL)
        )
        # Test PECs are read only from their Scarichi page: here they do not exist.
        if module is None:
            raise HTTPException(404, detail="Comunicazione non trovata")
        names = _sections(sources.SOURCES.get(module), command)
        if not names or not all(can_access_section(db, user, name) for name in names):
            raise HTTPException(403, detail="Section access denied")
        return user

    return dependency


MessageReader = Depends(_message_access(False))
MessageCommand = Depends(_message_access(True))
router.include_router(register_message_router, dependencies=[MessageReader])


def command(db, action):
    try:
        result = action()
        db.commit()
        return result
    except (Missing, Conflict, IntegrityError) as exc:
        db.rollback()
        raise _command_error(exc) from exc


def _command_error(exc):
    if isinstance(exc, IntegrityError):
        return HTTPException(409, detail="Risorsa già prenotata o comando concorrente")
    status = {Missing: 404, sources.Forbidden: 403}
    return HTTPException(status.get(type(exc), 409), detail=str(exc))


def _resource(db, identity):
    try:
        return store.message(db, identity)
    except Missing as exc:
        raise HTTPException(404, detail=str(exc)) from exc


@router.get("/accounts", dependencies=[Viewer])
def accounts(
    db: Session = Depends(get_db), user: ApplicationUser = Depends(require_section(MANAGE))
):
    values = db.scalars(select(CommunicationAccount).order_by(CommunicationAccount.priority))
    keys = {"id", "name", "channel", "provider", "sender", "display_name", "paused", "max_bytes"}
    return [
        {key: value for key, value in store.public_model(account).items() if key in keys}
        for account in values
        if registry.allowed(account, account.channel, user.id)
    ]


@router.get("/templates", dependencies=[Viewer])
def templates(db: Session = Depends(get_db)):
    return [
        store.public_model(value)
        for value in db.scalars(
            select(CommunicationTemplate)
            .where(CommunicationTemplate.status == "approved")
            .order_by(CommunicationTemplate.code, CommunicationTemplate.version.desc())
        )
    ]


@router.get("/ruolo/candidates", dependencies=[Viewer])
def candidates(filters: Annotated[CandidateFilters, Query()], db: Session = Depends(get_db)):
    return ruolo_source.list_candidates(
        db,
        channel=filters.channel,
        page=filters.page,
        page_size=filters.page_size,
        filters=filters.model_dump(),
    )


@router.get("/ruolo/candidates/{identity}/eligibility", dependencies=[Viewer])
def eligibility(identity: UUID, db: Session = Depends(get_db)):
    _, document, _, fingerprint = command(db, lambda: ruolo_source.inspect(db, identity))
    return {
        "eligible": True,
        "document_id": document.id,
        "source_digest": fingerprint,
        "authorizes_dispatch": False,
    }


@router.get(
    "/ruolo/candidates/{identity}/override-preview",
    dependencies=[Depends(require_section(MANAGE))],
)
def override_preview(identity: UUID, channel: Channel, db: Session = Depends(get_db)):
    return command(db, lambda: eligibility_override.preview(db, identity, channel))


@router.get("/messages", dependencies=[Viewer])
def messages(
    channel: Channel | None = None,
    state: str | None = None,
    account_id: UUID | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    db: Session = Depends(get_db),
):
    query = select(CommunicationMessage).where(CommunicationMessage.source_module == "ruolo")
    for key, value in (("channel", channel), ("state", state), ("account_id", account_id)):
        if value:
            query = query.where(getattr(CommunicationMessage, key) == value)
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = db.scalars(
        query.order_by(CommunicationMessage.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    return {"items": [store.public_model(value) for value in rows], "total": total}


@router.post("/messages", status_code=201, dependencies=[Viewer])
def create(
    payload: MessageCreate,
    db: Session = Depends(get_db),
    user: ApplicationUser = Depends(require_section(MANAGE)),
):
    value = command(db, lambda: outbox.create(db, payload, user.id))
    return store.detail(db, value)


@router.get("/messages/{identity}", dependencies=[MessageReader])
def message(identity: UUID, db: Session = Depends(get_db)):
    return store.detail(db, _resource(db, identity))


@router.patch("/messages/{identity}")
def update(
    identity: UUID,
    payload: MessageChange,
    db: Session = Depends(get_db),
    user: ApplicationUser = MessageCommand,
):
    value = command(db, lambda: outbox.update(db, identity, payload, user.id))
    return store.detail(db, value)


@router.post("/messages/{identity}/resend")
def prepare_resend(
    identity: UUID,
    payload: resend.ResendCommand,
    db: Session = Depends(get_db),
    user: ApplicationUser = MessageCommand,
):
    return store.detail(db, command(db, lambda: resend.prepare(db, identity, payload, user.id)))


@router.post("/messages/{identity}/validate")
def validate(
    identity: UUID,
    payload: VersionCommand,
    db: Session = Depends(get_db),
    user: ApplicationUser = MessageCommand,
):
    return store.detail(db, command(db, lambda: outbox.validate(db, identity, payload, user.id)))


@router.post("/messages/{identity}/approve")
def approve(
    identity: UUID,
    payload: Approval,
    db: Session = Depends(get_db),
    user: ApplicationUser = MessageCommand,
):
    return store.detail(db, command(db, lambda: outbox.approve(db, identity, payload, user.id)))


@router.post("/messages/{identity}/dispatch", status_code=202)
def dispatch(
    identity: UUID,
    payload: VersionCommand,
    db: Session = Depends(get_db),
    user: ApplicationUser = MessageCommand,
):
    return store.public_model(
        command(db, lambda: outbox.dispatch(db, identity, payload, user.id)), omit=("lease_token",)
    )


@router.post("/messages/{identity}/cancel")
def cancel(
    identity: UUID,
    payload: VersionCommand,
    db: Session = Depends(get_db),
    user: ApplicationUser = MessageCommand,
):
    return store.detail(db, command(db, lambda: outbox.cancel(db, identity, payload, user.id)))


@router.get("/messages/{identity}/attachments", dependencies=[MessageReader])
def attachments(identity: UUID, db: Session = Depends(get_db)):
    _resource(db, identity)
    return [
        store.public_model(value, omit=("content",)) for value in store.attachments(db, identity)
    ]


@router.post("/messages/{identity}/attachments", status_code=201)
async def add_attachment(
    identity: UUID,
    upload: UploadFile,
    expected_version: Annotated[int, Form(ge=1)],
    db: Session = Depends(get_db),
    user: ApplicationUser = MessageCommand,
):
    content = await upload.read(sources.MAX_FILE_BYTES + 1)
    value = command(
        db, lambda: outbox.add_attachment(db, identity, expected_version, content, user.id)
    )
    return store.detail(db, value)


@router.get("/messages/{identity}/attachments/{attachment_id}/preview")
def preview(
    identity: UUID,
    attachment_id: UUID,
    db: Session = Depends(get_db),
    user: ApplicationUser = MessageReader,
):
    value = _resource(db, identity)
    part = next(
        (part for part in store.attachments(db, identity) if part.id == attachment_id), None
    )
    if part is None:
        raise HTTPException(404, detail="Allegato non trovato")
    if sha256(part.content) != part.sha256:
        raise HTTPException(409, detail="Integrità PDF non verificata")
    review = command(db, lambda: outbox.start_review(db, value, part, user.id))
    return Response(
        part.content,
        media_type=part.mime_type,
        headers={
            "Cache-Control": "no-store, private",
            "X-Content-Type-Options": "nosniff",
            "Content-Disposition": f'inline; filename="{part.id}.pdf"',
            "X-Communication-Review": str(review.id),
            "X-Content-SHA256": part.sha256,
            "Access-Control-Expose-Headers": "X-Communication-Review, X-Content-SHA256",
        },
    )


@router.post("/messages/{identity}/attachments/{attachment_id}/rendered")
def rendered(
    identity: UUID,
    attachment_id: UUID,
    payload: Rendered,
    db: Session = Depends(get_db),
    user: ApplicationUser = MessageCommand,
):
    command(db, lambda: outbox.rendered(db, identity, attachment_id, payload, user.id))
    return {"recorded": True}


@router.get("/messages/{identity}/events", dependencies=[MessageReader])
def events(identity: UUID, db: Session = Depends(get_db)):
    _resource(db, identity)
    return [
        store.public_model(value)
        for value in db.scalars(
            select(CommunicationEvent)
            .where(CommunicationEvent.aggregate_id == identity)
            .order_by(CommunicationEvent.created_at)
        )
    ]


@router.get("/messages/{identity}/receipts", dependencies=[MessageReader])
def receipts(identity: UUID, db: Session = Depends(get_db)):
    _resource(db, identity)
    return [
        store.public_model(value, omit=("original",))
        for value in db.scalars(
            select(CommunicationReceipt).where(CommunicationReceipt.message_id == identity)
        )
    ]


def _receipt(db, identity, receipt_id):
    value = readable(db, _resource(db, identity), receipt_id)
    if value is None:
        raise HTTPException(404, detail="Ricevuta non trovata")
    return value


@router.get("/messages/{identity}/receipts/{receipt_id}/content", dependencies=[MessageReader])
def receipt_content(
    identity: UUID, receipt_id: UUID, response: Response, db: Session = Depends(get_db)
):
    """What the receipt says, to read on the page; the evidence is the original."""
    response.headers["Cache-Control"] = "no-store, private"
    return receipt_view.content(_receipt(db, identity, receipt_id))


@router.get("/messages/{identity}/receipts/{receipt_id}/original", dependencies=[MessageReader])
def original_receipt(identity: UUID, receipt_id: UUID, db: Session = Depends(get_db)):
    value = _receipt(db, identity, receipt_id)
    return Response(
        value.original,
        media_type="message/rfc822",
        headers={
            "Cache-Control": "no-store, private",
            "X-Content-Type-Options": "nosniff",
            "Content-Disposition": f'attachment; filename="{receipt_id}.eml"',
        },
    )


@router.get("/jobs", dependencies=[Viewer])
def jobs(
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(CommunicationJob)
        .order_by(CommunicationJob.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    return [store.public_model(value, omit=("lease_token",)) for value in rows]


@router.get("/jobs/{identity}", dependencies=[Viewer])
def job(identity: UUID, db: Session = Depends(get_db)):
    value = db.get(CommunicationJob, identity)
    if value is None:
        raise HTTPException(404, detail="Job non trovato")
    return store.public_model(value, omit=("lease_token",))
