from uuid import UUID

from ruolo.test_notice_register_api import _headers

from app.models.application_user import ApplicationUser
from app.modules.communications import models, receipts

from .test_worker_receipts import pec_raw, queued, run_job, verified

PATH = "/communications/register"


def test_register_tracks_dispatch_before_and_after_transport_and_skips_service_jobs(
    api, monkeypatch
):
    message, job_id = queued(api, "email")
    with api.session() as db:
        db.get(ApplicationUser, 1).module_utenze = True
        db.commit()
    api.client.post(f"/communications/accounts/{api.account_ids[1]}/test").raise_for_status()
    response = api.client.get(PATH, headers=_headers(2))
    assert response.headers["cache-control"] == "private, no-store"
    (row,) = response.json()["items"]
    assert row["id"] == str(job_id) and row["state"] == "queued" and row["smtp_attempts"] == 0
    assert response.json()["total"] == 1
    assert row["editable_notice_id"] is None
    run_job(api, job_id, monkeypatch)
    (row,) = api.client.get(PATH, params={"q": "RECIPIENT@", "channel": "email"}).json()["items"]
    assert row["smtp_attempts"] == 1 and row["state"] == "submitted"
    assert row["notice_number"] == message["notice_number"]
    assert row["editable_notice_id"] == str(api.source_id)
    for params in ({"channel": "pec"}, {"q": "%"}, {"q": "_"}):
        assert api.client.get(PATH, params=params).json() == {"items": [], "total": 0}
    assert api.client.get(PATH, params={"q": message["notice_number"], "page": 2}).json() == {
        "items": [],
        "total": 1,
    }
    assert api.client.get(PATH, headers=_headers(3)).status_code == 403
    assert api.client.get(PATH, headers=_headers(5)).status_code == 403
    assert api.client.get(PATH, params={"view": "anything"}).status_code == 422


def test_receipt_register_paginates_authorized_rows_and_preserves_original(api, monkeypatch):
    value, job_id = queued(api)
    run_job(api, job_id, monkeypatch)
    with api.session() as db:
        message = db.get(models.CommunicationMessage, UUID(value["id"]))
        account = db.get(models.CommunicationAccount, message.account_id)
        raw = pec_raw(identifier=message.technical_id)
        matched = receipts.ingest(db, account, raw, parser=verified)
        receipts.ingest(db, account, pec_raw(identifier="<unrelated>"), parser=verified)
        db.commit()
        matched_id = str(matched.id)
    params = {"view": "receipts", "page_size": 1}
    pages = [api.client.get(PATH, params={**params, "page": page}).json() for page in [1, 2]]
    assert [page["total"] for page in pages] == [2, 2]
    items = [page["items"][0] for page in pages]
    assert len({item["id"] for item in items}) == 2
    assert [
        (item["notice_number"], item["recipient"])
        for item in items
        if item["classification"] == "unmatched"
    ] == [(None, None)]
    viewer = api.client.get(PATH, params=params, headers=_headers(2)).json()
    (item,) = viewer["items"]
    assert viewer["total"] == 1 and item["id"] == matched_id
    assert item["state"] == "delivered" and "original" not in item
    assert (
        api.client.get(
            f"/communications/messages/{item['message_id']}/receipts/{item['id']}/original",
            headers=_headers(2),
        ).content
        == raw
    )
