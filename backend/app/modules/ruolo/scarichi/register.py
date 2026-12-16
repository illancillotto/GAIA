"""Notice numbers and the Notice Register entry of a scarichi notice.

The number follows the GAIA Ruolo numbers with a leading 2 instead of 1:
emission year, first and last annuality, five-digit progressive. The Register
entry is created once, when the protocol is recorded, so that PEC receipts and
Poste outcomes land on the same document as for Ruolo notices.
"""

from datetime import UTC, datetime
from uuid import uuid4
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.modules.ruolo.notice_register_models import (
    NoticeAudit,
    NoticeDocument,
    NoticeEvidence,
    NoticeNotification,
    NoticePosition,
)
from app.modules.ruolo.scarichi.common import Conflict
from app.modules.ruolo.scarichi.models import ScarichiNotice

SOURCE_SYSTEM = "gaia_scarichi"
SOURCE_NAMESPACE = "scarichi"
NUMBER_PREFIX = "2"
MAX_PROGRESSIVE = 99_999
_ROME = ZoneInfo("Europe/Rome")


def build_number(emission_year: int, years: list[int], progressive: int) -> str:
    ordered = sorted(set(years))
    suffix = "".join(f"{year % 100:02d}" for year in ordered[:1] + ordered[1:][-1:])
    return f"{NUMBER_PREFIX}{emission_year}{suffix}{progressive:05d}"


def assign_number(db: Session, notice: ScarichiNotice, years: list[int]) -> None:
    """Next free progressive of the emission year; kept if the notice already has one."""
    if notice.notice_number:
        return
    emission_year = datetime.now(UTC).astimezone(_ROME).year
    for _attempt in range(20):
        last = db.scalar(
            select(func.max(ScarichiNotice.progressive)).where(
                ScarichiNotice.emission_year == emission_year
            )
        )
        progressive = (last or 0) + 1
        if progressive > MAX_PROGRESSIVE:
            raise Conflict(f"Progressivi avvisi scarichi esauriti per il {emission_year}")
        try:
            with db.begin_nested():
                notice.emission_year, notice.progressive = emission_year, progressive
                notice.notice_number = build_number(emission_year, years, progressive)
                db.flush()
            return
        except IntegrityError:
            notice.emission_year = notice.progressive = notice.notice_number = None
    raise Conflict("Impossibile assegnare un numero avviso univoco: riprovare")


def _original(notice: ScarichiNotice, positions) -> dict:
    """The notice as registered; a notice addressed to a holder names the holder too."""
    original = {
        "notice_id": str(notice.id),
        "notice_number": notice.notice_number,
        "protocol_reference": notice.protocol_reference,
        "sha256": notice.sha256,
        "years": [row.year for row in positions],
        "amounts": {str(row.year): str(row.amount) for row in positions},
    }
    if notice.copy_of_id is not None:
        original["copy_of_id"] = str(notice.copy_of_id)
    if notice.recipient_subject_id:
        original["recipient"] = {
            "subject_id": str(notice.recipient_subject_id),
            "role": notice.recipient_role,
            "name": notice.recipient_name,
            "tax_code": notice.recipient_tax_code,
            "qualification": notice.qualification,
        }
    return original


def register(db: Session, notice: ScarichiNotice, positions, actor_id: int) -> NoticeDocument:
    """One Register document per notice, with one position per annuality."""
    if notice.register_document_id is not None:
        return db.get(NoticeDocument, notice.register_document_id)
    original = _original(notice, positions)
    document = NoticeDocument(
        id=uuid4(),
        source_system=SOURCE_SYSTEM,
        source_key=str(notice.id),
        document_number=notice.notice_number,
        tax_code=notice.tax_code,
        issued_on=datetime.now(UTC).astimezone(_ROME).date(),
        original_json=original,
    )
    db.add(document)
    db.flush()
    for row in positions:
        db.add(
            NoticePosition(
                id=uuid4(),
                document_id=document.id,
                source_namespace=SOURCE_NAMESPACE,
                source_reference=f"{row.year}:{notice.tax_code}",
                tax_year=row.year,
                avviso_id=None,
            )
        )
    db.add(NoticeNotification(document_id=document.id, state="nessuna_evidenza"))
    db.add(
        NoticeEvidence(
            document_id=document.id,
            source_system=SOURCE_SYSTEM,
            source_key=str(notice.id),
            kind="documento_generato",
            reference=f"protocollo {notice.protocol_reference}",
            original_json=original,
        )
    )
    db.add(
        NoticeAudit(
            document_id=document.id,
            version=1,
            actor_id=actor_id,
            action="generate_document",
            reason="Avviso scarichi protocollato, nessun invio",
            before_json={},
            after_json=original,
        )
    )
    notice.register_document_id = document.id
    db.flush()
    return document
