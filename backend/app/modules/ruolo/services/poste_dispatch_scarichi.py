"""Posta Online lots for scarichi notices, through the same outbox as the Ruolo reminders.

A scarichi item ships one A4 PDF: the notice, then its frozen area details, maps
and other files. Only a final notice with a registered protocol is shippable, and
the sent shipment lands on the notice's own Notice Register document. A recipient
copy ships under its own name (``GAIA SCARICHI <number> E<hash>``) and only to the address of
its recipient; an original replaced by its copies is not shippable any more.
"""

from itertools import chain
from uuid import UUID, uuid4

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models.posta_online import PostaOnlineCredential
from app.modules.ruolo.models import RuoloTributiRegisteredMail
from app.modules.ruolo.notice_register_models import NoticeAttempt, NoticeDocument, active_attempts
from app.modules.ruolo.notice_register_schemas import OperatorChange
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem, PosteDispatchLot
from app.modules.ruolo.poste_dispatch_schemas import ScarichiPosteLotCreate
from app.modules.ruolo.scarichi import attachments
from app.modules.ruolo.scarichi.models import (
    ScarichiNotice,
    ScarichiNoticePosition,
    ScarichiPayer,
    ScarichiRunPayer,
)
from app.modules.ruolo.services import poste_dispatch as dispatch
from app.modules.ruolo.services import poste_dispatch_recipient as recipients
from app.modules.ruolo.services.notice_register import (
    RegisterConflict,
    RegisterNotFound,
    _audit,
    _document,
    _snapshot,
)
from app.modules.ruolo.services.poste_dispatch_pdf import compose
from app.modules.ruolo.services.poste_dispatch_state import (
    DispatchConflict,
    DispatchNotFound,
    attach_artifact,
    source_key,
)

ATTEMPT_SOURCE = "gaia_poste_dispatch"
_SETTLED = ("cancelled",)
_ADDRESS_FIELDS = ("address", "city", "cap")
_SECOND_FIELDS = (*_ADDRESS_FIELDS, "province")
RECIPIENT = recipients.RECIPIENT_FIELDS
# The second letter of the same notice: its own shipment name and reservation.
SECOND_SUFFIX = "B"


def _default_account(db: Session) -> int:
    """Without a choice the only active Poste account is used; never a guess among several."""
    active = list(
        db.scalars(select(PostaOnlineCredential.id).where(PostaOnlineCredential.active.is_(True)))
    )
    if len(active) != 1:
        raise DispatchConflict("Scegliere l'account Poste del lotto")
    return active[0]


def _latest(db: Session, notice: ScarichiNotice) -> ScarichiNoticePosition:
    return db.scalar(
        select(ScarichiNoticePosition)
        .where(ScarichiNoticePosition.notice_id == notice.id)
        .order_by(ScarichiNoticePosition.year.desc())
        .limit(1)
    )


def second_recipient(db: Session, notice: ScarichiNotice) -> dict[str, str] | None:
    """The second address in the payer's card of the latest annuality, if any.

    A notice addressed to a holder goes to the holder only.
    """
    if notice.recipient:
        return None
    payer = db.get(ScarichiPayer, (_latest(db, notice).year, notice.tax_code))
    if payer is None or not recipients.clean(payer.second_address):
        return None
    name, extra = recipients.split_name(recipients.clean(notice.name))
    return {
        "name": name,
        "name_extra": recipients.clean(payer.second_name) or extra,
        **{field: recipients.clean(getattr(payer, f"second_{field}")) for field in _SECOND_FIELDS},
    }


def recipient(db: Session, notice: ScarichiNotice) -> dict[str, str]:
    """Name and address printed on the notice: the holder's letter, or the taxpayer's."""
    if notice.recipient:
        return {field: recipients.clean(notice.recipient.get(field)) for field in RECIPIENT}
    return _taxpayer(db, notice)


def _taxpayer(db: Session, notice: ScarichiNotice) -> dict[str, str]:
    """Name and address printed on the notice, from the run of its latest annuality.

    Runs calculated before the province existed lack it: the payer's current
    province is used only if the payer still has the same printed address.
    """
    position = _latest(db, notice)
    printed = db.get(ScarichiRunPayer, (position.run_id, notice.tax_code)).recipient or {}
    province = printed.get("province")
    if not province:
        payer = db.get(ScarichiPayer, (position.year, notice.tax_code))
        same = payer is not None and all(
            recipients.clean(getattr(payer, field)) == recipients.clean(printed.get(field))
            for field in _ADDRESS_FIELDS
        )
        province = payer.province if same else None
    name, extra = recipients.split_name(recipients.clean(notice.name))
    return {
        "name": name,
        "name_extra": extra,
        **{field: recipients.clean(printed.get(field)) for field in _ADDRESS_FIELDS},
        "province": recipients.clean(province),
    }


