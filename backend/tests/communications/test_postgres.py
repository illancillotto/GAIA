"""Real PostgreSQL guarantees, isolated in a disposable schema and database."""

import os
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier
from uuid import uuid4

import pytest
import sqlalchemy as sa
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.util import load_python_file
from fastapi import HTTPException
from ruolo.poste_dispatch_fixtures import seed_batch_item
from ruolo.test_notice_register import _avviso
from ruolo.test_notice_register_api import _seed_auth
from sqlalchemy.orm import sessionmaker
from sqlalchemy.schema import CreateSchema, DropSchema

from app.modules.communications import (
    candidate_states,
    eligibility_override,
    models,
    outbox,
    queue,
    registry,
    ruolo_source,
)
from app.modules.communications.policy import account_fingerprint, sha256
from app.modules.communications.router import command
from app.modules.ruolo.models import RuoloTributiRegisteredMail, RuoloTributiReminderBatchItem
from app.modules.ruolo.notice_register_models import NoticeAttempt, NoticeDocument, NoticePosition
from app.modules.ruolo.notice_revision_models import NoticeGenerationRevision
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem, PosteDispatchLot
from app.modules.ruolo.scarichi.models import TABLES as SCARICHI_TABLES
from app.modules.ruolo.scarichi.models import ScarichiExtraPec, ScarichiNotice, ScarichiPecTest
from app.modules.ruolo.services.notice_revision import DEPENDENCY_TABLES

from .conftest import account_input, metadata, pdf


def migration(name):
    folder = Path(__file__).resolve().parents[2] / "alembic" / "versions"
    return load_python_file(str(folder), name)


@pytest.fixture
def postgres(tmp_path):
    url = os.getenv("COMMUNICATIONS_TEST_POSTGRES_URL")
    if not url:
        pytest.skip(
            "COMMUNICATIONS_TEST_POSTGRES_URL non configurato; nessuna simulazione dei lock PG"
        )
    admin = sa.create_engine(url)
    assert admin.dialect.name == "postgresql"
    assert sa.engine.make_url(url).database == "communications_test", (
        "Solo database isolato communications_test"
    )
    schema = f"comm_{uuid4().hex}"
    with admin.begin() as connection:
        connection.execute(CreateSchema(schema))
    engine = sa.create_engine(url, connect_args={"options": f"-csearch_path={schema}"})
    source = metadata()
    for table in list(source.tables.values()):
        if table.name.startswith("communication_"):
            source.remove(table)
    for name in DEPENDENCY_TABLES:
        if name not in source.tables:
            sa.Table(name, source, sa.Column("id", sa.Integer(), primary_key=True))
    # The Scarichi notices referenced by the test PEC register, created by the migration.
    for table in SCARICHI_TABLES:
        if table.name != ScarichiPecTest.__tablename__ and table.name not in source.tables:
            table.to_metadata(source)
    try:
        source.create_all(engine)
        with engine.begin() as connection:
            _seed_auth(connection)
            with Operations.context(MigrationContext.configure(connection)):
                migration("20260921_1700_notice_generation_revision.py").upgrade()
                migration("20261103_1200_communications.py").upgrade()
                migration("20261130_1100_postal_digital_copies.py").upgrade()
                migration("20261130_1600_communication_override.py").upgrade()
                migration("20261201_1215_notice_recipient_copies.py").upgrade()
                migration("20261213_2300_scarichi_pec_test.py").upgrade()
                migration("20261214_1100_scarichi_pec_poste_guard.py").upgrade()
        factory = sessionmaker(engine, autoflush=False, expire_on_commit=False)
        with factory() as db:
            batch_item = seed_batch_item(db, tmp_path, content=pdf())
            account = registry.save_account(db, account_input(), 1)
            from app.modules.ruolo.notice_register_models import NoticeDocument

            document = NoticeDocument(
                source_system="gaia_batch_item",
                source_key=str(batch_item.id),
                document_number=batch_item.payload_json["notice_number"],
                original_json={},
            )
            db.add(document)
            db.flush()
            message = models.CommunicationMessage(
                source_entity_id=batch_item.id,
                document_id=document.id,
                notice_number=document.document_number,
                channel="pec",
                account_id=account.id,
                account_digest=account_fingerprint(account),
                sender=account.sender,
                recipient="recipient@example.org",
                subject="Synthetic",
                body="Synthetic",
                source_digest="a" * 64,
                created_by=1,
                state="draft",
                version=1,
            )
            db.add(message)
            db.flush()
            db.add(
                models.CommunicationAttachment(
                    message_id=message.id,
                    filename="synthetic.pdf",
                    primary_document=True,
                    content=pdf(),
                    sha256=sha256(pdf()),
                    size=len(pdf()),
                    pages=3,
                )
            )
            db.commit()
            ids = (batch_item.id, account.id, message.id)
        yield engine, factory, ids
    finally:
        engine.dispose()
        with admin.begin() as connection:
            connection.execute(DropSchema(schema, cascade=True))
        admin.dispose()


def test_concurrent_template_deletions_keep_one_audit_event(postgres):
    _engine, factory, _ids = postgres
    with factory() as db:
        identity = db.scalar(
            sa.select(models.CommunicationTemplate.id).where(
                models.CommunicationTemplate.channel == "pec"
            )
        )
    barrier = Barrier(2)

    def delete():
        with factory() as db:
            barrier.wait(timeout=10)
            value = registry.delete_template(db, identity, 1)
            db.commit()
            return value.status

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: delete(), range(2)))
    assert results == ["deleted", "deleted"]
    with factory() as db:
        assert db.get(models.CommunicationTemplate, identity).status == "deleted"
        events = list(
            db.scalars(
                sa.select(models.CommunicationEvent).where(
                    models.CommunicationEvent.aggregate_id == identity,
                    models.CommunicationEvent.kind == "template_deleted",
                )
            )
        )
        assert len(events) == 1
        assert events[0].detail == {"version": 1, "previous_status": "draft"}


