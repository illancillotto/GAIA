"""Allow independently reviewed digital copies of an already mailed 2021 notice."""

from alembic import op

revision = "20261130_1100"
down_revision = "20261109_1000"
branch_labels = None
depends_on = None

_GUARD = """
CREATE OR REPLACE FUNCTION gaia_comm_cross_channel() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.active_key IS NULL THEN RETURN NEW; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.notice_number, 0));
    IF TG_TABLE_NAME = 'communication_messages' THEN
        IF EXISTS (SELECT 1 FROM ruolo_poste_dispatch_items p
                   WHERE (p.notice_number = NEW.notice_number OR p.batch_item_id = NEW.source_entity_id)
                     AND p.active_key IS NOT NULL AND NOT
                       (p.status = 'sent' AND p.batch_item_id = NEW.source_entity_id
                        AND p.notice_number = NEW.notice_number)) THEN
            RAISE EXCEPTION 'Notice reserved by Posta Online' USING ERRCODE = '23505';
        END IF;
        IF EXISTS (SELECT 1 FROM communication_messages m WHERE m.active_key = NEW.notice_number
                   AND m.channel <> NEW.channel)
           AND NOT EXISTS (SELECT 1 FROM ruolo_poste_dispatch_items p
                           WHERE p.batch_item_id = NEW.source_entity_id
                             AND p.notice_number = NEW.notice_number AND p.status = 'sent')
           AND NOT EXISTS (SELECT 1 FROM ruolo_notice_documents d
                           JOIN ruolo_notice_attempts a ON a.document_id = d.id
                           JOIN ruolo_notice_positions p ON p.document_id = d.id
                           JOIN ruolo_notice_positions target ON target.avviso_id = p.avviso_id
                           WHERE target.document_id = NEW.document_id AND d.document_number = NEW.notice_number
                             AND a.channel IN ('posta','raccomandata') AND a.registered_mail_id IS NOT NULL)
        THEN RAISE EXCEPTION 'Notice already reserved' USING ERRCODE = '23505';
        END IF;
    ELSIF NEW.status <> 'sent' AND EXISTS (SELECT 1 FROM communication_messages
               WHERE active_key = NEW.notice_number) THEN
        RAISE EXCEPTION 'Notice reserved by Communications' USING ERRCODE = '23505';
    END IF;
    RETURN NEW;
END $$"""


def upgrade():
    with op.batch_alter_table("communication_messages") as batch:
        batch.drop_constraint("uq_comm_active_notice", type_="unique")
        batch.create_unique_constraint("uq_comm_active_notice_channel", ["active_key", "channel"])
    if op.get_bind().dialect.name == "postgresql":
        op.execute(_GUARD)


def downgrade():
    if op.get_bind().dialect.name == "postgresql":
        op.execute("""
            DO $$ BEGIN
                IF EXISTS (SELECT 1 FROM communication_messages m JOIN ruolo_poste_dispatch_items p
                           ON p.notice_number = m.active_key WHERE p.active_key IS NOT NULL)
                THEN RAISE EXCEPTION 'An active postal and digital copy prevents downgrade'; END IF;
            END $$""")
        op.execute(_ORIGINAL_GUARD)
    with op.batch_alter_table("communication_messages") as batch:
        batch.drop_constraint("uq_comm_active_notice_channel", type_="unique")
        batch.create_unique_constraint("uq_comm_active_notice", ["active_key"])


_ORIGINAL_GUARD = """CREATE OR REPLACE FUNCTION gaia_comm_cross_channel() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            IF NEW.active_key IS NULL THEN RETURN NEW; END IF;
            PERFORM pg_advisory_xact_lock(hashtextextended(NEW.notice_number, 0));
            IF TG_TABLE_NAME = 'communication_messages' THEN
                IF EXISTS (SELECT 1 FROM ruolo_poste_dispatch_items
                           WHERE notice_number = NEW.notice_number AND active_key IS NOT NULL) THEN
                    RAISE EXCEPTION 'Notice reserved by Posta Online' USING ERRCODE = '23505';
                END IF;
            ELSE
                IF EXISTS (SELECT 1 FROM communication_messages
                           WHERE active_key = NEW.notice_number) THEN
                    RAISE EXCEPTION 'Notice reserved by Communications' USING ERRCODE = '23505';
                END IF;
            END IF;
            RETURN NEW;
        END $$"""
