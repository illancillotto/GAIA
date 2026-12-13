from __future__ import annotations

from types import SimpleNamespace
from uuid import UUID

import pytest

from app.modules.riordino.services import practice_service
from app.modules.wiki.services.system_logic_riordino import explain_riordino_practice_state

PRACTICE_ID = UUID("00000000-0000-0000-0000-000000000377")

DRAFT = "La pratica e ancora in bozza: il workflow non e stato ancora avviato."
OPEN = "La pratica e aperta: almeno una fase o uno step operativo e in lavorazione."
IN_REVIEW = (
    "La pratica e in review: la fase 1 risulta completata e il workflow e passato alla fase 2."
)
BLOCKED = "La pratica risulta bloccata da issue blocking o da vincoli workflow non ancora risolti."
COMPLETED = "La pratica e completata: non ci sono issue o appeal aperti e la fase finale e chiusa."
ARCHIVED = "La pratica e archiviata: il workflow e terminato e la pratica e stata portata fuori dal ciclo operativo."
DEFAULT = (
    "Lo stato pratica deriva dalla combinazione di fase corrente, step completati e vincoli aperti."
)


def _issue(index: int, severity: str = "blocking", status: str = "open") -> SimpleNamespace:
    return SimpleNamespace(
        id=UUID(int=1000 + index), title=f"Issue {index}", severity=severity, status=status
    )


def _practice(status: str | None, *, blocking: bool) -> SimpleNamespace:
    issues = [_issue(1)] if blocking else []
    issues += [_issue(2, status="closed"), _issue(3, severity="high")]
    return SimpleNamespace(
        id=PRACTICE_ID,
        code="RIO-R377",
        status=status,
        current_phase="phase_2",
        steps=[],
        issues=issues,
        appeals=[],
        phases=[SimpleNamespace(phase_code="phase_1", status="completed")],
    )


def _explain(monkeypatch: pytest.MonkeyPatch, practice: SimpleNamespace, counts=(3, 2, 7)):
    calls: list[tuple[object, UUID]] = []

    def fake_get_practice_detail(db: object, practice_id: UUID):
        calls.append((db, practice_id))
        return practice, counts

    monkeypatch.setattr(practice_service, "get_practice_detail", fake_get_practice_detail)
    db = object()
    response = explain_riordino_practice_state(db, SimpleNamespace(), PRACTICE_ID)
    assert calls == [(db, PRACTICE_ID)]
    return response


@pytest.mark.parametrize(
    ("status", "blocking", "rule"),
    [
        ("draft", False, DRAFT),
        ("draft", True, DRAFT),
        ("open", False, OPEN),
        ("open", True, OPEN),
        ("in_review", False, IN_REVIEW),
        ("in_review", True, IN_REVIEW),
        ("blocked", False, BLOCKED),
        ("blocked", True, BLOCKED),
        ("completed", False, COMPLETED),
        ("completed", True, BLOCKED),
        ("archived", False, ARCHIVED),
        ("archived", True, BLOCKED),
        ("unknown", False, DEFAULT),
        ("unknown", True, BLOCKED),
        (None, False, DEFAULT),
        (None, True, BLOCKED),
    ],
)
def test_rule_text_by_status_and_blocking_issues(
    monkeypatch: pytest.MonkeyPatch, status: str | None, blocking: bool, rule: str
) -> None:
    response = _explain(monkeypatch, _practice(status, blocking=blocking))

    blocking_count = 1 if blocking else 0
    assert response.answer == (
        f"La pratica RIO-R377 e nello stato {status} in phase_2. "
        f"{rule} Step richiesti ancora aperti: 0, "
        f"issue blocking aperte: {blocking_count}, ricorsi aperti: 0, documenti: 7."
    )
    evidence = response.evidences[0]
    assert evidence.excerpt == (
        f"Pratica RIO-R377, stato {status}, fase phase_2, required_open_steps 0, "
        f"blocking_issues {blocking_count}, open_appeals 0."
    )
    assert evidence.payload["current_phase_status"] is None


def test_payload_filters_truncation_and_response_shape(monkeypatch: pytest.MonkeyPatch) -> None:
    steps = [
        SimpleNamespace(code=f"S{i}", title=f"Step {i}", is_required=True, status="todo")
        for i in range(7)
    ]
    steps += [
        SimpleNamespace(code="DONE", title="Done", is_required=True, status="done"),
        SimpleNamespace(code="SKIP", title="Skip", is_required=True, status="skipped"),
        SimpleNamespace(code="OPT", title="Optional", is_required=False, status="todo"),
        SimpleNamespace(code="PROG", title="Progress", is_required=True, status="in_progress"),
    ]
    issues = [_issue(i) for i in range(6)] + [
        _issue(90, status="closed"),
        _issue(91, severity="low"),
    ]
    appeals = [SimpleNamespace(id=UUID(int=2000 + i), status="open") for i in range(4)]
    appeals += [
        SimpleNamespace(id=UUID(int=2100), status="under_review"),
        SimpleNamespace(id=UUID(int=2101), status="under_review"),
        SimpleNamespace(id=UUID(int=2102), status="withdrawn"),
        SimpleNamespace(id=UUID(int=2103), status="resolved_accepted"),
    ]
    practice = SimpleNamespace(
        id=PRACTICE_ID,
        code="RIO-R377",
        status="open",
        current_phase="phase_1",
        steps=steps,
        issues=issues,
        appeals=appeals,
        phases=[
            SimpleNamespace(phase_code="phase_2", status="not_started"),
            SimpleNamespace(phase_code="phase_1", status="in_progress"),
            SimpleNamespace(phase_code="phase_1", status="later_duplicate"),
        ],
    )

    response = _explain(monkeypatch, practice, counts=(11, 9, 4))

    assert response.answer == (
        "La pratica RIO-R377 e nello stato open in phase_1. "
        f"{OPEN} Step richiesti ancora aperti: 8, "
        "issue blocking aperte: 6, ricorsi aperti: 6, documenti: 4."
    )
    assert response.mode == "logic"
    assert response.found is True
    assert response.sources == []
    assert [(call.tool_name, call.success, call.redacted) for call in response.tool_calls] == [
        ("explain_riordino_practice_state", True, False)
    ]
    evidence = response.evidences[0]
    assert evidence.type == "logic"
    assert evidence.label == "Spiegazione stato pratica Riordino"
    assert evidence.source_key == f"riordino.practice.logic.{PRACTICE_ID}"
    assert evidence.excerpt == (
        "Pratica RIO-R377, stato open, fase phase_1, required_open_steps 8, blocking_issues 6, open_appeals 6."
    )
    assert evidence.payload == {
        "practice_id": str(PRACTICE_ID),
        "practice_code": "RIO-R377",
        "status": "open",
        "current_phase": "phase_1",
        "current_phase_status": "in_progress",
        "required_open_steps": [
            {"code": f"S{i}", "title": f"Step {i}", "status": "todo"} for i in range(5)
        ],
        "blocking_issues": [
            {"id": str(UUID(int=1000 + i)), "title": f"Issue {i}", "status": "open"}
            for i in range(5)
        ],
        "open_appeals": [{"id": str(UUID(int=2000 + i)), "status": "open"} for i in range(4)]
        + [{"id": str(UUID(int=2100)), "status": "under_review"}],
        "issues_count": 11,
        "appeals_count": 9,
        "documents_count": 4,
    }
