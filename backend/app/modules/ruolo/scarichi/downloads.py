"""ZIP downloads of the Scarichi notices: the PDF and the files its PEC would carry.

One notice: its PDF and files at the root of a ZIP built in memory, as the PEC
preview already does for one notice. Every notice of a list: one folder per notice,
written one notice at a time to a temporary file that the response then reads in
blocks, so that only the files of one notice are in memory at once. The files are the
ones of ``package.download_parts``: the PEC ones, without its 70 MB budget. The receipts
of its official messages follow in ``ricevute/``, as the provider signed them. A
cancelled notice is refused alone and left out of a list. Nothing is stored or changed.
"""

import tempfile
import zipfile
from collections.abc import Iterator
from datetime import datetime
from typing import IO, NamedTuple
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.communications import modes, packaging, receipt_details, scarichi_source
from app.modules.communications.models import CommunicationMessage
from app.modules.communications.notice_attachment_name import component
from app.modules.ruolo.scarichi import package
from app.modules.ruolo.scarichi.common import Conflict, require
from app.modules.ruolo.scarichi.models import ScarichiNotice

CHUNK_BYTES = 1024 * 1024
FOLDER_MAX = 120
NAME_MAX = 40
_ROME = ZoneInfo("Europe/Rome")
# The page names a single receipt with the same words: notice-receipts.tsx.
RECEIPTS = {
    "accepted": "accettazione",
    "delivered": "avvenuta_consegna",
    "not_delivered": "mancata_consegna",
}


class ReceiptFile(NamedTuple):
    filename: str
    content: bytes


def holder(name: str | None) -> str:
    """The payer's name as safe ASCII, cut to ``NAME_MAX`` characters, for file names."""
    return component(name)[:NAME_MAX].rstrip("_")


def _copy(notice: ScarichiNotice) -> str | None:
    """A recipient copy repeats the number: its recipient's code tells it apart."""
    return notice.recipient_tax_code if notice.copy_of_id is not None else None


def archive_name(notice: ScarichiNotice) -> str:
    """avviso_<number or BOZZA>_<tax code>_<name>[_<copy recipient>].zip, as the page names it."""
    values = (
        component(package.number(notice)),
        component(notice.tax_code),
        holder(notice.name),
        component(_copy(notice)),
    )
    return f"avviso_{'_'.join(filter(None, values))}.zip"


def pdf_name(notice: ScarichiNotice, years: str) -> str:
    """scarichi_<tax code>_<name>_<years>_<status>_<number or id>[_<copy recipient>].pdf."""
    identity = notice.notice_number or str(notice.id)[:8]
    values = (notice.tax_code, holder(notice.name), years, notice.status, identity, _copy(notice))
    return f"scarichi_{'_'.join(filter(None, values))}.pdf"


def folder(notice: ScarichiNotice) -> str:
    """Number (or BOZZA), name, tax code and copy recipient of the notice, as safe ASCII."""
    values = (package.number(notice), notice.name, notice.tax_code, _copy(notice))
    return "_".join(filter(None, map(component, values)))[:FOLDER_MAX].rstrip("_")


def _receipts(db: Session, notice: ScarichiNotice) -> list[ReceiptFile]:
    """The signed originals: the name says the outcome, the address and what is still to verify."""
    query = select(CommunicationMessage).where(*modes.official_of(scarichi_source.MODULE, notice.id))
    messages = db.scalars(query.order_by(CommunicationMessage.created_at, CommunicationMessage.id))
    found = [(message, *row) for message in messages for row in receipt_details.archived(db, message)]
    files = []
    for position, (message, receipt, kind, verified) in enumerate(found, start=1):
        label = RECEIPTS.get(kind, "rapporto_del_gestore")
        pending = "" if verified else "_da_verificare"
        name = f"{position:02d}_{label}_{component(message.recipient)}{pending}.eml"
        files.append(ReceiptFile(f"ricevute/{name}", receipt.original))
    return files


def _files(db: Session, notice: ScarichiNotice) -> list:
    return [*package.download_parts(db, notice), *_receipts(db, notice)]


def notice_zip(db: Session, notice_id: UUID) -> tuple[str, bytes]:
    notice = require(db, ScarichiNotice, notice_id, "Avviso")
    if notice.status == "cancelled":
        raise Conflict("Avviso annullato: nessun documento da scaricare")
    return archive_name(notice), packaging.build_zip(_files(db, notice))


def all_zip(db: Session, ids: list[UUID]) -> tuple[str, IO[bytes]]:
    """(filename, temporary file at its start); the caller closes the file."""
    found = [require(db, ScarichiNotice, key, "Avviso") for key in dict.fromkeys(ids)]
    chosen = [notice for notice in found if notice.status != "cancelled"]
    if not chosen:
        raise Conflict("Nessun avviso da scaricare: quelli scelti sono annullati")
    output = tempfile.TemporaryFile()
    try:
        _write(db, output, chosen)
    except BaseException:
        output.close()
        raise
    output.seek(0)
    return f"avvisi_scarichi_{datetime.now(_ROME):%Y%m%d}.zip", output


def _write(db: Session, output: IO[bytes], notices: list[ScarichiNotice]) -> None:
    used: set[str] = set()
    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_STORED) as archive:
        for notice in notices:
            name = _unique(folder(notice), used)
            try:
                parts = _files(db, notice)
            except Conflict as exc:
                raise Conflict(f"{name}: {exc}") from exc
            for part in parts:
                archive.writestr(packaging.entry(f"{name}/{part.filename}"), part.content)
            # The PDF just written leaves the session: the next notice starts empty.
            db.expire(notice, ["pdf"])


def _unique(name: str, used: set[str]) -> str:
    candidate, counter = name, 2
    while candidate in used:
        candidate, counter = f"{name}_{counter}", counter + 1
    used.add(candidate)
    return candidate


def chunks(output: IO[bytes]) -> Iterator[bytes]:
    """The file in blocks of 1 MB, closed (and so deleted) at the end or on disconnect."""
    try:
        while block := output.read(CHUNK_BYTES):
            yield block
    finally:
        output.close()
