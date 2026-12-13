"""Bind exceptional digital reservations to the business conflicts reviewed by a super admin."""

from pathlib import Path

import sqlalchemy as sa
from alembic import op
from alembic.util import load_python_file

revision = "20261130_1600"
down_revision = "20261130_1100"
branch_labels = None
depends_on = None

_GUARD = """
CREATE OR REPLACE FUNCTION gaia_comm_cross_channel() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.active_key IS NULL THEN RETURN NEW; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.notice_number, 0));
    IF TG_TABLE_NAME = 'communication_messages' THEN
        -- Delivery/receipt updates do not acquire a new reservation.
        IF TG_OP = 'UPDATE' AND OLD.active_key IS NOT DISTINCT FROM NEW.active_key AND
           (OLD.notice_number, OLD.source_entity_id, OLD.document_id, OLD.channel) =
           (NEW.notice_number, NEW.source_entity_id, NEW.document_id, NEW.channel)
        THEN RETURN NEW; END IF;
        IF EXISTS (SELECT 1 FROM ruolo_poste_dispatch_items p
                   WHERE (p.notice_number = NEW.notice_number OR p.batch_item_id = NEW.source_entity_id)
                     AND p.active_key IS NOT NULL AND NOT
                       (p.status = 'sent' AND p.batch_item_id = NEW.source_entity_id
                        AND p.notice_number = NEW.notice_number)
                     AND NOT EXISTS (SELECT 1 FROM communication_events e WHERE e.aggregate_id = NEW.id
                         AND e.kind = 'eligibility_override'
                         AND e.detail->'blocks'->>format('poste:%s:%s', p.id, p.status) IS NOT NULL))
        THEN RAISE EXCEPTION 'Notice reserved by Posta Online' USING ERRCODE = '23505'; END IF;
        IF EXISTS (SELECT 1 FROM communication_messages m WHERE m.active_key = NEW.notice_number
                   AND m.channel <> NEW.channel AND NOT EXISTS (
                       SELECT 1 FROM communication_events e WHERE e.aggregate_id = NEW.id
                       AND e.kind = 'eligibility_override' AND m.document_id = NEW.document_id
                       AND m.state IN ('submitted','accepted','delivered','not_delivered')
                       AND e.detail->'blocks'->>format('digital:%s', m.id) IS NOT NULL))
           AND NOT EXISTS (SELECT 1 FROM ruolo_poste_dispatch_items p
                           WHERE p.batch_item_id = NEW.source_entity_id
                             AND p.notice_number = NEW.notice_number AND p.status = 'sent')
           AND NOT EXISTS (SELECT 1 FROM ruolo_notice_documents d
                           JOIN ruolo_notice_attempts a ON a.document_id = d.id
                           JOIN ruolo_notice_positions p ON p.document_id = d.id
                           JOIN ruolo_notice_positions target ON target.avviso_id = p.avviso_id
                           WHERE target.document_id = NEW.document_id AND d.document_number = NEW.notice_number
                             AND a.channel IN ('posta','raccomandata') AND a.registered_mail_id IS NOT NULL)
        THEN RAISE EXCEPTION 'Notice already reserved' USING ERRCODE = '23505'; END IF;
    ELSIF NEW.status <> 'sent' AND EXISTS (SELECT 1 FROM communication_messages m
               WHERE m.active_key = NEW.notice_number AND NOT (
                   TG_OP = 'UPDATE' AND OLD.active_key IS NOT DISTINCT FROM NEW.active_key
                   AND OLD.notice_number = NEW.notice_number AND OLD.batch_item_id = NEW.batch_item_id
                   AND EXISTS (SELECT 1 FROM communication_events e,
                        LATERAL json_object_keys(e.detail->'blocks') AS reviewed(key)
                        WHERE e.aggregate_id = m.id AND e.kind = 'eligibility_override'
                        AND split_part(reviewed.key, ':', 1) = 'poste'
                        AND split_part(reviewed.key, ':', 2) = NEW.id::text)))
    THEN RAISE EXCEPTION 'Notice reserved by Communications' USING ERRCODE = '23505';
    END IF;
    RETURN NEW;
END $$"""


def upgrade():
    op.add_column("communication_messages", sa.Column("eligibility_override", sa.JSON()))
    if op.get_bind().dialect.name == "postgresql":
        op.execute(_GUARD)


def downgrade():
    if (
        op.get_bind()
        .execute(
            sa.text(
                "SELECT 1 FROM communication_messages WHERE eligibility_override IS NOT NULL LIMIT 1"
            )
        )
        .first()
    ):
        raise RuntimeError("Sono presenti comunicazioni in deroga")
    if op.get_bind().dialect.name == "postgresql":
        previous = load_python_file(
            str(Path(__file__).parent), "20261130_1100_postal_digital_copies.py"
        )
        op.execute(previous._GUARD)
    op.drop_column("communication_messages", "eligibility_override")
