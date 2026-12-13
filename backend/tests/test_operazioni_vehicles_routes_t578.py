"""Characterization tests for the Operazioni vehicles router (T578).

HTTP tests through TestClient on a synthetic in-memory SQLite database.
They pin the CURRENT behavior, including authorization (module gate only,
no role gate) and the route-ordering shadowing of ``GET /usage-sessions``.
"""

from __future__ import annotations

import uuid
from collections.abc import Generator
from datetime import datetime
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.core.security import hash_password
from app.main import app
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.models.wc_sync_job import WCSyncJob
from app.modules.operazioni.models.fuel_cards import FuelCard
from app.modules.operazioni.models.vehicles import (
    Vehicle,
    VehicleMaintenance,
    VehicleOdometerReading,
    VehicleUsageSession,
    WCRefuelEvent,
)
from app.modules.operazioni.models.wc_operator import WCOperator
from app.modules.operazioni.routes.vehicles import (
    list_usage_sessions_endpoint,
    list_wc_refuel_events_endpoint,
)

engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
client = TestClient(app)
BASE = "/operazioni/vehicles"
MISSING = uuid.UUID("00000000-0000-0000-0000-000000000999")


def _override_get_db() -> Generator[Session, None, None]:
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True)
def _database() -> Generator[None, None, None]:
    app.dependency_overrides[get_db] = _override_get_db
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def _login(
    username: str, *, role: str = ApplicationUserRole.ADMIN.value, module: bool = True
) -> tuple[dict[str, str], int]:
    with TestingSessionLocal() as db:
        user = ApplicationUser(
            username=username,
            email=f"{username}@example.local",
            password_hash=hash_password("secret123"),
            role=role,
            is_active=True,
            module_operazioni=module,
        )
        db.add(user)
        db.commit()
        user_id = user.id
    response = client.post("/auth/login", json={"username": username, "password": "secret123"})
    return {"Authorization": f"Bearer {response.json()['access_token']}"}, user_id


@pytest.fixture
def auth() -> tuple[dict[str, str], int]:
    return _login("t578-admin")


def _add(*objs: object) -> None:
    with TestingSessionLocal(expire_on_commit=False) as db:
        db.add_all(objs)
        db.commit()


def _vehicle(code: str = "VH-T578-1", **extra: object) -> Vehicle:
    vehicle = Vehicle(
        id=uuid.uuid4(),
        code=code,
        name=f"Mezzo {code}",
        vehicle_type="auto",
        current_status="available",
        **extra,
    )
    _add(vehicle)
    return vehicle


def _session(
    vehicle_id: uuid.UUID,
    user_id: int,
    *,
    status: str = "open",
    start_km: str = "100",
    started_at: str = "2026-05-01T08:00:00",
) -> uuid.UUID:
    session = VehicleUsageSession(
        id=uuid.uuid4(),
        vehicle_id=vehicle_id,
        started_by_user_id=user_id,
        started_at=datetime.fromisoformat(started_at),
        start_odometer_km=Decimal(start_km),
        status=status,
    )
    _add(session)
    return session.id


# --- Authorization -------------------------------------------------------


def test_requires_authentication() -> None:
    assert client.get(BASE).status_code == 401


def test_requires_operazioni_module() -> None:
    headers, _ = _login("t578-nomodule", module=False)
    response = client.post(
        BASE, headers=headers, json={"code": "X", "name": "X", "vehicle_type": "auto"}
    )
    assert response.status_code == 403
    assert response.json()["detail"] == "Module access denied"


def test_viewer_with_module_can_mutate_no_role_gate() -> None:
    headers, user_id = _login("t578-viewer", role=ApplicationUserRole.VIEWER.value)
    response = client.post(
        BASE, headers=headers, json={"code": "VH-V", "name": "Viewer car", "vehicle_type": "auto"}
    )
    assert response.status_code == 201
    with TestingSessionLocal() as db:
        assert db.get(Vehicle, uuid.UUID(response.json()["id"])).created_by_user_id == user_id


# --- Vehicle CRUD --------------------------------------------------------


