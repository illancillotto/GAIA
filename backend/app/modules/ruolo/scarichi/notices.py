"""Notices: drafts from approved runs, duplicate protection and explicit finalization."""

from collections.abc import Sequence
from datetime import UTC, datetime
from decimal import Decimal
from hashlib import sha256
from io import BytesIO
from uuid import UUID
from zipfile import ZIP_DEFLATED, ZipFile

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.modules.communications import modes
from app.modules.communications.models import CommunicationMessage
from app.modules.ruolo.scarichi import (
    attachments,
    checks,
    document,
    downloads,
    extra_pecs,
    holders,
    recipient_box,
    register,
    schemas,
)
from app.modules.ruolo.scarichi.common import Conflict, audit, fields, lock_year, require
from app.modules.ruolo.scarichi.models import (
    ScarichiNotice,
    ScarichiNoticePosition,
    ScarichiPayer,
    ScarichiRun,
    ScarichiRunPayer,
)
from app.modules.ruolo.services import poste_dispatch_scarichi

NOTICE_FIELDS = (
    "id",
    "notice_number",
    "register_document_id",
    "tax_code",
    "name",
    "total",
    "status",
    "template_version",
    "sha256",
    "protocol_reference",
    "cancel_reason",
    "created_at",
    *holders.SNAPSHOT,
    "copy_of_id",
    "replaced_at",
    "replaced_by",
)
COPY_FIELDS = ("id", "recipient_name", "recipient_tax_code", "recipient_role", "status")
# A PEC or email past approval may already be with the provider: the notice stays.
DISPATCHED = ("queued", "sending", "submitted", "uncertain", "accepted", "delivered")


def _positions(db: Session, notice_id: UUID):
    query = select(ScarichiNoticePosition).where(ScarichiNoticePosition.notice_id == notice_id)
    return db.scalars(query.order_by(ScarichiNoticePosition.year)).all()


def _copies(db: Session, notice: ScarichiNotice) -> list[ScarichiNotice]:
    """The recipient copies of a final original, oldest first."""
    query = select(ScarichiNotice).where(ScarichiNotice.copy_of_id == notice.id)
    return list(db.scalars(query.order_by(ScarichiNotice.created_at, ScarichiNotice.id)))


def _related(db: Session, notice: ScarichiNotice) -> dict:
    """The files frozen with the notice and its recipient copies."""
    files = [attachments.describe(row) for row in attachments.frozen(db, notice.id)]
    copies = [fields(row, *COPY_FIELDS) for row in _copies(db, notice)]
    return {"attachments": files, "copies": copies}


def describe(db: Session, notice: ScarichiNotice) -> dict:
    years = [fields(row, "year", "amount", "run_id") for row in _positions(db, notice.id)]
    return {**fields(notice, *NOTICE_FIELDS), "positions": years, **_related(db, notice)}


def _payable(db: Session, year: int, tax_code: str) -> ScarichiRunPayer:
    lock_year(db, year)
    payer = db.get(ScarichiPayer, (year, tax_code))
    if payer and payer.hold_reason:
        raise Conflict(f"{year}: posizione sospesa ({payer.hold_reason})")
    if payer and (payer.requested_amount is not None or payer.requested_reference):
        raise Conflict(f"{year}: importo già richiesto ({payer.requested_reference})")
    row = db.scalar(
        select(ScarichiRunPayer)
        .join(ScarichiRun, ScarichiRun.id == ScarichiRunPayer.run_id)
        .where(
            ScarichiRun.year == year,
            ScarichiRun.status == "approved",
            ScarichiRunPayer.tax_code == tax_code,
        )
    )
    if row is None:
        raise Conflict(f"{year}: nessun riparto approvato per {tax_code}")
    return row


def _active(db: Session, year: int, tax_code: str) -> ScarichiNotice | None:
    return db.scalar(
        select(ScarichiNotice)
        .join(ScarichiNoticePosition, ScarichiNoticePosition.notice_id == ScarichiNotice.id)
        .where(ScarichiNoticePosition.active_key == f"{year}:{tax_code}")
    )


def existing(db: Session, tax_code: str, years: list[int], layout: str) -> ScarichiNotice | None:
    """The draft already prepared for exactly these years; any other active notice conflicts."""
    active = {notice.id: notice for year in years if (notice := _active(db, year, tax_code))}
    if not active:
        return None
    notice = next(iter(active.values()))
    same = [row.year for row in _positions(db, notice.id)] == years
    if len(active) == 1 and same and document.layout(notice) == layout:
        return notice
    raise Conflict("Esiste già un avviso attivo per una delle annualità selezionate")


