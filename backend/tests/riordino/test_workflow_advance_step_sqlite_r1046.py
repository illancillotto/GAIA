"""Characterizes ``advance_step`` end to end on a synthetic SQLite database (R1046).

Every transition is pinned against real models and repository queries:
rejections (status code, detail, precedence, no side effects) and successful
completions (practice/phase/step state, events and the F2_VERIFICA auto-skip).
"""

from __future__ import annotations

import uuid
from collections.abc import Generator
from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.application_user import ApplicationUser
from app.modules.riordino.models import (
    RiordinoChecklistItem,
    RiordinoDocument,
    RiordinoIssue,
    RiordinoPhase,
    RiordinoPractice,
    RiordinoStep,
)
from app.modules.riordino.services import workflow_service as svc

NOW = datetime(2026, 3, 10, 8, 0, tzinfo=UTC)
# SQLite returns naive datetimes on reload: preserved values are seeded naive.
EARLIER = datetime(2026, 3, 1, 9, 30)
SKIP_REASON = "Verifica conforme - skip automatico"


@pytest.fixture
def db() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


@pytest.fixture
def events(monkeypatch: pytest.MonkeyPatch) -> list[dict[str, Any]]:
    recorded: list[dict[str, Any]] = []
    real_create_event = svc.create_event

    def spy(db: Session, **kwargs: Any) -> Any:
        recorded.append(kwargs)
        return real_create_event(db, **kwargs)

    monkeypatch.setattr(svc, "create_event", spy)
    monkeypatch.setattr(svc, "utcnow", lambda: NOW)
    return recorded


def seed(
    db: Session,
    *,
    practice_status: str = "open",
    opened_at: datetime | None = EARLIER,
    phase_status: str = "in_progress",
    phase_started_at: datetime | None = EARLIER,
    **step_attrs: Any,
) -> tuple[ApplicationUser, RiordinoStep]:
    user = ApplicationUser(
        username="op", email="op@example.local", password_hash="x", role="operator", is_active=True
    )
    db.add(user)
    db.flush()
    practice = RiordinoPractice(
        code="PR-1",
        title="Pratica",
        municipality="Comune",
        grid_code="G",
        lot_code="L",
        status=practice_status,
        opened_at=opened_at,
        owner_user_id=user.id,
        created_by=user.id,
    )
    db.add(practice)
    db.flush()
    phase = RiordinoPhase(
        practice_id=practice.id,
        phase_code="phase_2",
        status=phase_status,
        started_at=phase_started_at,
    )
    db.add(phase)
    db.flush()
    attrs: dict[str, Any] = {"code": "F2_STEP", "status": "todo", "version": 1}
    attrs.update(step_attrs)
    step = RiordinoStep(
        practice_id=practice.id, phase_id=phase.id, title="Step", sequence_no=1, **attrs
    )
    db.add(step)
    db.flush()
    return user, step


def add_branch_step(
    db: Session, step: RiordinoStep, code: str, branch: str, status: str
) -> RiordinoStep:
    other = RiordinoStep(
        practice_id=step.practice_id,
        phase_id=step.phase_id,
        code=code,
        title=code,
        sequence_no=9,
        status=status,
        branch=branch,
        version=1,
    )
    db.add(other)
    db.flush()
    return other


def add_document(db: Session, step: RiordinoStep, user: ApplicationUser, *, deleted: bool) -> None:
    db.add(
        RiordinoDocument(
            practice_id=step.practice_id,
            step_id=step.id,
            document_type="verbale",
            storage_path="/synthetic/doc.pdf",
            original_filename="doc.pdf",
            mime_type="application/pdf",
            file_size_bytes=1,
            uploaded_by=user.id,
            deleted_at=EARLIER if deleted else None,
        )
    )


def add_issue(
    db: Session, step: RiordinoStep, user: ApplicationUser, *, severity: str, status: str
) -> None:
    db.add(
        RiordinoIssue(
            practice_id=step.practice_id,
            step_id=step.id,
            type="t",
            category="c",
            severity=severity,
            status=status,
            title="Issue",
            opened_by=user.id,
        )
    )


def add_checklist(db: Session, step: RiordinoStep, *, is_blocking: bool, is_checked: bool) -> None:
    db.add(
        RiordinoChecklistItem(
            step_id=step.id, label="Voce", is_blocking=is_blocking, is_checked=is_checked
        )
    )


def advance(db: Session, user: ApplicationUser, step: RiordinoStep, **kwargs: Any) -> RiordinoStep:
    return svc.advance_step(db, step.practice_id, step.id, user, **kwargs)


