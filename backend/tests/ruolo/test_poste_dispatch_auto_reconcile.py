from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.posta_online import PostaOnlineCredential, PostaOnlineRegisteredMailSyncJob
from app.modules.ruolo import poste_auto_reconcile_scheduler as scheduler_module
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem
from app.modules.ruolo.services import poste_dispatch as service
from app.modules.ruolo.services import poste_dispatch_auto_reconcile as auto

from .poste_dispatch_fixtures import dispatch_engine, payload, seed_batch_item, seed_user

NOW = datetime(2026, 12, 18, 9, 0, tzinfo=UTC)


@pytest.fixture
def engine():
    engine = dispatch_engine()
    yield engine
    engine.dispose()


@pytest.fixture
def db(engine):
    with Session(engine) as session:
        seed_user(session)
        session.commit()
        yield session


def _lot(db, tmp_path, status="draft_priced", age=timedelta(hours=1), number="020217801062586"):
    batch_item = seed_batch_item(db, tmp_path, payload_json=payload(number))
    lot = service.create_lot(
        db, credential_id=1, title="Lotto", batch_item_ids=[batch_item.id], actor_id=1
    )
    for job in db.scalars(select(PostaOnlineRegisteredMailSyncJob)):
        job.status = "succeeded"
    item = db.scalar(select(PosteDispatchItem).where(PosteDispatchItem.lot_id == lot.id))
    item.status, item.draft_created_at = status, NOW - age
    db.commit()
    return lot


def _reconciles(db):
    return list(
        db.scalars(
            select(PostaOnlineRegisteredMailSyncJob).where(
                PostaOnlineRegisteredMailSyncJob.mode == "poste_dispatch_reconcile"
            )
        )
    )


@pytest.mark.parametrize("status", ["draft_priced", "letter_missing"])
def test_a_lot_waiting_for_invia_gets_one_reconciliation_by_its_creator(db, tmp_path, status):
    lot = _lot(db, tmp_path, status=status)
    [job_id] = auto.queue_due_reconciles(db, now=NOW)
    [job] = _reconciles(db)
    assert job.id == job_id and job.requested_by_user_id == lot.created_by
    assert job.payload_json["lot_id"] == str(lot.id)
    assert auto.queue_due_reconciles(db, now=NOW) == []


@pytest.mark.parametrize(
    ("status", "age"),
    [
        ("address_ok", timedelta(hours=1)),
        ("sent", timedelta(hours=1)),
        ("draft_priced", timedelta(days=15)),
    ],
)
def test_lots_not_waiting_or_with_old_drafts_are_left_alone(db, tmp_path, status, age):
    _lot(db, tmp_path, status=status, age=age)
    assert auto.queue_due_reconciles(db, now=NOW) == [] and _reconciles(db) == []


@pytest.mark.parametrize(("active", "failures"), [(False, 0), (True, 1)])
def test_an_account_with_login_problems_is_skipped(db, tmp_path, active, failures):
    _lot(db, tmp_path)
    credential = db.get(PostaOnlineCredential, 1)
    credential.active, credential.consecutive_failures = active, failures
    db.commit()
    assert auto.queue_due_reconciles(db, now=NOW) == []


def test_a_lot_without_account_is_skipped(db, tmp_path):
    lot = _lot(db, tmp_path)
    lot.credential_id = None
    db.commit()
    assert auto.queue_due_reconciles(db, now=NOW) == []


def test_a_conflict_on_one_lot_does_not_stop_the_others(db, tmp_path, monkeypatch):
    _lot(db, tmp_path)
    _lot(db, tmp_path, number="020217801062587")
    real, calls = service.enqueue_job, []

    def enqueue(db_, lot, kind, *, actor_id):
        calls.append(lot.id)
        if len(calls) == 1:
            raise service.DispatchConflict("occupato")
        return real(db_, lot, kind, actor_id=actor_id)

    monkeypatch.setattr(service, "enqueue_job", enqueue)
    assert len(auto.queue_due_reconciles(db, now=NOW)) == 1 and len(calls) == 2


def test_default_now_is_used(db, tmp_path):
    lot = _lot(db, tmp_path)
    db.scalar(
        select(PosteDispatchItem).where(PosteDispatchItem.lot_id == lot.id)
    ).draft_created_at = datetime.now(UTC)
    db.commit()
    assert len(auto.queue_due_reconciles(db)) == 1


def test_scheduled_run_uses_and_closes_a_session(engine, db, tmp_path, caplog):
    _lot(db, tmp_path)
    db.scalar(select(PosteDispatchItem)).draft_created_at = datetime.now(UTC)
    db.commit()
    closed = []

    def get_db():
        session = Session(engine)
        try:
            yield session
        finally:
            closed.append(True)
            session.close()

    caplog.set_level("INFO")
    assert len(scheduler_module.run_auto_reconcile(get_db)) == 1 and closed == [True]
    assert scheduler_module.run_auto_reconcile(get_db) == [] and closed == [True, True]


class FakeScheduler:
    def __init__(self):
        self.jobs = []

    def add_job(self, func, **kwargs):
        self.jobs.append((func, kwargs))


@pytest.mark.anyio
async def test_registration_follows_the_setting(monkeypatch):
    scheduler = FakeScheduler()
    monkeypatch.setenv("POSTE_AUTO_RECONCILE_ENABLED", "0")
    await scheduler_module.register_poste_auto_reconcile_scheduler(scheduler, object)
    assert scheduler.jobs == []
    monkeypatch.delenv("POSTE_AUTO_RECONCILE_ENABLED")
    await scheduler_module.register_poste_auto_reconcile_scheduler(scheduler, object)
    [(func, kwargs)] = scheduler.jobs
    assert func is scheduler_module.run_auto_reconcile and kwargs["id"] == "poste_auto_reconcile"
    assert kwargs["kwargs"] == {"get_db": object} and kwargs["max_instances"] == 1
