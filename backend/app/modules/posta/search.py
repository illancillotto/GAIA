"""Search over the archive: every word must appear somewhere in the message."""

from datetime import datetime, time, timedelta

from sqlalchemy import Select, exists, func, select

from .access import Viewer
from .models import PostaAttachment, PostaMessage
from .schemas import Filters, MessageList, MessageQuery, MessageRow
from .sync import ROME
from .text import snippet, terms

PAGE_SIZE = 50
PREVIEW = 180
OUTCOMES = {
    "accettazione": ("accettata", 1),
    "avvenuta-consegna": ("consegnata", 2),
    "non-accettazione": ("non consegnata", 3),
    "errore-consegna": ("non consegnata", 3),
    "preavviso-errore-consegna": ("non consegnata", 3),
}


def _day(value) -> datetime:
    return datetime.combine(value, time.min, ROME)


def _visible(viewer: Viewer, filters: Filters) -> list:
    """Only what this person may see; the trash only where they may delete."""
    allowed = viewer.mailbox_ids()
    if filters.trash:
        allowed = [identity for identity in allowed if viewer.can_delete(identity)]
    if filters.mailbox_id:
        allowed = [identity for identity in allowed if identity == filters.mailbox_id]
    deleted = PostaMessage.deleted_at
    return [
        PostaMessage.mailbox_id.in_(allowed),
        PostaMessage.purged_at.is_(None),
        deleted.is_not(None) if filters.trash else deleted.is_(None),
    ]


def _written(filters: Filters) -> list:
    """Every word written by the operator must be there."""
    message = PostaMessage
    conditions = [message.search_text.contains(w, autoescape=True) for w in terms(filters.q)]
    for column, value in (
        (message.sender, filters.sender),
        (message.recipients + " " + message.copies, filters.recipient),
        (message.subject, filters.subject),
    ):
        conditions += [column.icontains(word, autoescape=True) for word in value.split()]
    if filters.filename:
        conditions.append(
            exists().where(
                PostaAttachment.message_id == message.id,
                PostaAttachment.filename.icontains(filters.filename.strip(), autoescape=True),
            )
        )
    return conditions


def _chosen(filters: Filters) -> list:
    """Direction, attachments, receipts and days."""
    conditions = []
    if filters.direction:
        conditions.append(PostaMessage.direction == filters.direction)
    if filters.with_attachments:
        conditions.append(PostaMessage.attachment_count > 0)
    if not filters.receipts and not filters.trash:
        conditions.append(PostaMessage.kind != "ricevuta")
    if filters.from_date:
        conditions.append(PostaMessage.sent_at >= _day(filters.from_date))
    if filters.to_date:
        conditions.append(PostaMessage.sent_at < _day(filters.to_date + timedelta(days=1)))
    return conditions


def query(viewer: Viewer, filters: Filters) -> Select:
    conditions = [*_visible(viewer, filters), *_written(filters), *_chosen(filters)]
    return select(PostaMessage).where(*conditions)


def _outcomes(viewer: Viewer, messages: list[PostaMessage]) -> dict:
    """The most relevant receipt of each sent message; a failure always prevails."""
    sent = {m.message_id: m for m in messages if m.direction == "out" and m.message_id}
    rows = viewer.db.execute(
        select(PostaMessage.mailbox_id, PostaMessage.related_id, PostaMessage.receipt_type).where(
            PostaMessage.related_id.in_(sent),
            PostaMessage.mailbox_id.in_({m.mailbox_id for m in sent.values()}),
            PostaMessage.kind == "ricevuta",
            PostaMessage.deleted_at.is_(None),
        )
    )
    best = {}
    for mailbox_id, related_id, receipt_type in rows:
        outcome = OUTCOMES.get(receipt_type)
        key = mailbox_id, related_id
        if outcome and outcome[1] > best.get(key, ("", 0))[1]:
            best[key] = outcome
    return {key: label for key, (label, _) in best.items()}


def _found(
    viewer: Viewer, message: PostaMessage, words: list[str]
) -> tuple[list[dict], str | None]:
    """Where the words are: in the body, or else inside which attachment."""
    body = " ".join(message.body_text.split())
    if words and (pieces := snippet(body, words)):
        return pieces, None
    if words and message.attachment_count:
        attachments = viewer.db.execute(
            select(PostaAttachment.filename, PostaAttachment.text_content)
            .where(PostaAttachment.message_id == message.id)
            .order_by(PostaAttachment.position)
        )
        for filename, content in attachments:
            if pieces := snippet(content, words) or snippet(filename, words):
                return pieces, filename
    return ([{"text": body[:PREVIEW], "hit": False}] if body else []), None


def search(viewer: Viewer, filters: MessageQuery) -> MessageList:
    statement = query(viewer, filters)
    total = viewer.db.scalar(select(func.count()).select_from(statement.subquery()))
    messages = viewer.db.scalars(
        statement.order_by(PostaMessage.sent_at.desc(), PostaMessage.id)
        .limit(PAGE_SIZE)
        .offset((filters.page - 1) * PAGE_SIZE)
    ).all()
    words, outcomes, items = terms(filters.q), _outcomes(viewer, messages), []
    for message in messages:
        preview, found_in = _found(viewer, message, words)
        items.append(
            MessageRow(
                **{
                    name: getattr(message, name)
                    for name in MessageRow.model_fields
                    if name not in {"preview", "found_in", "outcome"}
                },
                preview=preview,
                found_in=found_in,
                outcome=outcomes.get((message.mailbox_id, message.message_id)),
            )
        )
    return MessageList(items=items, total=total, page=filters.page, page_size=PAGE_SIZE)
