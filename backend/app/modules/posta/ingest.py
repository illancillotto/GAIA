"""Store one raw message: original on disk first, then its index in the database."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from . import parser, storage
from .models import PostaAttachment, PostaMailbox, PostaMessage, now
from .text import fold, one_line

SEARCH_LIMIT = 400_000


def _parse(raw: bytes) -> tuple[parser.Parsed, bool]:
    try:
        return parser.parse(raw), True
    except Exception:  # Whatever is wrong with the message, its original must be kept.
        return parser.Parsed(subject="(messaggio non leggibile)"), False


def _search_text(parsed: parser.Parsed, texts: list[str]) -> str:
    names = [item.filename for item in parsed.attachments]
    people = [parsed.sender, parsed.recipients, parsed.copies]
    return fold(one_line(" ".join([parsed.subject, *people, *names, parsed.body, *texts])))


def _index_attachments(db: Session, message: PostaMessage, parsed: parser.Parsed) -> list[str]:
    # A receipt encloses the whole message it refers to: indexing it would double every result.
    indexed = parsed.kind != "ricevuta"
    texts = [parser.searchable_text(item) if indexed else "" for item in parsed.attachments]
    for position, (item, text) in enumerate(zip(parsed.attachments, texts, strict=True), 1):
        db.add(
            PostaAttachment(
                message_id=message.id,
                position=position,
                filename=item.filename,
                content_type=item.content_type[:200],
                size=len(item.content),
                text_content=text,
            )
        )
    return texts


def archive(
    db: Session, mailbox: PostaMailbox, raw: bytes, *, label: str, sent: bool
) -> PostaMessage | None:
    """None when GAIA already has it (or had it, and someone deleted it)."""
    sha256 = storage.digest(raw)
    known = select(PostaMessage.id).where(
        PostaMessage.mailbox_id == mailbox.id, PostaMessage.sha256 == sha256
    )
    if db.scalar(known):
        return None
    storage.save(mailbox.id, raw)
    parsed, readable = _parse(raw)
    outgoing = parsed.kind != "ricevuta" and (sent or parsed.sender_address == mailbox.address)
    message = PostaMessage(
        mailbox_id=mailbox.id,
        folder_label=label,
        sha256=sha256,
        size=len(raw),
        direction="out" if outgoing else "in",
        kind="pec" if outgoing and mailbox.kind == "pec" else parsed.kind,
        receipt_type=parsed.receipt_type,
        message_id=parsed.message_id,
        related_id=parsed.related_id,
        subject=parsed.subject,
        sender=parsed.sender,
        recipients=parsed.recipients,
        copies=parsed.copies,
        body_text=parsed.body,
        attachment_count=len(parsed.attachments),
        readable=readable,
        sent_at=parsed.sent_at or now(),
    )
    db.add(message)
    db.flush()
    texts = _index_attachments(db, message, parsed)
    message.search_text = _search_text(parsed, texts)[:SEARCH_LIMIT]
    return message
