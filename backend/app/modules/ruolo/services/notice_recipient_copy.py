"""Issue a recipient copy from a final GAIA notice snapshot."""

from dataclasses import dataclass
from datetime import UTC, datetime
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import NAMESPACE_URL, UUID, uuid5

from sqlalchemy import select

from app.modules.communications.policy import pdf_pages
from app.modules.ruolo.models import (
    RuoloTributiReminderBatch as Batch,
)
from app.modules.ruolo.models import (
    RuoloTributiReminderBatchItem as Item,
)
from app.modules.ruolo.notice_qualification import recipient_qualification
from app.modules.ruolo.notice_register_models import NoticeDocument
from app.modules.ruolo.services import poste_dispatch_recipient as postal
from app.modules.ruolo.services.notice_generation import register_batch_item
from app.modules.ruolo.services.notice_recipient_retirement import retire_originals
from app.modules.ruolo.services.payer_assignments import PAYER_KEY, load_payer
from app.modules.ruolo.services.poste_dispatch_state import DispatchConflict, DispatchNotFound
from app.modules.ruolo.services.taxpayer_portal_access import PORTAL_ACCESS_KEY
from app.modules.ruolo.services.tributi_reminder_service import (
    GAIA_PROPOSAL_TEMPLATE_KEY,
    _split_address_components,
    generate_batch_reminder_pdf,
    reminder_storage_dir,
)
from app.modules.utenze.models import AnagraficaSubject
from app.modules.utenze.services.electronic_contacts import contact_values

COPY_KEY = "recipient_copy"


@dataclass(frozen=True)
class RecipientCopy:
    source: Item
    recipient_id: UUID
    role: str
    delivery: dict
    payload: dict

    @property
    def id(self):
        return uuid5(
            NAMESPACE_URL,
            f"gaia:recipient-copy:{self.payload['notice_number']}:{self.recipient_id}",
        )

    def render(self, path: Path) -> bytes:
        try:
            generate_batch_reminder_pdf(self.payload, output_path=path)
            content = path.read_bytes()
            pdf_pages(content)
            return content
        except (OSError, RuntimeError) as exc:
            raise DispatchConflict("Impossibile generare il PDF della copia") from exc


def load_source(db, item_id, *, lock=False):
    query = select(Item).where(Item.id == item_id)
    item = db.scalar(query.with_for_update() if lock else query)
    if item is None:
        raise DispatchNotFound("Avviso non trovato")
    payload = item.payload_json or {}
    origin = payload.get(COPY_KEY, payload.get("heir_delivery", {})).get("source_item_id")
    return _load_original(db, UUID(origin), lock=lock) if origin else _validate_original(db, item)


def _load_original(db, item_id, *, lock):
    query = select(Item).where(Item.id == item_id)
    item = db.scalar(query.with_for_update() if lock else query)
    if item is None:
        raise DispatchNotFound("Avviso originale non trovato")
    return _validate_original(db, item)


def _available_source(item, payload):
    return item.status in {"generated", "archived"} and not payload.get("cumulative_replaced")


def _validate_original(db, item):
    payload = item.payload_json or {}
    if (
        not _available_source(item, payload)
        or payload.get("template_path") != GAIA_PROPOSAL_TEMPLATE_KEY
        or not payload.get("notice_number")
        or not payload.get("display_name")
        or not item.avviso_ids_json
    ):
        raise DispatchConflict("Serve un avviso definitivo con i dati del template GAIA")
    registered = db.scalar(
        select(NoticeDocument.id).where(
            NoticeDocument.source_system == "gaia_batch_item",
            NoticeDocument.source_key == str(item.id),
            NoticeDocument.document_number == str(payload["notice_number"]),
            NoticeDocument.reconciled_into_id.is_(None),
        )
    )
    if registered is None:
        raise DispatchConflict("Avviso originale non verificato in Notifiche e recupero (STEP)")
    return item


def original_taxpayer(source):
    payload = source.payload_json
    assignment = payload.get(PAYER_KEY)
    if assignment:
        return assignment["intestatario"], assignment["codice_fiscale"]
    return payload["display_name"], source.codice_fiscale


