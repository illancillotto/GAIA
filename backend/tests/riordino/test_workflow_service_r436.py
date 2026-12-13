"""Characterization of the riordino workflow service (R436).

A shared trace records, in order, every repository query, admin check, event,
appeal lookup and flush, so the tests pin validations, error texts, state
transitions, events and the query sequence. The clock is a fixed instant.
"""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any
from unittest.mock import patch
from uuid import UUID

import pytest
from fastapi import HTTPException
from sqlalchemy.dialects import sqlite

from app.modules.riordino.enums import (
    PHASE_1,
    PHASE_2,
    EventType,
    PhaseStatus,
    PracticeStatus,
    StepStatus,
)
from app.modules.riordino.services import workflow_service as svc

NOW = datetime(2026, 3, 10, 8, 0, tzinfo=UTC)
EARLIER = datetime(2026, 3, 1, 9, 30, tzinfo=UTC)
MODULE = "app.modules.riordino.services.workflow_service"
PRACTICE_ID = UUID(int=1)
STEP_ID = UUID(int=2)
PHASE_ID = UUID(int=3)
USER = SimpleNamespace(id=7)


class Recorder:
    def __init__(self, **answers: Any) -> None:
        self.trace: list[tuple] = []
        self.answers = answers

    def flush(self) -> None:
        self.trace.append(("flush",))

    def scalars(self, statement: Any) -> Iterator[Any]:
        compiled = statement.compile(
            dialect=sqlite.dialect(), compile_kwargs={"literal_binds": True}
        )
        self.trace.append(("scalars", str(compiled)))
        return iter(self.answers.get("appeals", []))


def fake_workflow_repo(rec: Recorder) -> Any:
    def answer(name: str, *args: Any) -> Any:
        rec.trace.append((name, *args))
        return rec.answers.get(name)

    def factory(db: Any) -> SimpleNamespace:
        assert db is rec
        rec.trace.append(("WorkflowRepository",))
        names = (
            "get_step",
            "has_documents_for_step",
            "open_blocking_issues_for_step",
            "blocking_checklist_for_step",
            "auto_skip_branch",
            "get_phase",
            "phase_steps",
            "open_blocking_issues_for_phase",
        )
        return SimpleNamespace(
            **{name: (lambda *args, _name=name: answer(_name, *args)) for name in names}
        )

    return factory


def fake_practice_repo(rec: Recorder) -> Any:
    def factory(db: Any) -> SimpleNamespace:
        assert db is rec
        return SimpleNamespace(
            get=lambda pid: rec.trace.append(("practice.get", pid)) or rec.answers["practice"]
        )

    return factory


def run(fn: Any, rec: Recorder, *args: Any, **kwargs: Any) -> Any:
    def event(db: Any, **payload: Any) -> None:
        assert db is rec
        rec.trace.append(("event", payload))

    def admin(user: Any) -> None:
        rec.trace.append(("require_admin_like", user.id))
        if rec.answers.get("forbidden"):
            raise HTTPException(status_code=403, detail="denied")

    with (
        patch(f"{MODULE}.WorkflowRepository", fake_workflow_repo(rec)),
        patch(f"{MODULE}.PracticeRepository", fake_practice_repo(rec)),
        patch(f"{MODULE}.create_event", event),
        patch(f"{MODULE}.require_admin_like", admin),
        patch(f"{MODULE}.utcnow", return_value=NOW),
    ):
        return fn(rec, *args, **kwargs)


def make_step(**attrs: Any) -> SimpleNamespace:
    phase = SimpleNamespace(status=PhaseStatus.in_progress.value, started_at=EARLIER)
    practice = SimpleNamespace(status=PracticeStatus.open.value, opened_at=EARLIER)
    values = {
        "id": STEP_ID,
        "phase_id": PHASE_ID,
        "code": "F1_STEP",
        "status": StepStatus.todo.value,
        "is_decision": False,
        "requires_document": False,
        "started_at": None,
        "completed_at": None,
        "outcome_code": None,
        "outcome_notes": None,
        "skip_reason": None,
        "version": 1,
        "phase": phase,
        "practice": practice,
    }
    values.update(attrs)
    return SimpleNamespace(**values)


