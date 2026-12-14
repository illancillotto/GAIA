"""Versioned composition and individual authorization, in the caller's transaction."""

from uuid import uuid4

from sqlalchemy import select

from app.modules.ruolo.services.notice_revision import lock_revision, read_revision

from . import modes, registry, sources, store
from .models import (
    CommunicationAttachment,
    CommunicationAttempt,
    CommunicationAuthorization,
    CommunicationJob,
    CommunicationMessage,
    CommunicationReview,
)
from .policy import (
    EDITABLE,
    Conflict,
    account_fingerprint,
    envelope_digest,
    pdf_page_count,
    sha256,
    verify_snapshots,
)
from .rich_template import render_template
from .source_preview import verify_preview


def _composition(db, payload, source):
    subject, body = payload.subject, payload.body
    if payload.template_id:
        template, variables = _template(db, payload, source)
        rendered_subject = render_template(template.subject, variables)
        rendered_body = render_template(template.body, variables)
        subject = subject or rendered_subject
        body = body or rendered_body
    if not subject or not body or "\r" in subject or "\n" in subject:
        raise Conflict("Oggetto e testo obbligatori; oggetto su una sola riga")
    return subject, body


def _template(db, payload, source):
    origin = sources.get(payload.source_module)
    template = registry.module_template(db, payload.template_id, payload.channel, origin.module)
    return template, origin.variables(db, source)


def _check_purpose(payload):
    """Email only as courtesy; additional PECs only for the scarichi notices."""
    if payload.channel == "email" and payload.purpose != "courtesy":
        raise Conflict("Email ordinaria abilitata esclusivamente per cortesia")
    if payload.purpose == "pec_additional" and payload.source_module != "scarichi":
        raise Conflict("PEC aggiuntive previste soltanto per gli avvisi scarichi")


def create(db, payload, actor_id):
    _check_purpose(payload)
    (source, document, content, fingerprint), override = sources.draft(db, payload, actor_id)
    pages = verify_preview(content, payload.expected_source_sha256)
    account = registry.message_route(db, payload, actor_id, payload.account_id)
    subject, body = _composition(db, payload, source)
    value = CommunicationMessage(
        id=uuid4(),
        source_module=payload.source_module,
        source_entity_id=source.id,
        document_id=document.id,
        notice_number=document.document_number,
        channel=payload.channel,
        account_id=account.id,
        account_digest=account_fingerprint(account),
        sender=account.sender,
        recipient=payload.recipient,
        subject=subject,
        body=body,
        template_id=payload.template_id,
        purpose=payload.purpose,
        source_digest=fingerprint,
        created_by=actor_id,
        version=1,
        state="draft",
        eligibility_override=override,
    )
    _save_draft(db, value, *_draft_parts(db, value, source, content, pages))
    return value


def _draft_parts(db, value, source, content, pages):
    """The definitive PDF, then the files its source freezes with it, within limits."""
    origin = sources.get(value.source_module)
    parts = [primary_attachment(db, value, source, content, pages)]
    for name, data, count in origin.attachments(db, source):
        parts.append(_pdf_attachment(value.id, name, data, count, primary=False))
    sources.check_limits(origin, [(part.size, part.pages) for part in parts])
    return parts


def _save_draft(db, value, *attachments):
    db.add(value)
    db.flush()
    if value.eligibility_override is not None:
        store.event(
            db,
            value.id,
            "eligibility_override",
            actor_id=value.created_by,
            channel=value.channel,
            **value.eligibility_override,
        )
    db.add_all(attachments)
    store.event(
        db, value.id, "draft_created", actor_id=value.created_by, source_digest=value.source_digest
    )
    db.flush()


# Test PECs have their own Scarichi commands: the generic ones refuse them.
def _command_message(db, identity, version, actor_id):
    return modes.require_official(store.message(db, identity, expected_version=version))