def _draft(db: Session, tax_code: str, years: list[int], layout: str, actor_id: int):
    rows = {year: _payable(db, year, tax_code) for year in years}
    if found := existing(db, tax_code, years, layout):
        return {**describe(db, found), "existing": True}
    latest = rows[years[-1]]
    notice = ScarichiNotice(
        tax_code=tax_code,
        name=latest.name,
        total=sum((row.amount for row in rows.values()), Decimal(0)),
        status="draft",
        template_version=document.version(layout),
        pdf=b"",
        sha256="",
        actor_id=actor_id,
        created_at=datetime.now(UTC),
    )
    db.add(notice)
    db.flush()
    for year, row in rows.items():
        db.add(
            ScarichiNoticePosition(
                notice_id=notice.id,
                year=year,
                run_id=row.run_id,
                amount=row.amount,
                active_key=f"{year}:{tax_code}",
            )
        )
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise Conflict("Avviso già in preparazione per una delle annualità") from exc
    _render(db, notice)
    audit(db, actor_id, "draft", f"notice:{notice.id}", year=years[-1], after={"years": years})
    return {**describe(db, notice), "existing": False}


def create(db: Session, body: schemas.NoticeInput, actor_id: int) -> dict:
    """Repeating the same request returns the drafts already prepared."""
    years = sorted(body.years)
    groups = [[year] for year in years] if body.layout == "separate" else [years]
    return {"items": [_draft(db, body.tax_code, group, body.layout, actor_id) for group in groups]}


def category(db: Session, tax_code: str, years: list[int]) -> str | None:
    """The kind of recipient, when every year of the notice agrees on it."""
    found = {
        db.scalar(
            select(ScarichiPayer.category).where(
                ScarichiPayer.year == year, ScarichiPayer.tax_code == tax_code
            )
        )
        for year in years
    }
    return found.pop() if len(found) == 1 else None


def _redraw(db: Session, *conditions) -> int:
    """Drafts drawn again with the current graphics, office texts and holder."""
    drafts = db.scalars(
        select(ScarichiNotice)
        .where(ScarichiNotice.status == "draft", ScarichiNotice.copy_of_id.is_(None), *conditions)
        .order_by(ScarichiNotice.created_at, ScarichiNotice.id)
        .with_for_update()
    ).all()
    for notice in drafts:
        notice.template_version = document.version(document.layout(notice))
        _render(db, notice)
    return len(drafts)


def refresh_drafts(db: Session, actor_id: int) -> dict:
    """Redraws every draft with the current graphics and office texts; numbered notices stay."""
    count = _redraw(db)
    audit(db, actor_id, "refresh_drafts", "notices", after={"drafts": count})
    return {"refreshed": count}


def redraw(db: Session, tax_code: str) -> int:
    """The drafts of one taxpayer, after its holder changed."""
    return _redraw(db, ScarichiNotice.tax_code == tax_code)


def others(db: Session, notice: ScarichiNotice) -> list[document.Other]:
    """The second address of the latest payer card, with the additional PEC when it is one.

    A notice addressed to a holder goes to the holder only, as its letters do; additional
    PECs without a second address print nothing, as before.
    """
    if notice.recipient:
        return []
    year = max(row.year for row in _positions(db, notice.id))
    payer = db.get(ScarichiPayer, (year, notice.tax_code))
    if not (getattr(payer, "second_address", None) or "").strip():
        return []
    pecs = [row.address for row in extra_pecs.active(db, notice.tax_code)]
    town = " ".join(filter(None, (payer.second_cap, payer.second_city, payer.second_province)))
    postal = ", ".join(filter(None, (payer.second_address, town)))
    pec = pecs[0] if len(pecs) == 1 else None
    return [document.Other(payer.second_name or notice.name, postal, pec)]


def _render(db: Session, notice: ScarichiNotice) -> None:
    """Every drawing reads the active holder: the final one freezes it with the notice."""
    holders.stamp(db, notice)
    _draw(db, notice)


