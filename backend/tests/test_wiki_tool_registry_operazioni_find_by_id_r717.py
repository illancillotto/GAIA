from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from types import SimpleNamespace
from typing import Any
from uuid import UUID

import pytest

from app.models.application_user import ApplicationUser
from app.modules.wiki.services import tool_registry_operazioni_workflow as workflow

USER = ApplicationUser(id=1, username="r717", email="r717@example.test", password_hash="x")
ROW_ID = UUID("00000000-0000-4000-8000-000000000717")
VEHICLE_ID = UUID("00000000-0000-4000-8000-000000000718")
TEAM_ID = UUID("00000000-0000-4000-8000-000000000719")
TYPE_ID = UUID("00000000-0000-4000-8000-000000000720")
SESSION_ID = UUID("00000000-0000-4000-8000-000000000721")
ACTIVITY_ID = UUID("00000000-0000-4000-8000-000000000722")
CATALOG_ID = UUID("00000000-0000-4000-8000-000000000723")
T1 = datetime(2026, 10, 1, 8, 30)
T2 = datetime(2026, 10, 2, 9, 45)
T3 = datetime(2026, 10, 3, 10, 0)
VEHICLE = SimpleNamespace(code="VEH-717", name="Autocarro R717")
OPERATOR = SimpleNamespace(username="mario.rossi")
REVIEWER = SimpleNamespace(username="anna.verdi")
TEAM = SimpleNamespace(name="Squadra Nord")
MAINTENANCE_TYPE = SimpleNamespace(code="TAG", name="Tagliando")
CATALOG = SimpleNamespace(code="CAT-1", name="Sfalcio")


class _MapSession:
    """Fake session: `get` returns the configured row and records model/ident order."""

    def __init__(self, rows: dict[tuple[str, object], object]) -> None:
        self.rows = rows
        self.calls: list[tuple[str, object]] = []

    def get(self, model: type, ident: object) -> object | None:
        self.calls.append((model.__name__, ident))
        return self.rows.get((model.__name__, ident))


def _run(handler_name: str, rows: dict[tuple[str, object], object]) -> tuple[Any, _MapSession]:
    session = _MapSession(rows)
    response = getattr(workflow, handler_name)(session, USER, f"dettaglio {ROW_ID}")
    return response, session


