"""Preview of the PEC of a notice and real test PECs to allowlisted addresses only.

The preview builds the same message the official PEC would carry: the notice PDF,
then one ZIP with its files, the approved text and the chosen account. A test PEC
is that message, marked as a test in the subject and at the top of the text, with
«BOZZA / NON PROTOCOLLATO» in place of a number or protocol not assigned yet. It
goes through the same queue and worker as the official PEC, but it never numbers,
protocols, freezes, registers or changes the notice or its files.
"""

import json
import re
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.application_user import ApplicationUser
from app.modules.communications import (
    modes,
    packaging,
    registry,
    rich_template,
    scarichi_source,
    scarichi_test_source,
    store,
)
from app.modules.communications.models import (
    CommunicationAccount,
    CommunicationAttachment,
    CommunicationAuthorization,
    CommunicationJob,
    CommunicationMessage,
)
from app.modules.communications.policy import Conflict as SourceConflict
from app.modules.communications.policy import (
    account_fingerprint,
    digest,
    envelope_digest,
    render_template,
    sha256,
)
from app.modules.communications.receipt_details import receipt_details
from app.modules.communications.transports import SafeFailure, mime_message
from app.modules.ruolo.scarichi import package, pec_message
from app.modules.ruolo.scarichi.common import Conflict, NotFound, audit, plain
from app.modules.ruolo.scarichi.models import ScarichiNotice, ScarichiPecTest

MODULE = scarichi_source.MODULE
TEST_PREFIX = "[TEST GAIA \u2013 NON È UNA NOTIFICA] "  # en dash, as specified by the office
PLACEHOLDER = "BOZZA / NON PROTOCOLLATO"
WARNING = (
    "MESSAGGIO DI PROVA TECNICA generato da GAIA: non è una notifica, non ha valore legale "
    "e non va considerato dal destinatario. Numero e protocollo possono non essere ancora "
    "assegnati."
)
SUBJECT_MAX = 250
ACCOUNT_FIELDS = ("id", "name", "sender", "display_name", "paused", "max_bytes")
# What a test PEC may show: never «delivered» before the provider's receipt says so.
STATES = {
    "queued": "In coda",
    "sending": "In invio",
    "submitted": "Inviata, in attesa delle ricevute",
    "uncertain": "Esito incerto",
    "accepted": "Accettata dal gestore",
    "delivered": "Consegnata",
    "not_delivered": "Non consegnata",
    "failed": "Non inviata",
}


def _notice(db: Session, notice_id: UUID) -> ScarichiNotice:
    notice = db.get(ScarichiNotice, notice_id)
    if notice is None:
        raise NotFound("Avviso scarichi non trovato")
    return notice


def _account(db: Session, account_id: UUID | None, actor_id: int) -> CommunicationAccount:
    return registry.route(db, "pec", actor_id, account_id, MODULE)


def _variables(db: Session, notice: ScarichiNotice) -> dict:
    values = scarichi_source.template_variables(db, notice)
    for name in ("numero_avviso", "protocollo"):
        values[name] = values[name] or PLACEHOLDER
    return values


def _template(db: Session) -> tuple:
    """(template or None, subject, body): the proposed text while none is approved."""
    value = pec_message._current(db)
    if value is not None:
        return value, value.subject, value.body
    proposed = {
        name: re.sub(r"\{(\w+)\}", r"{{\1}}", text) for name, text in pec_message.PROPOSED.items()
    }
    return None, proposed["subject"], proposed["body"]


def _official_recipient(db: Session, notice: ScarichiNotice) -> tuple[str | None, str | None]:
    try:
        return scarichi_source.default_recipient(db, notice, "pec"), None
    except SourceConflict as exc:
        return None, str(exc)


def _attachments(message_id: UUID, files: list[package.Part]) -> list[CommunicationAttachment]:
    return [
        CommunicationAttachment(
            id=uuid4(),
            message_id=message_id,
            filename=part.filename,
            mime_type=part.mime_type,
            primary_document=part.primary_document,
            size=part.size,
            sha256=part.sha256,
            pages=part.pages,
            content=part.content,
        )
        for part in files
    ]


