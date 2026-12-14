"""Registered letters known only from the office archive, listed with the Posta Online ones.

Three sources feed the list: the 2023 acts already in the notice register, the
acceptance receipts of the 2024 Riordino mailings and the scanned return postcards on
the NAS. Each archive row carries its procedure and, when known, the act; it never
enters the anomaly queue, the matcher, the notice register or the recovery of costs.
Nothing is linked by name: an archive row has no avviso.
"""

import csv
import re
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.ruolo.enums import (
    RuoloTributiRegisteredMailMatchStatus,
    RuoloTributiRegisteredMailRecoveryStatus,
)
from app.modules.ruolo.models import RuoloTributiRegisteredMail
from app.modules.ruolo.notice_register_models import (
    NoticeAttempt,
    NoticeDocument,
    NoticeEvidence,
    NoticeNotification,
    NoticePosition,
)
from app.modules.ruolo.services.notice_import_events import (
    CARD_FILE,
    FILES_SOURCE,
    SHIPMENTS_SOURCE,
)

REGISTER_ATTI = "registro_atti_2023"
NAS_RIORDINO = "nas_riordino_2024"
NAS_CARTOLINE = "nas_cartoline"
SOURCES = frozenset({REGISTER_ATTI, NAS_RIORDINO, NAS_CARTOLINE})

ATTI_CATEGORY = "atti_2023"
RIORDINO_CATEGORY = "riordino_fondiario"
CARTOLINE_CATEGORY = "archivio_cartoline"
CATEGORIES = frozenset({ATTI_CATEGORY, CARTOLINE_CATEGORY})

ATTI_PROCEDURE = "Atti 2023 · solleciti ruoli 2018-2019-2020 (ottobre 2023)"
RIORDINO_PROCEDURE = "Riordino fondiario Marrubiu · pubblicazione finale luglio 2024"
SOLLECITI_PROCEDURE = "Solleciti ruoli 2022-2023 · Posta Online (nov 2024 - apr 2025)"
UNKNOWN_PROCEDURE = "Raccomandata cartacea · procedura non identificata"
SOLLECITI_SERIES = re.compile(r"^6195\d{8}$|^61960[0-8]\d{6}$")
RIORDINO_SERIES = re.compile(r"^61957[78]\d{6}$")
CATEGORY_REASON = (
    "Raccomandata d'archivio importata dal NAS: non è un sollecito Posta Online da abbinare"
)
NOT_NOTIFIED = "da_verificare"


@dataclass
class ArchiveRow:
    source_system: str
    key: str
    category: str
    procedure: str
    shipment_name: str
    tracking: str | None = None
    sent_at: datetime | None = None
    name: str | None = None
    address: str | None = None
    city: str | None = None
    zipcode: str | None = None
    years: list[int] | None = None
    reference: dict = field(default_factory=dict)


@dataclass
class ImportReport:
    created: dict[str, int] = field(default_factory=lambda: defaultdict(int))
    skipped: dict[str, int] = field(default_factory=lambda: defaultdict(int))

    def as_dict(self) -> dict:
        return {"created": dict(self.created), "skipped": dict(self.skipped)}


def is_archive(mail: RuoloTributiRegisteredMail | None) -> bool:
    return mail is not None and mail.source_system in SOURCES


def digits(value: object) -> str:
    return re.sub(r"\D", "", str(value or ""))


def _midday(day: date | None) -> datetime | None:
    return None if day is None else datetime.combine(day, time(12), tzinfo=UTC)


def cartolina_procedure(tracking: str) -> str:
    """The procedure follows from the series of the number, never from the name."""
    if SOLLECITI_SERIES.match(tracking):
        return SOLLECITI_PROCEDURE
    return UNKNOWN_PROCEDURE


def _first_name(shipment: dict | None, document: dict | None) -> str | None:
    name = (shipment or {}).get("name")
    if name:
        return name
    recipients = (document or {}).get("recipients") or []
    return next((item.get("name") for item in recipients if item.get("name")), None)


