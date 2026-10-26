from __future__ import annotations

from datetime import datetime
from types import SimpleNamespace
from typing import Any
from uuid import UUID

import pytest

from app.models.application_user import ApplicationUser
from app.modules.operazioni.routes import dashboard
from app.modules.wiki.services import tool_registry_operazioni_workflow as workflow

USER = ApplicationUser(id=1, username="r838", email="r838@example.test", password_hash="x")
ROW_ID = UUID("00000000-0000-4000-8000-000000000838")
CATALOG_ID = UUID("00000000-0000-4000-8000-000000000839")
VEHICLE_ID = UUID("00000000-0000-4000-8000-000000000840")
TEAM_ID = UUID("00000000-0000-4000-8000-000000000841")
SESSION_ID = UUID("00000000-0000-4000-8000-000000000842")
T1 = datetime(2026, 10, 1, 8, 30)
T2 = datetime(2026, 10, 1, 10, 0)
T3 = datetime(2026, 10, 1, 11, 15)
T4 = datetime(2026, 10, 2, 9, 0)
T5 = datetime(2026, 10, 1, 10, 5)
QUESTION = f"dettaglio {ROW_ID}"


class _MapSession:
    """Fake session: `get` returns the configured row and records model/ident order."""

    def __init__(self, rows: dict[tuple[str, object], object]) -> None:
        self.rows = rows
        self.calls: list[tuple[str, object]] = []

    def get(self, model: type, ident: object) -> object | None:
        self.calls.append((model.__name__, ident))
        return self.rows.get((model.__name__, ident))


def _assert_live(
    response: Any,
    *,
    tool_name: str,
    label: str,
    source_key: str,
    answer: str,
    excerpt: str,
    payload: dict[str, object],
) -> None:
    assert response.answer == answer
    assert response.mode == "live_data"
    assert response.found is True
    assert response.sources == []
    assert [call.tool_name for call in response.tool_calls] == [tool_name]
    assert len(response.evidences) == 1
    evidence = response.evidences[0]
    assert evidence.label == label
    assert evidence.source_key == source_key
    assert evidence.excerpt == excerpt
    assert evidence.payload == payload


EXPLAIN_CASES = [
    ("_explain_operazioni_case_status", "explain_operazioni_case_status"),
    ("_explain_operazioni_assignment_status", "explain_operazioni_assignment_status"),
    ("_explain_operazioni_maintenance_status", "explain_operazioni_maintenance_status"),
    ("_explain_operazioni_usage_session_status", "explain_operazioni_usage_session_status"),
    ("_explain_operazioni_activity_status", "explain_operazioni_activity_status"),
    (
        "_explain_operazioni_activity_approval_decision",
        "explain_operazioni_activity_approval_decision",
    ),
    ("_explain_operazioni_fuel_log_status", "explain_operazioni_fuel_log_status"),
    (
        "_explain_operazioni_unresolved_transaction_reason",
        "explain_operazioni_unresolved_transaction_reason",
    ),
]


@pytest.mark.parametrize(("handler_name", "logic_name"), EXPLAIN_CASES)
def test_explain_handlers_delegate_parsed_uuid(
    monkeypatch: pytest.MonkeyPatch, handler_name: str, logic_name: str
) -> None:
    calls: list[tuple[object, ApplicationUser, UUID]] = []
    sentinel = object()

    def fake_logic(db: object, current_user: ApplicationUser, ident: UUID) -> object:
        calls.append((db, current_user, ident))
        return sentinel

    monkeypatch.setattr(workflow, logic_name, fake_logic)
    db = object()

    result = getattr(workflow, handler_name)(db, USER, QUESTION)

    assert result is sentinel
    assert calls == [(db, USER, ROW_ID)]


