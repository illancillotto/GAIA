"""Ruolo owns business rules and source documents; transports never import them."""

from pathlib import Path
from uuid import UUID

from sqlalchemy import String, cast, func, or_, select

from app.modules.ruolo import tributi_repositories as repo
from app.modules.ruolo.models import (
    RuoloAvviso,
    RuoloTributiNoticeNumber,
    RuoloTributiReminderBatch,
    RuoloTributiReminderBatchItem,
)
from app.modules.ruolo.notice_register_models import (
    NoticeDocument,
    NoticeNotification,
    NoticePosition,
)
from app.modules.ruolo.services.notice_communication_fields import (
    template_variables as template_variables,
)
from app.modules.ruolo.services.notice_eligibility import _step_assigned_avviso_ids
from app.modules.ruolo.services.notice_recipient_presentation import recipient_tax_code
from app.modules.utenze.models import AnagraficaCompany, AnagraficaPerson, AnagraficaSubject
from app.modules.utenze.services.electronic_contacts import contact_columns, contact_values
from app.services.nas_connector import NasConnectorError

from . import recipient_copies
from .candidate_payment_filter import candidate_page
from .candidate_states import (
    channel_message_query,
    channel_messages,
    filter_postal_shipments,
    item_states,
    page_states,
    step_assignment,
)
from .interest_variants import InterestVariants
from .models import CommunicationMessage
from .pdf_access import source_error
from .policy import Conflict, Missing, digest, sha256
from .postal_copies import DeliveryRequest, resolve_delivery_review
from .source_validation import definitive_number


def source_item(db, identity):
    item = db.scalar(
        select(RuoloTributiReminderBatchItem)
        .where(RuoloTributiReminderBatchItem.id == identity)
        .execution_options(populate_existing=True)
    )
    if item is None:
        raise Missing("Sollecito non trovato")
    return item


def contacts(db, item):
    return contact_values(db, recipient_copies.recipient_id(item))


def read_pdf(item) -> bytes:
    """Read only: missing or regenerated files never cause an implicit generation."""
    content = _read_pdf_bytes(item)
    recipient_copies.check_snapshot(item, content)
    return content


def _read_pdf_bytes(item) -> bytes:
    path = item.generated_document_path
    if not path or Path(path).suffix.lower() != ".pdf":
        raise Conflict("PDF definitivo assente")
    try:
        if repo.is_remote_reminder_document_path(path):
            return repo.read_remote_reminder_document(Path(path))
        if Path(path).stat().st_size > 32 * 1024 * 1024:
            raise Conflict("PDF oltre 32 MiB")
        return Path(path).read_bytes()
    except (OSError, NasConnectorError) as exc:
        raise source_error(exc) from exc


def _document(db, item):
    document = db.scalar(
        select(NoticeDocument)
        .where(
            NoticeDocument.source_system == "gaia_batch_item",
            NoticeDocument.source_key == str(item.id),
        )
        .execution_options(populate_existing=True)
    )
    number = str((item.payload_json or {}).get("notice_number") or "")
    reservation = db.scalar(
        select(RuoloTributiNoticeNumber).where(RuoloTributiNoticeNumber.notice_number == number)
    )
    if (
        document is None
        or document.reconciled_into_id
        or document.document_number != number
        or not definitive_number(db, item, number, reservation)
    ):
        raise Conflict("Identità canonica o numero definitivo non verificati")
    return document


def _delivery_position(review, item, value):
    current = repo.get_tributi_avviso(review.db, UUID(value))
    if current is None or current["avviso"].anno_tributario not in item.years_json:
        raise Conflict("Posizione mancante o annualità diversa da quella del documento")
    reasons = _position_reasons(review, item, current)
    if reasons:
        review.position_block(current["avviso"].id, reasons)
    return current


def _position_reasons(review, item, current):
    if (item.payload_json or {}).get("cumulative_id"):
        return _cumulative_position_reasons(review, current)
    reasons = review.evaluate(current)["reasons"]
    if not current.get("reminder_enabled"):
        assigned_to_step = current["avviso"].id in _step_assigned_avviso_ids(review.db)
        reasons.append(
            "la posizione è in gestione a STEP" if assigned_to_step else "sollecito_non_abilitato"
        )
    return reasons