def _draw(db: Session, notice: ScarichiNotice) -> None:
    """The PDF with the recipient already on the notice, as a frozen one needs."""
    box = () if notice.recipient else recipient_box.lines(db, notice.tax_code)
    drawn = document.Addressed(notice, others(db, notice), box)
    notice.pdf = document.render(drawn, pages(db, notice))
    notice.sha256 = sha256(notice.pdf).hexdigest()
    db.flush()


def pages(db: Session, notice: ScarichiNotice) -> list[tuple]:
    """Each year with its run and quota, read with the text meant for this recipient."""
    positions = _positions(db, notice.id)
    kind = category(db, notice.tax_code, [row.year for row in positions])
    return [
        (
            document.RecipientYear(lock_year(db, row.year, editable=False), kind),
            db.get(ScarichiRun, row.run_id),
            db.get(ScarichiRunPayer, (row.run_id, notice.tax_code)),
        )
        for row in positions
    ]


def _ready(db: Session, notice: ScarichiNotice, positions) -> None:
    """Clearance, the office texts for this kind of recipient and a current run."""
    years = [lock_year(db, row.year) for row in positions]
    for year in years:
        if not year.notices_cleared:
            raise Conflict(f"{year.year}: emissione avvisi non autorizzata dall'ufficio")
    kind = category(db, notice.tax_code, [year.year for year in years])
    if kind is None:
        raise Conflict("Classificare il contribuente come Comune, altro ente o privato")
    for year, row in zip(years, positions, strict=True):
        if not getattr(year, document.NOTICE_TEXTS[kind]) or not year.payment_text:
            missing = document.RECIPIENTS[kind]
            raise Conflict(f"{row.year}: testo dell'avviso {missing} o pagamento mancanti")
        if _payable(db, row.year, notice.tax_code).run_id != row.run_id:
            raise Conflict(f"{row.year}: riparto superato, annullare e rigenerare l'avviso")


def finalize(db: Session, notice_id: UUID, reason: str, actor_id: int) -> dict:
    """Numbers the notice and freezes the document with its maps and area details."""
    notice = require(db, ScarichiNotice, notice_id, "Avviso")
    positions = _positions(db, notice_id)
    _ready(db, notice, positions)
    db.refresh(notice)
    if notice.status != "draft":
        raise Conflict("Solo una bozza può diventare definitiva")
    years = [row.year for row in positions]
    register.assign_number(db, notice, years)
    notice.status = "final"
    _render(db, notice)
    frozen = attachments.freeze(db, notice.id, notice.tax_code, actor_id)
    audit(
        db,
        actor_id,
        "finalize",
        f"notice:{notice.id}",
        year=positions[-1].year,
        after={
            "sha256": notice.sha256,
            "notice_number": notice.notice_number,
            "attachments": [row["sha256"] for row in frozen],
        },
        reason=reason,
    )
    return describe(db, notice)


def cancel(db: Session, notice_id: UUID, reason: str, actor_id: int) -> dict:
    """A copy is cancelled alone; an original takes its copies along, if none has left."""
    notice = require(db, ScarichiNotice, notice_id, "Avviso")
    positions = _positions(db, notice_id)
    for row in positions:
        lock_year(db, row.year)
    _refresh_undispatched(db, notice)
    if notice.status == "cancelled":
        raise Conflict("Avviso già annullato")
    poste_dispatch_scarichi.cancel_guard(db, notice_id)
    for row in _cancellation(db, notice):
        _cancelled(db, row, reason, actor_id)
    db.flush()
    return describe(db, notice)


def _cancellation(db: Session, notice: ScarichiNotice) -> list[ScarichiNotice]:
    """The notice with its live recipient copies, once none of them has left."""
    live = [row for row in _copies(db, notice) if row.status != "cancelled"]
    for row in live:
        _cancellable_copy(db, row)
    return [*live, notice]


def _cancellable_copy(db: Session, copy: ScarichiNotice) -> None:
    """A copy already with the provider, or in a Poste lot, keeps its original alive."""
    try:
        _refresh_undispatched(db, copy)
        poste_dispatch_scarichi.cancel_guard(db, copy.id)
    except Conflict as exc:
        raise Conflict(f"Copia per {copy.recipient_name}: {exc}") from exc


def _cancelled(db: Session, notice: ScarichiNotice, reason: str, actor_id: int) -> None:
    positions = _positions(db, notice.id)
    before = {"status": notice.status}
    notice.status, notice.cancel_reason = "cancelled", reason
    for row in positions:
        row.active_key = None
    audit(
        db,
        actor_id,
        "cancel",
        f"notice:{notice.id}",
        year=positions[-1].year,
        before=before,
        reason=reason,
    )