PENDING_CASES = [
    (
        [{"id": "a-1", "status": "submitted"}, {"id": "a-2", "status": "in_review"}],
        (
            "Approvazioni attività Operazioni in coda: 2 elementi in review o inviati. "
            "Ultimo elemento a-1, stato submitted."
        ),
        "Pending approvals 2, first_status submitted.",
    ),
    (
        [],
        (
            "Approvazioni attività Operazioni in coda: 0 elementi in review o inviati. "
            "Ultimo elemento n/d, stato n/d."
        ),
        "Pending approvals 0, first_status n/d.",
    ),
]


@pytest.mark.parametrize(("items", "answer", "excerpt"), PENDING_CASES)
def test_pending_approvals_formats_queue(
    monkeypatch: pytest.MonkeyPatch, items: list[dict[str, str]], answer: str, excerpt: str
) -> None:
    calls: list[tuple[ApplicationUser, object]] = []

    def fake_pending(*, current_user: ApplicationUser, db: object) -> list[dict[str, str]]:
        calls.append((current_user, db))
        return items

    monkeypatch.setattr(dashboard, "pending_approvals", fake_pending)
    db = object()

    response = workflow._operazioni_pending_approvals(db, USER, "approvazioni in coda")

    _assert_live(
        response,
        tool_name="get_operazioni_pending_approvals",
        label="Coda approvazioni Operazioni",
        source_key="operazioni.dashboard.pending-approvals",
        answer=answer,
        excerpt=excerpt,
        payload={"items": items, "count": len(items)},
    )
    assert calls == [(USER, db)]


CASE_ROWS = [
    (
        {"assigned_to_user_id": 5, "assigned_team_id": "team-1", "events": [{"id": 1}, {"id": 2}]},
        "assegnato a utente 5, team team-1, eventi 2.",
        "assigned_user 5, events 2.",
    ),
    (
        {"assigned_to_user_id": None, "assigned_team_id": None, "events": []},
        "assegnato a utente n/d, team n/d, eventi 0.",
        "assigned_user None, events 0.",
    ),
]


@pytest.mark.parametrize(("variable", "answer_tail", "excerpt_tail"), CASE_ROWS)
def test_find_case_formats_route_payload(
    monkeypatch: pytest.MonkeyPatch,
    variable: dict[str, object],
    answer_tail: str,
    excerpt_tail: str,
) -> None:
    case = {
        "id": str(ROW_ID),
        "case_number": "CASE-838",
        "title": "Perdita condotta",
        "status": "open",
        **variable,
    }
    calls: list[tuple[UUID, ApplicationUser, object]] = []

    def fake_get_case(*, case_id: UUID, current_user: ApplicationUser, db: object) -> dict:
        calls.append((case_id, current_user, db))
        return case

    monkeypatch.setattr(workflow, "get_case", fake_get_case)
    db = object()

    response = workflow._find_operazioni_case_by_id(db, USER, QUESTION)

    _assert_live(
        response,
        tool_name="find_operazioni_case_by_id",
        label="Dettaglio case Operazioni",
        source_key=f"operazioni.cases.{ROW_ID}",
        answer=f"Lookup case Operazioni: CASE-838 Perdita condotta, stato open, {answer_tail}",
        excerpt=f"Case CASE-838, stato open, {excerpt_tail}",
        payload=case,
    )
    assert calls == [(ROW_ID, USER, db)]


def _activity(**overrides: object) -> SimpleNamespace:
    values: dict[str, object] = {
        "id": ROW_ID,
        "activity_catalog_id": CATALOG_ID,
        "operator_user_id": 7,
        "team_id": TEAM_ID,
        "vehicle_id": VEHICLE_ID,
        "vehicle_usage_session_id": SESSION_ID,
        "status": "approved",
        "started_at": T1,
        "ended_at": T2,
        "duration_minutes_declared": 90,
        "duration_minutes_calculated": 88,
        "text_note": "Sfalcio argini",
        "submitted_at": T5,
        "reviewed_by_user_id": 8,
        "reviewed_at": T3,
        "review_outcome": "approved",
        "review_note": "ok",
        "server_received_at": T4,
    }
    values.update(overrides)
    return SimpleNamespace(**values)