def _measure(message: CommunicationMessage, account, parts) -> int | None:
    """Real MIME size, with a Message-ID as long as the worker's one."""
    domain = account.sender.rsplit("@", 1)[1]
    try:
        return len(mime_message(message, account, parts, f"<{message.id}.{uuid4()}@{domain}>"))
    except SafeFailure:
        return None


def _message(notice, account, recipient, text, files) -> CommunicationMessage:
    template, subject, body = text
    return CommunicationMessage(
        id=uuid4(),
        source_module=MODULE,
        source_entity_id=notice.id,
        document_id=None,
        notice_number=package.number(notice),
        channel="pec",
        account_id=account.id,
        account_digest=account_fingerprint(account),
        sender=account.sender,
        recipient=recipient,
        subject=subject,
        body=body,
        template_id=template.id if template else None,
        purpose="pec_notice",
        source_digest=package.source_fingerprint(notice, files),
        mode=modes.TEST,
        packaging=packaging.PDF_ZIP_V1,
        package_filename=package.package_filename(notice),
        version=1,
        state="draft",
    )


def _rendered(db: Session, notice: ScarichiNotice) -> tuple:
    template, subject, body = _template(db)
    variables = _variables(db, notice)
    subject = render_template(subject, variables)
    body = rich_template.render_template(body, variables)
    return template, subject, body


def _blocks(template, sizes: dict) -> list[str]:
    """What stops a test. The official recipient is only shown: the test goes to the allowlist."""
    found = []
    if template is None:
        found.append("Messaggio PEC non salvato: la prova non parte con il testo proposto")
    if sizes["mime"] is None:
        found.append("Messaggio oltre il limite dell'account: la prova non parte")
    return found


def _compose(db: Session, notice: ScarichiNotice, account, recipient: str) -> dict:
    files = package.parts(db, notice)
    text = _rendered(db, notice)
    message = _message(notice, account, recipient, text, files)
    # The worker reads the parts primary first and then by name: the ZIP hashed here is the sent one.
    parts = sorted(
        _attachments(message.id, files), key=lambda p: (not p.primary_document, p.filename)
    )
    return {"files": files, "text": text, "message": message, "parts": parts}


def _fingerprint(notice, account, composed: dict) -> str:
    template, subject, body = composed["text"]
    return digest(
        {
            "notice": [notice.id, notice.status, notice.sha256],
            "manifest": [
                (part.source_id, part.filename, part.sha256, part.size, part.mime_type)
                for part in composed["files"]
            ],
            "text": [subject, body],
            "template": [template.id, template.version] if template else None,
            "packaging": [packaging.PDF_ZIP_V1, package.package_filename(notice)],
            "account": [account.id, account_fingerprint(account)],
        }
    )


def _file(part: package.Part) -> dict:
    return {
        "id": part.source_id,
        "filename": part.filename,
        "sha256": part.sha256,
        "size": part.size,
        "pages": part.pages,
        "mime_type": part.mime_type,
    }


def _package(composed: dict) -> dict | None:
    message, parts = composed["message"], composed["parts"]
    others = [part for part in parts if not part.primary_document]
    if not others:
        return None
    content = packaging.build_zip(others)
    entries = packaging.manifest(others)
    for entry, part in zip(entries, composed["files"][1:], strict=True):
        entry["id"] = part.source_id  # The Scarichi file, not the transient snapshot.
    return {
        "filename": message.package_filename,
        "size": len(content),
        "sha256": sha256(content),
        "entries": entries,
    }


def preview(db: Session, notice_id: UUID, account_id: UUID | None, actor_id: int) -> dict:
    notice = _notice(db, notice_id)
    account = _account(db, account_id, actor_id)
    recipient, recipient_issue = _official_recipient(db, notice)
    composed = _compose(db, notice, account, recipient or account.sender)
    template, subject, body = composed["text"]
    files = composed["files"]
    sizes = {
        "sources": sum(part.size for part in files),
        "mime": _measure(composed["message"], account, composed["parts"]),
        "max_bytes": account.max_bytes,
    }
    return {
        "notice": {
            "id": notice.id,
            "status": notice.status,
            "notice_number": notice.notice_number,
            "tax_code": notice.tax_code,
            "name": notice.name,
            "frozen": notice.status == "final",
        },
        "account": {name: plain(getattr(account, name)) for name in ACCOUNT_FIELDS},
        "official_recipient": recipient,
        "official_recipient_issue": recipient_issue,
        "template": {"id": template.id, "version": template.version} if template else None,
        "subject": subject,
        "body": body,
        "packaging": packaging.PDF_ZIP_V1,
        "primary": _file(files[0]),
        "files": [_file(part) for part in files[1:]],
        "package": _package(composed),
        "sizes": sizes,
        "blocks": _blocks(template, sizes),
        "preview_fingerprint": _fingerprint(notice, account, composed),
    }


