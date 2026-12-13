"""Characterization of riordino block wizard and SISTER request (R647).

Pins ``_build_block_wizard`` (task order, statuses, labels and blocking
reasons) and ``request_sister_visura`` (runtime reference, fallback request
id, event payload and error mapping). In-memory fakes only: the SISTER batch
creation is replaced by a fake, no real SISTER, database or service.
"""

from __future__ import annotations

from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any
from uuid import UUID

import pytest
from fastapi import HTTPException

from app.modules.riordino.services import block_service
from app.services.elaborazioni_batches import BatchConflictError, BatchValidationError
from app.services.elaborazioni_credentials import ElaborazioneCredentialConfigurationError

NOW = datetime(2026, 3, 4, tzinfo=UTC)
BLOCK_ID = UUID("00000000-0000-0000-0000-0000000000b1")
SNAP_ID = UUID("00000000-0000-0000-0000-0000000000a1")
BATCH_ID = UUID("00000000-0000-0000-0000-0000000000c1")
REQ_ID = UUID("00000000-0000-0000-0000-0000000000d1")


def _snapshot(**overrides: Any) -> SimpleNamespace:
    values: dict[str, Any] = {
        "id": SNAP_ID,
        "foglio": "1",
        "particella": "10",
        "codice_catastale": "A001",
        "administrative_unit": None,
        "sezione_catastale": None,
        "cat_particella_match_status": "matched",
        "capacitas_payload_json": {"match_status": "matched"},
        "operator_review_status": "pending",
        "sister_visura_status": "not_requested",
        "sister_visura_error": None,
        "sister_visura_request_id": None,
        "sister_visura_requested_by": None,
        "sister_visura_requested_at": None,
    }
    values.update(overrides)
    return SimpleNamespace(**values)


def _tasks(snapshot: SimpleNamespace) -> dict[str, dict]:
    block = SimpleNamespace(id=BLOCK_ID, code="RIOB-2026-0001", parcel_snapshots=[snapshot])
    result = block_service._build_block_wizard(block)
    assert result["block_id"] == BLOCK_ID
    assert result["block_code"] == "RIOB-2026-0001"
    return {task["code"].split(":")[0]: task for task in result["tasks"]}


@pytest.mark.parametrize(
    ("overrides", "expected"),
    [
        (
            {},
            {"compare": ("todo", None), "sister": ("todo", None)},
        ),
        (
            {"operator_review_status": "aligned", "sister_visura_status": "downloaded"},
            {"compare": ("done", None), "sister": ("done", None)},
        ),
        (
            {"sister_visura_status": "requested"},
            {"compare": ("todo", None), "sister": ("in_progress", None)},
        ),
        (
            {"sister_visura_status": "failed", "sister_visura_error": "boom"},
            {"compare": ("todo", None), "sister": ("blocked", "boom")},
        ),
        (
            {"operator_review_status": "mismatch", "cat_particella_match_status": "unmatched"},
            {
                "compare": ("blocked", "Catasto=unmatched, Capacitas=matched"),
                "sister": ("todo", None),
                "resolve-mismatch": ("todo", "Catasto=unmatched, Capacitas=matched"),
            },
        ),
        (
            {"operator_review_status": "resolved", "capacitas_payload_json": None},
            {
                "compare": ("done", None),
                "sister": ("todo", None),
                "resolve-mismatch": ("done", "Catasto=matched, Capacitas=not_checked"),
            },
        ),
        (
            {"operator_review_status": "mismatch", "cat_particella_match_status": None},
            {
                "compare": ("blocked", "Catasto=None, Capacitas=matched"),
                "sister": ("todo", None),
                "resolve-mismatch": ("todo", "Catasto=None, Capacitas=matched"),
            },
        ),
    ],
)
def test_wizard_task_statuses_and_blocking_reasons(overrides: dict, expected: dict) -> None:
    tasks = _tasks(_snapshot(**overrides))
    assert {
        code: (task["status"], task["blocking_reason"]) for code, task in tasks.items()
    } == expected
    assert tasks["compare"]["assignee_hint"] == "operator"
    assert tasks["sister"]["assignee_hint"] == "operator"
    if "resolve-mismatch" in tasks:
        assert tasks["resolve-mismatch"]["assignee_hint"] == "coordinator"
    assert {task["phase"] for task in tasks.values()} == {"phase_1"}
    assert {task["snapshot_id"] for task in tasks.values()} == {SNAP_ID}


def test_wizard_orders_snapshots_and_labels_missing_values() -> None:
    first = _snapshot(id=UUID(int=1), foglio=None, particella=None)
    second = _snapshot(id=UUID(int=2), foglio="2", particella="5")
    third = _snapshot(id=UUID(int=3), foglio="2", particella=None)
    block = SimpleNamespace(id=BLOCK_ID, code="C", parcel_snapshots=[second, third, first])
    result = block_service._build_block_wizard(block)
    assert [task["code"] for task in result["tasks"]] == [
        f"compare:{first.id}",
        f"sister:{first.id}",
        f"compare:{third.id}",
        f"sister:{third.id}",
        f"compare:{second.id}",
        f"sister:{second.id}",
    ]
    assert (
        result["tasks"][0]["title"] == "Confronta AdE, Catasto consortile e Capacitas - Fg.- Part.-"
    )
    assert result["tasks"][1]["title"] == "Richiedi e associa visura Sister - Fg.- Part.-"
    assert result["tasks"][2]["title"].endswith("Fg.2 Part.-")


class FakeDb:
    def __init__(self) -> None:
        self.flushes = 0

    def flush(self) -> None:
        self.flushes += 1


