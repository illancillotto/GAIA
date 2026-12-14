"""Prepare and publish one numbered cumulative notice with approved PDF copies."""

from datetime import UTC, datetime
from decimal import Decimal
from hashlib import sha256
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.modules.ruolo.models import RuoloTributiNoticeNumber
from app.modules.ruolo.models import RuoloTributiReminderBatch as Batch
from app.modules.ruolo.models import RuoloTributiReminderBatchItem as Item
from app.modules.ruolo.notice_cumulative_models import (
    CumulativeNotice,
    CumulativePosition,
    CumulativeQualification,
    CumulativeRecipient,
)
from app.modules.ruolo.notice_cumulative_schemas import DraftInput
from app.modules.ruolo.notice_qualification import recipient_qualification
from app.modules.ruolo.notice_register_models import NoticeDocument
from app.modules.ruolo.services import notice_cumulative_sources as sources
from app.modules.ruolo.services import notice_recipient_copy as copies
from app.modules.ruolo.services import poste_dispatch_recipient as postal
from app.modules.ruolo.services.notice_cumulative_retirement import retire_sources
from app.modules.ruolo.services.notice_generation import register_batch_item
from app.modules.ruolo.services.payer_assignments import load_payer
from app.modules.ruolo.services.poste_dispatch_state import DispatchConflict, DispatchNotFound
from app.modules.ruolo.services.td896 import td896_customer_code
from app.modules.ruolo.services.tributi_notice_registry import (
    MAX_NOTICE_PROGRESSIVE,
    build_notice_identity_key,
    next_notice_progressive,
    notice_number_variants,
    reserve_notice_number,
)
from app.modules.ruolo.services.tributi_reminder_service import (
    GAIA_PROPOSAL_TEMPLATE_KEY,
    REGISTERED_MAIL_NOTIFICATION_AMOUNT,
)
from app.modules.ruolo.tributi_policy_repository import notice_print_policy_payload
from app.modules.utenze.models import AnagraficaSubject
from app.modules.utenze.services.electronic_contacts import contact_values


def prepare(db, selection: DraftInput, actor_id):
    selected = sources.load(db, selection.sources)
    people = _recipients(db, selected, selection.recipients)
    identity, now = uuid4(), datetime.now(UTC)
    payload = _financial_payload(
        db, _require_gaia_original(selected), identity, now, selection.include_surcharges
    )
    payload["notice_number"] = selection.notice_number
    row = _new_notice(db, identity, actor_id, now, payload)
    row.draft = {"sources": selected, "recipients": people, "payload": payload}
    _flush_draft(db)
    return view(row)


def _flush_draft(db):
    try:
        db.flush()
    except IntegrityError as exc:
        raise DispatchConflict(
            "Numero di avviso non disponibile. Verifica il numero e riprova"
        ) from exc


def _require_gaia_original(selected):
    if selected[0].get("ruolo_position"):
        raise DispatchConflict("Apri un avviso definitivo GAIA per creare il cumulativo")
    return selected


CENT = Decimal("0.01")
WAIVED = ("surcharge_amount", "interest_amount")


def _without_surcharges(position):
    """The position without surcharge and interest: the residual of the tributes only."""
    saldo = Decimal(position["saldo_amount"])
    reduced = max(saldo - sum(Decimal(position[key]) for key in WAIVED), Decimal(0))
    waived = saldo - reduced
    return {
        **position,
        **dict.fromkeys(WAIVED, "0.00"),
        "saldo_amount": str(reduced.quantize(CENT)),
        "due_amount": str((Decimal(position["due_amount"]) - waived).quantize(CENT)),
        "waived_amount": str(waived.quantize(CENT)),
    }


def _financial_payload(db, selected, identity, now, include_surcharges=True):
    positions = [position for source in selected for position in source["positions"]]
    if not include_surcharges:
        positions = [_without_surcharges(position) for position in positions]
    years = sorted({position["anno_tributario"] for position in positions})
    policy = notice_print_policy_payload(db, years)
    if not policy["print_bollettino"]:
        raise DispatchConflict("Una regola di ruolo esclude la stampa del bollettino")
    return {
        **policy,
        "avvisi": positions,
        "years": years,
        "display_name": ", ".join(dict.fromkeys(source["name"] for source in selected)),
        "codice_fiscale": selected[0]["tax_code"],
        "comune": "",
        "template_path": GAIA_PROPOSAL_TEMPLATE_KEY,
        **{
            key: str(sum(Decimal(position[key]) for position in positions))
            for key in sources.AMOUNTS
        },
        "notification_amount": str(REGISTERED_MAIL_NOTIFICATION_AMOUNT),
        "generated_at": now.isoformat(),
        "cumulative_id": str(identity),
        "taxpayer_portal_access": [],
        "surcharges_waived": not include_surcharges,
    }


