"""Message sources by source_module: document, recipient rules, permissions and limits.

"ruolo" keeps the original behaviour of the module. "scarichi" sends final,
protocolled drainage notices with their frozen maps and area details.
"""

from dataclasses import dataclass

from app.models.application_user import ApplicationUser
from app.services.permission_resolver import can_access_section

from . import (
    eligibility_override,
    modes,
    recipient_copies,
    ruolo_source,
    scarichi_source,
    scarichi_test_source,
    store,
)
from .notice_attachment_name import primary_filename
from .policy import MAX_BYTES, Conflict

MIB = 1024 * 1024


class Forbidden(Conflict):
    """The actor does not hold the sections of the message's source module."""


@dataclass(frozen=True)
class Limits:
    count: int
    bytes: int
    pages: int
    file_bytes: int
    label: str


class RuoloSource:
    module = "ruolo"
    view = "ruolo.tributi.view"
    command = "ruolo.tributi.manage_status"
    limits = Limits(10, 32 * MIB, 200, MAX_BYTES, "10 allegati, 32 MiB e 200 pagine")

    @staticmethod
    def draft(db, payload, actor_id):
        return eligibility_override.locked_draft_source(db, payload, actor_id)

    @staticmethod
    def verify(db, value, actor_id):
        return eligibility_override.verify_source(db, value, actor_id)

    @staticmethod
    def verify_delivery(db, value, actor_id):
        return eligibility_override.verify_delivery_source(db, value, actor_id)

    @staticmethod
    def variables(db, source):
        return ruolo_source.template_variables(source, db=db)

    @staticmethod
    def filename(db, message, source):
        return primary_filename(db, message, source)

    @staticmethod
    def attachments(db, source):
        return []

    @staticmethod
    def delivery_key(db, value):
        item = ruolo_source.source_item(db, value.source_entity_id)
        return recipient_copies.delivery_key(item, value.notice_number)


class ScarichiSource:
    module = scarichi_source.MODULE
    view = "ruolo.scarichi.view"
    command = "ruolo.scarichi.approve"
    limits = Limits(
        60, 100 * MIB, 400, scarichi_source.FILE_MAX_BYTES, "60 allegati, 100 MiB e 400 pagine"
    )

    @classmethod
    def draft(cls, db, payload, actor_id):
        authorize(db, actor_id, cls)
        if payload.eligibility_override is not None:
            raise Conflict("Deroga non prevista per gli avvisi scarichi")
        return cls.verify(db, payload, actor_id), None

    @staticmethod
    def verify(db, value, actor_id):
        # Shares the notice row with the outbox: a concurrent cancellation waits.
        scarichi_source.lock(db, value.source_entity_id)
        return scarichi_source.inspect(db, value.source_entity_id, value.channel)

    @classmethod
    def verify_delivery(cls, db, value, actor_id):
        result = cls.verify(db, value, actor_id)
        scarichi_source.check_recipient(db, result[0], value)
        scarichi_source.check_parts(db, result[0], store.attachments(db, value.id))
        return result

    @staticmethod
    def variables(db, source):
        return scarichi_source.template_variables(db, source)

    @staticmethod
    def filename(db, message, source):
        return scarichi_source.primary_filename(source)

    @staticmethod
    def attachments(db, source):
        return scarichi_source.attachments(db, source)

    @staticmethod
    def delivery_key(db, value):
        return value.notice_number


SOURCES = {source.module: source for source in (RuoloSource, ScarichiSource)}
# Uploads are read up to the largest file of any source; each source then applies its own.
MAX_FILE_BYTES = max(source.limits.file_bytes for source in SOURCES.values())


def get(module):
    try:
        return SOURCES[module]
    except KeyError as exc:
        raise Conflict("Sorgente della comunicazione non supportata") from exc


def authorize(db, actor_id, source):
    """Read and command sections of the module, checked where the command is executed."""
    actor = db.get(ApplicationUser, actor_id)
    if actor is None or not actor.is_active:
        raise Forbidden("Operatore non autorizzato")
    if not all(can_access_section(db, actor, name) for name in (source.view, source.command)):
        raise Forbidden("Operatore non autorizzato per gli avvisi di questo modulo")


def draft(db, payload, actor_id):
    return get(payload.source_module).draft(db, payload, actor_id)


def verify(db, value, actor_id):
    return get(value.source_module).verify(db, value, actor_id)


def verify_delivery(db, value, actor_id):
    return _delivery_source(value).verify_delivery(db, value, actor_id)


def _delivery_source(value):
    """Test PECs exist only for Scarichi notices and have their own checks."""
    if not modes.is_test(value):
        return get(value.source_module)
    if value.source_module != scarichi_source.MODULE:
        raise Conflict("Comunicazione di prova non prevista per questo modulo")
    return scarichi_test_source.TestSource


def check_limits(source, sizes):
    """sizes: (bytes, pages) of every attachment of the message, primary included."""
    limits = source.limits
    if (
        len(sizes) > limits.count
        or sum(size for size, _ in sizes) > limits.bytes
        or sum(pages for _, pages in sizes) > limits.pages
    ):
        raise Conflict(f"Limite complessivo: {limits.label}")