def test_migration_schema_seed_and_roundtrip(postgres):
    engine, _factory, _ = postgres
    expected = metadata()
    with engine.begin() as connection:

        def include(item, name, kind, reflected, other):
            return (
                name.startswith("communication_")
                if kind == "table"
                else item.table.name.startswith("communication_")
            )

        context = MigrationContext.configure(connection, opts={"include_object": include})
        assert compare_metadata(context, expected) == []
        templates = (
            connection.execute(sa.select(models.CommunicationTemplate.status)).scalars().all()
        )
        assert templates == ["draft", "draft"]
        assert connection.scalar(sa.select(models.CommunicationControl.paused))
    # Roundtrip on a fresh schema is covered separately: populated evidence must never be downgraded.


def test_mutex_is_session_scoped_released_on_error_and_not_shared(postgres):
    engine, _, (_, account_id, _) = postgres
    with pytest.raises(RuntimeError):
        with queue.account_mutex(engine, account_id) as acquired:
            assert acquired
            with queue.account_mutex(engine, account_id) as second:
                assert not second
            raise RuntimeError("synthetic interruption")
    with queue.account_mutex(engine, account_id) as reacquired:
        assert reacquired


def test_immutable_snapshots_and_append_only_audit(postgres):
    _, factory, (_, _account_id, message_id) = postgres
    with factory() as db:
        part = db.scalar(sa.select(models.CommunicationAttachment))
        audit = models.CommunicationEvent(aggregate_id=message_id, kind="synthetic", detail={})
        db.add(audit)
        db.commit()
        for table, identity, values in (
            (models.CommunicationAttachment, part.id, {"content": b"tampered"}),
            (models.CommunicationEvent, audit.id, {"kind": "tampered"}),
        ):
            with pytest.raises(sa.exc.DBAPIError):
                with db.begin_nested():
                    db.execute(sa.update(table).where(table.id == identity).values(**values))
            with pytest.raises(sa.exc.DBAPIError):
                with db.begin_nested():
                    db.execute(sa.delete(table).where(table.id == identity))


def test_cross_channel_race_has_exactly_one_reservation(postgres):
    _, factory, (batch_id, _, message_id) = postgres
    with factory() as db:
        lot = PosteDispatchLot(title="Synthetic", created_by=1, postal_options={})
        db.add(lot)
        db.commit()
        lot_id = lot.id
    barrier = Barrier(2)

    def reserve(channel):
        with factory() as db:
            barrier.wait(timeout=5)
            try:
                message = db.get(models.CommunicationMessage, message_id)
                if channel == "pec":
                    message.active_key, message.state = message.notice_number, "approved"
                else:
                    db.add(
                        PosteDispatchItem(
                            lot_id=lot_id,
                            batch_item_id=batch_id,
                            notice_number=message.notice_number,
                            shipment_name=f"GAIA {message.notice_number}",
                            active_key=f"GAIA {message.notice_number}",
                            active_source_key=str(batch_id),
                            status="address_pending",
                            recipient={},
                            artifact=pdf(),
                            artifact_sha256=sha256(pdf()),
                            artifact_size=len(pdf()),
                        )
                    )
                db.commit()
                return True
            except sa.exc.IntegrityError:
                db.rollback()
                return False

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(reserve, ("pec", "poste")))
    assert sorted(results) == [False, True]


def test_source_fence_and_job_claim_are_real_postgresql(postgres, monkeypatch):
    _, factory, (_, account_id, message_id) = postgres
    from app.modules.ruolo.notice_register_models import NoticeDocument

    with factory() as db:
        message = db.get(models.CommunicationMessage, message_id)
        document = db.get(NoticeDocument, message.document_id)
        item = db.get(RuoloTributiReminderBatchItem, message.source_entity_id)
        monkeypatch.setattr(
            ruolo_source,
            "inspect",
            lambda *args, **kwargs: (item, document, pdf(), message.source_digest),
        )
        assert len(outbox.verify(db, message, 1)) == 1
        revision = db.get(NoticeGenerationRevision, 1)
        assert revision.revision > 0
        queue.control(db).paused = False
        message.state = "queued"
        job = models.CommunicationJob(
            message_id=message.id,
            account_id=account_id,
            kind="dispatch_pec",
            idempotency_key="synthetic-claim",
        )
        db.add(job)
        db.commit()
        first = queue.claim(db, account_id)
        assert first and queue.claim(db, account_id) is None


def test_migration_upgrade_downgrade_upgrade_empty(postgres):
    engine, _, _ = postgres
    # A separate empty namespace, preserving the populated schema used by the fixture.
    schema = f"roundtrip_{uuid4().hex}"
    with engine.begin() as connection:
        connection.execute(CreateSchema(schema))
        original = connection.scalar(sa.text("SHOW search_path"))
        connection.execute(sa.text(f'SET LOCAL search_path = "{schema}"'))
        parent = metadata()
        for table in list(parent.tables.values()):
            if table.name.startswith("communication_"):
                parent.remove(table)
        for name in DEPENDENCY_TABLES:
            if name not in parent.tables:
                sa.Table(name, parent, sa.Column("id", sa.Integer(), primary_key=True))
        parent.create_all(connection)
        with Operations.context(MigrationContext.configure(connection)):
            migration("20260921_1700_notice_generation_revision.py").upgrade()
            current = migration("20261103_1200_communications.py")
            current.upgrade()
            current.downgrade()
            current.upgrade()
        assert (
            connection.scalar(sa.select(sa.func.count()).select_from(models.CommunicationTemplate))
            == 2
        )
        connection.execute(sa.text(f"SET LOCAL search_path = {original}"))
        connection.execute(DropSchema(schema, cascade=True))