ACTIVITY_CASES = [
    (
        _activity(),
        {
            ("ActivityCatalog", CATALOG_ID): SimpleNamespace(
                code="CAT-1", name="Sfalcio", category="verde"
            ),
            ("Vehicle", VEHICLE_ID): SimpleNamespace(code="VEH-838", name="Trattore"),
            ("ApplicationUser", 7): SimpleNamespace(username="mario.rossi"),
            ("ApplicationUser", 8): SimpleNamespace(username="anna.verdi"),
            ("Team", TEAM_ID): SimpleNamespace(name="Squadra Nord"),
        },
        [
            ("OperatorActivity", ROW_ID),
            ("ActivityCatalog", CATALOG_ID),
            ("Vehicle", VEHICLE_ID),
            ("ApplicationUser", 7),
            ("ApplicationUser", 8),
            ("Team", TEAM_ID),
        ],
        (
            "Lookup attività Operazioni: Sfalcio (CAT-1), stato approved, "
            "operatore mario.rossi, mezzo VEH-838, review approved."
        ),
        f"Activity {ROW_ID}, catalog CAT-1, status approved, operator mario.rossi.",
        {
            "activity_catalog_code": "CAT-1",
            "activity_catalog_name": "Sfalcio",
            "activity_category": "verde",
            "operator_username": "mario.rossi",
            "team_id": str(TEAM_ID),
            "team_name": "Squadra Nord",
            "vehicle_id": str(VEHICLE_ID),
            "vehicle_code": "VEH-838",
            "vehicle_name": "Trattore",
            "vehicle_usage_session_id": str(SESSION_ID),
            "status": "approved",
            "ended_at": "2026-10-01T10:00:00",
            "submitted_at": "2026-10-01T10:05:00",
            "reviewed_by_user_id": 8,
            "reviewed_by_username": "anna.verdi",
            "reviewed_at": "2026-10-01T11:15:00",
            "review_outcome": "approved",
            "server_received_at": "2026-10-02T09:00:00",
        },
    ),
    (
        _activity(
            team_id=None,
            vehicle_id=None,
            vehicle_usage_session_id=None,
            status="draft",
            ended_at=None,
            submitted_at=None,
            reviewed_by_user_id=None,
            reviewed_at=None,
            review_outcome=None,
            server_received_at=None,
        ),
        {},
        [
            ("OperatorActivity", ROW_ID),
            ("ActivityCatalog", CATALOG_ID),
            ("ApplicationUser", 7),
        ],
        (
            f"Lookup attività Operazioni: Attività ({CATALOG_ID}), stato draft, "
            "operatore 7, mezzo n/d, review non presente."
        ),
        f"Activity {ROW_ID}, catalog {CATALOG_ID}, status draft, operator 7.",
        {
            "activity_catalog_code": None,
            "activity_catalog_name": None,
            "activity_category": None,
            "operator_username": None,
            "team_id": None,
            "team_name": None,
            "vehicle_id": None,
            "vehicle_code": None,
            "vehicle_name": None,
            "vehicle_usage_session_id": None,
            "status": "draft",
            "ended_at": None,
            "submitted_at": None,
            "reviewed_by_user_id": None,
            "reviewed_by_username": None,
            "reviewed_at": None,
            "review_outcome": None,
            "server_received_at": None,
        },
    ),
]