def raises(fn: Any, rec: Recorder, *args: Any, **kwargs: Any) -> HTTPException:
    with pytest.raises(HTTPException) as info:
        run(fn, rec, *args, **kwargs)
    return info.value


def validations(step_id: UUID = STEP_ID) -> list[tuple]:
    return [
        ("open_blocking_issues_for_step", step_id),
        ("blocking_checklist_for_step", step_id),
    ]


def completed_event(outcome: str | None) -> tuple:
    return (
        "event",
        {
            "practice_id": PRACTICE_ID,
            "phase_id": PHASE_ID,
            "step_id": STEP_ID,
            "created_by": USER.id,
            "event_type": EventType.step_completed,
            "payload_json": {"outcome_code": outcome},
        },
    )


# --- advance_step -----------------------------------------------------------


def test_advance_step_missing_step_is_404():
    rec = Recorder(get_step=None)
    error = raises(svc.advance_step, rec, PRACTICE_ID, STEP_ID, USER)
    assert (error.status_code, error.detail) == (404, "Step not found")
    assert rec.trace == [("WorkflowRepository",), ("get_step", PRACTICE_ID, STEP_ID)]


@pytest.mark.parametrize("status", [StepStatus.done.value, StepStatus.skipped.value])
def test_advance_step_rejects_closed_status(status):
    rec = Recorder(get_step=make_step(status=status))
    error = raises(svc.advance_step, rec, PRACTICE_ID, STEP_ID, USER)
    assert (error.status_code, error.detail) == (422, "Step cannot be advanced")
    assert rec.trace[-1] == ("get_step", PRACTICE_ID, STEP_ID)


@pytest.mark.parametrize("outcome", [None, ""])
def test_advance_step_decision_requires_outcome(outcome):
    rec = Recorder(get_step=make_step(is_decision=True))
    error = raises(svc.advance_step, rec, PRACTICE_ID, STEP_ID, USER, outcome_code=outcome)
    assert (error.status_code, error.detail) == (422, "Outcome code is required")
    assert rec.trace[-1] == ("get_step", PRACTICE_ID, STEP_ID)


def test_advance_step_requires_document():
    rec = Recorder(get_step=make_step(requires_document=True), has_documents_for_step=False)
    error = raises(svc.advance_step, rec, PRACTICE_ID, STEP_ID, USER)
    assert (error.status_code, error.detail) == (422, "Document required")
    assert rec.trace[-1] == ("has_documents_for_step", STEP_ID)


def test_advance_step_blocking_issues_forbidden():
    rec = Recorder(get_step=make_step(), open_blocking_issues_for_step=[object()])
    error = raises(svc.advance_step, rec, PRACTICE_ID, STEP_ID, USER)
    assert (error.status_code, error.detail) == (403, "Blocking issues must be closed")
    assert rec.trace[-1] == ("open_blocking_issues_for_step", STEP_ID)


def test_advance_step_blocking_checklist_forbidden():
    rec = Recorder(get_step=make_step(), blocking_checklist_for_step=[object()])
    error = raises(svc.advance_step, rec, PRACTICE_ID, STEP_ID, USER)
    assert (error.status_code, error.detail) == (403, "Blocking checklist items must be checked")
    assert rec.trace[2:] == validations()


def test_advance_step_plain_completion_keeps_open_practice_and_phase():
    step = make_step(
        status=StepStatus.in_progress.value, started_at=EARLIER, requires_document=True
    )
    rec = Recorder(get_step=step, has_documents_for_step=True)
    result = run(
        svc.advance_step, rec, PRACTICE_ID, STEP_ID, USER, outcome_code="ok", outcome_notes="n"
    )
    assert result is step
    assert rec.trace == [
        ("WorkflowRepository",),
        ("get_step", PRACTICE_ID, STEP_ID),
        ("has_documents_for_step", STEP_ID),
        *validations(),
        completed_event("ok"),
        ("flush",),
    ]
    assert (step.status, step.started_at, step.completed_at) == (
        StepStatus.done.value,
        EARLIER,
        NOW,
    )
    assert (step.outcome_code, step.outcome_notes, step.version) == ("ok", "n", 2)
    assert (step.practice.status, step.practice.opened_at) == (PracticeStatus.open.value, EARLIER)
    assert (step.phase.status, step.phase.started_at) == (PhaseStatus.in_progress.value, EARLIER)