def test_two_worker_instances_cannot_claim_the_same_account_at_once(postgres):
    from threading import Event

    engine, factory, (_, account_id, message_id) = postgres
    with factory() as db:
        queue.control(db).paused = False
        db.add(
            models.CommunicationJob(
                message_id=message_id,
                account_id=account_id,
                kind="dispatch_pec",
                idempotency_key="concurrent-worker",
            )
        )
        db.commit()
    entered, attempted = Event(), Event()

    def owner():
        with queue.account_mutex(engine, account_id) as acquired:
            assert acquired
            entered.set()
            assert attempted.wait(timeout=5)
            with factory() as db:
                return queue.claim(db, account_id)

    def competitor():
        assert entered.wait(timeout=5)
        try:
            with queue.account_mutex(engine, account_id) as acquired:
                assert not acquired
                return None
        finally:
            attempted.set()

    with ThreadPoolExecutor(max_workers=2) as pool:
        first, second = pool.submit(owner), pool.submit(competitor)
        assert first.result(timeout=10) is not None
        assert second.result(timeout=10) is None


def test_worker_grants_allow_rbac_without_password_or_personal_data(postgres):
    from sqlalchemy.orm import Session

    from app.modules.communications.worker import _authorize_operator
    from app.modules.utenze.services.electronic_contacts import contact_values

    engine, _, _ = postgres
    role = f"comm_worker_{uuid4().hex}"
    grants = (
        Path(__file__).resolve().parents[3] / "deploy/communications/worker-grants.sql"
    ).read_text()
    grants = re.sub(r"--[^\n]*", "", grants)
    targets = re.findall(r"GRANT\s+.+?\s+ON\s+(.+?)\s+TO\s+communications_worker\s*;", grants, re.S)
    with engine.begin() as connection:
        with Operations.context(MigrationContext.configure(connection)):
            migration("20261202_1000_cumulative_notice_recipients.py").upgrade()
        schema = connection.scalar(sa.text("SELECT current_schema()"))
        existing = set(sa.inspect(connection).get_table_names())
        for group in targets:
            if group.startswith("SCHEMA "):
                continue
            for name in group.split(","):
                name = name.strip()
                if name not in existing:
                    connection.exec_driver_sql(f'CREATE TABLE "{name}" (id integer)')
                    existing.add(name)
    with engine.begin() as connection:
        connection.exec_driver_sql(f'CREATE ROLE "{role}" NOLOGIN NOINHERIT')
    try:
        with engine.begin() as connection:
            connection.exec_driver_sql(
                grants.replace("ON SCHEMA public", f'ON SCHEMA "{schema}"').replace(
                    "TO communications_worker", f'TO "{role}"'
                )
            )
            connection.exec_driver_sql(f'SET LOCAL ROLE "{role}"')
            for column in ("password_hash", "username", "email", "full_name"):
                assert (
                    connection.scalar(
                        sa.text(
                            "SELECT has_column_privilege(current_user, 'application_users', :column, 'SELECT')"
                        ),
                        {"column": column},
                    )
                    is False
                )
            assert connection.exec_driver_sql(
                "SELECT avviso_id, payment_id FROM ruolo_cumulative_positions"
            ).all() == []
            with pytest.raises(sa.exc.DBAPIError) as denied, connection.begin_nested():
                connection.exec_driver_sql("SELECT amount FROM ruolo_cumulative_positions")
            assert denied.value.orig.sqlstate == "42501"
            with Session(bind=connection) as db:
                assert _authorize_operator(db, 1) is None
                assert contact_values(db, uuid4()) == {"email": None, "pec": None}
            for privilege in ("INSERT", "UPDATE", "DELETE"):
                assert (
                    connection.scalar(
                        sa.text(
                            "SELECT has_table_privilege(current_user, 'ana_electronic_contacts', :privilege)"
                        ),
                        {"privilege": privilege},
                    )
                    is False
                )
            with pytest.raises(sa.exc.DBAPIError) as denied, connection.begin_nested():
                connection.exec_driver_sql("SELECT password_hash FROM application_users")
            assert denied.value.orig.sqlstate == "42501"
            connection.exec_driver_sql("SELECT id FROM ruolo_scarichi_notices FOR SHARE")
            connection.exec_driver_sql("SELECT address, state FROM ruolo_scarichi_extra_pecs")
            assert (
                connection.scalar(
                    sa.text("SELECT has_column_privilege(current_user, 'ruolo_scarichi_notices', 'tax_code', 'UPDATE')")
                )
                is False
            )
    finally:
        with engine.begin() as connection:
            connection.exec_driver_sql(f'DROP OWNED BY "{role}"')
            connection.exec_driver_sql(f'DROP ROLE "{role}"')


def test_typed_contact_migration_concurrency_and_revision(postgres):
    from app.modules.utenze.contact_models import AnagraficaElectronicContact as Contact
    from app.modules.utenze.contact_schemas import ContactClassification
    from app.modules.utenze.models import AnagraficaSubject
    from app.modules.utenze.services.electronic_contacts import (
        ContactConflict,
        classify,
        contact_values,
    )

    engine, factory, _ = postgres
    with engine.begin() as connection:
        Contact.__table__.drop(connection)
        with Operations.context(MigrationContext.configure(connection)):
            migration("20261104_1400_electronic_contacts.py").upgrade()

        def include(item, name, kind, reflected, other):
            return (
                name == "ana_electronic_contacts"
                if kind == "table"
                else item.table.name == "ana_electronic_contacts"
            )

        assert (
            compare_metadata(
                MigrationContext.configure(connection, opts={"include_object": include}), metadata()
            )
            == []
        )
        triggers = connection.execute(
            sa.text(
                "SELECT tgname,tgenabled FROM pg_trigger WHERE tgrelid='ana_electronic_contacts'::regclass AND NOT tgisinternal"
            )
        ).all()
        assert sorted(triggers) == [
            ("gaia_notice_revision_row", "A"),
            ("gaia_notice_revision_truncate", "A"),
        ]
    with factory() as db:
        subject = AnagraficaSubject(source_name_raw="Synthetic contact", subject_type="person")
        db.add(subject)
        db.commit()
        sid = subject.id
        before = db.scalar(sa.select(NoticeGenerationRevision.revision))
    barrier = Barrier(2)
    payload = ContactClassification(
        address="recipient@example.org",
        channel="pec",
        state="active",
        source="synthetic",
        evidence_reference="review synthetic",
        expected_version=0,
    )

    def run():
        with factory() as db:
            barrier.wait(timeout=10)
            try:
                classify(db, sid, payload, 1)
                db.commit()
                return "saved"
            except ContactConflict:
                db.rollback()
                return "conflict"

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: run(), range(2)))
    assert sorted(results) == ["conflict", "saved"]
    with factory() as db:
        assert db.scalar(sa.select(sa.func.count()).select_from(Contact)) == 1
        assert db.scalar(sa.select(NoticeGenerationRevision.revision)) == before + 1
        assert contact_values(db, sid) == {"email": None, "pec": "recipient@example.org"}
        classify(db, sid, payload.model_copy(update={"state": "revoked", "expected_version": 1}), 1)
        db.commit()
        assert contact_values(db, sid)["pec"] is None
        assert db.scalar(sa.select(NoticeGenerationRevision.revision)) == before + 2