def _refresh_undispatched(db: Session, notice: ScarichiNotice) -> None:
    """Locks the notice against the outbox checks, which share it, then refuses
    a notice whose PEC or email may already be with the provider."""
    db.scalar(select(ScarichiNotice.id).where(ScarichiNotice.id == notice.id).with_for_update())
    db.refresh(notice)
    query = select(CommunicationMessage.id).where(
        *modes.official_of("scarichi", notice.id),
        CommunicationMessage.state.in_(DISPATCHED),
    )
    if db.scalar(query.limit(1)) is not None:
        raise Conflict("Avviso già in invio o inviato via PEC/email: annullamento non consentito")


def _departed(db: Session, notice: ScarichiNotice) -> bool:
    """Its PEC or email may be with the provider, or its letter is in a Poste lot."""
    try:
        _refresh_undispatched(db, notice)
        poste_dispatch_scarichi.cancel_guard(db, notice.id)
    except Conflict:
        return True
    return False


def _print_protocol(db: Session, notice: ScarichiNotice, reference: str) -> None:
    """The PDF shows the protocol; one that has left stays as it was sent."""
    departed = _departed(db, notice)
    notice.protocol_reference = reference
    if not departed:
        notice.template_version = document.version(document.layout(notice))
        _draw(db, notice)


def set_protocol(db: Session, notice_id: UUID, reference: str, actor_id: int) -> dict:
    """Records a protocol number assigned elsewhere and enters the Notice Register.

    The protocol is printed on the notice, which keeps number, recipient and files.
    It can be corrected later; the Register entry is created only once.
    """
    notice = require(db, ScarichiNotice, notice_id, "Avviso")
    positions = _positions(db, notice_id)
    for row in positions:
        lock_year(db, row.year, editable=False)
    db.refresh(notice)
    if notice.status != "final":
        raise Conflict("Il protocollo si registra solo su un avviso definitivo")
    before = fields(notice, "protocol_reference", "sha256")
    if notice.protocol_reference != reference:
        _print_protocol(db, notice, reference)
    register.register(db, notice, positions, actor_id)
    audit(
        db,
        actor_id,
        "protocol",
        f"notice:{notice.id}",
        year=positions[-1].year,
        before=before,
        after=fields(notice, "protocol_reference", "sha256"),
    )
    db.flush()
    return describe(db, notice)


def _reviewed(db: Session, notice: ScarichiNotice) -> dict:
    return {**describe(db, notice), "review": checks.review(db, notice)}


def _grouped(rows: Sequence[ScarichiNotice]) -> list[ScarichiNotice]:
    """Each original followed by its recipient copies, oldest copy first."""
    copies: dict[UUID, list[ScarichiNotice]] = {}
    for row in sorted(rows, key=lambda item: (item.created_at, str(item.id))):
        if row.copy_of_id is not None:
            copies.setdefault(row.copy_of_id, []).append(row)
    ordered = []
    for row in rows:
        if row.copy_of_id is None:
            ordered += [row, *copies.pop(row.id, [])]
    return ordered + [row for group in copies.values() for row in group]


def listing(db: Session, year: int | None) -> dict:
    query = select(ScarichiNotice).order_by(ScarichiNotice.created_at.desc(), ScarichiNotice.id)
    if year is not None:
        ids = select(ScarichiNoticePosition.notice_id).where(ScarichiNoticePosition.year == year)
        query = query.where(ScarichiNotice.id.in_(ids))
    return {"items": [_reviewed(db, notice) for notice in _grouped(db.scalars(query).all())]}


def pdf(db: Session, notice_id: UUID) -> ScarichiNotice:
    return require(db, ScarichiNotice, notice_id, "Avviso")


def filename(db: Session, notice: ScarichiNotice) -> str:
    years = "-".join(str(row.year) for row in _positions(db, notice.id))
    return downloads.pdf_name(notice, years)


def archive(db: Session, ids: list[UUID]) -> bytes:
    output = BytesIO()
    with ZipFile(output, "w", ZIP_DEFLATED) as bundle:
        for notice_id in dict.fromkeys(ids):
            notice = pdf(db, notice_id)
            bundle.writestr(filename(db, notice), notice.pdf)
    return output.getvalue()