def _assert_detail(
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
    assert list(evidence.payload) == list(payload)


def _assignment(**overrides: object) -> SimpleNamespace:
    values: dict[str, object] = {
        "id": ROW_ID,
        "vehicle_id": VEHICLE_ID,
        "assignment_target_type": "operator",
        "operator_user_id": 7,
        "team_id": None,
        "assigned_by_user_id": 2,
        "start_at": T1,
        "end_at": None,
        "reason": "Turno",
        "notes": None,
    }
    values.update(overrides)
    return SimpleNamespace(**values)


ASSIGNMENT_CASES = [
    (
        _assignment(),
        {("Vehicle", VEHICLE_ID): VEHICLE, ("ApplicationUser", 7): OPERATOR},
        [("VehicleAssignment", ROW_ID), ("Vehicle", VEHICLE_ID), ("ApplicationUser", 7)],
        (
            "Lookup assegnazione mezzo Operazioni: mezzo VEH-717, target operatore mario.rossi, "
            "stato aperta, inizio 2026-10-01T08:30:00, fine n/d."
        ),
        f"Assignment {ROW_ID}, vehicle VEH-717, target operator, open True.",
        {
            "vehicle_code": "VEH-717",
            "vehicle_name": "Autocarro R717",
            "assignment_target_type": "operator",
            "operator_user_id": 7,
            "operator_username": "mario.rossi",
            "team_id": None,
            "team_name": None,
            "end_at": None,
            "notes": None,
            "is_open": True,
        },
    ),
    (
        _assignment(
            assignment_target_type="team",
            operator_user_id=None,
            team_id=TEAM_ID,
            end_at=T2,
            notes="chiusa",
        ),
        {("Team", TEAM_ID): TEAM},
        [("VehicleAssignment", ROW_ID), ("Vehicle", VEHICLE_ID), ("Team", TEAM_ID)],
        (
            f"Lookup assegnazione mezzo Operazioni: mezzo {VEHICLE_ID}, target team Squadra Nord, "
            "stato chiusa, inizio 2026-10-01T08:30:00, fine 2026-10-02T09:45:00."
        ),
        f"Assignment {ROW_ID}, vehicle {VEHICLE_ID}, target team, open False.",
        {
            "vehicle_code": None,
            "vehicle_name": None,
            "assignment_target_type": "team",
            "operator_user_id": None,
            "operator_username": None,
            "team_id": str(TEAM_ID),
            "team_name": "Squadra Nord",
            "end_at": "2026-10-02T09:45:00",
            "notes": "chiusa",
            "is_open": False,
        },
    ),
    (
        _assignment(operator_user_id=9),
        {("Vehicle", VEHICLE_ID): VEHICLE},
        [("VehicleAssignment", ROW_ID), ("Vehicle", VEHICLE_ID), ("ApplicationUser", 9)],
        (
            "Lookup assegnazione mezzo Operazioni: mezzo VEH-717, "
            "target operatore destinatario non risolto, "
            "stato aperta, inizio 2026-10-01T08:30:00, fine n/d."
        ),
        f"Assignment {ROW_ID}, vehicle VEH-717, target operator, open True.",
        {
            "vehicle_code": "VEH-717",
            "vehicle_name": "Autocarro R717",
            "assignment_target_type": "operator",
            "operator_user_id": 9,
            "operator_username": None,
            "team_id": None,
            "team_name": None,
            "end_at": None,
            "notes": None,
            "is_open": True,
        },
    ),
]


@pytest.mark.parametrize(
    ("row", "related", "calls", "answer", "excerpt", "variable"), ASSIGNMENT_CASES
)
def test_find_assignment_formats_related_rows(
    row: SimpleNamespace,
    related: dict[tuple[str, object], object],
    calls: list[tuple[str, object]],
    answer: str,
    excerpt: str,
    variable: dict[str, object],
) -> None:
    response, session = _run(
        "_find_operazioni_assignment_by_id", {("VehicleAssignment", ROW_ID): row, **related}
    )

    _assert_detail(
        response,
        tool_name="find_operazioni_assignment_by_id",
        label="Dettaglio assegnazione mezzo Operazioni",
        source_key=f"operazioni.assignments.{ROW_ID}",
        answer=answer,
        excerpt=excerpt,
        payload={
            "id": str(ROW_ID),
            "vehicle_id": str(VEHICLE_ID),
            "vehicle_code": variable["vehicle_code"],
            "vehicle_name": variable["vehicle_name"],
            "assignment_target_type": variable["assignment_target_type"],
            "operator_user_id": variable["operator_user_id"],
            "operator_username": variable["operator_username"],
            "team_id": variable["team_id"],
            "team_name": variable["team_name"],
            "assigned_by_user_id": 2,
            "start_at": "2026-10-01T08:30:00",
            "end_at": variable["end_at"],
            "reason": "Turno",
            "notes": variable["notes"],
            "is_open": variable["is_open"],
        },
    )
    assert session.calls == calls


def _maintenance(**overrides: object) -> SimpleNamespace:
    values: dict[str, object] = {
        "id": ROW_ID,
        "vehicle_id": VEHICLE_ID,
        "maintenance_type_id": TYPE_ID,
        "title": "Tagliando 30k",
        "description": "Cambio olio",
        "status": "completed",
        "opened_at": T1,
        "scheduled_for": T2,
        "completed_at": T3,
        "odometer_km": Decimal("30123.5"),
        "supplier_name": "Officina Rossi",
        "cost_amount": Decimal("250.40"),
        "notes": "ok",
    }
    values.update(overrides)
    return SimpleNamespace(**values)


MAINTENANCE_CASES = [
    (
        _maintenance(),
        {("Vehicle", VEHICLE_ID): VEHICLE, ("VehicleMaintenanceType", TYPE_ID): MAINTENANCE_TYPE},
        [
            ("VehicleMaintenance", ROW_ID),
            ("Vehicle", VEHICLE_ID),
            ("VehicleMaintenanceType", TYPE_ID),
        ],
        (
            "Lookup manutenzione Operazioni: Tagliando 30k, mezzo VEH-717, stato completed, "
            "tipo Tagliando, programmata 2026-10-02T09:45:00, completata 2026-10-03T10:00:00."
        ),
        f"Maintenance {ROW_ID}, vehicle VEH-717, status completed, type TAG.",
        {
            "vehicle_code": "VEH-717",
            "vehicle_name": "Autocarro R717",
            "maintenance_type_id": str(TYPE_ID),
            "maintenance_type_code": "TAG",
            "maintenance_type_name": "Tagliando",
            "status": "completed",
            "scheduled_for": "2026-10-02T09:45:00",
            "completed_at": "2026-10-03T10:00:00",
            "odometer_km": 30123.5,
            "cost_amount": 250.4,
        },
    ),
    (
        _maintenance(
            maintenance_type_id=None,
            status="open",
            scheduled_for=None,
            completed_at=None,
            odometer_km=None,
            cost_amount=None,
        ),
        {},
        [("VehicleMaintenance", ROW_ID), ("Vehicle", VEHICLE_ID)],
        (
            f"Lookup manutenzione Operazioni: Tagliando 30k, mezzo {VEHICLE_ID}, stato open, "
            "tipo n/d, programmata n/d, completata no."
        ),
        f"Maintenance {ROW_ID}, vehicle {VEHICLE_ID}, status open, type n/d.",
        {
            "vehicle_code": None,
            "vehicle_name": None,
            "maintenance_type_id": None,
            "maintenance_type_code": None,
            "maintenance_type_name": None,
            "status": "open",
            "scheduled_for": None,
            "completed_at": None,
            "odometer_km": None,
            "cost_amount": None,
        },
    ),
]


@pytest.mark.parametrize(
    ("row", "related", "calls", "answer", "excerpt", "variable"), MAINTENANCE_CASES
)
def test_find_maintenance_formats_related_rows(
    row: SimpleNamespace,
    related: dict[tuple[str, object], object],
    calls: list[tuple[str, object]],
    answer: str,
    excerpt: str,
    variable: dict[str, object],
) -> None:
    response, session = _run(
        "_find_operazioni_maintenance_by_id", {("VehicleMaintenance", ROW_ID): row, **related}
    )

    _assert_detail(
        response,
        tool_name="find_operazioni_maintenance_by_id",
        label="Dettaglio manutenzione Operazioni",
        source_key=f"operazioni.maintenances.{ROW_ID}",
        answer=answer,
        excerpt=excerpt,
        payload={
            "id": str(ROW_ID),
            "vehicle_id": str(VEHICLE_ID),
            "vehicle_code": variable["vehicle_code"],
            "vehicle_name": variable["vehicle_name"],
            "maintenance_type_id": variable["maintenance_type_id"],
            "maintenance_type_code": variable["maintenance_type_code"],
            "maintenance_type_name": variable["maintenance_type_name"],
            "title": "Tagliando 30k",
            "description": "Cambio olio",
            "status": variable["status"],
            "opened_at": "2026-10-01T08:30:00",
            "scheduled_for": variable["scheduled_for"],
            "completed_at": variable["completed_at"],
            "odometer_km": variable["odometer_km"],
            "supplier_name": "Officina Rossi",
            "cost_amount": variable["cost_amount"],
            "notes": "ok",
        },
    )
    assert session.calls == calls


def _fuel_log(**overrides: object) -> SimpleNamespace:
    values: dict[str, object] = {
        "id": ROW_ID,
        "vehicle_id": VEHICLE_ID,
        "usage_session_id": SESSION_ID,
        "recorded_by_user_id": 7,
        "fueled_at": T1,
        "liters": Decimal("55.5"),
        "total_cost": Decimal("90.4"),
        "odometer_km": Decimal("120345"),
        "station_name": "Q8 Oristano",
        "notes": "pieno",
    }
    values.update(overrides)
    return SimpleNamespace(**values)


FUEL_LOG_CASES = [
    (
        _fuel_log(),
        {("Vehicle", VEHICLE_ID): VEHICLE, ("ApplicationUser", 7): OPERATOR},
        (
            "Lookup fuel log Operazioni: mezzo VEH-717, rifornimento 2026-10-01T08:30:00, "
            "litri 55.500, costo 90.40 euro, stazione Q8 Oristano."
        ),
        f"Fuel log {ROW_ID}, vehicle VEH-717, liters 55.500, station Q8 Oristano.",
        {
            "vehicle_code": "VEH-717",
            "vehicle_name": "Autocarro R717",
            "usage_session_id": str(SESSION_ID),
            "recorded_by_username": "mario.rossi",
            "total_cost": 90.4,
            "odometer_km": 120345.0,
            "station_name": "Q8 Oristano",
        },
    ),
    (
        _fuel_log(usage_session_id=None, total_cost=None, odometer_km=None, station_name=None),
        {},
        (
            f"Lookup fuel log Operazioni: mezzo {VEHICLE_ID}, rifornimento 2026-10-01T08:30:00, "
            "litri 55.500, costo non registrato, stazione n/d."
        ),
        f"Fuel log {ROW_ID}, vehicle {VEHICLE_ID}, liters 55.500, station n/d.",
        {
            "vehicle_code": None,
            "vehicle_name": None,
            "usage_session_id": None,
            "recorded_by_username": None,
            "total_cost": None,
            "odometer_km": None,
            "station_name": None,
        },
    ),
    (
        _fuel_log(total_cost=Decimal("0"), station_name=""),
        {("Vehicle", VEHICLE_ID): VEHICLE},
        (
            "Lookup fuel log Operazioni: mezzo VEH-717, rifornimento 2026-10-01T08:30:00, "
            "litri 55.500, costo 0.00 euro, stazione n/d."
        ),
        f"Fuel log {ROW_ID}, vehicle VEH-717, liters 55.500, station n/d.",
        {
            "vehicle_code": "VEH-717",
            "vehicle_name": "Autocarro R717",
            "usage_session_id": str(SESSION_ID),
            "recorded_by_username": None,
            "total_cost": 0.0,
            "odometer_km": 120345.0,
            "station_name": "",
        },
    ),
]


@pytest.mark.parametrize(("row", "related", "answer", "excerpt", "variable"), FUEL_LOG_CASES)
def test_find_fuel_log_formats_cost_and_station(
    row: SimpleNamespace,
    related: dict[tuple[str, object], object],
    answer: str,
    excerpt: str,
    variable: dict[str, object],
) -> None:
    response, session = _run(
        "_find_operazioni_fuel_log_by_id", {("VehicleFuelLog", ROW_ID): row, **related}
    )

    _assert_detail(
        response,
        tool_name="find_operazioni_fuel_log_by_id",
        label="Dettaglio fuel log Operazioni",
        source_key=f"operazioni.fuel-logs.{ROW_ID}",
        answer=answer,
        excerpt=excerpt,
        payload={
            "id": str(ROW_ID),
            "vehicle_id": str(VEHICLE_ID),
            "vehicle_code": variable["vehicle_code"],
            "vehicle_name": variable["vehicle_name"],
            "usage_session_id": variable["usage_session_id"],
            "recorded_by_user_id": 7,
            "recorded_by_username": variable["recorded_by_username"],
            "fueled_at": "2026-10-01T08:30:00",
            "liters": 55.5,
            "total_cost": variable["total_cost"],
            "odometer_km": variable["odometer_km"],
            "station_name": variable["station_name"],
            "notes": "pieno",
        },
    )
    assert session.calls == [
        ("VehicleFuelLog", ROW_ID),
        ("Vehicle", VEHICLE_ID),
        ("ApplicationUser", 7),
    ]


APPROVAL = SimpleNamespace(
    id=ROW_ID,
    operator_activity_id=ACTIVITY_ID,
    reviewer_user_id=5,
    decision="approved",
    decision_at=T2,
    note="ok",
    payload_json={"k": 1},
)
ACTIVITY = SimpleNamespace(status="approved", activity_catalog_id=CATALOG_ID, operator_user_id=7)

APPROVAL_CASES = [
    (
        {
            ("OperatorActivity", ACTIVITY_ID): ACTIVITY,
            ("ActivityCatalog", CATALOG_ID): CATALOG,
            ("ApplicationUser", 5): REVIEWER,
            ("ApplicationUser", 7): OPERATOR,
        },
        [
            ("ActivityApproval", ROW_ID),
            ("OperatorActivity", ACTIVITY_ID),
            ("ActivityCatalog", CATALOG_ID),
            ("ApplicationUser", 5),
            ("ApplicationUser", 7),
        ],
        (
            "Lookup approvazione attività Operazioni: decisione approved, reviewer anna.verdi, "
            f"attività {ACTIVITY_ID}, catalogo CAT-1."
        ),
        f"Activity approval {ROW_ID}, decision approved, reviewer anna.verdi.",
        {
            "activity_status": "approved",
            "activity_catalog_code": "CAT-1",
            "activity_catalog_name": "Sfalcio",
            "operator_user_id": 7,
            "operator_username": "mario.rossi",
            "reviewer_username": "anna.verdi",
        },
    ),
    (
        {},
        [
            ("ActivityApproval", ROW_ID),
            ("OperatorActivity", ACTIVITY_ID),
            ("ApplicationUser", 5),
        ],
        (
            "Lookup approvazione attività Operazioni: decisione approved, reviewer 5, "
            f"attività {ACTIVITY_ID}, catalogo n/d."
        ),
        f"Activity approval {ROW_ID}, decision approved, reviewer 5.",
        {
            "activity_status": None,
            "activity_catalog_code": None,
            "activity_catalog_name": None,
            "operator_user_id": None,
            "operator_username": None,
            "reviewer_username": None,
        },
    ),
]


@pytest.mark.parametrize(("related", "calls", "answer", "excerpt", "variable"), APPROVAL_CASES)
def test_find_activity_approval_formats_related_rows(
    related: dict[tuple[str, object], object],
    calls: list[tuple[str, object]],
    answer: str,
    excerpt: str,
    variable: dict[str, object],
) -> None:
    response, session = _run(
        "_find_operazioni_activity_approval_by_id",
        {("ActivityApproval", ROW_ID): APPROVAL, **related},
    )

    _assert_detail(
        response,
        tool_name="find_operazioni_activity_approval_by_id",
        label="Dettaglio approvazione attività Operazioni",
        source_key=f"operazioni.activity-approvals.{ROW_ID}",
        answer=answer,
        excerpt=excerpt,
        payload={
            "id": str(ROW_ID),
            "operator_activity_id": str(ACTIVITY_ID),
            "activity_status": variable["activity_status"],
            "activity_catalog_code": variable["activity_catalog_code"],
            "activity_catalog_name": variable["activity_catalog_name"],
            "operator_user_id": variable["operator_user_id"],
            "operator_username": variable["operator_username"],
            "reviewer_user_id": 5,
            "reviewer_username": variable["reviewer_username"],
            "decision": "approved",
            "decision_at": "2026-10-02T09:45:00",
            "note": "ok",
            "payload_json": {"k": 1},
        },
    )
    assert session.calls == calls