def preview_zip(db: Session, notice_id: UUID, account_id: UUID | None, actor_id: int):
    """(filename, content) of the ZIP the PEC would carry; 409 without files."""
    notice = _notice(db, notice_id)
    composed = _compose(db, notice, _account(db, account_id, actor_id), "")
    found = _package(composed)
    if found is None:
        raise Conflict("Nessun allegato oltre l'avviso: la PEC non avrà l'archivio ZIP")
    others = [part for part in composed["parts"] if not part.primary_document]
    return found["filename"], packaging.build_zip(others)


def options(db: Session, actor_id: int) -> dict:
    """Whether a test can be sent, the allowlisted recipients and the usable PEC accounts."""
    reason = scarichi_test_source.disabled_reason()
    accounts = db.scalars(
        select(CommunicationAccount)
        .where(CommunicationAccount.channel == "pec")
        .order_by(CommunicationAccount.priority, CommunicationAccount.id)
    )
    return {
        "enabled": reason is None,
        "reason": reason,
        "recipients": scarichi_test_source.recipients() if reason is None else [],
        "accounts": [
            {name: plain(getattr(account, name)) for name in ACCOUNT_FIELDS}
            for account in accounts
            if registry.module_allowed(account, "pec", actor_id, MODULE)
        ],
    }


def _marked(message: CommunicationMessage) -> None:
    subject = TEST_PREFIX + message.subject
    if len(subject) > SUBJECT_MAX:
        subject = subject[: SUBJECT_MAX - 1] + "…"
    message.subject = subject
    if not message.body.startswith(rich_template.PREFIX):
        message.body = f"{WARNING}\n\n{message.body}"
        return
    blocks = json.loads(message.body[len(rich_template.PREFIX) :])
    if len(blocks) >= 60:
        raise Conflict("Messaggio con 60 blocchi: nessuno spazio per l'avviso di prova")
    blocks.insert(0, {"kind": "paragraph", "text": WARNING})
    message.body = rich_template.PREFIX + json.dumps(blocks, ensure_ascii=False)


def _recipient(value: str) -> str:
    if scarichi_test_source.disabled_reason():
        raise Conflict(scarichi_test_source.disabled_reason())
    recipient = value.strip().lower()
    if recipient not in scarichi_test_source.recipients():
        raise Conflict("Destinatario non previsto per le PEC di prova")
    return recipient


def _existing(db: Session, body, request: str) -> ScarichiPecTest | None:
    found = db.scalar(
        select(ScarichiPecTest).where(ScarichiPecTest.idempotency_key == body.idempotency_key)
    )
    if found is not None and found.request_digest != request:
        raise Conflict("Chiave di idempotenza già usata per una richiesta diversa")
    return found


def _queue(db: Session, message: CommunicationMessage, parts, test: ScarichiPecTest, actor_id):
    message.created_by = actor_id
    db.add(message)
    db.flush()
    db.add_all(parts)
    db.flush()  # Attachment versions are part of the authorized envelope.
    store.event(
        db, message.id, "draft_created", actor_id=actor_id, source_digest=message.source_digest
    )
    for target in ("ready", "approved"):
        store.transition(db, message, target, actor_id=actor_id)
    db.add(
        CommunicationAuthorization(
            message_id=message.id,
            version=message.version,
            actor_id=actor_id,
            digest=envelope_digest(message, parts),
            checklist={"scarichi_pec_test": True, "test_id": str(test.id)},
        )
    )
    db.add(
        CommunicationJob(
            message_id=message.id,
            account_id=message.account_id,
            kind="dispatch_pec",
            idempotency_key=f"scarichi-test:{test.id}",
        )
    )
    store.transition(db, message, "queued", actor_id=actor_id)


