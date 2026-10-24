"""R604: characterization of the Operazioni workflow status explainers."""

from datetime import datetime
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest

from app.models.application_user import ApplicationUser
from app.modules.operazioni.models.activities import (
    ActivityApproval,
    ActivityCatalog,
    OperatorActivity,
)
from app.modules.operazioni.models.organizational import Team
from app.modules.operazioni.models.vehicles import (
    FleetUnresolvedTransaction,
    Vehicle,
    VehicleAssignment,
    VehicleFuelLog,
    VehicleMaintenance,
    VehicleUsageSession,
)
from app.modules.wiki.services import system_logic_operazioni_workflow as workflow
from app.modules.wiki.services.logic_catalog import (
    CATALOG_OPERAZIONI_ACTIVITY_STATUS,
    CATALOG_OPERAZIONI_ASSIGNMENT_STATUS,
)

START = datetime(2026, 5, 27, 8, 0, 0)
END = datetime(2026, 5, 27, 9, 20, 0)
ACTIVITY_FALLBACK = "Lo stato attività deriva dalla combinazione di avvio, stop, invio review ed esito della review."


class FakeDb:
    def __init__(self, rows: dict[tuple[type, object], object] | None = None) -> None:
        self.rows = rows or {}
        self.calls: list[tuple[type, object]] = []

    def get(self, model: type, key: object) -> object | None:
        self.calls.append((model, key))
        return self.rows.get((model, key))


def _evidence(response):
    assert response.mode == "logic"
    assert len(response.evidences) == 1
    return response.evidences[0]


NOT_FOUND_CASES = [
    (
        workflow.explain_operazioni_assignment_status,
        VehicleAssignment,
        "Non ho trovato nessuna assegnazione mezzo con questo identificativo.",
        "Assegnazione mezzo non trovata",
        "operazioni.assignments.{id}",
        "Assignment {id} non presente nel dominio Operazioni.",
        "assignment_id",
    ),
    (
        workflow.explain_operazioni_maintenance_status,
        VehicleMaintenance,
        "Non ho trovato nessuna manutenzione con questo identificativo.",
        "Manutenzione non trovata",
        "operazioni.maintenances.{id}",
        "Maintenance {id} non presente nel dominio Operazioni.",
        "maintenance_id",
    ),
    (
        workflow.explain_operazioni_usage_session_status,
        VehicleUsageSession,
        "Non ho trovato nessuna sessione d'uso con questo identificativo.",
        "Sessione d'uso non trovata",
        "operazioni.usage-sessions.{id}",
        "Usage session {id} non presente nel dominio Operazioni.",
        "session_id",
    ),
    (
        workflow.explain_operazioni_activity_status,
        OperatorActivity,
        "Non ho trovato nessuna attività Operazioni con questo identificativo.",
        "Attività Operazioni non trovata",
        "operazioni.activities.{id}",
        "Activity {id} non presente nel dominio Operazioni.",
        "activity_id",
    ),
    (
        workflow.explain_operazioni_activity_approval_decision,
        ActivityApproval,
        None,
        None,
        None,
        None,
        "approval_id",
    ),
    (
        workflow.explain_operazioni_fuel_log_status,
        VehicleFuelLog,
        None,
        None,
        None,
        None,
        "fuel_log_id",
    ),
    (
        workflow.explain_operazioni_unresolved_transaction_reason,
        FleetUnresolvedTransaction,
        None,
        None,
        None,
        None,
        "unresolved_id",
    ),
]


@pytest.mark.parametrize(
    ("explainer", "model", "answer", "label", "source_key", "excerpt", "payload_key"),
    NOT_FOUND_CASES,
)
def test_explainers_report_missing_records(
    explainer, model, answer, label, source_key, excerpt, payload_key
) -> None:
    record_id = uuid4()
    db = FakeDb()

    response = explainer(db, SimpleNamespace(), record_id)

    evidence = _evidence(response)
    assert db.calls == [(model, record_id)]
    assert evidence.payload == {payload_key: str(record_id)}
    assert response.tool_calls[0].tool_name == explainer.__name__
    if answer is not None:
        assert response.answer == answer
        assert evidence.label == label
        assert evidence.source_key == source_key.format(id=record_id)
        assert evidence.excerpt == excerpt.format(id=record_id)