def _record_mailed_notice(db, message):
    lot = PosteDispatchLot(title="Already mailed", created_by=1, postal_options={})
    db.add(lot)
    db.flush()
    content = pdf()
    postal = PosteDispatchItem(
        lot_id=lot.id,
        batch_item_id=message.source_entity_id,
        notice_number=message.notice_number,
        shipment_name="Sent",
        active_key="Sent",
        active_source_key=str(message.source_entity_id),
        status="sent",
        recipient={},
        artifact_sha256=sha256(content),
        artifact_size=len(content),
    )
    db.add(postal)
    db.flush()
    return postal


def _email_draft(db, source, account):
    message = models.CommunicationMessage(
        source_entity_id=source.source_entity_id,
        document_id=source.document_id,
        notice_number=source.notice_number,
        channel="email",
        account_id=account.id,
        account_digest=account_fingerprint(account),
        sender=account.sender,
        recipient="test@example.org",
        subject="Synthetic",
        body="Synthetic",
        source_digest=source.source_digest,
        created_by=1,
        state="draft",
    )
    db.add(message)
    return message


def _record_registered_attempt(db, message):
    avviso = _avviso(db, year=2021)
    source = db.get(RuoloTributiReminderBatchItem, message.source_entity_id)
    source.avviso_ids_json = [str(avviso.id)]
    mail = RuoloTributiRegisteredMail(source_shipment_id="test", recipient_index=0)
    db.add(mail)
    db.flush()
    db.add(
        NoticePosition(
            document_id=message.document_id,
            source_namespace="gaia",
            source_reference=str(avviso.id),
            tax_year=2021,
            avviso_id=avviso.id,
        )
    )
    db.add(
        NoticeAttempt(
            document_id=message.document_id,
            registered_mail_id=mail.id,
            source_system="poste",
            source_key="test",
            channel="raccomandata",
        )
    )


@pytest.mark.parametrize("postal_evidence", ["absent", "sent", "registered"])
def test_concurrent_email_and_pec_approvals_use_postal_evidence(postgres, postal_evidence):
    _, factory, (_, _, pec_id) = postgres
    with factory() as db:
        pec = db.get(models.CommunicationMessage, pec_id)
        if postal_evidence == "sent":
            _record_mailed_notice(db, pec)
        elif postal_evidence == "registered":
            _record_registered_attempt(db, pec)
        email = _email_draft(db, pec, registry.save_account(db, account_input("email"), 1))
        db.commit()
        email_id = email.id

    barrier = Barrier(2)

    def approve(identity):
        with factory() as db:
            message = db.get(models.CommunicationMessage, identity)
            message.active_key, message.state = message.notice_number, "approved"
            barrier.wait(timeout=10)
            try:
                db.commit()
            except sa.exc.IntegrityError as exc:
                assert exc.orig.sqlstate == "23505"
                return False
            return True

    with ThreadPoolExecutor(max_workers=2) as pool:
        approved_count = sum(pool.map(approve, [pec_id, email_id]))
    assert approved_count == (1 if postal_evidence == "absent" else 2)
    with factory() as db:
        reserved = db.scalars(
            sa.select(models.CommunicationMessage).where(
                models.CommunicationMessage.active_key.is_not(None)
            )
        ).all()
        assert len(reserved) == approved_count
        assert all(message.state == "approved" for message in reserved)


def test_postal_copies_reserve_one_message_per_channel_and_keep_original(postgres):
    engine, factory, (_, _, identity) = postgres
    with factory() as db:
        first = db.get(models.CommunicationMessage, identity)
        email = registry.save_account(db, account_input("email"), 1)
        postal = _record_mailed_notice(db, first)
        first.active_key = first.notice_number
        db.flush()

        def reserve_email():
            message = _email_draft(db, first, email)
            message.active_key, message.state = first.notice_number, "approved"
            db.flush()

        reserve_email()
        with pytest.raises(sa.exc.IntegrityError), db.begin_nested():
            reserve_email()
        postal.poste_status = "consegnata"
        db.commit()
        assert db.get(PosteDispatchItem, postal.id).status == "sent"
    with engine.begin() as cx, Operations.context(MigrationContext.configure(cx)):
        with pytest.raises(sa.exc.DBAPIError), cx.begin_nested():
            migration("20261130_1100_postal_digital_copies.py").downgrade()


