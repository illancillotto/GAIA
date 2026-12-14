"""Official and test messages share the outbox; only official ones are notifications.

A test message is persisted with mode "test" and can never become official: the
column is immutable (ORM listener here, trigger on PostgreSQL) and every official
query, register projection and generic command filters or refuses it.
"""

from sqlalchemy import case, event, inspect, literal, or_

from .models import CommunicationMessage
from .policy import Conflict

OFFICIAL = "official"
TEST = "test"
TEST_MARK = "[PROVA] "


def is_test(message) -> bool:
    """None means "not flushed yet": the column default is official."""
    return getattr(message, "mode", None) == TEST


def official(column=CommunicationMessage.mode):
    """Filter clause for the queries that must see notifications only."""
    return column == OFFICIAL


def official_of(module, entity_id) -> tuple:
    """The notifications of one source entity, such as a Scarichi notice."""
    return (
        CommunicationMessage.source_module == module,
        CommunicationMessage.source_entity_id == entity_id,
        official(),
    )


def without_test_receipts(query):
    """Receipts of test PECs belong to their Scarichi test page, not to the register."""
    return query.where(or_(CommunicationMessage.id.is_(None), official()))


def marked_notice_number():
    """Test PECs share the queue: marked in the monitor, never hidden."""
    message = CommunicationMessage
    marked = literal(TEST_MARK) + message.notice_number
    return case((message.mode == TEST, marked), else_=message.notice_number).label("notice_number")


def require_official(message):
    if is_test(message):
        raise Conflict("Comunicazione di prova: comando non consentito")
    return message


@event.listens_for(CommunicationMessage.mode, "set", active_history=True)
def _immutable(target, value, oldvalue, initiator):
    """A persisted mode never changes, in either direction."""
    if inspect(target).persistent and value != oldvalue:
        raise Conflict("La modalità della comunicazione non si modifica")
    return value