@pytest.mark.parametrize(
    ("row", "related", "calls", "answer", "excerpt", "variable"), ACTIVITY_CASES
)
def test_find_activity_formats_related_rows(
    row: SimpleNamespace,
    related: dict[tuple[str, object], object],
    calls: list[tuple[str, object]],
    answer: str,
    excerpt: str,
    variable: dict[str, object],
) -> None:
    session = _MapSession({("OperatorActivity", ROW_ID): row, **related})

    response = workflow._find_operazioni_activity_by_id(session, USER, QUESTION)

    _assert_live(
        response,
        tool_name="find_operazioni_activity_by_id",
        label="Dettaglio attività Operazioni",
        source_key=f"operazioni.activities.{ROW_ID}",
        answer=answer,
        excerpt=excerpt,
        payload={
            "id": str(ROW_ID),
            "activity_catalog_id": str(CATALOG_ID),
            "activity_catalog_code": variable["activity_catalog_code"],
            "activity_catalog_name": variable["activity_catalog_name"],
            "activity_category": variable["activity_category"],
            "operator_user_id": 7,
            "operator_username": variable["operator_username"],
            "team_id": variable["team_id"],
            "team_name": variable["team_name"],
            "vehicle_id": variable["vehicle_id"],
            "vehicle_code": variable["vehicle_code"],
            "vehicle_name": variable["vehicle_name"],
            "vehicle_usage_session_id": variable["vehicle_usage_session_id"],
            "status": variable["status"],
            "started_at": "2026-10-01T08:30:00",
            "ended_at": variable["ended_at"],
            "duration_minutes_declared": 90,
            "duration_minutes_calculated": 88,
            "text_note": "Sfalcio argini",
            "submitted_at": variable["submitted_at"],
            "reviewed_by_user_id": variable["reviewed_by_user_id"],
            "reviewed_by_username": variable["reviewed_by_username"],
            "reviewed_at": variable["reviewed_at"],
            "review_outcome": variable["review_outcome"],
            "review_note": "ok",
            "server_received_at": variable["server_received_at"],
        },
    )
    assert session.calls == calls


def test_find_maintenance_with_unresolved_type_row_uses_placeholders() -> None:
    type_id = UUID("00000000-0000-4000-8000-000000000843")
    maintenance = SimpleNamespace(
        id=ROW_ID,
        vehicle_id=VEHICLE_ID,
        maintenance_type_id=type_id,
        title="Revisione",
        description=None,
        status="scheduled",
        opened_at=T1,
        scheduled_for=T4,
        completed_at=None,
        odometer_km=None,
        supplier_name=None,
        cost_amount=None,
        notes=None,
    )
    session = _MapSession(
        {
            ("VehicleMaintenance", ROW_ID): maintenance,
            ("Vehicle", VEHICLE_ID): SimpleNamespace(code="VEH-838", name="Trattore"),
        }
    )

    response = workflow._find_operazioni_maintenance_by_id(session, USER, QUESTION)

    _assert_live(
        response,
        tool_name="find_operazioni_maintenance_by_id",
        label="Dettaglio manutenzione Operazioni",
        source_key=f"operazioni.maintenances.{ROW_ID}",
        answer=(
            "Lookup manutenzione Operazioni: Revisione, mezzo VEH-838, stato scheduled, "
            "tipo n/d, programmata 2026-10-02T09:00:00, completata no."
        ),
        excerpt=f"Maintenance {ROW_ID}, vehicle VEH-838, status scheduled, type n/d.",
        payload={
            "id": str(ROW_ID),
            "vehicle_id": str(VEHICLE_ID),
            "vehicle_code": "VEH-838",
            "vehicle_name": "Trattore",
            "maintenance_type_id": str(type_id),
            "maintenance_type_code": None,
            "maintenance_type_name": None,
            "title": "Revisione",
            "description": None,
            "status": "scheduled",
            "opened_at": "2026-10-01T08:30:00",
            "scheduled_for": "2026-10-02T09:00:00",
            "completed_at": None,
            "odometer_km": None,
            "supplier_name": None,
            "cost_amount": None,
            "notes": None,
        },
    )
    assert session.calls == [
        ("VehicleMaintenance", ROW_ID),
        ("Vehicle", VEHICLE_ID),
        ("VehicleMaintenanceType", type_id),
    ]