def test_postal_copy_downgrade_restores_previous_guard_if_unused(postgres):
    engine, _, _ = postgres
    copies = migration("20261130_1100_postal_digital_copies.py")
    with engine.begin() as cx, Operations.context(MigrationContext.configure(cx)):
        copies.downgrade()
        previous = cx.scalar(
            sa.text(
                "select prosrc from pg_proc where oid='gaia_comm_cross_channel()'::regprocedure"
            )
        )
        assert previous.strip() == copies._ORIGINAL_GUARD.split("$$")[1].strip()
        copies.upgrade()


def test_step_badge_handles_empty_and_legacy_null_positions(postgres):
    _, factory, (source_id, _, _) = postgres
    with factory() as db:
        item = db.get(RuoloTributiReminderBatchItem, source_id)
        query = sa.select(candidate_states.step_assignment(db)).select_from(
            RuoloTributiReminderBatchItem
        )
        for positions in ([], None, [str(uuid4())]):
            item.avviso_ids_json = positions
            db.flush()
            assert db.execute(query).scalar_one() is False


def test_override_reserves_only_explicitly_reviewed_postal_conflict(postgres):
    engine, factory, (_, _, identity) = postgres
    with factory() as db:
        message = db.get(models.CommunicationMessage, identity)
        postal = _record_mailed_notice(db, message)
        postal.status = "priced"
        db.flush()
        reviewed = {f"poste:{postal.id}:priced": "Prenotazione Poste in corso"}
        message.eligibility_override = {"blocks": reviewed, "reason": "Copia richiesta"}
        db.commit()
        message.active_key = message.notice_number
        with pytest.raises(HTTPException) as conflict:
            command(db, db.flush)
        assert conflict.value.status_code == 409
        assert message.active_key is None
        db.add(
            models.CommunicationEvent(
                aggregate_id=message.id,
                actor_id=1,
                kind="eligibility_override",
                detail=message.eligibility_override,
            )
        )
        db.flush()
        message.active_key = message.notice_number
        db.flush()
        postal.poste_status = "in lavorazione"
        db.flush()
        db.commit()
    with engine.begin() as cx, Operations.context(MigrationContext.configure(cx)):
        with pytest.raises(RuntimeError, match="deroga"):
            migration("20261130_1600_communication_override.py").downgrade()


def test_override_second_channel_checks_previous_message_and_keeps_receipts_writable(postgres):
    _, factory, (_, _, identity) = postgres
    with factory() as db:
        pec = db.get(models.CommunicationMessage, identity)
        pec.active_key, pec.state = pec.notice_number, "submitted"
        email = _email_draft(db, pec, registry.save_account(db, account_input("email"), 1))
        db.flush()
        with pytest.raises(sa.exc.IntegrityError), db.begin_nested():
            email.active_key = email.notice_number
            db.flush()
        reviewed = {f"digital:{pec.id}": "Copia email dopo PEC"}
        email.eligibility_override = {"blocks": reviewed, "reason": "Copia richiesta"}
        db.add(
            models.CommunicationEvent(
                aggregate_id=email.id,
                actor_id=1,
                kind="eligibility_override",
                detail=email.eligibility_override,
            )
        )
        db.flush()
        email.active_key = email.notice_number
        db.flush()
        pec.state = "accepted"
        db.commit()
        assert email.active_key == pec.notice_number


def test_unused_override_downgrade_restores_postal_guard(postgres):
    engine, _, _ = postgres
    old = migration("20261130_1100_postal_digital_copies.py")
    override = migration("20261130_1600_communication_override.py")
    with engine.begin() as cx, Operations.context(MigrationContext.configure(cx)):
        override.downgrade()
        assert (
            cx.scalar(
                sa.text(
                    "SELECT prosrc FROM pg_proc WHERE oid='gaia_comm_cross_channel()'::regprocedure"
                )
            ).strip()
            == old._GUARD.split("$$")[1].strip()
        )
        override.upgrade()


def test_concurrent_resend_preparations_create_one_revision_and_keep_failed_envelope(
    postgres, monkeypatch
):
    from app.modules.communications import resend
    from app.modules.ruolo.models import RuoloTributiReminderBatchItem
    from app.modules.ruolo.notice_register_models import NoticeDocument

    _, factory, (_, account_id, identity) = postgres
    with factory() as db:
        message = db.get(models.CommunicationMessage, identity)
        message.active_key, message.state = message.notice_number, "failed"
        db.add(
            models.CommunicationJob(
                message_id=identity,
                account_id=account_id,
                kind="dispatch_pec",
                state="failed",
                idempotency_key=f"dispatch:{identity}:1",
            )
        )
        db.commit()

    # The PG fixture supplies the snapshot and envelope; eligibility is exercised in the API suite.
    def source(db, original, actor):
        item = db.get(RuoloTributiReminderBatchItem, original.source_entity_id)
        return item, db.get(NoticeDocument, original.document_id), pdf(), original.source_digest

    monkeypatch.setattr(eligibility_override, "verify_source", source)
    barrier = Barrier(2)

    def prepare(_):
        with factory() as db:
            barrier.wait(timeout=10)
            new = resend.prepare(db, identity, resend.ResendCommand(expected_version=1), 1)
            db.commit()
            return new.id

    with ThreadPoolExecutor(max_workers=2) as pool:
        first, second = pool.map(prepare, range(2))
    assert first == second and first != identity
    with factory() as db:
        assert db.get(models.CommunicationMessage, identity).state == "failed"
        assert db.get(models.CommunicationMessage, identity).active_key is None
        assert db.get(models.CommunicationMessage, first).state == "draft"
        assert db.scalar(sa.select(sa.func.count()).select_from(models.CommunicationJob)) == 1


