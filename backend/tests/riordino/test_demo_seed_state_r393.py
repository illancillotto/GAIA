"""Characterization of the riordino demo seed state machine (R393).

Every attribute assignment on the demo practice, phases and steps and every
``create_event`` call are recorded in one ordered trace, so the tests pin the
exact fields, values, assignment order and event order of each demo state.
"""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any
from unittest.mock import MagicMock, patch

import pytest

from app.modules.riordino.services import demo_seed_service as svc

NOW = "NOW"
ACTOR = 7
MODULE = "app.modules.riordino.services.demo_seed_service"


class Recorder:
    def __init__(self, trace: list[tuple], label: str, **attrs: Any) -> None:
        object.__setattr__(self, "_trace", trace)
        object.__setattr__(self, "_label", label)
        for key, value in attrs.items():
            object.__setattr__(self, key, value)

    def __setattr__(self, key: str, value: Any) -> None:
        self._trace.append(("set", self._label, key, value))
        object.__setattr__(self, key, value)


def build(trace: list[tuple], phase_codes: tuple[str, ...] = ("phase_1", "phase_2")) -> Recorder:
    phases = []
    for index, code in enumerate(phase_codes, start=1):
        steps = [
            Recorder(trace, f"{code}.s3", id=f"{code}-s3", sequence_no=3, is_required=True),
            Recorder(trace, f"{code}.s1", id=f"{code}-s1", sequence_no=1, is_required=False),
            Recorder(trace, f"{code}.s2", id=f"{code}-s2", sequence_no=2, is_required=True),
        ]
        phases.append(Recorder(trace, code, id=f"ph{index}", phase_code=code, steps=steps))
    return Recorder(trace, "practice", id="pr", phases=phases)


def run(state: str, phase_codes: tuple[str, ...] = ("phase_1", "phase_2")) -> list[tuple]:
    trace: list[tuple] = []
    practice = build(trace, phase_codes)
    db = object()

    def fake_event(db_arg: Any, **kwargs: Any) -> None:
        assert db_arg is db
        trace.append(("event", kwargs))

    with (
        patch(f"{MODULE}.utcnow", return_value=NOW),
        patch(f"{MODULE}.create_event", side_effect=fake_event),
    ):
        assert svc._apply_demo_state(db, practice, state, ACTOR) is None
    return trace


def completed_phase(code: str) -> list[tuple]:
    return [
        ("set", code, "status", "completed"),
        ("set", code, "started_at", NOW),
        ("set", code, "completed_at", NOW),
        ("set", code, "approved_by", ACTOR),
        ("set", f"{code}.s3", "status", "done"),
        ("set", f"{code}.s3", "started_at", NOW),
        ("set", f"{code}.s3", "completed_at", NOW),
        ("set", f"{code}.s2", "status", "done"),
        ("set", f"{code}.s2", "started_at", NOW),
        ("set", f"{code}.s2", "completed_at", NOW),
    ]


def phase_completed_event(phase_id: str) -> tuple:
    return (
        "event",
        {
            "practice_id": "pr",
            "phase_id": phase_id,
            "created_by": ACTOR,
            "event_type": "phase_completed",
        },
    )


@pytest.mark.parametrize("state", ["draft", "unknown"])
def test_draft_and_unknown_states_change_nothing(state: str) -> None:
    assert run(state) == []


def test_phase_1_in_progress_opens_practice_and_completes_first_step() -> None:
    assert run("phase_1_in_progress") == [
        ("set", "practice", "status", "open"),
        ("set", "practice", "opened_at", NOW),
        ("set", "phase_1", "status", "in_progress"),
        ("set", "phase_1", "started_at", NOW),
        ("set", "phase_1.s1", "status", "done"),
        ("set", "phase_1.s1", "started_at", NOW),
        ("set", "phase_1.s1", "completed_at", NOW),
        (
            "event",
            {
                "practice_id": "pr",
                "phase_id": "ph1",
                "created_by": ACTOR,
                "event_type": "phase_started",
            },
        ),
        (
            "event",
            {
                "practice_id": "pr",
                "phase_id": "ph1",
                "step_id": "phase_1-s1",
                "created_by": ACTOR,
                "event_type": "step_completed",
            },
        ),
    ]


def test_phase_2_ready_completes_phase_1_required_steps() -> None:
    assert run("phase_2_ready") == [
        ("set", "practice", "status", "in_review"),
        ("set", "practice", "opened_at", NOW),
        ("set", "practice", "current_phase", "phase_2"),
        *completed_phase("phase_1"),
        phase_completed_event("ph1"),
    ]