# (id, step attrs, extras to seed, kwargs, expected status, expected detail)
REJECTIONS = [
    ("blocked", {"status": "blocked"}, [], {"outcome_code": "x"}, 422, "Step cannot be advanced"),
    ("done", {"status": "done"}, [], {"outcome_code": "x"}, 422, "Step cannot be advanced"),
    ("skipped", {"status": "skipped"}, [], {"outcome_code": "x"}, 422, "Step cannot be advanced"),
    (
        "status-before-outcome",
        {"status": "done", "is_decision": True, "requires_document": True},
        ["issue", "checklist"],
        {},
        422,
        "Step cannot be advanced",
    ),
    ("decision-none", {"is_decision": True}, [], {}, 422, "Outcome code is required"),
    (
        "decision-empty",
        {"is_decision": True},
        [],
        {"outcome_code": ""},
        422,
        "Outcome code is required",
    ),
    (
        "outcome-before-document",
        {"is_decision": True, "requires_document": True},
        ["issue"],
        {"outcome_code": ""},
        422,
        "Outcome code is required",
    ),
    ("no-document", {"requires_document": True}, [], {}, 422, "Document required"),
    (
        "deleted-document",
        {"requires_document": True},
        ["deleted_doc"],
        {},
        422,
        "Document required",
    ),
    (
        "document-before-issue",
        {"requires_document": True},
        ["issue", "checklist"],
        {},
        422,
        "Document required",
    ),
    ("blocking-issue", {}, ["issue"], {}, 403, "Blocking issues must be closed"),
    (
        "issue-before-checklist",
        {},
        ["issue", "checklist"],
        {},
        403,
        "Blocking issues must be closed",
    ),
    ("blocking-checklist", {}, ["checklist"], {}, 403, "Blocking checklist items must be checked"),
]


def add_extras(db: Session, step: RiordinoStep, user: ApplicationUser, extras: list[str]) -> None:
    for extra in extras:
        if extra == "issue":
            add_issue(db, step, user, severity="blocking", status="open")
        if extra == "checklist":
            add_checklist(db, step, is_blocking=True, is_checked=False)
        if extra == "deleted_doc":
            add_document(db, step, user, deleted=True)
    db.flush()


@pytest.mark.parametrize(
    ("step_attrs", "extras", "kwargs", "code", "detail"),
    [case[1:] for case in REJECTIONS],
    ids=[case[0] for case in REJECTIONS],
)
def test_advance_step_rejections_leave_everything_untouched(
    db, events, step_attrs, extras, kwargs, code, detail
):
    user, step = seed(
        db,
        practice_status="draft",
        opened_at=None,
        phase_status="not_started",
        phase_started_at=None,
        **step_attrs,
    )
    add_extras(db, step, user, extras)
    before = step.status

    with pytest.raises(HTTPException) as exc:
        advance(db, user, step, **kwargs)

    assert (exc.value.status_code, exc.value.detail) == (code, detail)
    assert events == []
    assert (step.status, step.version, step.completed_at, step.started_at) == (
        before,
        1,
        None,
        None,
    )
    assert (step.practice.status, step.practice.opened_at) == ("draft", None)
    assert (step.phase.status, step.phase.started_at) == ("not_started", None)


@pytest.mark.parametrize("which", ["missing", "other-practice"])
def test_advance_step_unknown_step_is_404(db, events, which):
    user, step = seed(db)
    practice_id = uuid.uuid4() if which == "other-practice" else step.practice_id
    step_id = uuid.uuid4() if which == "missing" else step.id

    with pytest.raises(HTTPException) as exc:
        svc.advance_step(db, practice_id, step_id, user)

    assert (exc.value.status_code, exc.value.detail) == (404, "Step not found")
    assert events == []


# Non-blocking evidence that must not stop the completion.
PASSING_EXTRAS = [
    (
        "live-document",
        {"requires_document": True},
        lambda db, s, u: add_document(db, s, u, deleted=False),
    ),
    (
        "closed-blocking-issue",
        {},
        lambda db, s, u: add_issue(db, s, u, severity="blocking", status="closed"),
    ),
    ("open-high-issue", {}, lambda db, s, u: add_issue(db, s, u, severity="high", status="open")),
    (
        "checked-blocking-item",
        {},
        lambda db, s, u: add_checklist(db, s, is_blocking=True, is_checked=True),
    ),
    (
        "unchecked-optional-item",
        {},
        lambda db, s, u: add_checklist(db, s, is_blocking=False, is_checked=False),
    ),
    ("decision-with-outcome", {"is_decision": True}, lambda db, s, u: None),
]


@pytest.mark.parametrize(
    ("step_attrs", "add"),
    [case[1:] for case in PASSING_EXTRAS],
    ids=[case[0] for case in PASSING_EXTRAS],
)
def test_advance_step_non_blocking_evidence_allows_completion(db, events, step_attrs, add):
    user, step = seed(db, **step_attrs)
    add(db, step, user)
    db.flush()

    assert advance(db, user, step, outcome_code="ok") is step
    assert step.status == "done"
    assert [event["event_type"].value for event in events] == ["step_completed"]


# (practice status, opened_at) -> expected (status, opened_at)
PRACTICE_CASES = [
    ("draft", None, "open", NOW),
    ("draft", EARLIER, "open", NOW),
    ("open", EARLIER, "open", EARLIER),
    ("in_review", EARLIER, "in_review", EARLIER),
    ("blocked", None, "blocked", None),
]


