"""Scope the delivery reservation of a recipient copy to its canonical item."""

from pathlib import Path

import sqlalchemy as sa
from alembic.util import load_python_file

from alembic import op

revision = "20261201_1215"
down_revision = "20261130_1600"
branch_labels = None
depends_on = None

_DECLARATIONS = """
DECLARE
    source_id uuid;
    recipient_copy boolean;
BEGIN
"""

_RECIPIENT_GUARD = """
    IF TG_TABLE_NAME = 'communication_messages' THEN
        source_id := NEW.source_entity_id;
    ELSE
        source_id := NEW.batch_item_id;
    END IF;
    SELECT item.payload_json->'recipient_copy'->>'subject_id' IS NOT NULL
        INTO recipient_copy
        FROM ruolo_tributi_reminder_batch_items item WHERE item.id = source_id;

    IF recipient_copy THEN
        IF TG_TABLE_NAME = 'communication_messages' THEN
            IF TG_OP = 'UPDATE' AND OLD.active_key IS NOT DISTINCT FROM NEW.active_key AND
               (OLD.notice_number, OLD.source_entity_id, OLD.document_id, OLD.channel) =
               (NEW.notice_number, NEW.source_entity_id, NEW.document_id, NEW.channel)
            THEN RETURN NEW; END IF;
            IF NEW.active_key <> source_id::text OR EXISTS (
                SELECT 1 FROM communication_messages m
                   WHERE m.source_entity_id = source_id AND m.active_key IS NOT NULL AND m.id <> NEW.id
            ) OR EXISTS (
                SELECT 1 FROM ruolo_poste_dispatch_items p
                   WHERE p.batch_item_id = source_id AND p.active_key IS NOT NULL
                     AND p.status NOT IN ('sent', 'cancelled')
            ) THEN RAISE EXCEPTION 'Recipient copy already reserved' USING ERRCODE = '23505'; END IF;
        ELSE
            IF NEW.status = 'sent' THEN RETURN NEW; END IF;
            IF EXISTS (
                SELECT 1 FROM communication_messages m
                   WHERE m.source_entity_id = source_id AND m.active_key IS NOT NULL
            ) THEN RAISE EXCEPTION 'Recipient copy reserved by Communications' USING ERRCODE = '23505'; END IF;
        END IF;
        IF EXISTS (
            SELECT 1 FROM ruolo_poste_dispatch_items p
               WHERE p.shipment_name = 'GAIA ' || NEW.notice_number
                 AND p.status NOT IN ('sent', 'cancelled')
        ) THEN RAISE EXCEPTION 'Original notice still pending on Posta Online' USING ERRCODE = '23505'; END IF;
        RETURN NEW;
    END IF;
"""

_LOCK = "    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.notice_number, 0));\n"


def _previous_guard():
    previous = load_python_file(
        str(Path(__file__).parent), "20261130_1600_communication_override.py"
    )
    return previous._GUARD


def upgrade():
    if op.get_bind().dialect.name == "postgresql":
        previous = _previous_guard()
        if previous.count("\nBEGIN\n") != 1 or previous.count(_LOCK) != 1:
            raise RuntimeError("Unexpected original communication reservation function")
        op.execute(
            previous.replace("\nBEGIN\n", _DECLARATIONS).replace(_LOCK, _LOCK + _RECIPIENT_GUARD)
        )


def downgrade():
    if op.get_bind().dialect.name == "postgresql":
        present = (
            op.get_bind()
            .execute(
                sa.text(
                    "SELECT 1 FROM ruolo_tributi_reminder_batch_items "
                    "WHERE payload_json->'recipient_copy'->>'subject_id' IS NOT NULL LIMIT 1"
                )
            )
            .first()
        )
        if present:
            raise RuntimeError("Sono presenti copie per destinatario")
        op.execute(_previous_guard())
