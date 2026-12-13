"""Characterize how a skipped SISTER request reconciles its perpetual item."""

from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest

from app.models.catasto import (
    CatastoPerpetualSyncItem,
    CatastoRuoloAutoSyncConfig,
    CatastoVisuraRequest,
)
from app.services.elaborazioni_batches import RELEASE_REQUESTED_MESSAGE, RELEASE_REQUESTED_OPERATION
from app.services.elaborazioni_perpetual_sync import _reconcile_item

RELEASE = {
    "current_operation": RELEASE_REQUESTED_OPERATION,
    "error_message": RELEASE_REQUESTED_MESSAGE,
}
OTHER = {"current_operation": "Skipped by operator", "error_message": "non necessaria"}


@pytest.mark.parametrize(
    ("request_fields", "expected_status", "expected_error", "links_kept"),
    [
        # Release marker with remote evidence: original request must be retried.
        ({**RELEASE, "attempts": 1}, "failed", RELEASE_REQUESTED_MESSAGE, True),
        (
            {**RELEASE, "attempts": 0, "document_id": uuid4()},
            "failed",
            RELEASE_REQUESTED_MESSAGE,
            True,
        ),
        # Release marker without evidence: item is requeued and unlinked.
        ({**RELEASE, "attempts": 0}, "pending", "previous", False),
        # Other skips stay skipped, evidence is not consulted.
        ({**OTHER, "attempts": 0}, "skipped", "non necessaria", True),
        ({**OTHER, "attempts": 2}, "skipped", "non necessaria", True),
        (
            {
                "current_operation": RELEASE_REQUESTED_OPERATION,
                "error_message": "altro",
                "attempts": 0,
            },
            "skipped",
            "altro",
            True,
        ),
    ],
)
def test_skipped_request_outcomes(request_fields, expected_status, expected_error, links_kept):
    now = datetime.now(UTC)
    batch_id, request_id = uuid4(), uuid4()
    request = CatastoVisuraRequest(status="skipped", **request_fields)
    item = CatastoPerpetualSyncItem(
        status="queued",
        attempt_count=0,
        linked_batch_id=batch_id,
        linked_request_id=request_id,
        retry_after=now + timedelta(hours=1),
        next_due_at=now - timedelta(days=1),
        last_error_message="previous",
    )

    assert _reconcile_item(item, request, CatastoRuoloAutoSyncConfig(), now) is True

    assert item.status == expected_status
    assert item.retry_after is None
    assert item.next_due_at == now
    assert item.last_error_message == expected_error
    assert item.attempt_count == request_fields["attempts"]
    assert item.linked_batch_id == (batch_id if links_kept else None)
    assert item.linked_request_id == (request_id if links_kept else None)
