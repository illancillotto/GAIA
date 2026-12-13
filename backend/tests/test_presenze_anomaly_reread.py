"""INAZ reread limited to the people with anomalies, decided on 9/12/2026."""

from __future__ import annotations

from collections.abc import Generator
from datetime import date

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.security import hash_password
from app.db.base import Base
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.modules.presenze.models import PresenzeAutoSyncConfig, PresenzeCredential, PresenzeSyncJob
from app.modules.presenze.services import anomaly_reread
from app.modules.presenze.services.anomaly_reread import (
    ACTION_TYPE,
    anomalous_employee_codes,
    apply_anomaly_reread_command,
    queue_anomaly_reread,
    split_closing_month,
    with_anomaly_reread,
)

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
Session = sessionmaker(bind=engine, autocommit=False, autoflush=False)
MODULE = "app.modules.presenze.services.anomaly_reread"


@pytest.fixture
def db() -> Generator:
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    session = Session()
    yield session
    session.close()
    Base.metadata.drop_all(bind=engine)


def user(db, name="hr", role=ApplicationUserRole.ADMIN.value, active=True):
    item = ApplicationUser(username=name, email=f"{name}@example.local", password_hash=hash_password("secret123"),
                           role=role, is_active=active, module_presenze=True)
    db.add(item)
    db.commit()
    return item


def credential(db, owner, active=True):
    item = PresenzeCredential(application_user_id=owner.id, label="Auto", username="auto.inaz",
                              password_encrypted="encrypted", active=active)
    db.add(item)
    db.commit()
    db.add(PresenzeAutoSyncConfig(id=1, job_enabled=True, credential_id=item.id))
    db.commit()
    return item


def anomalies(monkeypatch, codes):
    monkeypatch.setattr(f"{MODULE}.anomalous_employee_codes", lambda db, month: list(codes))


def jobs(db, start=date(2026, 11, 1)):
    return db.scalars(select(PresenzeSyncJob).where(PresenzeSyncJob.period_start == start)
                      .order_by(PresenzeSyncJob.created_at)).all()


def test_anomalous_codes_are_the_red_and_yellow_people(monkeypatch, db):
    rows = [
        {"employee_code": "2", "operational_status": "blocking"},
        {"employee_code": "1", "operational_status": "in_analysis"},
        {"employee_code": "2", "operational_status": "in_analysis"},
        {"employee_code": "3", "operational_status": "ok"},
        {"employee_code": "4", "operational_status": "unknown"},
        {"employee_code": None, "operational_status": "blocking"},
    ]
    monkeypatch.setattr("app.services.gate_mobile_sync.build_presenze_giornaliere_push_payload",
                        lambda db, month: {"giornaliere": rows} if month == "2026-11" else {})
    assert anomalous_employee_codes(db, "2026-11") == ["1", "2"]


def test_queue_splits_in_shards_and_skips_people_already_queued(monkeypatch, db):
    owner = user(db)
    cred = credential(db, owner)
    monkeypatch.setattr(f"{MODULE}.settings.presenze_auto_sync_parallel_chunk_size", 2)
    monkeypatch.setattr(f"{MODULE}.settings.presenze_auto_sync_parallel_max_jobs", 2)
    db.add(PresenzeSyncJob(status="running", requested_by_user_id=owner.id, credential_id=cred.id,
                           period_start=date(2026, 11, 1), period_end=date(2026, 11, 30),
                           params_json={"employee_codes": ["9"]}))
    db.add(PresenzeSyncJob(status="completed", requested_by_user_id=owner.id, credential_id=cred.id,
                           period_start=date(2026, 11, 1), period_end=date(2026, 11, 30), params_json={}))
    db.commit()
    anomalies(monkeypatch, ["1", "2", "3", "9", "5"])
    queued = queue_anomaly_reread(db, month="2026-11", credential_id=cred.id, requested_by_user_id=owner.id, trigger="auto")
    assert [job.params_json["employee_codes"] for job in queued] == [["1", "2"], ["3", "5"]]
    first = queued[0]
    assert (first.status, first.priority, first.period_end, first.collaborator_limit) == ("pending", 100, date(2026, 11, 30), 2)
    assert first.params_json["target_scope"] == "month_anomalies_shard"
    assert first.params_json["target_months"] == ["2026-11"]
    assert [job.params_json["shard_index"] for job in queued] == [1, 2]
    assert {job.params_json["sync_group_id"] for job in queued} == {first.params_json["sync_group_id"]}
    anomalies(monkeypatch, ["1", "9"])
    assert queue_anomaly_reread(db, month="2026-11", credential_id=cred.id, requested_by_user_id=owner.id, trigger="auto") == []


def test_closing_month_split(monkeypatch, db):
    owner = user(db)
    cred = credential(db, owner)
    current = (date(2026, 12, 1), date(2026, 12, 31), ["2026-12"], "current_month_only")
    assert split_closing_month(db, current, credential_id=cred.id, requested_by_user_id=owner.id) is current
    closing = (date(2026, 11, 1), date(2026, 12, 31), ["2026-11", "2026-12"], "previous_and_current_month")
    anomalies(monkeypatch, ["86"])
    assert split_closing_month(db, closing, credential_id=cred.id, requested_by_user_id=owner.id) == current
    assert [job.params_json["employee_codes"] for job in jobs(db)] == [["86"]]

    def broken(db, month):
        raise RuntimeError("payload")
    monkeypatch.setattr(f"{MODULE}.anomalous_employee_codes", broken)
    assert split_closing_month(db, closing, credential_id=cred.id, requested_by_user_id=owner.id) is closing


