"""Test PECs of Scarichi notices, checked again by the worker before any SMTP DATA.

A test is never a notification: no Register document, no taxpayer address, and the
notice may still be a draft. What makes it safe instead is checked here, at the last
moment: the server switch, the allowlisted recipient chosen when the test was asked,
the notice and its files exactly as previewed. Any difference fails the message for
good (no retry): a new test can be asked from the preview.
"""

from sqlalchemy import select

from app.core.config import get_settings
from app.modules.ruolo.scarichi import package
from app.modules.ruolo.scarichi.common import Conflict as PackageConflict
from app.modules.ruolo.scarichi.models import ScarichiPecTest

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
    if not config.scarichi_pec_test_allowlist:
        return "Nessun destinatario di prova configurato (SCARICHI_PEC_TEST_RECIPIENTS)"
    return None


def recipients() -> list[str]:
    return sorted(get_settings().scarichi_pec_test_allowlist)


def allowed(recipient: str) -> bool:
    return disabled_reason() is None and recipient.strip().lower() in recipients()


class TestSource:
    """Stands in for the Scarichi source when the worker checks a test PEC."""

    @staticmethod
    def verify_delivery(db, value, actor_id):
        """(notice, no document, notice PDF, source fingerprint), as the official source."""
        return check(db, value)


def check(db, value):
    if not allowed(value.recipient):
        raise SafeFailure("scarichi_test_not_allowed")
    test = db.scalar(select(ScarichiPecTest).where(ScarichiPecTest.message_id == value.id))
    if test is None or test.recipient != value.recipient:
        raise SafeFailure("scarichi_test_not_allowed")
    scarichi_source.lock(db, value.source_entity_id)
    notice = scarichi_source.notice(db, value.source_entity_id)
    try:
        files = package.parts(db, notice)
    except (Conflict, PackageConflict) as exc:
        raise SafeFailure("scarichi_test_source_changed") from exc
    fingerprint = package.source_fingerprint(notice, files)
    if fingerprint != value.source_digest:
        raise SafeFailure("scarichi_test_source_changed")
    return notice, NoDocument, files[0].content, fingerprint