def test_concurrent_receipt_review_backfill_keeps_one_hint_and_the_original(postgres):
    from app.modules.communications import receipt_details, receipt_review_backfill

    from .test_worker_receipts import pec_raw

    _, factory, (_, account_id, message_id) = postgres
    with factory() as db:
        message = db.get(models.CommunicationMessage, message_id)
        message.technical_id = "<historical@synthetic>"
        raw = pec_raw(identifier=message.technical_id)
        record = models.CommunicationReceipt(
            account_id=account_id,
            original=raw,
            sha256=sha256(raw),
            kind="unverified_pec",
            classification="unmatched",
        )
        db.add(record)
        db.flush()
        identity = record.id
        db.commit()

    ready = Barrier(2)

    def backfill(_):
        ready.wait(timeout=10)
        return receipt_review_backfill.backfill(factory, account_id, apply=True)

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(backfill, range(2))) == [0, 1]

    with factory() as db:
        message = db.get(models.CommunicationMessage, message_id)
        status = receipt_details.receipt_details(db, message)
        assert [item["id"] for item in status["pending"]] == [str(identity)]
        assert status["receipts"] == []
        record = db.get(models.CommunicationReceipt, identity)
        assert record.original == raw and record.message_id is None


def test_new_recipients_reserve_independently_on_real_postgres(postgres, tmp_path):
    _, factory, (source_id, account_id, message_id) = postgres
    with factory() as db:
        original = db.get(models.CommunicationMessage, message_id)
        number = original.notice_number
        lot = PosteDispatchLot(title="Synthetic", created_by=1, postal_options={})
        db.add(lot)
        db.flush()
        db.add(_postal_reservation(lot.id, source_id, number, f"GAIA {number}", "sent"))
        db.flush()
        original.state, original.active_key = "approved", number
        db.flush()
        digital_copy = _recipient_batch(db, tmp_path, source_id, number)
        postal_copy = _recipient_batch(db, tmp_path, source_id, number)
        target = NoticeDocument(
            source_system="gaia_batch_item",
            source_key=str(digital_copy.id),
            document_number=number,
            original_json={},
        )
        db.add(target)
        db.flush()
        message = models.CommunicationMessage(
            source_entity_id=digital_copy.id, document_id=target.id, notice_number=number,
            active_key=str(digital_copy.id), account_id=account_id, channel=original.channel,
            account_digest=original.account_digest, source_digest=original.source_digest,
            sender=original.sender, recipient="heir@example.org", subject=original.subject,
            body=original.body, created_by=1, state="approved",
        )
        db.add(message)
        postal_name = f"GAIA {number} EOTHER"
        db.add(_postal_reservation(lot.id, postal_copy.id, number, postal_name, "address_pending"))
        db.commit()

        with pytest.raises(sa.exc.IntegrityError, match="Recipient copy reserved by Communications"):
            with db.begin_nested():
                db.add(_postal_reservation(lot.id, digital_copy.id, number, f"GAIA {number} EDUP", "address_pending"))
                db.flush()

        with pytest.raises(sa.exc.IntegrityError, match="Recipient copy already reserved"):
            with db.begin_nested():
                db.add(models.CommunicationMessage(
                    source_entity_id=postal_copy.id, document_id=target.id, notice_number=number,
                    active_key=str(postal_copy.id), account_id=account_id, channel=original.channel,
                    account_digest=original.account_digest, source_digest=original.source_digest,
                    sender=original.sender, recipient="other@example.org", subject=original.subject,
                    body=original.body, created_by=1, state="approved",
                ))
                db.flush()


def test_cancel_pending_poste_original_before_reserving_the_recipient(postgres, tmp_path):
    _, factory, (source_id, account_id, message_id) = postgres
    with factory() as db:
        original = db.get(models.CommunicationMessage, message_id)
        number = original.notice_number
        lot = PosteDispatchLot(title="Synthetic", created_by=1, postal_options={})
        db.add(lot)
        db.flush()
        original_postal = _postal_reservation(
            lot.id, source_id, number, f"GAIA {number}", "cancel_requested"
        )
        db.add(original_postal)
        copy = _recipient_batch(db, tmp_path, source_id, number)
        document = NoticeDocument(
            source_system="gaia_batch_item",
            source_key=str(copy.id),
            document_number=number,
            original_json={},
        )
        db.add(document)
        db.flush()
        message = models.CommunicationMessage(
            source_entity_id=copy.id,
            document_id=document.id,
            notice_number=number,
            active_key=str(copy.id),
            account_id=account_id,
            channel="pec",
            account_digest=original.account_digest,
            source_digest=original.source_digest,
            sender=original.sender,
            recipient="recipient@example.org",
            subject=original.subject,
            body=original.body,
            created_by=1,
            state="approved",
        )
        postal = _postal_reservation(
            lot.id, copy.id, number, f"GAIA {number} EHEIR", "address_pending"
        )
        for attempt in (message, postal):
            with pytest.raises(sa.exc.IntegrityError, match="Original notice still pending"):
                with db.begin_nested():
                    db.add(attempt)
                    db.flush()

        original_postal.status = "cancelled"
        original_postal.active_key = original_postal.active_source_key = None
        db.flush()
        db.add(message)
        db.commit()
        assert db.get(models.CommunicationMessage, message.id).active_key == str(copy.id)


def _recipient_batch(db, tmp_path, source_id, number):
    item = seed_batch_item(db, tmp_path, content=pdf())
    item.payload_json = {
        **item.payload_json,
        "notice_number": number,
        "recipient_copy": {"source_item_id": str(source_id), "subject_id": str(uuid4())},
    }
    db.flush()
    return item


def _postal_reservation(lot_id, source_id, number, name, state):
    snapshot = pdf()
    return PosteDispatchItem(
        lot_id=lot_id, batch_item_id=source_id, notice_number=number, shipment_name=name,
        active_key=name, active_source_key=str(source_id), status=state, recipient={},
        artifact=snapshot, artifact_sha256=sha256(snapshot), artifact_size=len(snapshot),
    )