def update(db, identity, payload, actor_id):
    value = _command_message(db, identity, payload.expected_version, actor_id)
    if value.state not in EDITABLE:
        raise Conflict("Comunicazione non più modificabile; annullare prima della trasmissione")
    if "\r" in payload.subject or "\n" in payload.subject:
        raise Conflict("Oggetto su una sola riga")
    account = registry.message_route(db, value, actor_id, payload.account_id)
    for key in ("account_id", "recipient", "subject", "body"):
        setattr(value, key, getattr(payload, key))
    value.sender, value.account_digest = account.sender, account_fingerprint(account)
    value.version += 1
    value.active_key = None
    if value.state != "draft":
        store.transition(db, value, "draft", actor_id=actor_id)
    store.event(db, value.id, "draft_changed", actor_id=actor_id, version=value.version)
    return value


def verify(db, value, actor_id):
    connection = db.connection()
    revision = read_revision(connection) if connection.dialect.name == "postgresql" else None
    account = registry.message_route(db, value, actor_id, value.account_id)
    if account_fingerprint(account) != value.account_digest:
        raise Conflict("Account cambiato: salvare e ripetere la revisione")
    _, document, content, fingerprint = sources.verify_delivery(db, value, actor_id)
    if fingerprint != value.source_digest or document.id != value.document_id:
        raise Conflict("Documento o dati cambiati: annullare e creare una nuova revisione")
    parts = store.attachments(db, value.id)
    verify_snapshots(parts, sha256(content), account.max_bytes, value.body)
    if revision is not None:
        lock_revision(connection, revision)
    return parts


def validate(db, identity, payload, actor_id):
    value = _command_message(db, identity, payload.expected_version, actor_id)
    if value.state not in {"draft", "ready"}:
        raise Conflict("Verifica consentita soltanto su una bozza")
    verify(db, value, actor_id)
    _record_validation(db, value, actor_id)
    return value


def _record_validation(db, value, actor_id):
    if value.state == "draft":
        store.transition(db, value, "ready", actor_id=actor_id)
    store.event(db, value.id, "validated", actor_id=actor_id, version=value.version)


def start_review(db, value, attachment, actor_id):
    review = CommunicationReview(
        attachment_id=attachment.id, actor_id=actor_id, message_version=value.version
    )
    db.add(review)
    db.flush()
    return review


def primary_attachment(db, message, source, content, pages):
    filename = sources.get(message.source_module).filename(db, message, source)
    return _pdf_attachment(message.id, filename, content, pages, primary=True)


def _pdf_attachment(message_id, filename, content, pages, *, primary):
    return CommunicationAttachment(
        message_id=message_id,
        filename=filename,
        primary_document=primary,
        size=len(content),
        sha256=sha256(content),
        pages=pages,
        content=content,
    )


def add_attachment(db, identity, version, content, actor_id):
    value = _command_message(db, identity, version, actor_id)
    if value.state not in EDITABLE:
        raise Conflict("Allegati modificabili solo prima dell'accodamento")
    origin = sources.get(value.source_module)
    pages = pdf_page_count(content, origin.limits.file_bytes, strict=True)
    sizes = [(part.size, part.pages) for part in store.attachments(db, value.id)]
    sources.check_limits(origin, [*sizes, (len(content), pages)])
    part = _pdf_attachment(value.id, f"allegato-{uuid4()}.pdf", content, pages, primary=False)
    db.add(part)
    value.version += 1
    value.active_key = None
    if value.state != "draft":
        store.transition(db, value, "draft", actor_id=actor_id)
    store.event(
        db,
        value.id,
        "attachment_added",
        actor_id=actor_id,
        sha256=part.sha256,
        version=value.version,
    )
    db.flush()
    return value


