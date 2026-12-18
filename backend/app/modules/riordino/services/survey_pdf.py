"""HTML to PDF for the Indagine documents, with the Chromium conversion of the notices."""

from __future__ import annotations

import subprocess
import tempfile
from html import escape
from io import BytesIO
from pathlib import Path

from fastapi import HTTPException, status
from pypdf import PdfReader, PdfWriter

from app.modules.ruolo.services.notice_html_pdf import _render_gaia_html_to_pdf
from app.modules.ruolo.services.tributi_reminder_service import (
    _chromium_accessible_temp_parent,
    _find_chromium_binary,
)

UNAVAILABLE = "Generazione del PDF non riuscita: riprovare tra qualche minuto."


def page(css: str, body: str) -> str:
    """A complete document. The body must already be escaped."""
    return (
        '<!doctype html><html lang="it"><head><meta charset="utf-8">'
        f"<style>{css}</style></head><body>{body}</body></html>"
    )


def text(value: object) -> str:
    """Escaped text; line breaks are kept by the `pre-line` style."""
    return escape(str(value or "").strip())


def html_to_pdf(document: str) -> bytes:
    binary = _find_chromium_binary()
    if not binary:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, UNAVAILABLE)
    with tempfile.TemporaryDirectory(
        prefix="gaia_indagine_", dir=_chromium_accessible_temp_parent(binary)
    ) as folder:
        try:
            path = _render_gaia_html_to_pdf(
                document, chromium_binary=binary, working_dir=Path(folder), stem="documento"
            )
        except (subprocess.SubprocessError, RuntimeError) as exc:
            raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, UNAVAILABLE) from exc
        return path.read_bytes()


def page_count(pdf: bytes) -> int:
    return len(PdfReader(BytesIO(pdf)).pages)


def joined(parts: list[bytes]) -> bytes:
    if len(parts) == 1:
        return parts[0]
    writer = PdfWriter()
    for part in parts:
        writer.append(BytesIO(part))
    output = BytesIO()
    writer.write(output)
    return output.getvalue()