def test_create_list_and_get_vehicle(auth) -> None:
    headers, user_id = auth
    created = client.post(
        BASE, headers=headers, json={"code": "VH-NEW", "name": "Panda", "vehicle_type": "auto"}
    )
    assert created.status_code == 201
    body = created.json()
    assert (body["code"], body["current_status"], body["is_active"]) == (
        "VH-NEW",
        "available",
        True,
    )

    listing = client.get(f"{BASE}?page_size=1", headers=headers).json()
    assert (listing["total"], listing["page"], listing["page_size"], listing["total_pages"]) == (
        1,
        1,
        1,
        1,
    )

    fetched = client.get(f"{BASE}/{body['id']}", headers=headers)
    assert fetched.status_code == 200
    assert fetched.json()["name"] == "Panda"
    with TestingSessionLocal() as db:
        assert db.get(Vehicle, uuid.UUID(body["id"])).created_by_user_id == user_id


@pytest.mark.parametrize(
    ("method", "suffix", "payload"),
    [
        ("get", "", None),
        ("patch", "", {"name": "x"}),
        ("post", "/deactivate", None),
        ("post", "/autodoc-sync", None),
    ],
)
def test_vehicle_not_found(auth, method: str, suffix: str, payload: dict | None) -> None:
    headers, _ = auth
    response = getattr(client, method)(
        f"{BASE}/{MISSING}{suffix}", headers=headers, **({"json": payload} if payload else {})
    )
    assert response.status_code == 404
    assert response.json()["detail"] == "Vehicle not found"


def test_deactivate_vehicle_success_and_conflict(auth) -> None:
    headers, user_id = auth
    free = _vehicle("VH-FREE")
    busy = _vehicle("VH-BUSY")
    _session(busy.id, user_id)

    ok = client.post(f"{BASE}/{free.id}/deactivate", headers=headers)
    assert ok.status_code == 200
    assert (ok.json()["is_active"], ok.json()["current_status"]) == (False, "out_of_service")
    with TestingSessionLocal() as db:
        assert db.get(Vehicle, free.id).updated_by_user_id == user_id

    conflict = client.post(f"{BASE}/{busy.id}/deactivate", headers=headers)
    assert conflict.status_code == 409
    assert conflict.json()["detail"] == "Cannot deactivate vehicle with open usage session"
    with TestingSessionLocal() as db:
        assert db.get(Vehicle, busy.id).is_active is True


def test_update_vehicle_ignores_null_fields(auth) -> None:
    headers, user_id = auth
    vehicle = _vehicle(brand="Fiat")
    response = client.patch(
        f"{BASE}/{vehicle.id}", headers=headers, json={"name": "Rinominato", "brand": None}
    )
    assert response.status_code == 200
    assert (response.json()["name"], response.json()["brand"]) == ("Rinominato", "Fiat")
    with TestingSessionLocal() as db:
        assert db.get(Vehicle, vehicle.id).updated_by_user_id == user_id


# --- Autodoc -------------------------------------------------------------


def test_bulk_autodoc_sync_returns_existing_running_job(auth) -> None:
    headers, _ = auth
    _vehicle("VH-A", autodoc_url="https://example.invalid/a")
    _vehicle("VH-B")
    first = client.post(
        f"{BASE}/autodoc-sync", headers=headers, json={"only_with_autodoc_url": True}
    )
    assert first.status_code == 202
    params = first.json()["job"]["params_json"]
    assert (params["scope"], params["selected_total"], params["force_refresh"]) == (
        "single",
        1,
        False,
    )

    second = client.post(f"{BASE}/autodoc-sync", headers=headers, json={})
    assert second.json()["job"]["job_id"] == first.json()["job"]["job_id"]


def test_autodoc_status_none_then_single_vehicle_job(auth) -> None:
    headers, user_id = auth
    vehicle = _vehicle()
    status_before = client.get(f"{BASE}/autodoc-sync/status", headers=headers)
    assert status_before.status_code == 200
    assert status_before.json() is None

    queued = client.post(f"{BASE}/{vehicle.id}/autodoc-sync", headers=headers)
    assert queued.status_code == 202
    job = queued.json()["job"]
    assert job["status"] == "queued"
    assert job["params_json"] == {
        "vehicle_ids": [str(vehicle.id)],
        "only_with_autodoc_url": False,
        "force_refresh": True,
        "scope": "single",
        "selected_total": 1,
    }
    with TestingSessionLocal() as db:
        assert db.get(WCSyncJob, uuid.UUID(job["job_id"])).triggered_by == user_id

    status_after = client.get(f"{BASE}/autodoc-sync/status", headers=headers).json()
    assert status_after["job_id"] == job["job_id"]


