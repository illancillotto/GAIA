from datetime import timedelta
from uuid import UUID, uuid4

from ruolo.test_notice_register_api import _headers

from app.modules.communications import models, policy

from .conftest import approved

MONITOR = "/communications/admin/monitor"


def test_preview_follows_live_queue_without_claiming_jobs(api):
    assert api.client.get(MONITOR, headers=_headers(2)).status_code == 403
    assert api.client.get(MONITOR).json()["pending_preview"] == {
        "total": 0,
        "dispatches": 0,
        "items": [],
    }
    message = approved(api)
    dispatch = api.client.post(
        f"/communications/messages/{message['id']}/dispatch", json={"expected_version": 1}
    ).json()
    account = f"/communications/accounts/{api.account_ids[1]}"
    api.client.post(f"{account}/test").raise_for_status()
    api.client.post(f"{account}/reconcile").raise_for_status()
    result = api.client.get(MONITOR).json()
    assert result["queues"] == {"pending": 3}
    assert result["queue_counts"] == {"dispatches": {"pending": 1}, "service": {"pending": 2}}
    preview = result["pending_preview"]
    assert (preview["total"], preview["dispatches"]) == (3, 1)
    jobs = {job["kind"]: job for job in preview["items"]}
    assert jobs.keys() == {"dispatch_pec", "test", "reconcile_email"}
    row = jobs["dispatch_pec"]
    assert row.keys() == {
        "id",
        "kind",
        "account",
        "channel",
        "notice_number",
        "recipient",
        "created_at",
    }
    assert row["id"] == dispatch["id"] and row["recipient"] == message["recipient"]
    assert row["notice_number"] == message["notice_number"]
    for service in (jobs["test"], jobs["reconcile_email"]):
        assert service["channel"] == "email" and service["account"] == "Synthetic email"
        assert service["recipient"] is None and service["notice_number"] is None
    assert api.client.get(MONITOR).json()["pending_preview"] == preview
    with api.session() as db:
        job = db.get(models.CommunicationJob, UUID(row["id"]))
        assert job.attempts == 0
        job.state = "processing"
        db.commit()
    updated = api.client.get(MONITOR).json()
    assert updated["queues"] == {"pending": 2, "processing": 1}
    assert updated["pending_preview"]["dispatches"] == 0
    assert len(updated["pending_preview"]["items"]) == 2


def test_preview_limit_keeps_full_counts_and_stable_order(api):
    created = policy.now()
    message = approved(api, channel="email")
    dispatch = api.client.post(
        f"/communications/messages/{message['id']}/dispatch", json={"expected_version": 1}
    ).json()
    ids = sorted(uuid4() for _ in range(50))
    with api.session() as db:
        db.get(models.CommunicationJob, UUID(dispatch["id"])).created_at = created + timedelta(
            minutes=1
        )
        for identity in reversed(ids):
            db.add(
                models.CommunicationJob(
                    id=identity,
                    account_id=api.account_ids[1],
                    kind="test",
                    idempotency_key=str(identity),
                    created_at=created,
                )
            )
        db.commit()
    result = api.client.get(MONITOR).json()
    preview = result["pending_preview"]
    assert preview["total"] == result["queues"]["pending"] == 51
    assert preview["dispatches"] == 1
    assert [row["id"] for row in preview["items"]] == [str(identity) for identity in ids]

    assert result["queue_counts"] == {"dispatches": {"pending": 1}, "service": {"pending": 50}}


def test_monitor_keeps_completed_service_jobs_out_of_dispatch_totals(api, monkeypatch):
    from .test_worker_receipts import queued, run_job

    assert api.client.get(MONITOR).json()["queue_counts"] == {"dispatches": {}, "service": {}}
    _, dispatch_id = queued(api, "email")
    check = api.client.post(f"/communications/accounts/{api.account_ids[1]}/test")
    check.raise_for_status()
    run_job(api, dispatch_id, monkeypatch)
    run_job(api, UUID(check.json()["id"]), monkeypatch)
    result = api.client.get(MONITOR).json()
    assert result["queues"] == {"submitted": 1, "done": 1}
    assert result["queue_counts"] == {
        "dispatches": {"submitted": 1, "done": 0},
        "service": {"submitted": 0, "done": 1},
    }