def artifact(db: Session, notice: ScarichiNotice, *, include_maps: bool) -> bytes:
    parts = [(f"Avviso {notice.notice_number}", notice.pdf)]
    parts += [
        (f"Allegato {row.filename}", row.content)
        for row in attachments.frozen(db, notice.id)
        if include_maps or row.kind != "map"
    ]
    document = compose(parts)
    if len(document) > dispatch.MAX_ARTIFACT_BYTES:
        hint = " o creare il lotto senza mappe" if include_maps else ""
        raise DispatchConflict(
            f"Avviso {notice.notice_number}: il documento da spedire pesa "
            f"{len(document) / 1024 / 1024:.1f} MB, oltre il limite Poste di 7 MB. "
            f"Inviarlo via PEC{hint}"
        )
    return document


def _new_item(
    lot: PosteDispatchLot, notice: ScarichiNotice, document: bytes, letter: tuple[str, dict]
) -> PosteDispatchItem:
    number, address = letter
    name = recipients.scarichi_shipment_name(number)
    item = PosteDispatchItem(
        lot_id=lot.id,
        scarichi_notice_id=notice.id,
        notice_number=number,
        shipment_name=name,
        active_key=name,
        status="address_pending",
        recipient=address,
    )
    item.active_source_key = source_key(item)
    attach_artifact(item, document)
    return item


def unsent(notice_id: UUID):
    """Letters of the notice not yet sent nor cancelled."""
    return select(PosteDispatchItem).where(
        PosteDispatchItem.scarichi_notice_id == notice_id,
        PosteDispatchItem.status.not_in(("sent", "cancelled")),
    )


def original_pending(db: Session, notice: ScarichiNotice) -> bool:
    """A copy whose original still has a letter waiting to be deleted on Posta Online."""
    if notice.copy_of_id is None:
        return False
    query = unsent(notice.copy_of_id).with_only_columns(PosteDispatchItem.id).limit(1)
    return db.scalar(query) is not None


def require_original_removed(db: Session, notice: ScarichiNotice) -> None:
    if original_pending(db, notice):
        raise DispatchConflict(
            "Attendi la rimozione su Posta Online della raccomandata dell'avviso originale"
        )


def _letter_number(notice: ScarichiNotice, address: dict) -> str:
    """The number of a copy carries the identity of its recipient, as the Ruolo copies."""
    if notice.copy_of_id is None:
        return notice.notice_number
    return recipients.heir_shipment_name(notice.notice_number, address).removeprefix("GAIA ")


def _letters(db: Session, notice: ScarichiNotice, addresses: str) -> list[tuple[str, dict]]:
    """Number and address of each letter; ``both`` adds the second only where the card has one."""
    number = notice.notice_number
    address = recipient(db, notice)
    letters = [] if addresses == "second" else [(_letter_number(notice, address), address)]
    second = second_recipient(db, notice) if addresses != "primary" else None
    if second:
        letters.append((f"{number} {SECOND_SUFFIX}", second))
    elif addresses == "second":
        raise DispatchConflict(
            f"Avviso {number}: nessun secondo indirizzo nella scheda del contribuente"
        )
    return letters


def _items(
    db: Session, lot: PosteDispatchLot, notice: ScarichiNotice, body: ScarichiPosteLotCreate
) -> list[PosteDispatchItem]:
    """The letters of one notice, all with the same document."""
    if notice.status != "final" or notice.register_document_id is None:
        raise DispatchConflict(
            f"Avviso {notice.notice_number or notice.id}: spedibile solo se definitivo "
            "e con il protocollo registrato"
        )
    if notice.replaced_at is not None:
        raise DispatchConflict(
            f"Avviso {notice.notice_number}: sostituito dalle copie per destinatario, "
            "spedire le copie"
        )
    require_original_removed(db, notice)
    letters = _letters(db, notice, body.addresses)
    document = artifact(db, notice, include_maps=body.include_maps)
    return [_new_item(lot, notice, document, letter) for letter in letters]