# --- Refuel events -------------------------------------------------------


def test_refuel_events_serialization_and_matched_filters(auth) -> None:
    headers, _ = auth
    vehicle = _vehicle()
    named = WCOperator(
        id=uuid.uuid4(), wc_id=1, username="named", first_name="Mario", last_name="Rossi"
    )
    bare = WCOperator(id=uuid.uuid4(), wc_id=2, username="solo-username")
    card = FuelCard(id=uuid.uuid4(), pan="PAN-1", codice="CARD-01")
    _add(named, bare, card)
    _add(
        WCRefuelEvent(
            wc_id=10,
            vehicle_id=vehicle.id,
            wc_operator_id=named.id,
            matched_fuel_card_id=card.id,
            fueled_at=datetime.fromisoformat("2026-05-04T08:00:00"),
        ),
        WCRefuelEvent(
            wc_id=11,
            vehicle_id=MISSING,
            wc_operator_id=MISSING,
            matched_fuel_card_id=MISSING,
            fueled_at=datetime.fromisoformat("2026-05-03T08:00:00"),
        ),
        WCRefuelEvent(
            wc_id=12,
            wc_operator_id=bare.id,
            fueled_at=datetime.fromisoformat("2026-05-02T08:00:00"),
        ),
        WCRefuelEvent(
            wc_id=13,
            matched_fuel_log_id=uuid.uuid4(),
            fueled_at=datetime.fromisoformat("2026-05-01T08:00:00"),
        ),
    )

    default = client.get(f"{BASE}/refuel-events?search=", headers=headers).json()
    assert [i["wc_id"] for i in default["items"]] == [10, 11, 12]
    assert (default["total"], default["total_pages"]) == (3, 1)
    labels = [
        (i["vehicle_display_name"], i["operator_display_name"], i["fuel_card_code"])
        for i in default["items"]
    ]
    assert labels == [
        ("Mezzo VH-T578-1", "Rossi Mario", "CARD-01"),
        (None, None, None),
        (None, "solo-username", None),
    ]

    matched = client.get(f"{BASE}/refuel-events?matched=true", headers=headers).json()
    assert [i["wc_id"] for i in matched["items"]] == [13]

    searched = client.get(f"{BASE}/refuel-events?search=%2012%20", headers=headers).json()
    assert [i["wc_id"] for i in searched["items"]] == [12]

    # matched=None is not reachable over HTTP (an empty value is a 422): direct call.
    with TestingSessionLocal() as db:
        unfiltered = list_wc_refuel_events_endpoint(
            current_user=None, db=db, matched=None, search=None, page=2, page_size=3
        )
    assert ([i.wc_id for i in unfiltered.items], unfiltered.total, unfiltered.total_pages) == (
        [13],
        4,
        2,
    )


@pytest.mark.parametrize(
    ("query", "expected"), [("matched=", 422), ("page=0", 422), ("page_size=101", 422)]
)
def test_refuel_events_query_validation(auth, query: str, expected: int) -> None:
    headers, _ = auth
    assert client.get(f"{BASE}/refuel-events?{query}", headers=headers).status_code == expected


# --- Assignments ---------------------------------------------------------


def test_assignment_lifecycle(auth) -> None:
    headers, user_id = auth
    vehicle = _vehicle()
    url = f"{BASE}/{vehicle.id}/assignments"
    payload = {
        "assignment_target_type": "operator",
        "operator_user_id": user_id,
        "start_at": "2026-05-01T08:00:00",
    }

    created = client.post(url, headers=headers, json=payload)
    assert created.status_code == 201
    assert (created.json()["assigned_by_user_id"], created.json()["team_id"]) == (user_id, None)

    duplicate = client.post(url, headers=headers, json=payload)
    assert duplicate.status_code == 409
    assert duplicate.json()["detail"] == "Vehicle already has an open assignment"

    listed = client.get(url, headers=headers)
    assert [a["id"] for a in listed.json()] == [created.json()["id"]]

    missing = client.post(
        f"{url}/{MISSING}/close", headers=headers, json={"end_at": "2026-05-02T08:00:00"}
    )
    assert missing.status_code == 404
    assert missing.json()["detail"] == "Assignment not found"

    closed = client.post(
        f"{url}/{created.json()['id']}/close",
        headers=headers,
        json={"end_at": "2026-05-02T08:00:00", "notes": "fine"},
    )
    assert closed.status_code == 200
    assert closed.json()["notes"] == "fine"
    assert closed.json()["end_at"].startswith("2026-05-02T08:00:00")