def test_recipient_reservation_can_roll_back_until_copies_exist(postgres, tmp_path):
    engine, factory, (source_id, _, message_id) = postgres
    change = migration("20261201_1215_notice_recipient_copies.py")
    with engine.begin() as connection, Operations.context(MigrationContext.configure(connection)):
        change.downgrade()
        change.upgrade()

    with factory() as db:
        message = db.get(models.CommunicationMessage, message_id)
        copy = _recipient_batch(db, tmp_path, source_id, message.notice_number)
        document_id = copy.id
        db.commit()

    with engine.begin() as connection, Operations.context(MigrationContext.configure(connection)):
        with pytest.raises(RuntimeError, match="Sono presenti copie per destinatario"):
            change.downgrade()

    with factory() as db:
        assert db.get(RuoloTributiReminderBatchItem, document_id).payload_json["recipient_copy"]

def test_cumulative_ruolo_sources_migration_preserves_existing_origin(postgres):
    from app.modules.ruolo.notice_cumulative_models import CumulativeNotice, CumulativePosition
    from app.modules.ruolo.services.tributi_notice_registry import reserve_notice_number

    engine, factory, (source_id, _, _) = postgres
    old = migration("20261202_1000_cumulative_notice_recipients.py")
    revision = migration("20261202_1200_cumulative_ruolo_sources.py")
    with engine.begin() as connection, Operations.context(MigrationContext.configure(connection)):
        old.upgrade()
        revision.upgrade()
        revision.downgrade()
        columns = sa.inspect(connection).get_columns("ruolo_cumulative_positions")
        assert not next(column["nullable"] for column in columns if column["name"] == "source_id")

    with factory() as db:
        generated = _avviso(db)
        imported = _avviso(db)
        reservation = reserve_notice_number(
            db, emission_year=2026, reference_years=[2022],
            candidate={"codice_fiscale": "TEST", "avvisi": [{"id": generated.id}]},
        )
        notice = CumulativeNotice(
            number_id=reservation.id, number=reservation.notice_number,
            payment_code="012345678901234567", total=20, fee=0,
            actor_id=1, draft={}, status="generated",
        )
        db.add(notice)
        db.flush()
        db.add(CumulativePosition(
            avviso_id=generated.id, notice_id=notice.id, source_id=source_id, amount=10,
        ))
        notice_id, imported_id, generated_id = notice.id, imported.id, generated.id
        db.commit()

    with engine.begin() as connection, Operations.context(MigrationContext.configure(connection)):
        revision.upgrade()

    with factory() as db:
        db.add(CumulativePosition(avviso_id=imported_id, notice_id=notice_id, amount=10))
        db.commit()
        assert db.get(CumulativePosition, generated_id).source_id == source_id
        assert db.get(CumulativePosition, imported_id).source_id is None

    with engine.begin() as connection, Operations.context(MigrationContext.configure(connection)):
        with pytest.raises(RuntimeError, match="posizioni cumulative importate dal Ruolo"):
            revision.downgrade()


def test_oversized_triage_respects_worker_mutex_and_commits_one_deferral(postgres, monkeypatch):
    from app.modules.communications import imap_triage
    from app.modules.communications.policy import MAX_BYTES, Conflict

    engine, sessions, (_, account_id, _) = postgres
    entry = ("42", 7, MAX_BYTES + 1)
    confirm = list(map(str, entry))
    monkeypatch.setenv("COMMUNICATIONS_TRANSPORT_ENABLED", "true")
    monkeypatch.setattr(imap_triage, "_first_entry", lambda _account: entry)
    with queue.account_mutex(engine, account_id) as held, sessions() as db:
        assert held
        with pytest.raises(Conflict, match="occupata"):
            imap_triage.triage(db, account_id, confirm)
    with sessions() as db:
        assert imap_triage.triage(db, account_id, confirm) == entry
    with sessions() as db:
        account = db.get(models.CommunicationAccount, account_id)
        assert (account.imap_uidvalidity, account.imap_last_uid) == entry[:2]
        events = db.scalars(sa.select(models.CommunicationEvent).where(
            models.CommunicationEvent.kind == "imap_oversized_deferred"
        )).all()
        assert [event.detail["uid"] for event in events] == [7]


def test_interest_pair_uses_reserved_document_across_batches_on_postgres(postgres, tmp_path):
    from app.modules.communications.interest_variants import InterestVariants
    from app.modules.utenze.models import AnagraficaSubject

    _, factory, (source_id, _, message_id) = postgres
    with factory() as db:
        source = db.get(RuoloTributiReminderBatchItem, source_id)
        subject = AnagraficaSubject(source_name_raw="Destinatario sintetico")
        db.add(subject)
        db.flush()
        source.subject_id = subject.id
        source.avviso_ids_json = [str(uuid4()), str(uuid4())]
        source.interest_amount = 0
        positive = seed_batch_item(
            db,
            tmp_path,
            subject_id=subject.id,
            avviso_ids_json=source.avviso_ids_json[::-1],
            payload_json=source.payload_json,
            interest_amount=12,
        )
        message = db.get(models.CommunicationMessage, message_id)
        message.state = "submitted"
        message.active_key = message.notice_number
        db.flush()
        variants = InterestVariants.load(db, "pec")
        assert variants.hidden == {positive.id}
        assert variants.reserved[source.id].state == "submitted"
        assert variants.annotate([{"id": positive.id}])[0]["other_pec_state"] == "submitted"


def test_message_mode_is_immutable_and_the_migration_roundtrips(postgres):
    engine, _, (_, _, message_id) = postgres
    update = sa.text("UPDATE communication_messages SET mode = :mode WHERE id = :id")
    with engine.begin() as connection:
        connection.execute(update, {"mode": "official", "id": message_id})
    with pytest.raises(sa.exc.DBAPIError, match="immutable"), engine.begin() as connection:
        connection.execute(update, {"mode": "test", "id": message_id})
    current = migration("20261213_2300_scarichi_pec_test.py")
    trigger = sa.text(
        "SELECT count(*) FROM pg_trigger WHERE tgname = 'communication_message_mode_immutable'"
    )
    with engine.begin() as connection, Operations.context(MigrationContext.configure(connection)):
        current.downgrade()
        assert connection.scalar(trigger) == 0
        current.upgrade()
        assert connection.scalar(trigger) == 1
    with engine.begin() as connection:
        mode = sa.text("SELECT mode, packaging FROM communication_messages WHERE id = :id")
        assert tuple(connection.execute(mode, {"id": message_id}).one()) == (
            "official",
            "pdf_parts",
        )