def create_lot(db: Session, body: ScarichiPosteLotCreate, *, actor_id: int) -> PosteDispatchLot:
    notice_ids = body.notice_ids
    if not 1 <= len(set(notice_ids)) == len(notice_ids) <= dispatch.MAX_LOT_ITEMS:
        raise DispatchConflict(
            f"Un lotto contiene da 1 a {dispatch.MAX_LOT_ITEMS} avvisi scarichi distinti"
        )
    # Locked like cancel_guard: a notice is not cancelled while it enters a lot.
    notices = list(
        db.scalars(
            select(ScarichiNotice)
            .where(ScarichiNotice.id.in_(notice_ids))
            .order_by(ScarichiNotice.id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
    )
    if len(notices) != len(notice_ids):
        raise DispatchNotFound("Uno o più avvisi scarichi non esistono")
    lot = dispatch.open_lot(
        db,
        title=body.title or "Avvisi scarichi",
        credential_id=body.credential_id or _default_account(db),
        actor_id=actor_id,
        options={"source": "scarichi", "include_maps": body.include_maps},
    )
    return dispatch.fill_lot(
        db,
        lot,
        lambda: list(chain.from_iterable(_items(db, lot, notice, body) for notice in notices)),
        actor_id=actor_id,
        conflict="Un avviso scarichi è già in un altro lotto Poste attivo o spedito",
        manual=True,
    )


def cancel_guard(db: Session, notice_id: UUID) -> None:
    """A notice prepared for, or already sent by, registered mail cannot be cancelled."""
    db.scalar(select(ScarichiNotice.id).where(ScarichiNotice.id == notice_id).with_for_update())
    status = db.scalar(
        select(PosteDispatchItem.status)
        .where(
            PosteDispatchItem.scarichi_notice_id == notice_id,
            PosteDispatchItem.status.not_in(_SETTLED),
        )
        .limit(1)
    )
    if status == "sent":
        raise DispatchConflict("Avviso già spedito per raccomandata: non si può annullare")
    if status is not None:
        raise DispatchConflict(
            "Avviso in un lotto Poste: annullarlo prima nel lotto (ed eliminare la bozza su Poste)"
        )


def _attempt(db: Session, document_id: UUID, mail: RuoloTributiRegisteredMail):
    identity = NoticeAttempt.registered_mail_id == mail.id
    if mail.tracking_number:
        identity = or_(identity, NoticeAttempt.tracking_code == mail.tracking_number)
    attempts = list(db.scalars(active_attempts(identity).with_for_update()))
    if len(attempts) > 1 or any(
        attempt.document_id != document_id or attempt.registered_mail_id not in {None, mail.id}
        for attempt in attempts
    ):
        raise RegisterConflict("Raccomandata o tracking già collegati a un altro tentativo")
    return attempts[0] if attempts else None


def _record(db: Session, document, item: PosteDispatchItem, mail, change: OperatorChange):
    """Idempotent: a repeated reconciliation finds its attempt and changes nothing."""
    attempt = _attempt(db, document.id, mail)
    if attempt is not None and attempt.registered_mail_id == mail.id:
        return
    before = _snapshot(attempt) if attempt is not None else None
    if attempt is None:
        attempt = NoticeAttempt(
            id=uuid4(),
            document_id=document.id,
            source_system=ATTEMPT_SOURCE,
            source_key=str(item.id),
            channel="raccomandata",
            tracking_code=mail.tracking_number,
            sent_at=mail.sent_at,
        )
        db.add(attempt)
    attempt.registered_mail_id = mail.id
    db.flush()
    _audit(
        db,
        document,
        change,
        {
            "action": "associate_registered_mail",
            "before_json": {"attempt": before},
            "after_json": {"attempt": _snapshot(attempt)},
        },
    )


def link_register(
    db: Session, item: PosteDispatchItem, mail: RuoloTributiRegisteredMail, actor_id: int
) -> str | None:
    """The sent shipment becomes a registered-mail attempt on the notice's Register document."""
    document_id = db.get(ScarichiNotice, item.scarichi_notice_id).register_document_id
    document = db.get(NoticeDocument, document_id) if document_id else None
    if document is None:
        return "Avviso non presente nel Registro: collegare la raccomandata a mano"
    change = OperatorChange(
        actor_id=actor_id,
        reason=f"Raccomandata {item.shipment_name} inviata dall'operatore su Posta Online",
        expected_version=document.version,
    )
    try:
        with db.begin_nested():
            _record(db, _document(db, document.id, change), item, mail, change)
    except (RegisterConflict, RegisterNotFound) as exc:
        return f"Registro non aggiornato: {exc}"
    return None