# --- Usage sessions ------------------------------------------------------


def test_list_usage_sessions_route_is_shadowed_by_vehicle_detail(auth) -> None:
    """``GET /usage-sessions`` is declared after ``GET /{vehicle_id}``: the path is parsed as a UUID."""
    headers, _ = auth
    response = client.get(f"{BASE}/usage-sessions", headers=headers)
    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["path", "vehicle_id"]


@pytest.mark.parametrize(
    ("filters", "expected_starts"),
    [
        ({}, ["2026-05-02", "2026-05-01"]),
        ({"date_from": "2026-05-02T00:00:00"}, ["2026-05-02"]),
        ({"date_to": "2026-05-01T23:59:59", "status_filter": "open"}, ["2026-05-01"]),
    ],
)
def test_list_usage_sessions_endpoint_direct_call(
    auth, filters: dict, expected_starts: list[str]
) -> None:
    _, user_id = auth
    vehicle = _vehicle()
    _session(vehicle.id, user_id, started_at="2026-05-01T08:00:00")
    _session(vehicle.id, user_id, status="closed", started_at="2026-05-02T08:00:00")
    with TestingSessionLocal() as db:
        params = {
            "vehicle_id": None,
            "driver_user_id": None,
            "team_id": None,
            "status_filter": None,
            "date_from": None,
            "date_to": None,
            "page": 1,
            "page_size": 1,
        } | filters
        result = list_usage_sessions_endpoint(current_user=None, db=db, **params)
    assert result["total"] == len(expected_starts)
    assert (result["page"], result["page_size"], result["total_pages"]) == (
        1,
        1,
        len(expected_starts),
    )
    assert [s.started_at.date().isoformat() for s in result["items"]] == expected_starts[:1]


def test_usage_session_lifecycle(auth) -> None:
    headers, user_id = auth
    vehicle = _vehicle()
    start_payload = {
        "vehicle_id": str(vehicle.id),
        "started_at": "2026-05-01T08:00:00",
        "start_odometer_km": "100",
    }

    started = client.post(f"{BASE}/usage-sessions/start", headers=headers, json=start_payload)
    assert started.status_code == 201
    session_id = started.json()["id"]
    assert (started.json()["status"], started.json()["started_by_user_id"]) == ("open", user_id)

    again = client.post(f"{BASE}/usage-sessions/start", headers=headers, json=start_payload)
    assert again.status_code == 409
    assert again.json()["detail"] == "Vehicle already has an open usage session"

    fetched = client.get(f"{BASE}/usage-sessions/{session_id}", headers=headers)
    assert fetched.status_code == 200
    assert fetched.json()["id"] == session_id

    stop_url = f"{BASE}/usage-sessions/{session_id}/stop"
    backwards = client.post(
        stop_url, headers=headers, json={"ended_at": "2026-05-01T10:00:00", "end_odometer_km": "50"}
    )
    assert backwards.status_code == 409
    assert backwards.json()["detail"] == "End odometer cannot be less than start odometer"

    stop_payload = {
        "ended_at": "2026-05-01T10:00:00",
        "end_odometer_km": "150",
        "gps_source": "manual",
    }
    stopped = client.post(stop_url, headers=headers, json=stop_payload)
    assert stopped.status_code == 200
    assert stopped.json()["status"] == "closed"

    not_open = client.post(stop_url, headers=headers, json=stop_payload)
    assert not_open.status_code == 409
    assert not_open.json()["detail"] == "Session is not open"

    validated = client.post(
        f"{BASE}/usage-sessions/{session_id}/validate",
        headers=headers,
        json={"validated_at": "2026-05-01T11:00:00", "note": "ok"},
    )
    assert validated.status_code == 200
    assert validated.json()["status"] == "validated"
    with TestingSessionLocal() as db:
        assert db.get(VehicleUsageSession, uuid.UUID(session_id)).validated_by_user_id == user_id
        readings = db.scalars(select(VehicleOdometerReading)).all()
        assert [(r.odometer_km, r.source_type) for r in readings] == [
            (Decimal("150.000"), "manual")
        ]