@pytest.mark.parametrize("phase_started_at", [None, EARLIER])
def test_advance_step_opens_draft_practice_and_starts_phase(phase_started_at):
    step = make_step(is_decision=True)
    step.practice.status = PracticeStatus.draft.value
    step.phase.status = PhaseStatus.not_started.value
    step.phase.started_at = phase_started_at
    rec = Recorder(get_step=step)
    run(svc.advance_step, rec, PRACTICE_ID, STEP_ID, USER, outcome_code="non_conforme")
    assert rec.trace == [
        ("WorkflowRepository",),
        ("get_step", PRACTICE_ID, STEP_ID),
        *validations(),
        (
            "event",
            {
                "practice_id": PRACTICE_ID,
                "phase_id": PHASE_ID,
                "created_by": USER.id,
                "event_type": EventType.phase_started,
            },
        ),
        completed_event("non_conforme"),
        ("flush",),
    ]
    assert (step.practice.status, step.practice.opened_at) == (PracticeStatus.open.value, NOW)
    assert step.phase.status == PhaseStatus.in_progress.value
    assert step.phase.started_at == (phase_started_at or NOW)
    assert (step.started_at, step.outcome_notes) == (NOW, None)


@pytest.mark.parametrize(
    ("code", "outcome"),
    [("F2_VERIFICA", "non_conforme"), ("F2_ALTRO", "conforme")],
)
def test_advance_step_without_auto_skip(code, outcome):
    rec = Recorder(get_step=make_step(code=code))
    run(svc.advance_step, rec, PRACTICE_ID, STEP_ID, USER, outcome_code=outcome)
    assert all(entry[0] != "auto_skip_branch" for entry in rec.trace)


def test_advance_step_conforme_verification_skips_anomaly_branch():
    branch = [
        SimpleNamespace(id=UUID(int=11), phase_id=UUID(int=21), skip_reason="r1"),
        SimpleNamespace(id=UUID(int=12), phase_id=UUID(int=22), skip_reason="r2"),
    ]
    rec = Recorder(get_step=make_step(code="F2_VERIFICA"), auto_skip_branch=branch)
    run(svc.advance_step, rec, PRACTICE_ID, STEP_ID, USER, outcome_code="conforme")
    skipped = [
        (
            "event",
            {
                "practice_id": PRACTICE_ID,
                "phase_id": item.phase_id,
                "step_id": item.id,
                "created_by": USER.id,
                "event_type": EventType.step_skipped,
                "payload_json": {"reason": item.skip_reason},
            },
        )
        for item in branch
    ]
    assert rec.trace[2:] == [
        *validations(),
        ("auto_skip_branch", PRACTICE_ID, "anomalia", "Verifica conforme - skip automatico"),
        *skipped,
        completed_event("conforme"),
        ("flush",),
    ]


# --- skip_step / reopen_step --------------------------------------------------


@pytest.mark.parametrize("fn", [svc.skip_step, svc.reopen_step])
def test_step_admin_check_runs_before_lookup(fn):
    rec = Recorder(forbidden=True)
    args = (PRACTICE_ID, STEP_ID, USER, "why")[: 4 if fn is svc.skip_step else 3]
    assert raises(fn, rec, *args).status_code == 403
    assert rec.trace == [("require_admin_like", USER.id)]


@pytest.mark.parametrize("fn", [svc.skip_step, svc.reopen_step])
def test_step_missing_is_404(fn):
    rec = Recorder(get_step=None)
    args = (PRACTICE_ID, STEP_ID, USER, "why")[: 4 if fn is svc.skip_step else 3]
    error = raises(fn, rec, *args)
    assert (error.status_code, error.detail) == (404, "Step not found")
    assert rec.trace == [
        ("require_admin_like", USER.id),
        ("WorkflowRepository",),
        ("get_step", PRACTICE_ID, STEP_ID),
    ]


def test_skip_step_requires_reason():
    rec = Recorder(get_step=make_step())
    error = raises(svc.skip_step, rec, PRACTICE_ID, STEP_ID, USER, "   ")
    assert (error.status_code, error.detail) == (422, "Skip reason is required")


