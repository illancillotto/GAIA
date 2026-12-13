"""Characterization of riordino block service branches (R572).

Pins the coordinator summary authorization and payload shape, plus the
branches of ``block_service`` not reached by the API suite: parcel_refs
without any usable cadastral code, ``update_block`` without operator ids,
sync results with a status outside the counted ones and Phase 2 promotion
with a phase that is neither Phase 1 nor Phase 2. In-memory fakes only.
"""

from __future__ import annotations

from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any
from uuid import UUID, uuid4

import pytest
from fastapi import HTTPException

from app.modules.riordino.enums import PHASE_1, PHASE_2
from app.modules.riordino.models import RiordinoEvent, RiordinoParcelLink
from app.modules.riordino.services import block_service

T1 = datetime(2026, 1, 1, tzinfo=UTC)
T2 = datetime(2026, 1, 2, tzinfo=UTC)
T3 = datetime(2026, 1, 3, tzinfo=UTC)


class FakeSession:
    def __init__(self, scalar_result: Any = None, scalars_result: list[Any] | None = None) -> None:
        self.added: list[Any] = []
        self.flushes = 0
        self.scalar_result = scalar_result
        self.scalars_result = scalars_result or []

    def add(self, item: Any) -> None:
        self.added.append(item)

    def flush(self) -> None:
        self.flushes += 1

    def scalar(self, _stmt: Any) -> Any:
        return self.scalar_result

    def scalars(self, _stmt: Any) -> list[Any]:
        return self.scalars_result


def _user(user_id: int, role: str) -> Any:
    return SimpleNamespace(id=user_id, role=role)


def _snapshot(**overrides: Any) -> Any:
    values: dict[str, Any] = {
        "id": uuid4(),
        "foglio": "1",
        "particella": "10",
        "national_cadastral_reference": "H501_1_10",
        "cat_particella_match_status": "matched",
        "capacitas_payload_json": {"match_status": "matched"},
        "operator_review_status": "aligned",
        "sister_visura_status": "downloaded",
        "sister_visura_error": None,
        "sister_visura_request_id": None,
        "reviewed_by": None,
        "reviewed_at": None,
        "sister_visura_requested_by": None,
        "sister_visura_requested_at": None,
        "sister_visura_completed_by": None,
        "sister_visura_completed_at": None,
    }
    values.update(overrides)
    return SimpleNamespace(**values)


def _assignment(user_id: int, role: str, *, is_active: bool = True) -> Any:
    return SimpleNamespace(user_id=user_id, assignment_role=role, is_active=is_active)


def _block(**overrides: Any) -> Any:
    values: dict[str, Any] = {
        "id": UUID("22222222-2222-2222-2222-222222222222"),
        "code": "BLK-2026-001",
        "coordinator_user_id": 2,
        "parcel_count": 2,
        "mismatch_count": 1,
        "assignments": [],
        "parcel_snapshots": [],
        "events": [],
        "selection_json": {"codice_catastale": "H501", "foglio": "1"},
        "municipality": None,
        "status": "open",
    }
    values.update(overrides)
    return SimpleNamespace(**values)


def _patch_get_block(monkeypatch: pytest.MonkeyPatch, block: Any) -> list[tuple[Any, ...]]:
    calls: list[tuple[Any, ...]] = []

    def fake_get_block(db: Any, block_id: UUID, current_user: Any) -> Any:
        calls.append((db, block_id, current_user))
        return block

    monkeypatch.setattr(block_service, "get_block", fake_get_block)
    return calls