SCARICHI_NUMBER = "220262400001"


def _scarichi_messages(factory, message_id):
    """A final scarichi notice with a PEC and a courtesy email draft, and an empty Poste lot."""
    with factory() as db:
        base = db.get(models.CommunicationMessage, message_id)
        notice = ScarichiNotice(
            notice_number=SCARICHI_NUMBER, tax_code="00000000099", name="Ente Finto",
            total=1, status="final", template_version="t", pdf=b"", sha256="0" * 64, actor_id=1,
        )
        lot = PosteDispatchLot(title="Scarichi", created_by=1, postal_options={})
        db.add_all([notice, lot])
        db.flush()
        ids = {"notice": notice.id, "lot": lot.id}
        for channel in ("pec", "email"):
            message = models.CommunicationMessage(
                source_module="scarichi", source_entity_id=notice.id, document_id=base.document_id,
                notice_number=SCARICHI_NUMBER, channel=channel, account_id=base.account_id,
                account_digest=base.account_digest, sender=base.sender, recipient="a@example.org",
                subject="Synthetic", body="Synthetic", source_digest="a" * 64, created_by=1,
                state="draft", version=1,
            )
            db.add(message)
            db.flush()
            ids[channel] = message.id
        db.commit()
    return ids


def _scarichi_letter(db, ids, status):
    db.add(
        PosteDispatchItem(
            lot_id=ids["lot"],
            scarichi_notice_id=ids["notice"],
            notice_number=SCARICHI_NUMBER,
            shipment_name=f"GAIA {SCARICHI_NUMBER}",
            active_key=f"GAIA {SCARICHI_NUMBER}",
            active_source_key=f"scarichi:{SCARICHI_NUMBER}",
            status=status,
            recipient={},
            artifact=pdf(),
            artifact_sha256=sha256(pdf()),
            artifact_size=len(pdf()),
        )
    )


def _reserve(db, message_id, suffix=""):
    message = db.get(models.CommunicationMessage, message_id)
    message.active_key, message.state = message.notice_number + suffix, "approved"


def _outcome(factory, action):
    with factory() as db:
        try:
            action(db)
            db.commit()
        except sa.exc.IntegrityError as exc:
            db.rollback()
            return str(exc.orig).splitlines()[0]
    return "ok"


def test_scarichi_pec_and_registered_letter_of_the_same_notice_coexist(postgres):
    """The office allows PEC and raccomandata for the same scarichi notice (2026-12-09)."""
    engine, factory, (_, _, message_id) = postgres
    ids = _scarichi_messages(factory, message_id)
    assert _outcome(factory, lambda db: _scarichi_letter(db, ids, "draft_created")) == "ok"
    assert _outcome(factory, lambda db: _reserve(db, ids["pec"])) == "ok"
    with factory() as db:
        db.execute(sa.delete(PosteDispatchItem))
        db.commit()
    # Approved and even delivered, the PEC does not stop a new letter.
    update = sa.text("UPDATE communication_messages SET state = 'delivered' WHERE id = :id")
    assert _outcome(factory, lambda db: db.execute(update, {"id": ids["pec"]})) == "ok"
    assert _outcome(factory, lambda db: _scarichi_letter(db, ids, "address_pending")) == "ok"
    # PEC and courtesy email still exclude each other, as for the Ruolo notices.
    assert _outcome(factory, lambda db: _reserve(db, ids["email"])) == "Notice already reserved"
    guard = migration("20261214_1100_scarichi_pec_poste_guard.py")
    with engine.begin() as connection, Operations.context(MigrationContext.configure(connection)):
        guard.downgrade()
    with factory() as db:
        db.execute(sa.delete(PosteDispatchItem))
        db.commit()
    blocked = _outcome(factory, lambda db: _scarichi_letter(db, ids, "address_pending"))
    assert blocked == "Notice reserved by Communications"
    with engine.begin() as connection, Operations.context(MigrationContext.configure(connection)):
        guard.upgrade()
    assert _outcome(factory, lambda db: _scarichi_letter(db, ids, "address_pending")) == "ok"


def test_additional_pecs_reserve_apart_and_courtesy_email_still_excludes_them(postgres):
    _, factory, (_, _, message_id) = postgres
    ids = _scarichi_messages(factory, message_id)
    assert _outcome(factory, lambda db: _reserve(db, ids["email"])) == "ok"
    blocked = _outcome(factory, lambda db: _reserve(db, ids["pec"], " Pabc"))
    assert blocked == "Notice already reserved"


def test_extra_pecs_migration_roundtrips_with_one_active_address_per_taxpayer(postgres):
    engine, factory, _ = postgres
    change = migration("20261214_1000_scarichi_extra_pecs.py")
    with engine.begin() as connection, Operations.context(MigrationContext.configure(connection)):
        change.downgrade()
        assert "ruolo_scarichi_extra_pecs" not in sa.inspect(connection).get_table_names()
        change.upgrade()

    def extra(state="active"):
        return ScarichiExtraPec(
            tax_code="00000000099", address="liquidatore@pec.example.org", label="Liquidatore",
            reference="Nota", reason="Motivo", actor_id=1, state=state,
        )

    with factory() as db:
        db.add_all([extra(), extra("revoked"), extra("revoked")])
        db.commit()
        db.add(extra())
        with pytest.raises(sa.exc.IntegrityError):
            db.commit()
        db.rollback()
        db.add(extra("altro"))
        with pytest.raises(sa.exc.IntegrityError, match="ck_scarichi_extra_pec_state"):
            db.commit()