def test_skip_step_marks_skipped():
    step = make_step()
    rec = Recorder(get_step=step)
    assert run(svc.skip_step, rec, PRACTICE_ID, STEP_ID, USER, "dup") is step
    assert (step.status, step.skip_reason, step.version) == (StepStatus.skipped.value, "dup", 2)
    assert rec.trace[3:] == [
        (
            "event",
            {
                "practice_id": PRACTICE_ID,
                "phase_id": PHASE_ID,
                "step_id": STEP_ID,
                "created_by": USER.id,
                "event_type": EventType.step_skipped,
                "payload_json": {"reason": "dup"},
            },
        ),
        ("flush",),
    ]


def test_reopen_step_requires_done():
    rec = Recorder(get_step=make_step(status=StepStatus.in_progress.value))
    error = raises(svc.reopen_step, rec, PRACTICE_ID, STEP_ID, USER)
    assert (error.status_code, error.detail) == (403, "Only completed steps can be reopened")


def test_reopen_step_resets_outcome():
    step = make_step(
        status=StepStatus.done.value, completed_at=NOW, outcome_code="ok", outcome_notes="n"
    )
    rec = Recorder(get_step=step)
    assert run(svc.reopen_step, rec, PRACTICE_ID, STEP_ID, USER) is step
    assert (step.status, step.completed_at, step.version) == (StepStatus.in_progress.value, None, 2)
    assert (step.outcome_code, step.outcome_notes) == (None, None)
    assert rec.trace[3:] == [
        (
            "event",
            {
                "practice_id": PRACTICE_ID,
                "phase_id": PHASE_ID,
                "step_id": STEP_ID,
                "created_by": USER.id,
                "event_type": EventType.step_reopened,
            },
        ),
        ("flush",),
    ]


# --- start_phase / complete_phase ---------------------------------------------


def make_phase(code: str, **attrs: Any) -> SimpleNamespace:
    values = {"id": PHASE_ID, "phase_code": code, "status": PhaseStatus.not_started.value}
    values.update({"started_at": None, "completed_at": None, "approved_by": None, "notes": None})
    values.update(attrs)
    return SimpleNamespace(**values)


def phase_event(event_type: EventType) -> tuple:
    payload = {"practice_id": PRACTICE_ID, "phase_id": PHASE_ID, "created_by": USER.id}
    return ("event", {**payload, "event_type": event_type})


@pytest.mark.parametrize("fn", [svc.start_phase, svc.complete_phase])
def test_phase_missing_is_404(fn):
    rec = Recorder(get_phase=None)
    error = raises(fn, rec, PRACTICE_ID, PHASE_ID, USER)
    assert (error.status_code, error.detail) == (404, "Phase not found")
    assert rec.trace == [
        ("require_admin_like", USER.id),
        ("WorkflowRepository",),
        ("get_phase", PRACTICE_ID, PHASE_ID),
    ]


@pytest.mark.parametrize(
    "phases",
    [[], [make_phase(PHASE_1, status=PhaseStatus.in_progress.value)]],
)
def test_start_phase_2_requires_completed_phase_1(phases):
    practice = SimpleNamespace(phases=phases, status=PracticeStatus.open.value)
    rec = Recorder(get_phase=make_phase(PHASE_2), practice=practice)
    error = raises(svc.start_phase, rec, PRACTICE_ID, PHASE_ID, USER)
    assert (error.status_code, error.detail) == (403, "Phase 1 must be completed")


def test_start_phase_2_moves_practice_forward():
    phase_1 = make_phase(PHASE_1, id=UUID(int=4), status=PhaseStatus.completed.value)
    practice = SimpleNamespace(
        phases=[make_phase(PHASE_2), phase_1],
        status=PracticeStatus.open.value,
        opened_at=EARLIER,
        current_phase=PHASE_1,
    )
    phase = make_phase(PHASE_2, started_at=EARLIER)
    rec = Recorder(get_phase=phase, practice=practice)
    assert run(svc.start_phase, rec, PRACTICE_ID, PHASE_ID, USER) is phase
    assert (practice.current_phase, practice.status, practice.opened_at) == (
        PHASE_2,
        PracticeStatus.open.value,
        EARLIER,
    )
    assert (phase.status, phase.started_at) == (PhaseStatus.in_progress.value, EARLIER)
    assert rec.trace[3:] == [
        ("practice.get", PRACTICE_ID),
        phase_event(EventType.phase_started),
        ("flush",),
    ]