def _new_notice(db, identity, actor_id, now, payload):
    number = _reserve_cumulative_number(db, identity, now.year, payload)
    fee = Decimal(payload["notification_amount"])
    total = Decimal(payload["saldo_amount"]) + fee
    payload.update(
        notice_total_amount=str(total),
        notice_number=number.notice_number,
        notice_emission_year=now.year,
        notice_progressive=number.progressive,
        notice_reference_years=payload["years"],
        bollettino_causale=number.notice_number,
    )
    row = CumulativeNotice(
        id=identity,
        actor_id=actor_id,
        number=number.notice_number,
        number_id=number.id,
        total=total,
        fee=fee,
        payment_code=td896_customer_code(number.notice_number),
        status="draft",
        draft={},
    )
    db.add(row)
    return row


def _reserve_cumulative_number(db, identity, emission_year, payload):
    candidate = {**payload, "codice_fiscale": f"CUMULATIVO{identity.hex}"}
    manual_number = payload["notice_number"]
    if manual_number is None:
        return reserve_notice_number(
            db, emission_year=emission_year, reference_years=payload["years"], candidate=candidate
        )
    _ensure_number_available(db, manual_number)
    progressive = next_notice_progressive(db, emission_year=emission_year)
    if progressive > MAX_NOTICE_PROGRESSIVE:
        raise DispatchConflict(f"Progressivi sollecito esauriti per l'anno {emission_year}")
    reservation = RuoloTributiNoticeNumber(
        emission_year=emission_year,
        progressive=progressive,
        notice_number=manual_number,
        identity_key=build_notice_identity_key(
            candidate, emission_year=emission_year, reference_years=payload["years"]
        ),
        status="reserved",
    )
    db.add(reservation)
    _flush_draft(db)
    return reservation


def _ensure_number_available(db, number):
    equivalent = notice_number_variants(number)
    used = select(RuoloTributiNoticeNumber.id).where(
        RuoloTributiNoticeNumber.notice_number.in_(equivalent),
    ).union_all(
        select(NoticeDocument.id).where(NoticeDocument.document_number.in_(equivalent)),
        select(Item.id).where(Item.payload_json["notice_number"].as_string().in_(equivalent)),
    )
    if db.scalar(used.limit(1)) is not None:
        raise DispatchConflict("Il numero di avviso o il codice di pagamento è già utilizzato")


def _recipients(db, selected, recipients):
    original_ids = {source["subject_id"] for source in selected}
    names = {source["subject_id"]: source["name"] for source in selected}
    unique = {str(recipient.subject_id) for recipient in recipients}
    if len(unique) != len(recipients) or original_ids & unique:
        raise DispatchConflict("Scegli destinatari distinti dagli intestatari originali")
    return [
        _recipient(db, value, original_ids, names)
        for value in sorted(recipients, key=lambda x: x.subject_id)
    ]


def _recipient(db, value, original_ids, names):
    roles = {str(key): role for key, role in value.roles.items()}
    if roles.keys() != original_ids:
        raise DispatchConflict("I destinatari devono coincidere per tutti gli intestatari")
    subject = db.get(AnagraficaSubject, value.subject_id)
    payer = load_payer(db, value.subject_id)
    if subject is None or subject.status != "active" or payer is None:
        raise DispatchConflict("Seleziona un destinatario attivo in Utenze")
    labels = [recipient_qualification(roles[key], names[key]) for key in sorted(roles)]
    qualification = "; ".join(labels)
    address = copies._postal_recipient(payer, qualification)
    if postal.recipient_problems(address) and not any(
        contact_values(db, value.subject_id).values()
    ):
        raise DispatchConflict("Completa l'indirizzo o il recapito del destinatario in Utenze")
    return {
        "item_id": str(uuid4()),
        "subject_id": str(value.subject_id),
        "name": payer.name,
        "tax_code": payer.tax_code,
        "roles": roles,
        "qualification": qualification,
        "recipient": address,
        "role": roles[sorted(roles)[0]],
    }


def get(db, identity, actor_id, *, lock=False):
    query = select(CumulativeNotice).where(
        CumulativeNotice.id == identity, CumulativeNotice.actor_id == actor_id
    )
    row = db.scalar(query.with_for_update() if lock else query)
    if row is None:
        raise DispatchNotFound("Cumulativo non trovato")
    return row


