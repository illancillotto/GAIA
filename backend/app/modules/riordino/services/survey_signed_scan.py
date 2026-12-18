"""Scans of the signed declaration: the content is checked and always kept as PDF."""

from __future__ import annotations

import base64
from io import BytesIO
from pathlib import PurePath

from fastapi import HTTPException, status
from pypdf import PdfReader
from pypdf.errors import PyPdfError

from app.modules.riordino.services.survey_pdf import html_to_pdf, page

MAX_BYTES = 15 * 1024 * 1024
WRONG_TYPE = "Caricare un file PDF, JPG o PNG."
DAMAGED = "Il file è danneggiato o protetto da password."

# Leading bytes, closing marker and media type of the accepted images.
_IMAGES = (
    (b"\xff\xd8\xff", b"\xff\xd9", "image/jpeg"),
    (b"\x89PNG\r\n\x1a\n", b"IEND", "image/png"),
)
_CSS = """
@page { size: A4; margin: 8mm; }
body { margin: 0; }
img { display: block; margin: auto; max-width: 194mm; max-height: 280mm; }
"""


def _refuse(detail: str, code: int = status.HTTP_422_UNPROCESSABLE_ENTITY) -> HTTPException:
    return HTTPException(code, detail)


def _has_pages(content: bytes) -> bool:
    try:
        return len(PdfReader(BytesIO(content)).pages) > 0
    except (PyPdfError, ValueError, KeyError, TypeError, AttributeError, RecursionError):
        return False


def _has_image(pdf: bytes) -> bool:
    """Chromium prints an empty page when it cannot decode the picture."""
    resources = PdfReader(BytesIO(pdf)).pages[0].get("/Resources", {})
    objects = resources.get("/XObject", {})
    return any(objects[name].get("/Subtype") == "/Image" for name in objects)


def _image_to_pdf(content: bytes, media_type: str) -> bytes:
    encoded = base64.b64encode(content).decode("ascii")
    # The empty alt keeps Chromium from drawing its broken image icon.
    pdf = html_to_pdf(page(_CSS, f'<img alt="" src="data:{media_type};base64,{encoded}">'))
    if not _has_image(pdf):
        raise _refuse(DAMAGED)
    return pdf


def signed_scan_to_pdf(content: bytes) -> bytes:
    """Return the scan as PDF. The type comes from the content, never from the file name."""
    if len(content) > MAX_BYTES:
        raise _refuse(
            "Il file supera il limite di 15 MB.", status.HTTP_413_REQUEST_ENTITY_TOO_LARGE
        )
    if content.startswith(b"%PDF-"):
        if not _has_pages(content):
            raise _refuse(DAMAGED)
        return content
    for start, end, media_type in _IMAGES:
        if content.startswith(start):
            if end not in content:
                raise _refuse(DAMAGED)
            return _image_to_pdf(content, media_type)
    raise _refuse(WRONG_TYPE)


def signed_filename(original: str | None) -> str:
    stem = PurePath((original or "").replace("\\", "/")).stem.strip()
    return f"{stem[:200] or 'dichiarazione-firmata'}.pdf"