def send(db: Session, notice_id: UUID, body, actor_id: int) -> dict:
    """A real test PEC of the notice as previewed; the same key returns the same test."""
    recipient = _recipient(body.recipient)
    request = digest([notice_id, body.account_id, recipient, body.expected_preview_fingerprint])
    scarichi_source.lock(db, notice_id)
    if found := _existing(db, body, request):
        return describe(db, found)
    notice = _notice(db, notice_id)
    account = _account(db, body.account_id, actor_id)
    composed = _compose(db, notice, account, recipient)
    template, message, parts = composed["text"][0], composed["message"], composed["parts"]
    if template is None:
        raise Conflict("Messaggio PEC non salvato: la prova richiede il testo approvato")
    if _fingerprint(notice, account, composed) != body.expected_preview_fingerprint:
        raise Conflict("Anteprima non più attuale: ricaricarla prima della prova")
    _marked(message)
    size = _measure(message, account, parts)
    if size is None:
        raise Conflict("Messaggio oltre il limite dell'account: la prova non parte")
    test = ScarichiPecTest(
        id=uuid4(),
        notice_id=notice.id,
        message_id=message.id,
        account_id=account.id,
        recipient=recipient,
        notice_status=notice.status,
        idempotency_key=body.idempotency_key,
        request_digest=request,
        preview_fingerprint=body.expected_preview_fingerprint,
        package_sha256=packaging.package_sha256(message, parts),
        mime_size=size,
        actor_id=actor_id,
    )
    test.snapshot_fingerprint = digest(
        [test.preview_fingerprint, recipient, test.id, test.package_sha256, size]
    )
    after = {"test": str(test.id), "recipient": recipient, "account": str(account.id)}
    return describe(db, _saved(db, body, request, lambda: _store(db, message, parts, test, after)))


def _store(db: Session, message: CommunicationMessage, parts, test: ScarichiPecTest, after: dict):
    _queue(db, message, parts, test, test.actor_id)
    db.add(test)
    audit(db, test.actor_id, "pec_test", f"notice:{test.notice_id}", after=after)
    db.flush()
    return test


def _saved(db: Session, body, request: str, store_test) -> ScarichiPecTest:
    """The notice lock is shared: a twin with the same key committed meanwhile wins."""
    try:
        with db.begin_nested():
            return store_test()
    except IntegrityError:
        if found := _existing(db, body, request):
            return found
        raise


def describe(db: Session, test: ScarichiPecTest, *, receipts: bool = False) -> dict:
    message = db.get(CommunicationMessage, test.message_id)
    result = {
        "id": test.id,
        "notice_id": test.notice_id,
        "created_at": test.created_at,
        "actor": db.get(ApplicationUser, test.actor_id).username,
        "account_id": test.account_id,
        "recipient": test.recipient,
        "notice_status": test.notice_status,
        "state": message.state,
        "state_label": STATES.get(message.state, message.state),
        "error_code": _error(db, message),
        "subject": message.subject,
        "package_sha256": test.package_sha256,
        "mime_size": test.mime_size,
        "snapshot_fingerprint": test.snapshot_fingerprint,
    }
    if receipts:
        result.update(receipt_details(db, message))
    return result


def _error(db: Session, message: CommunicationMessage) -> str | None:
    """Only the error code: never the provider's text, which may carry addresses."""
    return db.scalar(
        select(CommunicationJob.error_code).where(CommunicationJob.message_id == message.id)
    )


def listing(db: Session, notice_id: UUID) -> dict:
    _notice(db, notice_id)
    rows = db.scalars(
        select(ScarichiPecTest)
        .where(ScarichiPecTest.notice_id == notice_id)
        .order_by(ScarichiPecTest.created_at.desc(), ScarichiPecTest.id)
    )
    return {"items": [describe(db, row) for row in rows]}


def detail(db: Session, notice_id: UUID, test_id: UUID) -> dict:
    row = db.get(ScarichiPecTest, test_id)
    if row is None or row.notice_id != notice_id:
        raise NotFound("PEC di prova non trovata")
    return describe(db, row, receipts=True)