def prepare(db, source, subject_id, role):
    subject = db.get(AnagraficaSubject, subject_id)
    payer = load_payer(db, subject_id)
    if subject is None or subject.status != "active" or payer is None:
        raise DispatchConflict("Seleziona un destinatario attivo in Utenze")
    name, tax_code = original_taxpayer(source)
    if payer.tax_code == tax_code.strip().upper() or _same_original_subject(source, subject_id):
        raise DispatchConflict("Seleziona un destinatario diverso dall'intestatario originale")
    payload = {
        key: value for key, value in source.payload_json.items() if key != "recipient_replaced"
    }
    label = recipient_qualification(role, name)
    recipient = _postal_recipient(payer, label)
    contacts = contact_values(db, subject_id)
    if not any(contacts.values()) and postal.recipient_problems(recipient):
        raise DispatchConflict("Completa l'indirizzo postale o il recapito email/PEC in Utenze")
    delivery = {
        "source_item_id": str(source.id),
        "subject_id": str(subject_id),
        "role": role,
        "name": payer.name,
        "tax_code": payer.tax_code,
        "qualification": label,
        "recipient": recipient,
    }
    return RecipientCopy(
        source, subject_id, role, delivery, {**payload, COPY_KEY: delivery, PORTAL_ACCESS_KEY: []}
    )


def _same_original_subject(source, subject_id):
    return not source.payload_json.get(PAYER_KEY) and subject_id == source.subject_id


def _postal_recipient(payer, qualification):
    address = _split_address_components(payer.address or "")
    name, extra = postal.split_name(postal.clean(payer.name))
    return postal.normalize_recipient(
        {
            **address,
            "name": name,
            "name_extra": extra
            or (qualification if len(qualification) <= postal.NAME_LIMIT else ""),
        }
    )


def preview(copy):
    with TemporaryDirectory() as directory:
        return copy.render(Path(directory) / "avviso.pdf")


def save(db, copy, expected_digest, actor_id):
    existing = db.get(Item, copy.id)
    if existing is not None:
        saved = (existing.payload_json or {}).get(COPY_KEY, {})
        if (
            saved == copy.delivery
            and existing.payload_json["heir_delivery"]["pdf_sha256"] == expected_digest
        ):
            return existing
        raise DispatchConflict("Esiste già una copia di questo avviso per il destinatario")
    content = preview(copy)
    if sha256(content).hexdigest() != expected_digest:
        raise DispatchConflict("Dati o PDF aggiornati: genera una nuova anteprima")
    retire_originals(db, copy.payload["notice_number"], actor_id)
    path = reminder_storage_dir() / "copie-destinatari" / f"{copy.id}.pdf"
    item = _publish(db, copy, path, expected_digest, actor_id)
    _write_copy(path, content)
    return item


def _write_copy(path, content):
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(dir=path.parent) as directory:
            staged = Path(directory) / "avviso.pdf"
            staged.write_bytes(content)
            staged.chmod(0o600)
            staged.replace(path)
    except OSError as exc:
        raise DispatchConflict("Impossibile salvare il PDF della copia") from exc


def _publish(db, copy, path, digest, actor_id):
    batch = Batch(
        title="Copie per destinatario",
        status="generated",
        filters_json={"years": copy.source.years_json},
        items_total=1,
        items_generated=1,
        generated_by=actor_id,
        generated_at=datetime.now(UTC),
    )
    db.add(batch)
    db.flush()
    field_names = (
        "notice_number_id",
        "subject_id",
        "codice_fiscale",
        "comune_key",
        "years_json",
        "avviso_ids_json",
        "due_amount",
        "paid_amount",
        "saldo_amount",
        "surcharge_amount",
        "interest_amount",
    )
    item = Item(
        **{name: getattr(copy.source, name) for name in field_names},
        id=copy.id,
        batch_id=batch.id,
        display_name=copy.delivery["name"],
        status="generated",
        generated_document_path=str(path),
        payload_json={**copy.payload, "heir_delivery": _postal_delivery(copy, digest)},
    )
    db.add(item)
    db.flush()
    register_batch_item(db, item, preview_only=False)
    return item


def _postal_delivery(copy, digest):
    recipient = copy.delivery["recipient"]
    return {
        "kind": copy.role,
        "source_item_id": str(copy.source.id),
        "recipient": recipient,
        "pdf_sha256": digest,
        "reference": postal.heir_shipment_name(copy.payload["notice_number"], recipient),
    }
