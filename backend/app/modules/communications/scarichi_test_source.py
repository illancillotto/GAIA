"""Test PECs of Scarichi notices, checked again by the worker before any SMTP DATA.

A test is never a notification: no Register document, no taxpayer address, and the
notice may still be a draft. What makes it safe instead is checked here, at the last
moment: the server switch, the recipient chosen when the test was asked (allowlisted,
or written by the approver where allowed, but never an address of a taxpayer),
the notice and its files exactly as previewed. Any difference fails the message for
good (no retry): a new test can be asked from the preview.
"""

from sqlalchemy import select

from app.core.config import get_settings
from app.modules.ruolo.scarichi import extra_pecs, package
from app.modules.ruolo.scarichi.common import Conflict as PackageConflict
from app.modules.ruolo.scarichi.models import ScarichiExtraPec, ScarichiPayer, ScarichiPecTest

from . import scarichi_source
from .policy import Conflict
from .transports import SafeFailure


class NoDocument:
    """Test PECs have no Register document: ``document_id`` stays empty."""

    id = None


def disabled_reason() -> str | None:
    """Why test PECs cannot be sent now, or None when they can."""
    config = get_settings()
    if not config.scarichi_pec_test_enabled:
        return "PEC di prova disabilitate sul server (SCARICHI_PEC_TEST_ENABLED)"
    if not (config.scarichi_pec_test_allowlist or config.scarichi_pec_test_free_recipient):
        return "Nessun destinatario di prova configurato (SCARICHI_PEC_TEST_RECIPIENTS)"
    return None


def recipients() -> list[str]:
    return sorted(get_settings().scarichi_pec_test_allowlist)


def free_recipient() -> bool:
    return get_settings().scarichi_pec_test_free_recipient


def _taxpayer_addresses(db, notice) -> set[str]:
    """Where a real scarichi PEC may go: every payer's, the additional ones, this notice's."""
    extra = select(ScarichiExtraPec.address).where(ScarichiExtraPec.state == "active")
    found = [*db.scalars(extra), *scarichi_source.contacts(db, notice).values()]
    payers = list(db.scalars(select(ScarichiPayer)))
    return extra_pecs.main_pecs(db, payers) | {(item or "").strip().lower() for item in found}


def refusal(db, notice, recipient: str) -> str | None:
    """Why this address cannot receive a test of the notice, or None when it can."""
    if reason := disabled_reason():
        return reason
    address = recipient.strip().lower()
    if address in recipients():
        return None
    if not free_recipient():
        return "Destinatario non previsto per le PEC di prova"
    if address in _taxpayer_addresses(db, notice):
        return "È l'indirizzo di un contribuente: la prova va mandata a un collega"
    return None


class TestSource:
    """Stands in for the Scarichi source when the worker checks a test PEC."""

    @staticmethod
    def verify_delivery(db, value, actor_id):
        """(notice, no document, notice PDF, source fingerprint), as the official source."""
        return check(db, value)


def check(db, value):
    test = db.scalar(select(ScarichiPecTest).where(ScarichiPecTest.message_id == value.id))
    if test is None or test.recipient != value.recipient:
        raise SafeFailure("scarichi_test_not_allowed")
    scarichi_source.lock(db, value.source_entity_id)
    notice = scarichi_source.notice(db, value.source_entity_id)
    if refusal(db, notice, value.recipient):
        raise SafeFailure("scarichi_test_not_allowed")
    try:
        files = package.parts(db, notice)
    except (Conflict, PackageConflict) as exc:
        raise SafeFailure("scarichi_test_source_changed") from exc
    fingerprint = package.source_fingerprint(notice, files)
    if fingerprint != value.source_digest:
        raise SafeFailure("scarichi_test_source_changed")
    return notice, NoDocument, files[0].content, fingerprint
