"""HTTP contracts."""

import re
from datetime import date, datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Trimmed = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=254)]
Address = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, to_lower=True, max_length=254, pattern=r"^[^@\s,<>]+@[^@\s,<>]+$"
    ),
]
Host = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        to_lower=True,
        max_length=253,
        pattern=r"^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$",
    ),
]
Password = Annotated[
    str, StringConstraints(min_length=1, max_length=500, pattern=r"^[^\r\n\x00]+$")
]
Reason = Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=500)]


class MailboxCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    address: Address
    kind: Literal["pec", "email"]
    imap_host: Host
    username: Trimmed | None = None
    password: Password


class MailboxUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: (
        Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
        | None
    ) = None
    imap_host: Host | None = None
    username: Trimmed | None = None
    password: Password | None = None


class MailboxView(BaseModel):
    id: UUID
    name: str
    address: str
    kind: str
    messages: int
    last_sync_at: datetime | None
    can_delete: bool


class SkippedView(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    folder: str
    reason: str
    created_at: datetime


class MailboxAdminView(MailboxView):
    imap_host: str
    username: str
    state: str
    measured_messages: int | None
    measured_bytes: int | None
    archived_bytes: int
    backfill_done: bool
    last_error: str | None
    skipped: list[SkippedView]
    skipped_total: int
    people: int


class Grant(BaseModel):
    user_id: int
    can_delete: bool = False


class PersonView(BaseModel):
    id: int
    name: str


class Filters(BaseModel):
    q: str = Field("", max_length=300)
    mailbox_id: UUID | None = None
    direction: Literal["in", "out"] | None = None
    from_date: date | None = None
    to_date: date | None = None
    sender: str = Field("", max_length=200)
    recipient: str = Field("", max_length=200)
    subject: str = Field("", max_length=200)
    filename: str = Field("", max_length=200)
    with_attachments: bool = False
    receipts: bool = False
    trash: bool = False


class MessageQuery(Filters):
    page: int = Field(1, ge=1, le=10_000)


class ExportRequest(Filters):
    model_config = ConfigDict(extra="forbid")
    ids: list[UUID] = Field(default_factory=list, max_length=1000)


class SnippetPiece(BaseModel):
    text: str
    hit: bool


class MessageRow(BaseModel):
    id: UUID
    mailbox_id: UUID
    direction: str
    kind: str
    receipt_type: str | None
    subject: str
    sender: str
    recipients: str
    sent_at: datetime
    attachment_count: int
    preview: list[SnippetPiece]
    found_in: str | None
    outcome: str | None
    purge_after: datetime | None


class MessageList(BaseModel):
    items: list[MessageRow]
    total: int
    page: int
    page_size: int


class AttachmentView(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    position: int
    filename: str
    content_type: str
    size: int


class ReceiptView(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    receipt_type: str | None
    subject: str
    sent_at: datetime


class MessageDetail(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    mailbox_id: UUID
    folder_label: str
    direction: str
    kind: str
    receipt_type: str | None
    subject: str
    sender: str
    recipients: str
    copies: str
    body_text: str
    readable: bool
    size: int
    sha256: str
    sent_at: datetime
    archived_at: datetime
    deleted_at: datetime | None
    delete_reason: str | None
    purge_after: datetime | None
    attachments: list[AttachmentView] = []
    receipts: list[ReceiptView] = []
    original_id: UUID | None = None
    can_delete: bool = False


class EventView(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    action: str
    actor_name: str
    detail: dict
    created_at: datetime


class DeleteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    reason: Reason


def safe_filename(value: str, limit: int = 120) -> str:
    """A name usable on every system, also inside a ZIP."""
    name = re.sub(r'[\\/:*?"<>|\x00-\x1f]+', "_", value).strip(" .")
    stem, dot, suffix = name.rpartition(".")
    if not dot or len(suffix) > 10:
        return name[:limit] or "senza-nome"
    return f"{stem[: limit - len(suffix) - 1]}.{suffix}"