def _cumulative_position_reasons(review, current):
    # A recipient copy can use GAIA's validated balance even while STEP manages recovery.
    if current.get("calculation_policy") == "external_recovery" and current.get(
        "annuality_manager_key"
    ) == "step":
        current = {**current, "calculation_policy": "internal_gaia"}
    reasons = set(review.evaluate(current)["reasons"]) - {"step_non_liberato"}
    if not repo._item_can_generate_reminder(current):
        reasons.add("sollecito_non_abilitato")
    return sorted(reasons)


def _positions(review, item):
    results = []
    for value in item.avviso_ids_json or []:
        current = _delivery_position(review, item, value)
        avviso = current["avviso"]
        results.append(
            {
                "avviso": {
                    column.name: getattr(avviso, column.name) for column in avviso.__table__.columns
                },
                "current": {
                    key: current.get(key)
                    for key in (
                        "payment_status",
                        "saldo_amount",
                        "due_amount",
                        "paid_amount",
                        "workflow_status",
                        "calculation_policy",
                        "mailing_delivery",
                        "reminder_enabled",
                    )
                },
            }
        )
    if not results:
        raise Conflict("Sollecito senza posizioni canoniche")
    return results


def _digital_annuality(item):
    return item.years_json == [2021] or bool((item.payload_json or {}).get("cumulative_id"))


def inspect(db, identity, *, own_message_id=None):
    request = (
        identity
        if isinstance(identity, DeliveryRequest)
        else DeliveryRequest(identity, message_id=own_message_id)
    )
    item = source_item(db, request.source_id)
    if item.status != "generated" or not _digital_annuality(item):
        raise Conflict("Sono ammessi solo PDF definitivi dell'annualità 2021 o cumulativi")
    document = _document(db, item)
    review = resolve_delivery_review(db, item, document, request)
    business = _positions(review, item)
    content = read_pdf(item)
    fingerprint = digest(
        {
            "document": [document.id, document.version, document.document_number],
            "item": {column.name: getattr(item, column.name) for column in item.__table__.columns},
            "positions": business,
            "contacts": contacts(db, item),
            "pdf": sha256(content),
        }
    )
    return item, document, content, fingerprint


def list_candidates(db, *, channel, filters, page, page_size):
    exclude_paid = filters.get("payment_state") == "not_settled"
    query = _candidate_query(db, filters | {"payment_state": None} if exclude_paid else filters, channel)
    variants, message_query = _candidate_presentation(db, channel, filters)
    query = variants.preferred(query, filters.get("prefer_interest", True))
    rows, total = candidate_page(db, query, page, page_size, exclude_paid=exclude_paid)
    items = variants.annotate(_candidate_rows(db, rows, message_query))
    return {"items": items, "total": total, "page": page, "page_size": page_size}


def _candidate_presentation(db, channel, filters):
    variants = InterestVariants.load(db, channel)
    if filters.get("state") == "already_sent":
        # Keep the version labels but show the actual transmission, even for an older PDF.
        labels = InterestVariants(labels=variants.labels, peer_states=variants.peer_states)
        return labels, channel_message_query(channel, "already_sent", filters.get("account_id"))
    return variants, channel_message_query(channel)


def _candidate_query(db, filters, channel):
    item = RuoloTributiReminderBatchItem
    person, company = AnagraficaPerson, AnagraficaCompany
    cumulative = item.payload_json["cumulative_id"].as_string().is_not(None)
    year = (func.replace(cast(item.years_json, String), " ", "") == "[2021]") | cumulative
    assigned = step_assignment(db)
    query = (
        select(
            item,
            RuoloTributiReminderBatch.title,
            *contact_columns(AnagraficaSubject.id).values(),
            assigned.label("step_assigned"),
        )
        .join(RuoloTributiReminderBatch, item.batch_id == RuoloTributiReminderBatch.id)
        .outerjoin(AnagraficaSubject, recipient_copies.recipient_join(item, AnagraficaSubject))
        .outerjoin(person).outerjoin(company)
        .where(year, item.payload_json["recipient_replaced"].as_boolean().is_not(True))
    )
    query = query.where(_step_filter(filters.get("step_assigned"), assigned, cumulative))
    return _candidate_filters(query, filters, channel)