def _summary_block() -> Any:
    first = _snapshot(
        foglio="2",
        particella="5",
        operator_review_status="mismatch",
        sister_visura_status="requested",
        cat_particella_match_status="missing",
        reviewed_by=3,
        reviewed_at=T1,
        sister_visura_requested_by=3,
        sister_visura_requested_at=T3,
    )
    second = _snapshot(
        foglio="1",
        particella="7",
        operator_review_status="aligned",
        sister_visura_status="downloaded",
        reviewed_by=2,
        reviewed_at=None,
        sister_visura_completed_by=3,
        sister_visura_completed_at=T2,
    )
    return _block(
        assignments=[
            _assignment(4, block_service.ASSIGNMENT_OPERATOR, is_active=False),
            _assignment(3, block_service.ASSIGNMENT_OPERATOR),
            _assignment(2, block_service.ASSIGNMENT_COORDINATOR),
        ],
        parcel_snapshots=[first, second],
        events=list(range(25)),
    )


@pytest.mark.parametrize(
    ("user", "allowed"),
    [
        (_user(9, "admin"), True),
        (_user(9, "super_admin"), True),
        (_user(2, "operator"), True),
        (_user(3, "operator"), False),
        (_user(9, "viewer"), False),
    ],
    ids=["admin", "super-admin", "block-coordinator", "assigned-operator", "other-role"],
)
def test_coordinator_summary_authorization(
    monkeypatch: pytest.MonkeyPatch, user: Any, allowed: bool
) -> None:
    block = _summary_block()
    db = FakeSession()
    calls = _patch_get_block(monkeypatch, block)

    if allowed:
        summary = block_service.get_block_coordinator_summary(db, block.id, user)
        assert summary["block_id"] == block.id
    else:
        with pytest.raises(HTTPException) as exc_info:
            block_service.get_block_coordinator_summary(db, block.id, user)
        assert exc_info.value.status_code == 403
        assert exc_info.value.detail == "Coordinator summary requires coordinator role"
    assert calls == [(db, block.id, user)]


def test_coordinator_summary_payload_shape(monkeypatch: pytest.MonkeyPatch) -> None:
    block = _summary_block()
    _patch_get_block(monkeypatch, block)

    summary = block_service.get_block_coordinator_summary(
        FakeSession(), block.id, _user(1, "admin")
    )

    assert list(summary) == [
        "block_id",
        "block_code",
        "coordinator_user_id",
        "parcel_count",
        "mismatch_count",
        "review_status_counts",
        "sister_status_counts",
        "task_status_counts",
        "operators",
        "recent_events",
    ]
    assert summary["block_code"] == "BLK-2026-001"
    assert summary["coordinator_user_id"] == 2
    assert summary["parcel_count"] == 2
    assert summary["mismatch_count"] == 1
    assert summary["review_status_counts"] == {"mismatch": 1, "aligned": 1}
    assert list(summary["review_status_counts"]) == ["mismatch", "aligned"]
    assert summary["sister_status_counts"] == {"requested": 1, "downloaded": 1}
    assert list(summary["task_status_counts"]) == ["done", "blocked", "in_progress", "todo"]
    assert summary["task_status_counts"] == {"done": 2, "blocked": 1, "in_progress": 1, "todo": 1}
    assert summary["operators"] == [
        {
            "user_id": 2,
            "assignment_role": "coordinator",
            "is_active": True,
            "reviewed_count": 1,
            "sister_requested_count": 0,
            "sister_completed_count": 0,
            "last_activity_at": None,
        },
        {
            "user_id": 3,
            "assignment_role": "operator",
            "is_active": True,
            "reviewed_count": 1,
            "sister_requested_count": 1,
            "sister_completed_count": 1,
            "last_activity_at": T3,
        },
        {
            "user_id": 4,
            "assignment_role": "operator",
            "is_active": False,
            "reviewed_count": 0,
            "sister_requested_count": 0,
            "sister_completed_count": 0,
            "last_activity_at": None,
        },
    ]
    assert summary["recent_events"] == list(range(20))


