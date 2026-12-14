"""The files a Scarichi PEC carries, for the preview, the test PEC and the download.

A draft uses its stored PDF (with the BOZZA watermark) and the active files of its
exact tax code, not yet frozen; a final notice uses only its frozen files. Nothing is
reduced or replaced here: over the PEC budget the test is refused, the records stay
as they are. The download takes the same files without the PEC budget. The official
PEC keeps reading its frozen files through the outbox.
"""

from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.modules.communications.packaging import zip_filename
from app.modules.communications.policy import digest, pdf_page_count, sha256
from app.modules.communications.scarichi_source import FILE_MAX_BYTES
from app.modules.communications.scarichi_source import _filename as numbered_filename
from app.modules.ruolo.scarichi import attachments
from app.modules.ruolo.scarichi.common import Conflict
from app.modules.ruolo.scarichi.models import ScarichiAttachment, ScarichiNotice
from app.modules.ruolo.scarichi.reduction import PEC_BUDGET_BYTES

DRAFT_NUMBER = "BOZZA"


@dataclass(frozen=True)
class Part:
    """One PDF of the package; ``source_id`` is the Scarichi attachment, None for the notice."""

    source_id: str | None
    filename: str
    content: bytes
    pages: int
    primary_document: bool
    mime_type: str = "application/pdf"

    @property
    def sha256(self) -> str:
        return sha256(self.content)

    @property
    def size(self) -> int:
        return len(self.content)


def checked_files(db: Session, notice: ScarichiNotice) -> list[ScarichiAttachment]:
    """The files of the notice, verified one by one, with no limit of size."""
    rows = attachments.frozen(db, notice.id) if notice.status == "final" else None
    rows = attachments.active_for(db, notice.tax_code) if rows is None else rows
    for row in rows:
        if sha256(row.content) != row.sha256 or len(row.content) != row.size:
            raise Conflict(f"Allegato {row.filename} alterato")
    return rows


def source_files(db: Session, notice: ScarichiNotice) -> list[ScarichiAttachment]:
    if notice.status == "cancelled":
        raise Conflict("Avviso annullato: nessuna PEC, nemmeno di prova")
    rows = checked_files(db, notice)
    if sum(row.size for row in rows) > PEC_BUDGET_BYTES:
        raise Conflict("Allegati oltre 70 MB: la prova non riduce i PDF")
    return rows


def notice_pdf(notice: ScarichiNotice) -> bytes:
    content = notice.pdf or b""
    if not content or sha256(content) != notice.sha256:
        raise Conflict("PDF dell'avviso assente o alterato: rigenerare la bozza")
    return content


def number(notice: ScarichiNotice) -> str:
    return notice.notice_number or DRAFT_NUMBER


def primary_filename(notice: ScarichiNotice) -> str:
    if notice.notice_number:
        return f"avviso_scarichi_{notice.notice_number}.pdf"
    return f"avviso_scarichi_{DRAFT_NUMBER}_{notice.tax_code}.pdf"


def package_filename(notice: ScarichiNotice) -> str:
    return zip_filename(notice.notice_number, notice.tax_code)


def parts(db: Session, notice: ScarichiNotice) -> list[Part]:
    """The notice PDF, then its files in the order of the letter (``01_…``, ``02_…``)."""
    return _parts(notice, lambda: source_files(db, notice))


def download_parts(db: Session, notice: ScarichiNotice) -> list[Part]:
    """The same files as the PEC without its 70 MB budget: the caller excludes cancellations."""
    return _parts(notice, lambda: checked_files(db, notice))


def _parts(notice: ScarichiNotice, files) -> list[Part]:
    content = notice_pdf(notice)
    result = [Part(None, primary_filename(notice), content, _pages(content), True)]
    for position, row in enumerate(files(), start=1):
        name = numbered_filename(position, row.filename)
        result.append(Part(str(row.id), name, row.content, _pages(row.content), False))
    return result


def _pages(content: bytes) -> int:
    return pdf_page_count(content, FILE_MAX_BYTES, strict=False)


def source_fingerprint(notice: ScarichiNotice, files: list[Part]) -> str:
    """What the worker checks again before sending: notice state, PDF and files."""
    return digest(
        {
            "notice": [notice.id, notice.status, notice.sha256],
            "files": [(part.source_id, part.filename, part.sha256) for part in files],
        }
    )