def view(row):
    return {
        "id": row.id,
        "number": row.number,
        "total": row.total,
        "status": row.status,
        "recipients": [
            {key: value[key] for key in ("item_id", "name", "qualification")}
            for value in row.draft["recipients"]
        ],
    }


def render(row, item_id):
    person = next(
        (person for person in row.draft["recipients"] if person["item_id"] == str(item_id)), None
    )
    if person is None:
        raise DispatchNotFound("Destinatario del cumulativo non trovato")
    payload = _copy_payload(row, person)
    copy = copies.RecipientCopy(None, UUID(person["subject_id"]), person["role"], person, payload)
    return copies.preview(copy)


def _copy_payload(row, person):
    first = row.draft["sources"][0]
    return {
        **row.draft["payload"],
        "recipient_copy": {**person, "source_item_id": first["id"]},
        "cumulative_original_numbers": [source["number"] for source in row.draft["sources"]],
    }


def publish(db, row, hashes):
    if row.status != "draft":
        return view(row)
    original = row.draft["sources"]
    if sources.load(db, [UUID(source["id"]) for source in original]) != original:
        raise DispatchConflict("Posizioni aggiornate. Genera un nuovo cumulativo")
    recipients = row.draft["recipients"]
    pdfs = {person["item_id"]: render(row, UUID(person["item_id"])) for person in recipients}
    if {identity: sha256(pdf).hexdigest() for identity, pdf in pdfs.items()} != hashes:
        raise DispatchConflict("Controlla e approva tutte le anteprime del cumulativo")
    retire_sources(db, row.id, original, row.actor_id)
    _publish_copies(db, row, original, recipients, pdfs, hashes)
    db.get(RuoloTributiNoticeNumber, row.number_id).status = "generated"
    row.status = "generated"
    db.flush()
    return view(row)


def _publish_copies(db, row, original, recipients, pdfs, hashes):
    batch = Batch(
        title=f"Cumulativo {row.number}",
        status="generated",
        filters_json={"years": row.draft["payload"]["years"]},
        items_total=len(recipients),
        items_generated=len(recipients),
        generated_by=row.actor_id,
        generated_at=datetime.now(UTC),
    )
    db.add(batch)
    db.flush()
    payload = row.draft["payload"]
    amounts = {position["id"]: position["saldo_amount"] for position in payload["avvisi"]}
    for source in original:
        for position in source["positions"]:
            db.add(
                CumulativePosition(
                    avviso_id=UUID(position["id"]),
                    notice_id=row.id,
                    source_id=_batch_source_id(source),
                    amount=Decimal(amounts[position["id"]]),
                )
            )
    db.flush()
    for person in recipients:
        identity = person["item_id"]
        _publish_copy(db, row, batch, person, pdfs[identity], hashes[identity])


def _batch_source_id(source):
    return None if source.get("ruolo_position") else UUID(source["id"])


def _publish_copy(db, row, batch, person, content, digest):
    payload = _copy_payload(row, person)
    identity = UUID(person["item_id"])
    address = {**person["recipient"], "cumulative_subject_id": person["subject_id"]}
    payload["heir_delivery"] = {
        "kind": person["role"],
        "source_item_id": payload["recipient_copy"]["source_item_id"],
        "recipient": address,
        "pdf_sha256": digest,
        "reference": postal.heir_shipment_name(row.number, address),
    }
    path = copies.reminder_storage_dir() / "copie-destinatari" / f"{identity}.pdf"
    item = Item(
        id=identity,
        batch_id=batch.id,
        notice_number_id=row.number_id,
        display_name=person["name"],
        codice_fiscale=payload["codice_fiscale"],
        years_json=payload["years"],
        avviso_ids_json=[position["id"] for position in payload["avvisi"]],
        status="generated",
        payload_json=payload,
        generated_document_path=str(path),
        **{key: Decimal(payload[key]) for key in sources.AMOUNTS},
    )
    db.add(item)
    db.flush()
    register_batch_item(db, item, preview_only=False)
    db.add(
        CumulativeRecipient(
            item_id=identity, notice_id=row.id, subject_id=UUID(person["subject_id"])
        )
    )
    db.flush()
    for source in row.draft["sources"]:
        for position in source["positions"]:
            db.add(
                CumulativeQualification(
                    item_id=identity,
                    avviso_id=UUID(position["id"]),
                    original_id=UUID(source["subject_id"]),
                    role=person["roles"][source["subject_id"]],
                )
            )
    copies._write_copy(path, content)