def test_case_status_uses_case_snapshot_and_fallback(monkeypatch: pytest.MonkeyPatch) -> None:
    case_id = uuid4()
    snapshot = {
        "id": case_id,
        "case_number": "CASE-1",
        "status": "unknown_status",
        "assigned_to_user_id": None,
        "assigned_team_id": "team-9",
        "acknowledged_at": None,
        "started_at": None,
        "resolved_at": None,
        "closed_at": None,
        "events": list(range(7)),
    }
    monkeypatch.setattr(workflow, "get_case", lambda **kwargs: snapshot)

    response = workflow.explain_operazioni_case_status(object(), object(), case_id)

    evidence = _evidence(response)
    assert response.answer == (
        "Il case CASE-1 e nello stato unknown_status. Lo stato del case deriva dagli eventi di assegnazione, "
        "presa in carico, risoluzione e chiusura. Assegnato a utente n/d, team team-9, eventi registrati: 7."
    )
    assert evidence.label == "Spiegazione stato case Operazioni"
    assert (
        evidence.excerpt
        == "Case CASE-1, stato unknown_status, assigned_user None, assigned_team team-9, events 7."
    )
    assert evidence.payload["events"] == [0, 1, 2, 3, 4]
    assert evidence.payload["events_count"] == 7


# ---------------------------------------------------------------- activity


def _activity_db(*, status: str, catalog: bool, vehicle: str, operator: bool, ended: bool):
    activity = SimpleNamespace(
        id=uuid4(),
        activity_catalog_id=uuid4(),
        vehicle_id=None if vehicle == "none" else uuid4(),
        operator_user_id=uuid4(),
        status=status,
        started_at=START,
        ended_at=END if ended else None,
    )
    rows: dict[tuple[type, object], object] = {(OperatorActivity, activity.id): activity}
    if catalog:
        rows[(ActivityCatalog, activity.activity_catalog_id)] = SimpleNamespace(
            code="SOPR", name="Sopralluogo"
        )
    if vehicle == "found":
        rows[(Vehicle, activity.vehicle_id)] = SimpleNamespace(code="VEH-1")
    if operator:
        rows[(ApplicationUser, activity.operator_user_id)] = SimpleNamespace(username="mario")
    return FakeDb(rows), activity


ACTIVITY_CASES = [
    pytest.param("submitted", True, "found", True, True, id="known-full"),
    pytest.param("weird", True, "found", True, True, id="unknown-status"),
    pytest.param("draft", False, "none", False, False, id="known-all-missing"),
    pytest.param("weird", False, "missing", False, False, id="unknown-all-missing"),
    pytest.param("approved", True, "missing", True, False, id="vehicle-id-without-row"),
]


@pytest.mark.parametrize(("status", "catalog", "vehicle", "operator", "ended"), ACTIVITY_CASES)
def test_activity_status_texts(
    status: str, catalog: bool, vehicle: str, operator: bool, ended: bool
) -> None:
    db, activity = _activity_db(
        status=status, catalog=catalog, vehicle=vehicle, operator=operator, ended=ended
    )

    response = workflow.explain_operazioni_activity_status(db, SimpleNamespace(), activity.id)

    evidence = _evidence(response)
    expected_calls = [
        (OperatorActivity, activity.id),
        (ActivityCatalog, activity.activity_catalog_id),
    ]
    if vehicle != "none":
        expected_calls.append((Vehicle, activity.vehicle_id))
    expected_calls.append((ApplicationUser, activity.operator_user_id))
    assert db.calls == expected_calls

    explanation = CATALOG_OPERAZIONI_ACTIVITY_STATUS.get(status)
    rule = explanation.answer_template if explanation is not None else ACTIVITY_FALLBACK
    catalog_name = "Sopralluogo" if catalog else str(activity.activity_catalog_id)
    catalog_code = "SOPR" if catalog else str(activity.activity_catalog_id)
    operator_text = "mario" if operator else str(activity.operator_user_id)
    vehicle_text = {"found": "VEH-1", "none": "n/d", "missing": str(activity.vehicle_id)}[vehicle]
    end_text = END.isoformat() if ended else "non registrata"
    assert response.answer == (
        f"L'attività {activity.id} {catalog_name} è nello stato {status}. {rule} Operatore {operator_text}, "
        f"mezzo {vehicle_text}, inizio {START.isoformat()}, fine {end_text}."
    )
    if explanation is not None:
        assert evidence.label == explanation.label
        assert evidence.excerpt == explanation.excerpt
    else:
        assert evidence.label == "Spiegazione stato attività Operazioni"
        assert (
            evidence.excerpt == f"Activity {activity.id}, catalog {catalog_code}, status {status}."
        )
    assert evidence.source_key == f"operazioni.activities.logic.{activity.id}"
    assert response.tool_calls[0].tool_name == "explain_operazioni_activity_status"
    assert evidence.payload == {
        "activity_id": str(activity.id),
        "activity_catalog_code": "SOPR" if catalog else None,
        "vehicle_code": "VEH-1" if vehicle == "found" else None,
        "operator_username": "mario" if operator else None,
        "status": status,
    }


