from __future__ import annotations

from types import SimpleNamespace
from uuid import UUID

import pytest

from app.modules.riordino.services import practice_service
from app.modules.wiki.services.system_logic_riordino import explain_riordino_practice_state

PRACTICE_ID = UUID("00000000-0000-0000-0000-000000001032")

OPEN = "La pratica e aperta: almeno una fase o uno step operativo e in lavorazione."
BLOCKED = "La pratica risulta bloccata da issue blocking o da vincoli workflow non ancora risolti."
COMPLETED = "La pratica e completata: non ci sono issue o appeal aperti e la fase finale e chiusa."
DEFAULT = (
    "Lo stato pratica deriva dalla combinazione di fase corrente, step completati e vincoli aperti."
)


def _phase(code: str | None, status: str | None) -> SimpleNamespace:
    return SimpleNamespace(phase_code=code, status=status)


def _explain(monkeypatch: pytest.MonkeyPatch, practice: SimpleNamespace):
    def fake_get_practice_detail(db: object, practice_id: UUID):
        assert practice_id == PRACTICE_ID
        return practice, (1, 0, 4)

    monkeypatch.setattr(practice_service, "get_practice_detail", fake_get_practice_detail)
    return explain_riordino_practice_state(object(), SimpleNamespace(), PRACTICE_ID)


@pytest.mark.parametrize(
    ("status", "current_phase", "phases", "blocking", "rule", "phase_status"),
    [
        ("open", "phase_1", [], False, OPEN, None),
        ("open", "phase_1", [_phase("phase_2", "in_progress")], False, OPEN, None),
        ("open", "phase_1", [_phase("phase_1", "in_progress")], True, OPEN, "in_progress"),
        (
            "completed",
            "phase_2",
            [_phase("phase_1", "completed"), _phase("phase_2", "completed")],
            False,
            COMPLETED,
            "completed",
        ),
        (
            "completed",
            "phase_2",
            [_phase("phase_2", "first"), _phase("phase_2", "second")],
            True,
            BLOCKED,
            "first",
        ),
        ("blocked", "phase_1", [_phase("phase_1", None)], False, BLOCKED, None),
        (
            "blocked",
            "phase_1",
            [_phase("phase_1", None), _phase("phase_1", "later")],
            False,
            BLOCKED,
            None,
        ),
        ("unknown", None, [_phase(None, "untagged")], False, DEFAULT, "untagged"),
        ("unknown", None, [_phase("phase_1", "in_progress")], True, BLOCKED, None),
    ],
)
def test_practice_state_reports_status_of_first_matching_current_phase(
    monkeypatch: pytest.MonkeyPatch,
    status: str,
    current_phase: str | None,
    phases: list[SimpleNamespace],
    blocking: bool,
    rule: str,
    phase_status: str | None,
) -> None:
    issues = (
        [SimpleNamespace(id=UUID(int=7), title="Blocco", severity="blocking", status="open")]
        if blocking
        else []
    )
    practice = SimpleNamespace(
        id=PRACTICE_ID,
        code="RIO-R1032",
        status=status,
        current_phase=current_phase,
        steps=[],
        issues=issues,
        appeals=[],
        phases=phases,
    )

    response = _explain(monkeypatch, practice)

    blocking_count = 1 if blocking else 0
    assert response.answer == (
        f"La pratica RIO-R1032 e nello stato {status} in {current_phase}. "
        f"{rule} Step richiesti ancora aperti: 0, "
        f"issue blocking aperte: {blocking_count}, ricorsi aperti: 0, documenti: 4."
    )
    evidence = response.evidences[0]
    assert evidence.excerpt == (
        f"Pratica RIO-R1032, stato {status}, fase {current_phase}, "
        f"required_open_steps 0, blocking_issues {blocking_count}, open_appeals 0."
    )
    assert evidence.payload == {
        "practice_id": str(PRACTICE_ID),
        "practice_code": "RIO-R1032",
        "status": status,
        "current_phase": current_phase,
        "current_phase_status": phase_status,
        "required_open_steps": [],
        "blocking_issues": (
            [{"id": str(UUID(int=7)), "title": "Blocco", "status": "open"}] if blocking else []
        ),
        "open_appeals": [],
        "issues_count": 1,
        "appeals_count": 0,
        "documents_count": 4,
    }
