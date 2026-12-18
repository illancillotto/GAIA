"""Administration of the mailboxes, reserved to super administrators."""

from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from app.models.application_user import ApplicationUser
from app.services.elaborazioni_credentials import decrypt_encrypted_secret, get_credential_fernet

from . import imap
from .errors import PostaFailure
from .models import (
    PostaAccess,
    PostaFolder,
    PostaMailbox,
    PostaMessage,
    PostaSkipped,
    now,
)
from .schemas import Grant, MailboxAdminView, MailboxCreate, MailboxUpdate, PersonView, SkippedView


def get(db: Session, identity: UUID) -> PostaMailbox:
    mailbox = db.get(PostaMailbox, identity)
    if mailbox is None:
        raise HTTPException(404, "Casella non trovata")
    return mailbox


def totals(db: Session) -> dict[UUID, tuple[int, int]]:
    rows = db.execute(
        select(PostaMessage.mailbox_id, func.count(), func.sum(PostaMessage.size))
        .where(PostaMessage.purged_at.is_(None))
        .group_by(PostaMessage.mailbox_id)
    )
    return {identity: (count, int(size)) for identity, count, size in rows}


def _try_login(host: str, username: str, password: str) -> None:
    try:
        with imap.connection(host, username, password):
            pass
    except PostaFailure as exc:
        raise HTTPException(422, str(exc)) from exc


def create(db: Session, body: MailboxCreate, actor: ApplicationUser) -> PostaMailbox:
    if db.scalar(select(PostaMailbox.id).where(PostaMailbox.address == body.address)):
        raise HTTPException(409, "Questa casella è già presente")
    username = body.username or body.address
    _try_login(body.imap_host, username, body.password)
    mailbox = PostaMailbox(
        name=body.name,
        address=body.address,
        kind=body.kind,
        imap_host=body.imap_host,
        username=username,
        password_encrypted=get_credential_fernet().encrypt(body.password.encode()),
        created_by_id=actor.id,
    )
    db.add(mailbox)
    db.flush()
    return mailbox


def change(db: Session, mailbox: PostaMailbox, body: MailboxUpdate) -> None:
    mailbox.name = body.name or mailbox.name
    host = body.imap_host or mailbox.imap_host
    username = body.username or mailbox.username
    moved = (host, username) != (mailbox.imap_host, mailbox.username)
    if not moved and not body.password:
        return
    password = body.password or decrypt_encrypted_secret(mailbox.password_encrypted)
    _try_login(host, username, password)
    mailbox.imap_host, mailbox.username = host, username
    mailbox.password_encrypted = get_credential_fernet().encrypt(password.encode())
    if moved:
        # Another server numbers messages its own way: read again, known ones are recognised.
        db.execute(
            update(PostaFolder)
            .where(PostaFolder.mailbox_id == mailbox.id)
            .values(uidvalidity=None, high_uid=0, low_uid=1)
        )
    if mailbox.state == "bloccata":
        resume(mailbox)


def resume(mailbox: PostaMailbox) -> None:
    mailbox.state = "attiva" if mailbox.approved_at else "misura"
    mailbox.login_failures, mailbox.last_error = 0, None
    mailbox.next_check_at = now()


def start(mailbox: PostaMailbox) -> None:
    """Approval of the first download, or restart after a pause or a refused password."""
    if mailbox.state == "da_confermare":
        mailbox.approved_at = now()
    elif mailbox.state not in {"pausa", "bloccata"}:
        raise HTTPException(409, "La casella non è in attesa di avvio")
    resume(mailbox)


def pause(mailbox: PostaMailbox) -> None:
    if mailbox.state != "attiva":
        raise HTTPException(409, "Solo una casella attiva può essere messa in pausa")
    mailbox.state = "pausa"


def grants(db: Session, mailbox: PostaMailbox) -> list[Grant]:
    rows = db.scalars(select(PostaAccess).where(PostaAccess.mailbox_id == mailbox.id))
    return [Grant(user_id=row.user_id, can_delete=row.can_delete) for row in rows]


def set_grants(db: Session, mailbox: PostaMailbox, wanted: list[Grant]) -> None:
    """Replace the list; whoever is added also gets the module, so one step is enough."""
    by_user = {grant.user_id: grant for grant in wanted}
    users = db.scalars(select(ApplicationUser).where(ApplicationUser.id.in_(by_user))).all()
    if len(users) != len(by_user):
        raise HTTPException(422, "Una delle persone indicate non esiste più")
    db.execute(delete(PostaAccess).where(PostaAccess.mailbox_id == mailbox.id))
    for user in users:
        user.module_posta = True
        db.add(
            PostaAccess(
                mailbox_id=mailbox.id, user_id=user.id, can_delete=by_user[user.id].can_delete
            )
        )


def people(db: Session) -> list[PersonView]:
    """Super administrators are not listed: they already see every mailbox."""
    users = db.scalars(select(ApplicationUser).where(ApplicationUser.is_active.is_(True)))
    found = [
        PersonView(id=user.id, name=user.full_name or user.username)
        for user in users
        if not user.is_super_admin
    ]
    return sorted(found, key=lambda person: person.name.lower())


def admin_views(db: Session) -> list[MailboxAdminView]:
    count = totals(db)
    people_count = dict(
        db.execute(
            select(PostaAccess.mailbox_id, func.count()).group_by(PostaAccess.mailbox_id)
        ).all()
    )
    mailboxes = db.scalars(select(PostaMailbox).order_by(PostaMailbox.name)).all()
    return [
        _admin_view(db, mailbox, count.get(mailbox.id, (0, 0)), people_count.get(mailbox.id, 0))
        for mailbox in mailboxes
    ]


def _admin_view(db, mailbox, archived, people_count) -> MailboxAdminView:
    skipped = db.execute(
        select(PostaFolder.label, PostaSkipped.reason, PostaSkipped.created_at)
        .join(PostaFolder, PostaFolder.id == PostaSkipped.folder_id)
        .where(PostaSkipped.mailbox_id == mailbox.id)
        .order_by(PostaSkipped.created_at.desc())
    ).all()
    computed = {
        "messages",
        "archived_bytes",
        "can_delete",
        "skipped",
        "skipped_total",
        "people",
    }
    return MailboxAdminView(
        **{k: getattr(mailbox, k) for k in MailboxAdminView.model_fields if k not in computed},
        messages=archived[0],
        archived_bytes=archived[1],
        can_delete=True,
        skipped=[
            SkippedView(folder=label, reason=reason, created_at=created)
            for label, reason, created in skipped[:20]
        ],
        skipped_total=len(skipped),
        people=people_count,
    )
