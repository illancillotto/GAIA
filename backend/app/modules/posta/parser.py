"""From a raw message to what a person needs to read.

A certified message arrives inside a technical envelope: sender, subject and attachments
shown to the operator are those of the enclosed message (`postacert.eml`). The original,
envelope and signatures included, is never modified.
"""

import io
import mimetypes
from dataclasses import dataclass, field
from datetime import UTC, datetime
from email import policy
from email.message import EmailMessage
from email.parser import BytesParser
from email.utils import getaddresses, parsedate_to_datetime

from pypdf import PdfReader

from .text import clean, html_to_text, one_line

PDF_MAX_BYTES = 30 * 1024 * 1024
PDF_MAX_PAGES = 60
TEXT_LIMIT = 200_000
_UNCHANGED = policy.default.clone(refold_source="none")


@dataclass(frozen=True)
class Attachment:
    filename: str
    content_type: str
    content: bytes


@dataclass(frozen=True)
class Parsed:
    kind: str = "posta"
    receipt_type: str | None = None
    message_id: str = ""
    related_id: str | None = None
    subject: str = ""
    sender: str = ""
    sender_address: str = ""
    recipients: str = ""
    copies: str = ""
    sent_at: datetime | None = None
    body: str = ""
    html: str = ""
    attachments: list[Attachment] = field(default_factory=list)


def _header(message, name: str) -> str:
    try:
        return one_line(str(message.get(name) or ""))
    except Exception:  # The stdlib header parser raises assorted errors on malformed values.
        return ""


def _addresses(message, name: str) -> list[tuple[str, str]]:
    return [pair for pair in getaddresses([_header(message, name)]) if pair[1]]


def _people(message, name: str) -> str:
    return ", ".join(
        f"{label} <{address}>" if label and label != address else address
        for label, address in _addresses(message, name)
    )


def _date(message) -> datetime | None:
    try:
        value = parsedate_to_datetime(_header(message, "Date"))
    except (ValueError, TypeError, IndexError):
        return None
    return value if value.tzinfo else value.replace(tzinfo=UTC)


def _leaves(message):
    """Attached messages stay whole: they are one attachment, not more content."""
    if message.is_multipart() and message.get_content_maintype() == "multipart":
        for part in message.get_payload():
            yield from _leaves(part)
    else:
        yield message


def _payload(part) -> bytes:
    if part.get_content_maintype() == "message" and part.is_multipart():
        return part.get_payload(0).as_bytes(policy=_UNCHANGED)
    return part.get_payload(decode=True) or b""


def _decoded(part) -> str:
    charset = part.get_content_charset() or "utf-8"
    raw = _payload(part)
    try:
        return clean(raw.decode(charset))
    except (LookupError, UnicodeDecodeError):
        return clean(raw.decode("latin-1"))


def _filename(part) -> str:
    try:
        return one_line(part.get_filename() or "")
    except Exception:  # Same as headers: malformed parameters raise assorted errors.
        return ""


def _is_body(part) -> bool:
    return (
        part.get_content_type() in {"text/plain", "text/html"}
        and not _filename(part)
        and part.get_content_disposition() != "attachment"
    )


def _is_decoration(part) -> bool:
    """Logos of a signature: part of the formatted text, not documents."""
    return (
        part.get_content_maintype() == "image"
        and bool(part.get("Content-ID"))
        and part.get_content_disposition() != "attachment"
    )


def _attachment(part, position: int) -> Attachment:
    content_type = part.get_content_type()
    suffix = ".eml" if content_type == "message/rfc822" else mimetypes.guess_extension(content_type)
    name = _filename(part) or f"allegato-{position}{suffix or ''}"
    return Attachment(name, content_type, _payload(part))


def _enclosed(message) -> EmailMessage | None:
    for part in _leaves(message):
        if part.get_content_type() == "message/rfc822" or _filename(part) == "postacert.eml":
            if part.is_multipart():
                return part.get_payload(0)
            return BytesParser(policy=policy.default).parsebytes(_payload(part))
    return None


def _open_envelope(outer) -> tuple[str, str, EmailMessage]:
    """Kind of message, type of receipt and the message a person actually wrote."""
    receipt = _header(outer, "X-Ricevuta").lower()
    if receipt:
        return "ricevuta", receipt, outer
    transport = _header(outer, "X-Trasporto").lower()
    if not transport:
        return "posta", "", outer
    kinds = {"posta-certificata": "pec", "errore": "anomalia"}
    return kinds.get(transport, "posta"), "", _enclosed(outer) or outer


def _content(message) -> tuple[str, str, list[Attachment]]:
    """Plain text, formatted text and attachments."""
    texts, files = {"text/plain": [], "text/html": []}, []
    for part in _leaves(message):
        if _is_body(part):
            texts[part.get_content_type()].append(_decoded(part))
        elif not _is_decoration(part):
            files.append(_attachment(part, len(files) + 1))
    return "\n".join(texts["text/plain"]).strip(), "\n".join(texts["text/html"]), files


def parse(raw: bytes) -> Parsed:
    outer = BytesParser(policy=policy.default).parsebytes(raw)
    kind, receipt, message = _open_envelope(outer)
    plain, html, attachments = _content(message)
    senders = _addresses(message, "From")
    return Parsed(
        kind=kind,
        receipt_type=receipt[:40] or None,
        message_id=_header(message, "Message-ID")[:500],
        related_id=_header(outer, "X-Riferimento-Message-ID")[:500] or None,
        subject=_header(message, "Subject"),
        sender=_people(message, "From"),
        sender_address=senders[0][1].lower() if senders else "",
        recipients=_people(message, "To"),
        copies=_people(message, "Cc"),
        sent_at=_date(outer) or _date(message),
        body=plain or html_to_text(html),
        html=html,
        attachments=attachments,
    )


def searchable_text(attachment: Attachment) -> str:
    """Words inside a PDF. Scans and signed .p7m files have no readable text."""
    if not attachment.content.startswith(b"%PDF-") or len(attachment.content) > PDF_MAX_BYTES:
        return ""
    try:
        pages = PdfReader(io.BytesIO(attachment.content)).pages[:PDF_MAX_PAGES]
        return one_line(" ".join(page.extract_text() for page in pages))[:TEXT_LIMIT]
    except Exception:  # A damaged PDF must not stop the archive: the original is kept anyway.
        return ""