def _register_cards(db: Session, attempt_ids: list) -> dict:
    cards: dict = defaultdict(list)
    query = select(NoticeEvidence).where(
        NoticeEvidence.source_system == FILES_SOURCE,
        NoticeEvidence.kind == CARD_FILE,
        NoticeEvidence.attempt_id.in_(attempt_ids),
    )
    for evidence in db.scalars(query.order_by(NoticeEvidence.reference, NoticeEvidence.id)):
        name = (evidence.original_json.get("file") or {}).get("name") or evidence.reference
        cards[evidence.attempt_id].append(name)
    return cards


def _register_years(db: Session, document_ids: list) -> dict:
    years: dict = defaultdict(set)
    query = select(NoticePosition.document_id, NoticePosition.tax_year).where(
        NoticePosition.document_id.in_(document_ids)
    )
    for document_id, year in db.execute(query):
        years[document_id].add(year)
    return years


def atti_rows(db: Session) -> list[ArchiveRow]:
    """One row per letter of the 2023 acts, read from the register without changing it."""
    shipment = (
        select(NoticeEvidence.original_json)
        .where(
            NoticeEvidence.source_system == NoticeAttempt.source_system,
            NoticeEvidence.source_key == NoticeAttempt.source_key,
        )
        .limit(1)
        .scalar_subquery()
    )
    query = (
        select(
            NoticeAttempt,
            NoticeDocument.document_number,
            NoticeDocument.tax_code,
            NoticeDocument.original_json,
            shipment.label("shipment_json"),
            NoticeNotification.state,
            NoticeNotification.notified_on,
        )
        .join(NoticeDocument, NoticeDocument.id == NoticeAttempt.document_id)
        .outerjoin(NoticeNotification, NoticeNotification.document_id == NoticeAttempt.document_id)
        .where(
            NoticeAttempt.source_system == SHIPMENTS_SOURCE, NoticeAttempt.cancelled_at.is_(None)
        )
        .order_by(NoticeDocument.document_number, NoticeAttempt.id)
    )
    records = db.execute(query).all()
    cards = _register_cards(db, [row.NoticeAttempt.id for row in records])
    years = _register_years(db, [row.NoticeAttempt.document_id for row in records])
    return [_atti_row(row, cards, years) for row in records]


def _atti_row(row, cards: dict, years: dict) -> ArchiveRow:
    attempt = row.NoticeAttempt
    shipment = row.shipment_json or {}
    return ArchiveRow(
        source_system=REGISTER_ATTI,
        key=str(attempt.id),
        category=ATTI_CATEGORY,
        procedure=ATTI_PROCEDURE,
        shipment_name=f"Atti 2023 · atto {row.document_number}",
        tracking=digits(attempt.tracking_code) or None,
        sent_at=attempt.sent_at,
        name=_first_name(shipment, row.original_json),
        years=sorted(years.get(attempt.document_id, ())) or None,
        reference={
            "act_number": row.document_number,
            "tax_code": row.tax_code,
            "notice_document_id": str(attempt.document_id),
            "notice_attempt_id": str(attempt.id),
            "distinta": shipment.get("sheet"),
            "notification_state": row.state or NOT_NOTIFIED,
            "notified_on": row.notified_on.isoformat() if row.notified_on else None,
            "cards": cards.get(attempt.id, []),
        },
    )


def _read_csv(path: Path) -> list[dict]:
    with path.open(newline="", encoding="utf-8") as handle:
        return list(csv.DictReader(handle))


def riordino_rows(path: Path) -> list[ArchiveRow]:
    """Acceptance receipts: CSV with tracking, accepted (dd/mm/yyyy), name, address, city, cap, file."""
    rows = []
    for item in _read_csv(path):
        tracking = digits(item["tracking"])
        accepted = datetime.strptime(item["accepted"].strip(), "%d/%m/%Y").date()
        rows.append(
            ArchiveRow(
                source_system=NAS_RIORDINO,
                key=tracking,
                category=RIORDINO_CATEGORY,
                procedure=RIORDINO_PROCEDURE,
                shipment_name=f"Riordino Marrubiu 2024 · invio del {accepted:%d/%m/%Y}",
                tracking=tracking,
                sent_at=_midday(accepted),
                name=item["name"].strip() or None,
                address=item["address"].strip() or None,
                city=item["city"].strip() or None,
                zipcode=item["cap"].strip() or None,
                reference={"receipt_file": item["file"].strip()},
            )
        )
    return rows