@pytest.mark.parametrize("state", ["completed", "archived"])
def test_completed_and_archived_complete_both_phases(state: str) -> None:
    practice_sets = [
        ("set", "practice", "status", state),
        ("set", "practice", "opened_at", NOW),
        ("set", "practice", "current_phase", "phase_2"),
        ("set", "practice", "completed_at", NOW),
    ]
    if state == "archived":
        practice_sets.append(("set", "practice", "archived_at", NOW))
    assert run(state) == [
        *practice_sets,
        *completed_phase("phase_1"),
        *completed_phase("phase_2"),
        phase_completed_event("ph1"),
        phase_completed_event("ph2"),
        (
            "event",
            {
                "practice_id": "pr",
                "created_by": ACTOR,
                "event_type": "status_changed",
                "payload_json": {"status": state},
            },
        ),
    ]


@pytest.mark.parametrize("state", ["phase_1_in_progress", "phase_2_ready", "completed", "archived"])
def test_missing_phases_change_nothing(state: str) -> None:
    assert run(state, phase_codes=()) == []


@pytest.mark.parametrize("state", ["phase_2_ready", "completed", "archived"])
def test_missing_phase_2_changes_nothing(state: str) -> None:
    assert run(state, phase_codes=("phase_1",)) == []


@pytest.mark.parametrize(
    "state", ["draft", "phase_1_in_progress", "phase_2_ready", "completed", "archived", "unknown"]
)
def test_missing_phase_1_changes_nothing(state: str) -> None:
    assert run(state, phase_codes=("phase_2",)) == []


@pytest.mark.parametrize("phase_codes", [("phase_1",), ("phase_2",), ("phase_1", "phase_2")])
def test_draft_changes_nothing_whatever_the_phases(phase_codes: tuple[str, ...]) -> None:
    assert run("draft", phase_codes=phase_codes) == []


def test_phase_1_in_progress_ignores_missing_phase_2() -> None:
    assert run("phase_1_in_progress", phase_codes=("phase_1",)) == run("phase_1_in_progress")


def test_resolve_owner_prefers_active_requested_user() -> None:
    db = MagicMock()
    db.get.return_value = SimpleNamespace(id=5, is_active=True)
    assert svc._resolve_owner_user_id(db, 5) == 5
    db.scalar.assert_not_called()


@pytest.mark.parametrize("requested", [None, 5])
def test_resolve_owner_falls_back_to_first_active_user(requested: int | None) -> None:
    db = MagicMock()
    db.get.return_value = SimpleNamespace(id=5, is_active=False)
    db.scalar.return_value = SimpleNamespace(id=1)
    assert svc._resolve_owner_user_id(db, requested) == 1


def test_resolve_owner_raises_without_active_users() -> None:
    db = MagicMock()
    db.get.return_value = None
    db.scalar.return_value = None
    with pytest.raises(
        ValueError, match="No active application user available for riordino demo seed"
    ):
        svc._resolve_owner_user_id(db, 3)


def test_ensure_demo_practices_creates_missing_in_order_and_commits_once() -> None:
    calls: list[tuple] = []
    db = MagicMock()
    db.scalar.side_effect = [None, "existing", None, None, None]
    db.commit.side_effect = lambda: calls.append(("commit",))

    def fake_create(db_arg: Any, payload: dict, actor_id: int) -> str:
        calls.append(("create", payload, actor_id))
        return payload["title"]

    def fake_apply(db_arg: Any, practice: str, state: str, actor_id: int) -> None:
        calls.append(("apply", practice, state, actor_id))

    with (
        patch(f"{MODULE}._resolve_owner_user_id", side_effect=lambda _db, uid: {2: 20, 3: 30}[uid]),
        patch(f"{MODULE}.create_practice", side_effect=fake_create),
        patch(f"{MODULE}._apply_demo_state", side_effect=fake_apply),
    ):
        result = svc.ensure_demo_practices(db, owner_user_id=3, created_by_user_id=2)

    assert result == {"created": 4, "skipped": 1, "total": 5}
    expected: list[tuple] = []
    for payload in svc.DEMO_PRACTICES:
        if payload["grid_code"] == "DM2":
            continue
        body = {
            key: payload[key]
            for key in ("title", "description", "municipality", "grid_code", "lot_code")
        }
        expected.append(("create", {**body, "owner_user_id": 30}, 20))
        expected.append(("apply", payload["title"], payload["state"], 20))
    expected.append(("commit",))
    assert calls == expected