def _step_filter(value, assigned, cumulative):
    if value is None:
        return True
    if value:
        return assigned
    return ~assigned | cumulative


def _candidate_rows(db, rows, message_query):
    page_items = [row[0] for row in rows]
    payment, notifications = page_states(db, page_items)
    messages = channel_messages(db, [item.id for item in page_items], message_query)
    return [
        _candidate_row(row, item_states(row[0], payment, notifications), messages.get(row[0].id))
        for row in rows
    ]


def _candidate_filters(query, filters, channel):
    item = RuoloTributiReminderBatchItem
    if filters.get("q"):
        term = "%" + filters["q"].replace("%", "\\%").replace("_", "\\_") + "%"
        query = query.where(
            or_(
                item.display_name.ilike(term, escape="\\"),
                recipient_copies.matches_tax_code(item, term),
                cast(item.payload_json["notice_number"], String).ilike(term),
            )
        )
    if filters.get("batch_id"):
        query = query.where(item.batch_id == filters["batch_id"])
    query = _contact_filters(query, filters, channel)
    query = _business_filters(query, filters)
    for name, comparison in (
        ("date_from", item.created_at.__ge__),
        ("date_to", item.created_at.__le__),
    ):
        if filters.get(name):
            query = query.where(comparison(filters[name]))
    return _message_filters(query, filters, channel)


def _message_filters(query, filters, channel):
    state, account = filters.get("state"), filters.get("account_id")
    if state or account:
        matches = channel_message_query(channel, state, account)
        sources = matches.with_only_columns(CommunicationMessage.source_entity_id)
        return query.where(RuoloTributiReminderBatchItem.id.in_(sources))
    return query


def _contact_filters(query, filters, channel):
    columns = contact_columns(AnagraficaSubject.id)
    fields = (
        ("has_contact", columns[channel]),
        ("has_pec", columns["pec"]),
        ("has_email", columns["email"]),
    )
    for key, column in fields:
        if filters.get(key) is not None:
            present = column.is_not(None) & (func.trim(column) != "")
            query = query.where(present if filters[key] else ~present)
    return query


def _business_filters(query, filters):
    item = RuoloTributiReminderBatchItem
    if filters.get("document_state"):
        query = query.where(item.status == filters["document_state"])
    # Explicit Registro links; never infer an avviso from CF, year or number.
    position = (
        select(NoticePosition.avviso_id)
        .join(NoticeDocument)
        .where(
            NoticeDocument.source_system == "gaia_batch_item",
            func.replace(NoticeDocument.source_key, "-", "")
            == func.replace(cast(item.id, String), "-", ""),
        )
    )
    if filters.get("payment_state"):
        accounting, _, payment_status = repo._base_tributi_query()
        accounting = accounting.with_only_columns(RuoloAvviso.id).where(
            payment_status == filters["payment_state"]
        )
        query = query.where(position.where(NoticePosition.avviso_id.in_(accounting)).exists())
    if filters.get("notification_state"):
        notices = (
            select(NoticePosition.avviso_id)
            .join(NoticeNotification, NoticeNotification.document_id == NoticePosition.document_id)
            .where(NoticeNotification.state == filters["notification_state"])
        )
        query = query.where(position.where(NoticePosition.avviso_id.in_(notices)).exists())
    return filter_postal_shipments(query, filters.get("only_postal_sent"))


def _candidate_annualities(item):
    return {"year": max(item.years_json), "years": item.years_json}


def _candidate_row(row, states, message):
    item, title, email, pec, step_assigned = row
    return {
        "id": item.id,
        "batch_id": item.batch_id,
        "batch_title": title,
        "notice_number": (item.payload_json or {}).get("notice_number"),
        "display_name": item.display_name,
        "tax_code": recipient_tax_code(item),
        **_candidate_annualities(item),
        "amount": (item.payload_json or {}).get("notice_total_amount") or item.saldo_amount,
        "email": email,
        "pec": pec,
        "document_state": item.status,
        "step_assigned": step_assigned,
        **states,
        "communication_state": message.state if message else None,
        "message_id": message.id if message else None,
        "last_event_at": message.updated_at if message else None,
    }
