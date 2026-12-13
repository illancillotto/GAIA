from datetime import timedelta
from uuid import UUID

from app.modules.communications import models, policy


def test_monitor_reports_latest_requested_connection_test_per_account(api):
    monitor = "/communications/admin/monitor"
    assert api.client.get(monitor).json()["account_tests"] == {}
    pec, email = api.account_ids
    jobs = []
    for identity, action in ((pec, "test"), (pec, "test"), (email, "test"), (pec, "reconcile")):
        response = api.client.post(f"/communications/accounts/{identity}/{action}")
        assert response.status_code == 202
        jobs.append(UUID(response.json()["id"]))
    with api.session() as db:
        start = policy.now()
        for index, (identity, state) in enumerate(
            zip(jobs, ("failed", "done", "processing", "failed"), strict=True)
        ):
            job = db.get(models.CommunicationJob, identity)
            job.created_at, job.state = start + timedelta(seconds=index), state
        db.get(models.CommunicationAccount, pec).health = "connection_error"
        db.commit()
    observed = api.client.get(monitor).json()["account_tests"]
    for identity, job_id, state in ((pec, jobs[1], "done"), (email, jobs[2], "processing")):
        result = observed[str(identity)]
        assert set(result) == {"id", "state", "created_at"}
        assert (result["id"], result["state"]) == (str(job_id), state)
