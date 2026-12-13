from __future__ import annotations

import uuid
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest

import sister_worker_reliability as reliability
from app.models.catasto import CatastoBatchStatus, CatastoVisuraRequestStatus

PROCESSING = CatastoVisuraRequestStatus.PROCESSING.value
AWAITING = CatastoVisuraRequestStatus.AWAITING_CAPTCHA.value
PENDING = CatastoVisuraRequestStatus.PENDING.value
TOKEN = uuid.uuid4()
OTHER_TOKEN = uuid.uuid4()


def _request(status: str = PROCESSING, token: uuid.UUID | None = TOKEN) -> SimpleNamespace:
    return SimpleNamespace(status=status, execution_token=token)


@pytest.mark.parametrize(
    ("request_", "execution_token", "require_token", "expected"),
    [
        (None, TOKEN, False, False),
        (None, None, True, False),
        (_request(PENDING), TOKEN, False, False),
        (_request(PENDING), TOKEN, True, False),
        (_request(PROCESSING), None, False, True),
        (_request(AWAITING, None), None, False, True),
        (_request(PROCESSING), TOKEN, False, True),
        (_request(PROCESSING), OTHER_TOKEN, False, False),
        (_request(PROCESSING), None, True, False),
        (_request(PROCESSING, None), None, True, False),
        (_request(AWAITING), TOKEN, True, True),
        (_request(PROCESSING), OTHER_TOKEN, True, False),
    ],
)
def test_request_accepts_update_decision_table(
    request_: SimpleNamespace | None,
    execution_token: uuid.UUID | None,
    require_token: bool,
    expected: bool,
) -> None:
    assert (
        reliability._request_accepts_update(request_, execution_token, require_token=require_token)
        is expected
    )


def _batch(status: str = CatastoBatchStatus.PROCESSING.value) -> SimpleNamespace:
    return SimpleNamespace(status=status)


@pytest.mark.parametrize(
    ("batch", "request_", "execution_token", "expected"),
    [
        (None, _request(), TOKEN, False),
        (None, None, None, False),
        (_batch(), None, None, False),
        (_batch(CatastoBatchStatus.CANCELLED.value), _request(), TOKEN, False),
        (_batch(), _request(PENDING), TOKEN, False),
        (_batch(), _request(), None, True),
        (_batch(), _request(AWAITING), TOKEN, True),
        (_batch(), _request(), OTHER_TOKEN, False),
        (_batch(), _request(token=None), TOKEN, False),
    ],
)
def test_claim_is_active_decision_table(
    batch: SimpleNamespace | None,
    request_: SimpleNamespace | None,
    execution_token: uuid.UUID | None,
    expected: bool,
) -> None:
    assert (
        reliability.SisterRequestRepository._claim_is_active(batch, request_, execution_token)
        is expected
    )


class _FakeDb:
    def __init__(self, document: SimpleNamespace) -> None:
        self.document = document

    def scalar(self, _statement: object) -> SimpleNamespace:
        return self.document


def _repository(
    ade_calls: list[dict[str, Any]], parser: Any
) -> reliability.SisterRequestRepository:
    def unused(*_args: object, **_kwargs: object) -> None:
        pytest.fail("unexpected collaborator call")

    return reliability.SisterRequestRepository(
        session_factory=unused,
        refresh_batch_counts=unused,
        persist_ade_status=lambda _db, **kwargs: ade_calls.append(kwargs),
        parse_historical_pdf=parser,
        classify_terminal_status=str,
        to_user_message=str,
        artifact_root=Path("unused"),
        document_root=Path("unused"),
        ade_scan_purpose="ade_scan",
        release_requested_message="unused",
        release_requested_operation="unused",
        max_attempts=3,
        retry_defer_seconds=60,
    )


def _raise_parse_error(_path: Path) -> dict[str, Any]:
    raise ValueError("pdf rotto")


def _ade_context(
    document: SimpleNamespace, terminal_status: str, result: SimpleNamespace
) -> reliability._ResultContext:
    request = SimpleNamespace(
        id=uuid.uuid4(),
        purpose="ade_scan",
        target_ruolo_particella_id=uuid.uuid4(),
        row_index=7,
        document_id=None,
    )
    batch = SimpleNamespace(current_operation=None)
    return reliability._ResultContext(
        _FakeDb(document), batch, request, "CF", result, terminal_status
    )


def _ade_result(
    status_payload: Any, file_path: Path | None, file_size: int | None
) -> SimpleNamespace:
    return SimpleNamespace(
        ade_status_payload=status_payload,
        file_path=file_path,
        file_size=file_size,
        document_audit_payload=None,
        error_message="dettaglio",
    )


@pytest.mark.parametrize(
    ("terminal_status", "file_fields", "status_payload", "expected_classification"),
    [
        (
            "failed",
            {"file_path": Path("ade.pdf"), "file_size": 12},
            {"classification": "blocked"},
            "blocked",
        ),
        ("completed", {"file_path": None, "file_size": 12}, {}, "unknown"),
        ("completed", {"file_path": Path("ade.pdf"), "file_size": None}, "raw", None),
        ("not_found", {"file_path": None, "file_size": None}, None, None),
    ],
)
def test_persist_ade_result_without_document_classification_table(
    terminal_status: str,
    file_fields: dict[str, Any],
    status_payload: Any,
    expected_classification: str | None,
) -> None:
    ade_calls: list[dict[str, Any]] = []
    repository = _repository(ade_calls, None)
    result = _ade_result(status_payload, **file_fields)
    context = _ade_context(SimpleNamespace(id=uuid.uuid4()), terminal_status, result)

    repository._persist_ade_result(context)

    call = ade_calls[0]
    assert call["classification"] == expected_classification
    assert call["status"] == terminal_status
    assert call["error"] == "dettaglio"
    assert call["document_id"] is None
    assert call["payload"] is status_payload
    assert context.request.document_id is None
    assert context.batch.current_operation == (
        f"Visura storica AdE riga 7: {expected_classification or terminal_status}"
    )


@pytest.mark.parametrize(
    ("parser", "expected_classification"),
    [
        (lambda _path: {"classification": "active"}, "active"),
        (lambda _path: {}, "unknown"),
        (_raise_parse_error, "parse_failed"),
    ],
)
def test_persist_ade_result_with_document_classification_table(
    tmp_path: Path,
    parser: Any,
    expected_classification: str,
) -> None:
    pdf_path = tmp_path / "ade.pdf"
    pdf_path.write_bytes(b"%PDF-1.4\nade")
    document = SimpleNamespace(id=uuid.uuid4())
    ade_calls: list[dict[str, Any]] = []
    repository = _repository(ade_calls, parser)
    result = _ade_result(None, pdf_path, pdf_path.stat().st_size)
    context = _ade_context(document, "completed", result)

    repository._persist_ade_result(context)

    call = ade_calls[0]
    assert call["classification"] == expected_classification
    assert call["status"] == "completed"
    assert call["document_id"] == document.id == context.request.document_id
    assert call["payload"]["document_id"] == str(document.id)
    assert call["payload"]["document_path"] == str(pdf_path)
    assert document.filepath == str(pdf_path)
    assert context.request.status == CatastoVisuraRequestStatus.COMPLETED.value
    assert (
        context.batch.current_operation == f"Visura storica AdE riga 7: {expected_classification}"
    )