@pytest.mark.parametrize(
    "data",
    [
        {
            "selection_type": "parcel_list",
            "parcel_refs": [
                {
                    "codice_catastale": None,
                    "administrative_unit": "",
                    "foglio": "1",
                    "particella": "2",
                }
            ],
        },
        {"selection_type": "parcel_list", "parcel_refs": []},
        {
            "selection_type": "gis_selection",
            "parcel_refs": [{"codice_catastale": "H501", "foglio": "1", "particella": "2"}],
        },
    ],
    ids=["refs-without-code", "empty-refs", "gis-with-refs-only"],
)
def test_unusable_parcel_selection_is_rejected(data: dict[str, Any]) -> None:
    with pytest.raises(HTTPException) as exc_info:
        block_service._ade_query_for_selection(FakeSession(), data)

    assert exc_info.value.status_code == 422
    assert exc_info.value.detail == "Invalid block parcel selection"


def test_update_block_without_operator_ids_keeps_assignments(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    assignments = [_assignment(2, block_service.ASSIGNMENT_COORDINATOR)]
    block = _block(assignments=assignments, title="Old")
    _patch_get_block(monkeypatch, block)
    db = FakeSession()
    data = {"title": "New", "description": None, "operator_user_ids": None}

    result = block_service.update_block(db, block.id, data, _user(1, "admin"))

    assert result is block
    assert block.title == "New"
    assert block.assignments is assignments
    assert len(db.added) == 1
    event = db.added[0]
    assert isinstance(event, RiordinoEvent)
    assert event.event_type == "block_updated"
    assert event.payload_json == {"title": "New", "description": None}
    assert db.flushes == 2


@pytest.mark.parametrize(
    ("synced_status", "expected"),
    [
        ("downloaded", {"downloaded_count": 1, "failed_count": 0, "requested_count": 0}),
        ("failed", {"downloaded_count": 0, "failed_count": 1, "requested_count": 0}),
        ("requested", {"downloaded_count": 0, "failed_count": 0, "requested_count": 1}),
        ("not_requested", {"downloaded_count": 0, "failed_count": 0, "requested_count": 0}),
    ],
)
def test_sync_block_counts_synced_status(
    monkeypatch: pytest.MonkeyPatch,
    synced_status: str,
    expected: dict[str, int],
) -> None:
    snapshot = _snapshot(sister_visura_request_id=uuid4())
    block = _block(parcel_snapshots=[snapshot])
    _patch_get_block(monkeypatch, block)
    monkeypatch.setattr(
        block_service,
        "sync_sister_visura_status",
        lambda *_args: SimpleNamespace(sister_visura_status=synced_status),
    )

    result = block_service.sync_block_sister_visura_statuses(
        FakeSession(), block.id, {}, _user(1, "admin")
    )

    assert result == {"block_id": block.id, "synced_count": 1, "skipped_count": 0, **expected}


def test_phase2_promotion_leaves_other_phases_untouched(monkeypatch: pytest.MonkeyPatch) -> None:
    block = _block(parcel_snapshots=[_snapshot()])
    _patch_get_block(monkeypatch, block)
    practice = SimpleNamespace(id=uuid4(), code="RIO-2026-001")
    payloads: list[dict[str, Any]] = []

    def fake_create_practice(db: Any, payload: dict[str, Any], user_id: int) -> Any:
        payloads.append(payload)
        return practice

    monkeypatch.setattr(block_service, "create_practice", fake_create_practice)
    phase_1 = SimpleNamespace(phase_code=PHASE_1, status="not_started", steps=[])
    phase_2 = SimpleNamespace(phase_code=PHASE_2, status="not_started")
    other = SimpleNamespace(phase_code="phase_3", status="not_started")
    db = FakeSession(scalar_result=None, scalars_result=[phase_1, other, phase_2])

    result = block_service.create_phase2_practice_from_block(db, block.id, {}, _user(1, "admin"))

    assert result is practice
    assert payloads[0]["lot_code"] == "1"
    assert phase_1.status == "completed"
    assert phase_2.status == "in_progress"
    assert other.status == "not_started"
    assert vars(other) == {"phase_code": "phase_3", "status": "not_started"}
    assert [type(item) for item in db.added] == [RiordinoParcelLink, RiordinoEvent]
    assert block.status == "in_progress"