@pytest.mark.parametrize(
    ("method", "suffix", "payload"),
    [
        ("get", "", None),
        ("post", "/stop", {"ended_at": "2026-05-01T10:00:00", "end_odometer_km": "1"}),
        ("post", "/validate", {"validated_at": "2026-05-01T10:00:00"}),
    ],
)
def test_usage_session_not_found(auth, method: str, suffix: str, payload: dict | None) -> None:
    headers, _ = auth
    response = getattr(client, method)(
        f"{BASE}/usage-sessions/{MISSING}{suffix}",
        headers=headers,
        **({"json": payload} if payload else {}),
    )
    assert response.status_code == 404
    assert response.json()["detail"] == "Session not found"


# --- Odometer, fuel logs, maintenances -----------------------------------


@pytest.mark.parametrize(
    ("resource", "payload", "user_field"),
    [
        (
            "odometer-readings",
            {"reading_at": "2026-05-01T08:00:00", "odometer_km": "1200", "source_type": "manual"},
            "recorded_by_user_id",
        ),
        (
            "fuel-logs",
            {"fueled_at": "2026-05-01T08:00:00", "liters": "40.5"},
            "recorded_by_user_id",
        ),
        ("maintenances", {"title": "Tagliando", "opened_at": "2026-05-01T08:00:00"}, None),
    ],
)
def test_vehicle_subresources_create_and_list(
    auth, resource: str, payload: dict, user_field: str | None
) -> None:
    headers, user_id = auth
    vehicle = _vehicle()
    url = f"{BASE}/{vehicle.id}/{resource}"

    created = client.post(url, headers=headers, json=payload)
    assert created.status_code == 201
    assert created.json()["vehicle_id"] == str(vehicle.id)
    if user_field:
        assert created.json()[user_field] == user_id

    listing = client.get(f"{url}?page_size=10", headers=headers)
    assert listing.status_code == 200
    body = listing.json()
    assert (body["total"], body["page"], body["page_size"], body["total_pages"]) == (1, 1, 10, 1)
    assert [i["id"] for i in body["items"]] == [created.json()["id"]]


def test_maintenance_update_and_complete(auth) -> None:
    headers, _ = auth
    vehicle = _vehicle()
    maintenance = VehicleMaintenance(
        id=uuid.uuid4(),
        vehicle_id=vehicle.id,
        title="Freni",
        status="planned",
        opened_at=datetime.fromisoformat("2026-05-01T08:00:00"),
    )
    _add(maintenance)

    updated = client.patch(
        f"{BASE}/maintenances/{maintenance.id}",
        headers=headers,
        json={"title": "Freni anteriori", "supplier_name": None},
    )
    assert updated.status_code == 200
    assert (updated.json()["title"], updated.json()["status"]) == ("Freni anteriori", "planned")

    completed = client.post(
        f"{BASE}/maintenances/{maintenance.id}/complete",
        headers=headers,
        json={"completed_at": "2026-05-03T08:00:00", "cost_amount": "120.50", "notes": "fatto"},
    )
    assert completed.status_code == 200
    body = completed.json()
    assert (body["status"], body["notes"], Decimal(body["cost_amount"])) == (
        "completed",
        "fatto",
        Decimal("120.50"),
    )


@pytest.mark.parametrize(
    ("method", "suffix", "payload"),
    [
        ("patch", "", {"title": "x"}),
        ("post", "/complete", {"completed_at": "2026-05-03T08:00:00"}),
    ],
)
def test_maintenance_not_found(auth, method: str, suffix: str, payload: dict) -> None:
    headers, _ = auth
    response = getattr(client, method)(
        f"{BASE}/maintenances/{MISSING}{suffix}", headers=headers, json=payload
    )
    assert response.status_code == 404
    assert response.json()["detail"] == "Maintenance not found"
    with TestingSessionLocal() as db:
        assert db.scalars(select(VehicleMaintenance)).all() == []
