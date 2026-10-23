"""Operator retries must not duplicate requests or reset their remote deadline."""

from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest

from app.models.catasto import CatastoVisuraRequest, CatastoVisuraRequestStatus
from app.modules.elaborazioni.sister_manual_retry import (
    BatchConflictError,
    manual_retry_conflict,
    queue_request,
    retry_failed_requests,
)
from app.modules.elaborazioni.sister_recovery_contract import recovery_stop_reason


def request(**overrides):
    values = dict(status="failed", row_index=2, attempts=0)
    values.update(overrides)
    return CatastoVisuraRequest(**values)


def remote_request(now, **overrides):
    values = dict(
        sister_remote_state="pending",
        sister_remote_request_id="REMOTE",
        sister_remote_request_url="https://sister/requests",
        sister_credential_id=uuid4(),
        sister_first_submitted_at=now - timedelta(hours=1),
        attempts=3,
    )
    values.update(overrides)
    return request(**values)


def test_retry_allows_unattempted_and_known_remote_without_mutating_them():
    now = datetime.now(UTC)
    remote = remote_request(now)
    first = remote.sister_first_submitted_at
    assert manual_retry_conflict([request(status="completed"), request(), remote], now) is None
    assert remote.attempts == 3
    assert remote.sister_first_submitted_at == first
    assert remote.status == "failed"


@pytest.mark.parametrize(
    "field,value",
    [
        ("execution_token", uuid4()),
        ("document_id", uuid4()),
        ("sister_remote_request_id", None),
        ("sister_credential_id", None),
        ("sister_first_submitted_at", None),
        ("sister_remote_request_url", None),
    ],
)
def test_unsafe_remote_retry_requires_review(field, value):
    now = datetime.now(UTC)
    message = manual_retry_conflict([request(), remote_request(now, **{field: value})], now)
    assert "riga 2" in message
    assert "Nessuna richiesta rimessa in coda" in message


@pytest.mark.parametrize(
    "field,value",
    [
        ("attempts", 3),
        ("sister_remote_request_id", "ORPHAN"),
        ("sister_remote_state", "deleted"),
        ("sister_remote_request_url", "https://sister"),
        ("sister_first_submitted_at", datetime(2026, 9, 5, tzinfo=UTC)),
    ],
)
def test_missing_remote_state_is_not_proof_of_no_submission(field, value):
    assert "precedente tentativo" in manual_retry_conflict(
        [request(**{field: value})], datetime.now(UTC)
    )


@pytest.mark.parametrize(
    "offset,expected",
    [
        (timedelta(hours=-24), "24 ore"),
        (timedelta(hours=-24, microseconds=1), None),
        (timedelta(seconds=1), "futura"),
    ],
)
def test_deadline_is_shared_and_never_renewed(offset, expected):
    now = datetime.now(UTC)
    item = remote_request(now, sister_first_submitted_at=(now + offset).replace(tzinfo=None))
    reason = recovery_stop_reason(item, now)
    if expected:
        assert expected in reason
        assert expected in manual_retry_conflict([item], now)
    else:
        assert reason is None
        assert manual_retry_conflict([item], now) is None


RUN_CONFLICT = "esecuzione o documento gia presente, verifica manuale necessaria"
REMOTE_IDENTITY_CONFLICT = "ID remoto o credenziale SISTER mancanti, recupero non sicuro"
PRIOR_ATTEMPT_CONFLICT = (
    "precedente tentativo SISTER da verificare prima di autorizzare un nuovo invio"
)
CHARACTERIZATION_NOW = datetime(2026, 10, 23, 12, tzinfo=UTC)


def blocked(reason):
    return f"Retry bloccato alla riga 2: {reason}. Nessuna richiesta rimessa in coda."