@pytest.fixture
def sister_env(monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    env: dict[str, Any] = {
        "events": [],
        "batch_calls": [],
        "requests": [SimpleNamespace(id=REQ_ID)],
    }
    env["snapshot"] = _snapshot()

    def fake_get_block(db: Any, block_id: UUID, current_user: Any) -> SimpleNamespace:
        return SimpleNamespace(id=block_id, parcel_snapshots=[env["snapshot"]])

    def fake_create_batch(db: Any, user_id: int, payload: Any) -> SimpleNamespace:
        env["batch_calls"].append((user_id, payload))
        if "error" in env:
            raise env["error"]
        return SimpleNamespace(id=BATCH_ID)

    def fake_get_requests(db: Any, batch_id: UUID) -> list[Any]:
        assert batch_id == BATCH_ID
        return env["requests"]

    monkeypatch.setattr(block_service, "get_block", fake_get_block)
    monkeypatch.setattr(block_service, "create_single_visura_batch", fake_create_batch)
    monkeypatch.setattr(block_service, "get_batch_requests", fake_get_requests)
    monkeypatch.setattr(
        block_service, "_create_block_event", lambda db, **kw: env["events"].append(kw)
    )
    monkeypatch.setattr(block_service, "utcnow", lambda: NOW)
    return env


def _request(env: dict[str, Any], data: dict) -> tuple[SimpleNamespace, FakeDb]:
    db = FakeDb()
    user = SimpleNamespace(id=7)
    result = block_service.request_sister_visura(db, BLOCK_ID, SNAP_ID, data, user)
    assert result is env["snapshot"]
    return result, db


@pytest.mark.parametrize(
    ("data", "requests", "expected_ref", "runtime_batch", "runtime_request", "batch_called"),
    [
        (
            {},
            [SimpleNamespace(id=REQ_ID)],
            f"{BATCH_ID}:{REQ_ID}",
            str(BATCH_ID),
            str(REQ_ID),
            True,
        ),
        ({"enqueue": True, "request_id": "X"}, [], str(BATCH_ID), str(BATCH_ID), None, True),
        ({"enqueue": False, "request_id": "SIS-1"}, [], "SIS-1", None, None, False),
        ({"enqueue": False}, [], None, None, None, False),
    ],
)
def test_request_sister_visura_reference_and_event(
    sister_env: dict[str, Any],
    data: dict,
    requests: list[Any],
    expected_ref: str | None,
    runtime_batch: str | None,
    runtime_request: str | None,
    batch_called: bool,
) -> None:
    sister_env["requests"] = requests
    sister_env["snapshot"].sister_visura_error = "old"
    snapshot, db = _request(sister_env, {**data, "notes": "n"})
    assert snapshot.sister_visura_status == "requested"
    assert snapshot.sister_visura_request_id == expected_ref
    assert snapshot.sister_visura_error is None
    assert snapshot.sister_visura_requested_by == 7
    assert snapshot.sister_visura_requested_at == NOW
    assert db.flushes == 1
    assert sister_env["events"] == [
        {
            "block_id": BLOCK_ID,
            "created_by": 7,
            "event_type": "block_sister_visura_requested",
            "payload_json": {
                "snapshot_id": str(SNAP_ID),
                "request_id": expected_ref,
                "runtime_batch_id": runtime_batch,
                "runtime_request_id": runtime_request,
                "notes": "n",
            },
        }
    ]
    assert bool(sister_env["batch_calls"]) is batch_called


def test_request_sister_visura_batch_payload_uses_administrative_unit(
    sister_env: dict[str, Any],
) -> None:
    sister_env["snapshot"] = _snapshot(
        codice_catastale=None, administrative_unit="AU1", sezione_catastale="B"
    )
    _request(sister_env, {})
    [(user_id, payload)] = sister_env["batch_calls"]
    assert user_id == 7
    assert (payload.comune, payload.sezione, payload.foglio, payload.particella) == (
        "AU1",
        "B",
        "1",
        "10",
    )
    assert (payload.search_mode, payload.catasto, payload.tipo_visura, payload.request_type) == (
        "immobile",
        "Terreni",
        "Sintetica",
        "STORICA",
    )


@pytest.mark.parametrize(
    ("snapshot_overrides", "error", "status_code", "detail"),
    [
        ({"foglio": None}, None, 422, "Snapshot missing foglio/particella"),
        ({"particella": ""}, None, 422, "Snapshot missing foglio/particella"),
        ({"codice_catastale": None}, None, 422, "Snapshot missing codice catastale"),
        (
            {},
            BatchValidationError("bad", [{"f": 1}]),
            422,
            {"message": "bad", "errors": [{"f": 1}]},
        ),
        ({}, BatchConflictError("busy"), 409, "busy"),
        ({}, ElaborazioneCredentialConfigurationError("nocred"), 409, "nocred"),
    ],
)
def test_request_sister_visura_errors_leave_snapshot_untouched(
    sister_env: dict[str, Any],
    snapshot_overrides: dict,
    error: Exception | None,
    status_code: int,
    detail: object,
) -> None:
    sister_env["snapshot"] = _snapshot(**snapshot_overrides)
    if error is not None:
        sister_env["error"] = error
    db = FakeDb()
    with pytest.raises(HTTPException) as exc_info:
        block_service.request_sister_visura(db, BLOCK_ID, SNAP_ID, {}, SimpleNamespace(id=7))
    assert exc_info.value.status_code == status_code
    assert exc_info.value.detail == detail
    assert sister_env["snapshot"].sister_visura_status == "not_requested"
    assert sister_env["events"] == []
    assert db.flushes == 0
