from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from types import SimpleNamespace
from uuid import UUID

import pytest

from app.models.application_user import ApplicationUser
from app.modules.wiki.services import tool_registry_operazioni_workflow as workflow

USER = ApplicationUser(id=1, username="r809", email="r809@example.test", password_hash="x")
ROW_ID = UUID("00000000-0000-4000-8000-000000000809")
VEHICLE_ID = UUID("00000000-0000-4000-8000-000000000810")
TEAM_ID = UUID("00000000-0000-4000-8000-000000000811")
ASSIGNMENT_ID = UUID("00000000-0000-4000-8000-000000000812")
T1 = datetime(2026, 10, 1, 8, 30)
T2 = datetime(2026, 10, 1, 12, 15)
T3 = datetime(2026, 10, 2, 9, 0)
VEHICLE = SimpleNamespace(code="VEH-809", name="Pickup R809")
STARTER = SimpleNamespace(username="mario.rossi")
DRIVER = SimpleNamespace(username="anna.verdi")
TEAM = SimpleNamespace(name="Squadra Sud")
TOOL = "find_operazioni_usage_session_by_id"


class _MapSession:
    """Fake session: `get` returns the configured row and records model/ident order."""

    def __init__(self, rows: dict[tuple[str, object], object]) -> None:
        self.rows = rows
        self.calls: list[tuple[str, object]] = []

    def get(self, model: type, ident: object) -> object | None:
        self.calls.append((model.__name__, ident))
        return self.rows.get((model.__name__, ident))


def _usage_session(**overrides: object) -> SimpleNamespace:
    values: dict[str, object] = {
        "id": ROW_ID,
        "vehicle_id": VEHICLE_ID,
        "started_by_user_id": 3,
        "actual_driver_user_id": 4,
        "team_id": TEAM_ID,
        "related_assignment_id": ASSIGNMENT_ID,
        "status": "closed",
        "started_at": T1,
        "ended_at": T2,
        "start_odometer_km": Decimal("1000.5"),
        "end_odometer_km": Decimal("1042.0"),
        "route_distance_km": Decimal("41.5"),
        "engine_hours": Decimal("3.25"),
        "gps_source": "gate",
        "notes": "Giro irriguo",
        "validated_at": T3,
    }
    values.update(overrides)
    return SimpleNamespace(**values)


FULL_PAYLOAD: dict[str, object] = {
    "id": str(ROW_ID),
    "vehicle_id": str(VEHICLE_ID),
    "vehicle_code": "VEH-809",
    "vehicle_name": "Pickup R809",
    "started_by_user_id": 3,
    "started_by_username": "mario.rossi",
    "actual_driver_user_id": 4,
    "actual_driver_username": "anna.verdi",
    "team_id": str(TEAM_ID),
    "team_name": "Squadra Sud",
    "related_assignment_id": str(ASSIGNMENT_ID),
    "status": "closed",
    "started_at": "2026-10-01T08:30:00",
    "ended_at": "2026-10-01T12:15:00",
    "start_odometer_km": 1000.5,
    "end_odometer_km": 1042.0,
    "route_distance_km": 41.5,
    "engine_hours": 3.25,
    "gps_source": "gate",
    "notes": "Giro irriguo",
    "validated_at": "2026-10-02T09:00:00",
}

OPTIONALS_NONE = {
    "actual_driver_user_id": None,
    "team_id": None,
    "related_assignment_id": None,
    "status": "open",
    "ended_at": None,
    "end_odometer_km": None,
    "route_distance_km": None,
    "engine_hours": None,
    "gps_source": None,
    "notes": None,
    "validated_at": None,
}

USAGE_SESSION_CASES = [
    pytest.param(
        _usage_session(),
        {
            ("Vehicle", VEHICLE_ID): VEHICLE,
            ("ApplicationUser", 3): STARTER,
            ("ApplicationUser", 4): DRIVER,
            ("Team", TEAM_ID): TEAM,
        },
        [
            ("VehicleUsageSession", ROW_ID),
            ("Vehicle", VEHICLE_ID),
            ("ApplicationUser", 3),
            ("ApplicationUser", 4),
            ("Team", TEAM_ID),
        ],
        (
            "Lookup sessione d'uso Operazioni: mezzo VEH-809, stato closed, driver anna.verdi, "
            "avvio 2026-10-01T08:30:00, fine 2026-10-01T12:15:00."
        ),
        f"Usage session {ROW_ID}, vehicle VEH-809, status closed, driver anna.verdi.",
        FULL_PAYLOAD,
        id="all-related-rows",
    ),
    pytest.param(
        _usage_session(**OPTIONALS_NONE),
        {("ApplicationUser", 3): STARTER},
        [("VehicleUsageSession", ROW_ID), ("Vehicle", VEHICLE_ID), ("ApplicationUser", 3)],
        (
            "Lookup sessione d'uso Operazioni: "
            f"mezzo {VEHICLE_ID}, stato open, driver mario.rossi, "
            "avvio 2026-10-01T08:30:00, fine n/d."
        ),
        f"Usage session {ROW_ID}, vehicle {VEHICLE_ID}, status open, driver n/d.",
        {
            **FULL_PAYLOAD,
            "vehicle_code": None,
            "vehicle_name": None,
            "actual_driver_user_id": None,
            "actual_driver_username": None,
            "team_id": None,
            "team_name": None,
            "related_assignment_id": None,
            "status": "open",
            "ended_at": None,
            "end_odometer_km": None,
            "route_distance_km": None,
            "engine_hours": None,
            "gps_source": None,
            "notes": None,
            "validated_at": None,
        },
        id="missing-vehicle-starter-as-driver",
    ),
    pytest.param(
        _usage_session(team_id=None),
        {("Vehicle", VEHICLE_ID): VEHICLE},
        [
            ("VehicleUsageSession", ROW_ID),
            ("Vehicle", VEHICLE_ID),
            ("ApplicationUser", 3),
            ("ApplicationUser", 4),
        ],
        (
            "Lookup sessione d'uso Operazioni: mezzo VEH-809, stato closed, driver n/d, "
            "avvio 2026-10-01T08:30:00, fine 2026-10-01T12:15:00."
        ),
        f"Usage session {ROW_ID}, vehicle VEH-809, status closed, driver n/d.",
        {
            **FULL_PAYLOAD,
            "started_by_username": None,
            "actual_driver_username": None,
            "team_id": None,
            "team_name": None,
        },
        id="unresolved-users",
    ),
]


@pytest.mark.parametrize(
    ("row", "related", "calls", "answer", "excerpt", "payload"),
    USAGE_SESSION_CASES,
)
def test_find_usage_session_by_id_details(
    row: SimpleNamespace,
    related: dict[tuple[str, object], object],
    calls: list[tuple[str, object]],
    answer: str,
    excerpt: str,
    payload: dict[str, object],
) -> None:
    session = _MapSession({("VehicleUsageSession", ROW_ID): row, **related})

    response = workflow._find_operazioni_usage_session_by_id(session, USER, f"sessione {ROW_ID}")

    assert response.answer == answer
    assert response.mode == "live_data"
    assert response.found is True
    assert response.sources == []
    assert [call.tool_name for call in response.tool_calls] == [TOOL]
    assert len(response.evidences) == 1
    evidence = response.evidences[0]
    assert evidence.label == "Dettaglio sessione d'uso Operazioni"
    assert evidence.source_key == f"operazioni.usage-sessions.{ROW_ID}"
    assert evidence.excerpt == excerpt
    assert evidence.payload == payload
    assert list(evidence.payload) == list(payload)
    assert session.calls == calls