def rendered(db, identity, attachment_id, payload, actor_id):
    value = _command_message(db, identity, payload.expected_version, actor_id)
    part = next(
        (part for part in store.attachments(db, value.id) if part.id == attachment_id), None
    )
    review = db.get(CommunicationReview, payload.review_id)
    if (
        part is None
        or review is None
        or review.attachment_id != attachment_id
        or review.actor_id != actor_id
        or review.message_version != value.version
        or payload.sha256 != part.sha256
        or payload.pages != part.pages
    ):
        raise Conflict("Attestazione di rendering non valida per questa revisione")
    review.rendered = True
    store.event(
        db,
        value.id,
        "pdf_rendered",
        actor_id=actor_id,
        attachment_id=str(attachment_id),
        version=value.version,
        sha256=part.sha256,
    )
    return value


def _require_rendered(db, value, parts, actor_id):
    for part in parts:
        proof = db.scalar(
            select(CommunicationReview.id)
            .where(
                CommunicationReview.attachment_id == part.id,
                CommunicationReview.actor_id == actor_id,
                CommunicationReview.message_version == value.version,
                CommunicationReview.rendered.is_(True),
            )
            .limit(1)
        )
        if proof is None:
            raise Conflict("Rendering integrale del PDF non confermato per l'operatore")


def approve(db, identity, payload, actor_id):
    value = _command_message(db, identity, payload.expected_version, actor_id)
    if value.state not in {"draft", "ready"}:
        raise Conflict("Approvazione consentita solo prima dell'accodamento")
    parts = verify(db, value, actor_id)
    _require_rendered(db, value, parts, actor_id)
    if value.state == "draft":
        _record_validation(db, value, actor_id)
    value.active_key = sources.get(value.source_module).delivery_key(db, value)
    db.add(
        CommunicationAuthorization(
            message_id=value.id,
            version=value.version,
            actor_id=actor_id,
            digest=envelope_digest(value, parts),
            checklist=payload.checklist,
        )
    )
    store.transition(db, value, "approved", actor_id=actor_id)
    db.flush()
    return value


def dispatch(db, identity, payload, actor_id):
    value = _command_message(db, identity, payload.expected_version, actor_id)
    existing = db.scalar(
        select(CommunicationJob).where(
            CommunicationJob.idempotency_key == f"dispatch:{value.id}:{value.version}"
        )
    )
    if existing:
        return existing
    if value.state != "approved":
        raise Conflict("Autorizzazione individuale obbligatoria")
    parts = verify(db, value, actor_id)
    authorization(db, value, parts)
    job = CommunicationJob(
        message_id=value.id,
        account_id=value.account_id,
        kind=f"dispatch_{value.channel}",
        idempotency_key=f"dispatch:{value.id}:{value.version}",
    )
    db.add(job)
    store.transition(db, value, "queued", actor_id=actor_id)
    db.flush()
    return job


def authorization(db, value, parts):
    result = db.scalar(
        select(CommunicationAuthorization).where(
            CommunicationAuthorization.message_id == value.id,
            CommunicationAuthorization.version == value.version,
        )
    )
    if result is None or result.digest != envelope_digest(value, parts):
        raise Conflict("Autorizzazione assente o non coerente con il messaggio")
    return result


def cancel(db, identity, payload, actor_id):
    value = _command_message(db, identity, payload.expected_version, actor_id)
    unsafe = db.scalar(
        select(CommunicationAttempt.id)
        .where(
            CommunicationAttempt.message_id == value.id,
            CommunicationAttempt.state.in_(("sending", "submitted", "uncertain")),
        )
        .limit(1)
    )
    if unsafe:
        raise Conflict("Trasmissione iniziata o incerta: annullamento non consentito")
    store.transition(db, value, "cancelled", actor_id=actor_id)
    value.active_key = None
    for job in db.scalars(
        select(CommunicationJob)
        .where(
            CommunicationJob.message_id == value.id,
            CommunicationJob.state.in_(("pending", "processing")),
        )
        .with_for_update()
    ):
        job.state = "cancelled"
    return value