@pytest.mark.parametrize(("status", "opened_at", "exp_status", "exp_opened_at"), PRACTICE_CASES)
def test_advance_step_practice_transition(db, events, status, opened_at, exp_status, exp_opened_at):
    user, step = seed(db, practice_status=status, opened_at=opened_at)

    advance(db, user, step)

    assert (step.practice.status, step.practice.opened_at) == (exp_status, exp_opened_at)


# (phase status, started_at) -> expected (status, started_at, phase_started event)
PHASE_CASES = [
    ("not_started", None, "in_progress", NOW, True),
    ("not_started", EARLIER, "in_progress", EARLIER, True),
    ("in_progress", EARLIER, "in_progress", EARLIER, False),
    ("in_progress", None, "in_progress", None, False),
    ("blocked", None, "blocked", None, False),
    ("completed", EARLIER, "completed", EARLIER, False),
]


@pytest.mark.parametrize(
    ("status", "started_at", "exp_status", "exp_started_at", "started_event"), PHASE_CASES
)
def test_advance_step_phase_transition(
    db, events, status, started_at, exp_status, exp_started_at, started_event
):
    user, step = seed(db, phase_status=status, phase_started_at=started_at)

    advance(db, user, step, outcome_code="ok")

    assert (step.phase.status, step.phase.started_at) == (exp_status, exp_started_at)
    expected = []
    if started_event:
        expected.append(
            {
                "practice_id": step.practice_id,
                "phase_id": step.phase_id,
                "created_by": user.id,
                "event_type": svc.EventType.phase_started,
            }
        )
    expected.append(
        {
            "practice_id": step.practice_id,
            "phase_id": step.phase_id,
            "step_id": step.id,
            "created_by": user.id,
            "event_type": svc.EventType.step_completed,
            "payload_json": {"outcome_code": "ok"},
        }
    )
    assert events == expected


# (step status, started_at, outcome_code, outcome_notes) -> step fields after completion
STEP_CASES = [
    ("todo", None, None, None, NOW),
    ("todo", EARLIER, "esito", "note", EARLIER),
    ("in_progress", EARLIER, None, "note", EARLIER),
    ("in_progress", None, "esito", None, NOW),
]


@pytest.mark.parametrize(("status", "started_at", "outcome", "notes", "exp_started_at"), STEP_CASES)
def test_advance_step_step_fields(db, events, status, started_at, outcome, notes, exp_started_at):
    user, step = seed(
        db, status=status, started_at=started_at, version=4, outcome_code="old", outcome_notes="old"
    )

    advance(db, user, step, outcome_code=outcome, outcome_notes=notes)

    assert (
        step.status,
        step.started_at,
        step.completed_at,
        step.outcome_code,
        step.outcome_notes,
        step.version,
    ) == (
        "done",
        exp_started_at,
        NOW,
        outcome,
        notes,
        5,
    )
    assert events[-1]["payload_json"] == {"outcome_code": outcome}


# (step code, outcome) -> whether the anomaly branch is auto-skipped
AUTO_SKIP_CASES = [
    ("F2_VERIFICA", "conforme", True),
    ("F2_VERIFICA", "non_conforme", False),
    ("F2_VERIFICA", None, False),
    ("F2_ALTRO", "conforme", False),
]


@pytest.mark.parametrize(("code", "outcome", "skips"), AUTO_SKIP_CASES)
def test_advance_step_auto_skip_of_anomaly_branch(db, events, code, outcome, skips):
    user, step = seed(db, code=code)
    branch = {
        status: add_branch_step(db, step, f"F2_ANOM_{status}", "anomalia", status)
        for status in ("todo", "in_progress", "blocked", "done", "skipped")
    }
    other_branch = add_branch_step(db, step, "F2_OTHER", "altro", "todo")

    advance(db, user, step, outcome_code=outcome)

    skippable = ("todo", "in_progress", "blocked")
    for status, branch_step in branch.items():
        changed = skips and status in skippable
        assert (branch_step.status, branch_step.skip_reason, branch_step.version) == (
            ("skipped", SKIP_REASON, 2) if changed else (status, None, 1)
        )
    assert (other_branch.status, other_branch.version) == ("todo", 1)
    skipped_events = [
        event for event in events if event["event_type"] == svc.EventType.step_skipped
    ]
    expected_skipped = [branch[status] for status in skippable] if skips else []
    assert sorted(event["step_id"] for event in skipped_events) == sorted(
        item.id for item in expected_skipped
    )
    for event in skipped_events:
        assert event["payload_json"] == {"reason": SKIP_REASON}
        assert (event["practice_id"], event["phase_id"], event["created_by"]) == (
            step.practice_id,
            step.phase_id,
            user.id,
        )
    assert events[-1]["event_type"] == svc.EventType.step_completed