@pytest.mark.parametrize(
    "overrides,reason",
    [
        ({}, None),
        ({"execution_token": uuid4()}, RUN_CONFLICT),
        ({"document_id": uuid4()}, RUN_CONFLICT),
        ({"execution_token": uuid4(), "document_id": uuid4(), "attempts": 1}, RUN_CONFLICT),
        (
            {"sister_remote_state": "pending"},
            "Data primo invio SISTER sconosciuta: verifica manuale necessaria",
        ),
        (
            {"sister_remote_state": "ready", "sister_first_submitted_at": CHARACTERIZATION_NOW},
            "URL richiesta SISTER mancante: verifica manuale necessaria, nessun reinvio",
        ),
        (
            {
                "sister_remote_state": "submitted",
                "sister_remote_request_url": "u",
                "sister_first_submitted_at": CHARACTERIZATION_NOW,
            },
            REMOTE_IDENTITY_CONFLICT,
        ),
        (
            {
                "sister_remote_state": "pending",
                "sister_remote_request_url": "u",
                "sister_first_submitted_at": CHARACTERIZATION_NOW,
                "sister_remote_request_id": "R",
            },
            REMOTE_IDENTITY_CONFLICT,
        ),
        (
            {
                "sister_remote_state": "pending",
                "sister_remote_request_url": "u",
                "sister_first_submitted_at": CHARACTERIZATION_NOW,
                "sister_credential_id": 1,
            },
            REMOTE_IDENTITY_CONFLICT,
        ),
        (
            {
                "sister_remote_state": "ready",
                "sister_remote_request_url": "u",
                "sister_first_submitted_at": CHARACTERIZATION_NOW,
                "sister_remote_request_id": "R",
                "sister_credential_id": 1,
                "attempts": 4,
            },
            None,
        ),
        ({"sister_remote_state": "deleted"}, PRIOR_ATTEMPT_CONFLICT),
        ({"sister_remote_request_id": "R"}, PRIOR_ATTEMPT_CONFLICT),
        ({"sister_remote_request_url": "u"}, PRIOR_ATTEMPT_CONFLICT),
        ({"sister_first_submitted_at": CHARACTERIZATION_NOW}, PRIOR_ATTEMPT_CONFLICT),
        ({"attempts": 1}, PRIOR_ATTEMPT_CONFLICT),
        ({"sister_credential_id": 1, "sister_remote_state": ""}, None),
    ],
)
@pytest.mark.parametrize("status", [status.value for status in CatastoVisuraRequestStatus])
def test_conflict_message_is_exact_for_every_request_status(status, overrides, reason):
    item = request(status=status, **overrides)
    expected = blocked(reason) if reason and status == "failed" else None
    assert manual_retry_conflict([item], CHARACTERIZATION_NOW) == expected


def test_first_failed_conflict_wins_and_later_rows_are_not_inspected():
    later = request(row_index=9, execution_token=uuid4())
    items = [request(status="pending", attempts=1), request(attempts=1), later]
    assert manual_retry_conflict(items, CHARACTERIZATION_NOW) == blocked(PRIOR_ATTEMPT_CONFLICT)


def test_retry_failed_requests_rejects_batches_without_failed_rows():
    with pytest.raises(BatchConflictError, match=r"^No failed requests available for retry$"):
        retry_failed_requests([request(status="completed")], CHARACTERIZATION_NOW)


def test_retry_failed_requests_is_all_or_nothing_on_conflict():
    clean = request(row_index=1, error_message="boom", last_error_code="E")
    unsafe = request(document_id=uuid4())
    with pytest.raises(BatchConflictError) as excinfo:
        retry_failed_requests([clean, unsafe], CHARACTERIZATION_NOW)
    assert str(excinfo.value) == blocked(RUN_CONFLICT)
    assert clean.status == "failed"
    assert unsafe.status == "failed"


def test_retry_failed_requests_queues_only_failed_rows_preserving_errors():
    clean = request(error_message="boom", last_error_code="E", captcha_skip_requested=True)
    done = request(status="completed")
    retry_failed_requests([clean, done], CHARACTERIZATION_NOW)
    assert (clean.status, clean.current_operation) == ("pending", "Queued for retry")
    assert (clean.error_message, clean.last_error_code) == ("boom", "E")
    assert clean.captcha_skip_requested is False
    assert done.status == "completed"


def test_queue_request_clears_errors_by_default():
    item = request(error_message="boom", last_error_code="E", retry_not_before=CHARACTERIZATION_NOW)
    queue_request(item, "Queued")
    assert (item.status, item.current_operation) == ("pending", "Queued")
    assert (item.error_message, item.last_error_code, item.retry_not_before) == (None, None, None)
