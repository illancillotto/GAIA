"""How the reviewed PDF parts of a message travel in the MIME.

``pdf_parts``: one PDF part per attachment (Ruolo, email and every message created
before ``pdf_zip_v1``). ``pdf_zip_v1``: the notice PDF, then one ZIP holding the other
parts in the review order. The parts stay reviewed one by one; the ZIP is derived from
them, deterministically, only when the MIME is built.
"""

import io
import zipfile
from dataclasses import dataclass

from .notice_attachment_name import component
from .policy import Conflict, sha256

PDF_PARTS = "pdf_parts"
PDF_ZIP_V1 = "pdf_zip_v1"
# Fixed metadata: equal parts in equal order always give the same bytes.
ZIP_DATE = (1980, 1, 1, 0, 0, 0)
ZIP_SYSTEM_UNIX = 3
ZIP_FILE_MODE = 0o100644 << 16
FILENAME_MAX = 160


@dataclass(frozen=True)
class MimePart:
    content: bytes
    subtype: str
    filename: str


def zip_filename(notice_number: str | None, tax_code: str) -> str:
    stem = f"allegati_avviso_{component(notice_number) or 'BOZZA'}_{component(tax_code)}"
    return stem[: FILENAME_MAX - len(".zip")].rstrip("_") + ".zip"


def manifest(attachments) -> list[dict]:
    """The reviewed parts in MIME order: the identity of what a ZIP will contain."""
    return [
        {
            "position": position,
            "id": str(part.id),
            "filename": part.filename,
            "sha256": part.sha256,
            "size": part.size,
            "mime_type": part.mime_type,
        }
        for position, part in enumerate(attachments, start=1)
    ]


def build_zip(attachments) -> bytes:
    names = [part.filename for part in attachments]
    if len(set(names)) != len(names):
        raise Conflict("Nomi di allegato duplicati: ZIP non costruibile")
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_STORED) as archive:
        for part in attachments:
            archive.writestr(entry(part.filename), part.content)
    return buffer.getvalue()


def entry(filename: str) -> zipfile.ZipInfo:
    """A stored ZIP entry with fixed metadata, so that its bytes depend only on the content."""
    info = zipfile.ZipInfo(filename, date_time=ZIP_DATE)
    info.compress_type = zipfile.ZIP_STORED
    info.create_system = ZIP_SYSTEM_UNIX
    info.external_attr = ZIP_FILE_MODE
    return info


def mime_parts(message, attachments) -> list[MimePart]:
    """The MIME attachments of ``attachments``, already in the review order."""
    if getattr(message, "packaging", PDF_PARTS) != PDF_ZIP_V1:
        return [MimePart(part.content, "pdf", part.filename) for part in attachments]
    primary = [part for part in attachments if part.primary_document]
    others = [part for part in attachments if not part.primary_document]
    result = [MimePart(part.content, "pdf", part.filename) for part in primary]
    if others:
        result.append(MimePart(build_zip(others), "zip", message.package_filename))
    return result


def package_sha256(message, attachments) -> str | None:
    """Hash of the ZIP the MIME carries, if any: the PEC short receipt certifies it."""
    zipped = [part for part in mime_parts(message, attachments) if part.subtype == "zip"]
    return sha256(zipped[0].content) if zipped else None