@pytest.mark.parametrize("opened_at", [None, EARLIER])
def test_start_phase_1_opens_draft_practice(opened_at):
    practice = SimpleNamespace(
        phases=[], status=PracticeStatus.draft.value, opened_at=opened_at, current_phase=PHASE_1
    )
    phase = make_phase(PHASE_1)
    rec = Recorder(get_phase=phase, practice=practice)
    run(svc.start_phase, rec, PRACTICE_ID, PHASE_ID, USER)
    assert (practice.status, practice.opened_at) == (PracticeStatus.open.value, opened_at or NOW)
    assert (practice.current_phase, phase.started_at) == (PHASE_1, NOW)


def required(code: str, status: str, is_required: bool = True) -> SimpleNamespace:
    return SimpleNamespace(code=code, status=status, is_required=is_required)


def test_complete_phase_lists_incomplete_required_steps():
    steps = [
        required("A", StepStatus.todo.value),
        required("B", StepStatus.done.value),
        required("C", StepStatus.skipped.value),
        required("D", StepStatus.in_progress.value),
        required("E", StepStatus.todo.value, is_required=False),
    ]
    rec = Recorder(get_phase=make_phase(PHASE_1), phase_steps=steps)
    error = raises(svc.complete_phase, rec, PRACTICE_ID, PHASE_ID, USER)
    assert (error.status_code, error.detail) == (403, "Required steps incomplete: A, D")


def test_complete_phase_1_blocked_by_open_appeals():
    rec = Recorder(get_phase=make_phase(PHASE_1), phase_steps=[], appeals=[object()])
    error = raises(svc.complete_phase, rec, PRACTICE_ID, PHASE_ID, USER)
    assert (error.status_code, error.detail) == (403, "Open appeals block phase completion")
    kind, statement = rec.trace[-1]
    assert kind == "scalars"
    assert "riordino_appeals.status IN ('open', 'under_review')" in statement
    assert f"riordino_appeals.practice_id = '{PRACTICE_ID.hex}'" in statement


def test_complete_phase_blocked_by_issues():
    rec = Recorder(
        get_phase=make_phase(PHASE_2), phase_steps=[], open_blocking_issues_for_phase=[1]
    )
    error = raises(svc.complete_phase, rec, PRACTICE_ID, PHASE_ID, USER)
    assert (error.status_code, error.detail) == (403, "Blocking issues must be closed")
    assert rec.trace[3:] == [
        ("phase_steps", PHASE_ID),
        ("open_blocking_issues_for_phase", PHASE_ID),
    ]


def test_complete_phase_1_moves_practice_to_review():
    practice = SimpleNamespace(current_phase=PHASE_1, status=PracticeStatus.open.value)
    phase = make_phase(PHASE_1, status=PhaseStatus.in_progress.value)
    rec = Recorder(get_phase=phase, phase_steps=[], practice=practice)
    assert run(svc.complete_phase, rec, PRACTICE_ID, PHASE_ID, USER, "ok") is phase
    assert (phase.status, phase.completed_at, phase.approved_by, phase.notes) == (
        PhaseStatus.completed.value,
        NOW,
        USER.id,
        "ok",
    )
    assert (practice.current_phase, practice.status) == (PHASE_2, PracticeStatus.in_review.value)
    assert [entry[0] for entry in rec.trace[3:]] == [
        "phase_steps",
        "scalars",
        "open_blocking_issues_for_phase",
        "practice.get",
        "event",
        "flush",
    ]
    assert rec.trace[-2] == phase_event(EventType.phase_completed)


def test_complete_phase_2_keeps_practice_status():
    practice = SimpleNamespace(current_phase=PHASE_2, status=PracticeStatus.in_review.value)
    rec = Recorder(get_phase=make_phase(PHASE_2), phase_steps=[], practice=practice)
    run(svc.complete_phase, rec, PRACTICE_ID, PHASE_ID, USER)
    assert (practice.current_phase, practice.status) == (PHASE_2, PracticeStatus.in_review.value)
    assert all(entry[0] != "scalars" for entry in rec.trace)