def action(owner, month="2026-11", payload=None):
    return {"id": "a1", "action_type": ACTION_TYPE, "payload_json": payload or {"month": month, "gaia_user_id": str(owner.id)}}


def test_gate_command_queues_and_acknowledges(monkeypatch, db):
    owner = user(db)
    credential(db, owner)
    anomalies(monkeypatch, ["1", "2"])
    ack = apply_anomaly_reread_command(db, action(owner))
    assert (ack["gaia_entity_type"], ack["extra"]["month"], ack["extra"]["people"], ack["extra"]["jobs"]) == ("presenze_sync_group", "2026-11", 2, 1)
    queued = jobs(db)
    assert ack["gaia_entity_id"] == queued[0].params_json["sync_group_id"]
    assert (queued[0].priority, queued[0].params_json["trigger"], queued[0].requested_by_user_id) == (0, "gate_month_anomalies", owner.id)
    empty = apply_anomaly_reread_command(db, action(owner))
    assert (empty["gaia_entity_id"], empty["extra"]["people"], empty["extra"]["jobs"]) == ("2026-11", 0, 0)


@pytest.mark.parametrize("month", ["", "2026-13", "2026-1x", "202611", "2026/11"])
def test_gate_command_rejects_bad_months(monkeypatch, db, month):
    owner = user(db)
    credential(db, owner)
    with pytest.raises(ValueError, match="Mese non valido"):
        apply_anomaly_reread_command(db, action(owner, month))


def test_gate_command_requires_full_visibility_and_credential(monkeypatch, db):
    owner = user(db)
    viewer = user(db, "viewer", role=ApplicationUserRole.VIEWER.value)
    with pytest.raises(ValueError, match="tutto il personale"):
        apply_anomaly_reread_command(db, action(viewer))
    with pytest.raises(ValueError, match="credenziale INAZ"):
        apply_anomaly_reread_command(db, action(owner))
    cred = credential(db, owner, active=False)
    assert cred.active is False
    with pytest.raises(ValueError, match="credenziale INAZ"):
        apply_anomaly_reread_command(db, action(owner))


def test_dispatcher_routes_only_the_anomaly_command(monkeypatch, db):
    monkeypatch.setattr(f"{MODULE}.apply_anomaly_reread_command", lambda db, action: {"reread": action["id"]})
    dispatch = with_anomaly_reread(lambda db, action: {"other": action["id"]})
    assert dispatch(db, {"id": "x", "type": ACTION_TYPE}) == {"reread": "x"}
    assert dispatch(db, {"id": "y", "action_type": ACTION_TYPE}) == {"reread": "y"}
    assert dispatch(db, {"id": "z", "action_type": "patch_daily_record"}) == {"other": "z"}
    assert anomaly_reread.ANOMALY_STATUSES == {"blocking", "in_analysis"}


def test_gate_command_for_a_console_admin_rereads_only_the_named_people(monkeypatch, db):
    owner = user(db)
    credential(db, owner)
    admin = user(db, "capo", role=ApplicationUserRole.VIEWER.value)
    anomalies(monkeypatch, ["1", "2", "3"])
    ack = apply_anomaly_reread_command(db, action(admin, payload={"month": "2026-11", "gaia_user_id": str(admin.id), "employee_codes": ["3", "1", "9"]}))
    assert (ack["extra"]["people"], ack["extra"]["jobs"]) == (2, 1)
    assert jobs(db)[0].params_json["employee_codes"] == ["1", "3"]
    empty = apply_anomaly_reread_command(db, action(admin, payload={"month": "2026-11", "gaia_user_id": str(admin.id), "employee_codes": []}))
    assert (empty["extra"]["people"], empty["extra"]["jobs"]) == (0, 0)


@pytest.mark.parametrize("codes", ["1", [1], [""], [None]])
def test_gate_command_rejects_malformed_team_codes(monkeypatch, db, codes):
    admin = user(db, "capo", role=ApplicationUserRole.VIEWER.value)
    with pytest.raises(ValueError, match="Matricole"):
        apply_anomaly_reread_command(db, action(admin, payload={"month": "2026-11", "gaia_user_id": str(admin.id), "employee_codes": codes}))


def test_gate_command_with_team_codes_requires_the_presenze_module(monkeypatch, db):
    outsider = user(db, "outsider", role=ApplicationUserRole.VIEWER.value)
    outsider.module_presenze = False
    db.commit()
    with pytest.raises(ValueError, match="modulo Presenze"):
        apply_anomaly_reread_command(db, action(outsider, payload={"month": "2026-11", "gaia_user_id": str(outsider.id), "employee_codes": ["1"]}))
    boss = user(db, "boss", role=ApplicationUserRole.SUPER_ADMIN.value)
    boss.module_presenze = False
    db.commit()
    credential(db, boss)
    anomalies(monkeypatch, ["1"])
    ack = apply_anomaly_reread_command(db, action(boss, payload={"month": "2026-11", "gaia_user_id": str(boss.id), "employee_codes": ["1"]}))
    assert ack["extra"]["people"] == 1