def cartoline_rows(path: Path) -> list[ArchiveRow]:
    """Postcard index: CSV with tracking, scan_date (yyyy-mm-dd), surname, name, address, file."""
    rows = []
    for item in _read_csv(path):
        tracking = digits(item["tracking"])
        if not tracking or RIORDINO_SERIES.match(tracking):
            continue
        name = " ".join(part.strip() for part in (item["surname"], item["name"]) if part.strip())
        procedure = cartolina_procedure(tracking)
        rows.append(
            ArchiveRow(
                source_system=NAS_CARTOLINE,
                key=tracking,
                category=CARTOLINE_CATEGORY,
                procedure=procedure,
                shipment_name=procedure,
                tracking=tracking,
                name=name or None,
                address=item["address"].strip() or None,
                reference={
                    "card_file": item["file"].strip(),
                    "scan_date": item["scan_date"].strip() or None,
                    "procedure_basis": "serie del numero di raccomandata",
                },
            )
        )
    return rows


def _known_tracking(db: Session) -> tuple[set[str], set[str]]:
    """Numbers of the stored mails, and of the register letters (the source of the acts)."""
    mails = db.scalars(
        select(RuoloTributiRegisteredMail.tracking_number).where(
            RuoloTributiRegisteredMail.tracking_number.is_not(None)
        )
    )
    attempts = db.scalars(
        select(NoticeAttempt.tracking_code).where(NoticeAttempt.tracking_code.is_not(None))
    )
    return {digits(value) for value in mails} - {""}, {digits(value) for value in attempts} - {""}


def _known_keys(db: Session) -> set[tuple[str, str]]:
    query = select(
        RuoloTributiRegisteredMail.source_system, RuoloTributiRegisteredMail.source_shipment_id
    ).where(RuoloTributiRegisteredMail.source_system.in_(SOURCES))
    return set(db.execute(query).tuples())


def _mail(row: ArchiveRow, now: datetime) -> RuoloTributiRegisteredMail:
    return RuoloTributiRegisteredMail(
        source_system=row.source_system,
        source_shipment_id=row.key,
        recipient_index=0,
        shipment_name=row.shipment_name,
        service="Raccomandata A/R",
        status_label="Archivio",
        sent_at=row.sent_at,
        recipient_name=row.name,
        recipient_address=row.address,
        recipient_city=row.city,
        recipient_zipcode=row.zipcode,
        tracking_number=row.tracking,
        annualita_json=row.years,
        match_status=RuoloTributiRegisteredMailMatchStatus.UNMATCHED.value,
        match_reason="Raccomandata d'archivio: nessun abbinamento automatico",
        recovery_status=RuoloTributiRegisteredMailRecoveryStatus.NOT_RECOVERABLE.value,
        raw_payload_json={
            "archive": {"origin": row.source_system, "procedure": row.procedure, **row.reference}
        },
        category=row.category,
        category_reason=CATEGORY_REASON,
        category_updated_at=now,
    )


def import_rows(db: Session, rows: list[ArchiveRow]) -> ImportReport:
    """Idempotent; a number already known to GAIA, from any source, is never added twice.

    Caller owns the transaction: a dry run simply rolls back.
    """
    report = ImportReport()
    known_keys = _known_keys(db)
    known_tracking, register_tracking = _known_tracking(db)
    now = datetime.now(UTC)
    for row in rows:
        if (row.source_system, row.key) in known_keys:
            report.skipped[f"{row.source_system}:già_importata"] += 1
            continue
        in_register = row.source_system != REGISTER_ATTI and row.tracking in register_tracking
        if row.tracking and (row.tracking in known_tracking or in_register):
            report.skipped[f"{row.source_system}:numero_già_presente"] += 1
            continue
        db.add(_mail(row, now))
        known_keys.add((row.source_system, row.key))
        if row.tracking:
            known_tracking.add(row.tracking)
        report.created[row.source_system] += 1
    db.flush()
    return report