# -------------------------------------------------------------- assignment


def _assignment_db(*, target_type: str, operator: str, team: str, vehicle: bool, closed: bool):
    assignment = SimpleNamespace(
        id=uuid4(),
        vehicle_id=uuid4(),
        operator_user_id=None if operator == "none" else uuid4(),
        team_id=None if team == "none" else uuid4(),
        assignment_target_type=target_type,
        start_at=START,
        end_at=END if closed else None,
    )
    rows: dict[tuple[type, object], object] = {(VehicleAssignment, assignment.id): assignment}
    if vehicle:
        rows[(Vehicle, assignment.vehicle_id)] = SimpleNamespace(code="VEH-2")
    if operator == "found":
        rows[(ApplicationUser, assignment.operator_user_id)] = SimpleNamespace(username="luigi")
    if team == "found":
        rows[(Team, assignment.team_id)] = SimpleNamespace(name="Squadra A")
    return FakeDb(rows), assignment


ASSIGNMENT_CASES = [
    pytest.param("operator", "found", "none", True, False, id="open-operator"),
    pytest.param("operator", "found", "found", True, True, id="closed-operator-with-team"),
    pytest.param("team", "none", "found", True, False, id="open-team"),
    pytest.param("team", "missing", "found", False, True, id="closed-team-missing-operator-row"),
    pytest.param("other", "none", "none", False, False, id="open-other-target-unresolved"),
    pytest.param("other", "missing", "missing", True, True, id="closed-other-target-missing-rows"),
]


@pytest.mark.parametrize(("target_type", "operator", "team", "vehicle", "closed"), ASSIGNMENT_CASES)
def test_assignment_status_texts(
    target_type: str, operator: str, team: str, vehicle: bool, closed: bool
) -> None:
    db, assignment = _assignment_db(
        target_type=target_type, operator=operator, team=team, vehicle=vehicle, closed=closed
    )

    response = workflow.explain_operazioni_assignment_status(db, SimpleNamespace(), assignment.id)

    evidence = _evidence(response)
    expected_calls: list[tuple[type, UUID]] = [
        (VehicleAssignment, assignment.id),
        (Vehicle, assignment.vehicle_id),
    ]
    if operator != "none":
        expected_calls.append((ApplicationUser, assignment.operator_user_id))
    if team != "none":
        expected_calls.append((Team, assignment.team_id))
    assert db.calls == expected_calls

    kind = target_type if target_type in {"operator", "team"} else "operator"
    explanation = CATALOG_OPERAZIONI_ASSIGNMENT_STATUS[f"{'closed' if closed else 'open'}_{kind}"]
    target_word = "operatore" if target_type == "operator" else "team"
    if operator == "found":
        target_label = "luigi"
    elif team == "found":
        target_label = "Squadra A"
    else:
        target_label = "destinatario non risolto"
    vehicle_text = "VEH-2" if vehicle else str(assignment.vehicle_id)
    state_text = "chiusa" if closed else "aperta"
    end_text = END.isoformat() if closed else "non registrata"
    assert response.answer == (
        f"L'assegnazione {assignment.id} del mezzo {vehicle_text} e {state_text} verso {target_word} {target_label}. "
        f"{explanation.answer_template} Inizio {START.isoformat()}, fine {end_text}."
    )
    assert evidence.label == explanation.label
    assert evidence.excerpt == explanation.excerpt
    assert evidence.source_key == f"operazioni.assignments.logic.{assignment.id}"
    assert response.tool_calls[0].tool_name == "explain_operazioni_assignment_status"
    assert evidence.payload == {
        "assignment_id": str(assignment.id),
        "vehicle_code": "VEH-2" if vehicle else None,
        "assignment_target_type": target_type,
        "operator_username": "luigi" if operator == "found" else None,
        "team_name": "Squadra A" if team == "found" else None,
        "is_open": not closed,
        "start_at": START.isoformat(),
        "end_at": END.isoformat() if closed else None,
    }
