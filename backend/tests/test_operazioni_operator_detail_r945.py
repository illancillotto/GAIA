"""Characterization of the WC operator routes, focused on the detail endpoint (R945)."""

import uuid
from collections.abc import Generator
from datetime import date, datetime, timedelta
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.core.security import hash_password
from app.main import app
from app.models.application_user import ApplicationUser
from app.modules.operazioni.models.fuel_cards import FuelCard
from app.modules.operazioni.models.vehicles import Vehicle, VehicleFuelLog, VehicleUsageSession
from app.modules.operazioni.models.wc_operator import WCOperator
from app.modules.operazioni.routes import operators as operators_routes

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
client = TestClient(app)
BASE = "/operazioni/operators"
T0 = datetime(2026, 3, 1, 8, 0)
MISSING_VEHICLE = uuid.UUID("00000000-0000-0000-0000-0000000009a5")


def _override_get_db() -> Generator[Session, None, None]:
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True)
def setup_database() -> Generator[None, None, None]:
    app.dependency_overrides[get_db] = _override_get_db
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


@pytest.fixture
def db() -> Generator[Session, None, None]:
    with TestingSessionLocal() as session:
        yield session


def _user(db: Session, username: str, email: str, role: str = "admin") -> ApplicationUser:
    user = ApplicationUser(
        username=username,
        email=email,
        password_hash=hash_password("secret123"),
        role=role,
        is_active=True,
        module_operazioni=True,
    )
    db.add(user)
    db.commit()
    return user


def _headers(db: Session, role: str = "admin") -> dict[str, str]:
    _user(db, f"r945-{role}", f"r945-{role}@example.local", role)
    response = client.post(
        "/auth/login", json={"username": f"r945-{role}", "password": "secret123"}
    )
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def _operator(db: Session, wc_id: int, **fields) -> WCOperator:
    operator = WCOperator(wc_id=wc_id, **fields)
    db.add(operator)
    db.commit()
    return operator


def _vehicle(db: Session, code: str, plate: str | None) -> Vehicle:
    vehicle = Vehicle(
        code=code,
        name=f"Mezzo {code}",
        plate_number=plate,
        vehicle_type="autocarro",
        current_status="available",
    )
    db.add(vehicle)
    db.commit()
    return vehicle


def _card(db: Session, pan: str, codice: str | None, operator: WCOperator | None) -> FuelCard:
    card = FuelCard(
        pan=pan,
        codice=codice,
        expires_at=date(2027, 1, 31),
        current_wc_operator_id=operator.id if operator else None,
    )
    db.add(card)
    db.commit()
    return card


def _fuel_log(db, operator, vehicle_id, user, hours, liters, cost=None, odometer=None):
    log = VehicleFuelLog(
        vehicle_id=vehicle_id,
        wc_operator_id=operator.id,
        recorded_by_user_id=user.id,
        fueled_at=T0 + timedelta(hours=hours),
        liters=Decimal(liters),
        total_cost=None if cost is None else Decimal(cost),
        odometer_km=None if odometer is None else Decimal(odometer),
        station_name=f"Stazione {hours}",
    )
    db.add(log)
    db.commit()
    return log


def _session(db, vehicle_id, user, hours, start, end, driver=None, name=None):
    item = VehicleUsageSession(
        vehicle_id=vehicle_id,
        started_by_user_id=user.id,
        actual_driver_user_id=driver,
        operator_name=name,
        started_at=T0 + timedelta(hours=hours),
        ended_at=None if end is None else T0 + timedelta(hours=hours + 1),
        start_odometer_km=Decimal(start),
        end_odometer_km=None if end is None else Decimal(end),
        status="open" if end is None else "closed",
    )
    db.add(item)
    db.commit()
    return item


def _seed_rich(db: Session, mode: str) -> dict:
    driver = _user(db, f"driver-{mode}", f"driver-{mode}@example.local", "viewer")
    fields = {"first_name": "Mario", "last_name": "Rossi"}
    if mode == "gaia":
        fields["gaia_user_id"] = driver.id
    operator = _operator(db, 10, email="mario@example.local", **fields)
    other = _operator(db, 11, first_name="Altro")
    v1 = _vehicle(db, "V1", "AA111AA")
    v2 = _vehicle(db, "V2", None)
    _card(db, "PAN-2", "B", operator)
    _card(db, "PAN-1", None, operator)
    _card(db, "PAN-0", "A", operator)
    _card(db, "PAN-9", "Z", other)
    for hour in range(9):
        _fuel_log(db, operator, v1.id if hour % 2 else v2.id, driver, hour, "10.5", "20.25", "1000")
    _fuel_log(db, operator, MISSING_VEHICLE, driver, 20, "4", None, None)
    _fuel_log(db, other, v1.id, driver, 30, "99", "1", "1")
    match = {"driver": driver.id} if mode == "gaia" else {"name": "  MARIO ROSSI "}
    _session(db, v1.id, driver, 1, "100", "150", **match)
    _session(db, v1.id, driver, 2, "150", "140", **match)
    _session(db, v1.id, driver, 3, "200", None, **match)
    _session(db, v2.id, driver, 4, "10", "40", **match)
    _session(db, MISSING_VEHICLE, driver, 5, "1", "2", **match)
    _session(db, v2.id, driver, 6, "0", "500", name="altro")
    return {"operator": operator, "v1": v1, "v2": v2}


def _detail(db: Session, operator_id, role: str = "admin"):
    return client.get(f"{BASE}/{operator_id}/detail", headers=_headers(db, role))


@pytest.mark.parametrize("mode", ["gaia", "name"])
def test_detail_serializes_stats_cards_logs_and_sessions(db: Session, mode: str) -> None:
    seeded = _seed_rich(db, mode)
    response = _detail(db, seeded["operator"].id)
    assert response.status_code == 200
    body = response.json()
    v1, v2 = seeded["v1"], seeded["v2"]
    assert body["operator"]["id"] == str(seeded["operator"].id)
    assert [card["pan"] for card in body["operator"]["current_fuel_cards"]] == [
        "PAN-0",
        "PAN-2",
        "PAN-1",
    ]
    assert body["current_fuel_cards"] == body["operator"]["current_fuel_cards"]
    assert body["current_fuel_cards"][0] == {
        "id": body["current_fuel_cards"][0]["id"],
        "codice": "A",
        "pan": "PAN-0",
        "is_blocked": False,
        "expires_at": "2027-01-31",
    }
    assert body["stats"] == {
        "fuel_cards_count": 3,
        "fuel_logs_count": 10,
        "usage_sessions_count": 5,
        "total_liters": "98.500",
        "total_fuel_cost": "182.25",
        "total_km_travelled": "81.000",
        "most_used_vehicle": {
            "vehicle_id": str(v1.id),
            "vehicle_label": "V1 · Mezzo V1 · AA111AA",
            "usage_count": 3,
            "km_travelled": "50.000",
        },
        "last_used_vehicle_label": f"Mezzo {MISSING_VEHICLE}",
    }
    logs = body["recent_fuel_logs"]
    assert len(logs) == 8
    assert logs[0] == {
        "id": logs[0]["id"],
        "vehicle_id": str(MISSING_VEHICLE),
        "vehicle_label": f"Mezzo {MISSING_VEHICLE}",
        "fueled_at": "2026-03-02T04:00:00",
        "liters": "4.000",
        "total_cost": None,
        "odometer_km": None,
        "station_name": "Stazione 20",
    }
    assert [log["vehicle_label"] for log in logs[1:3]] == [
        "V2 · Mezzo V2",
        "V1 · Mezzo V1 · AA111AA",
    ]
    assert logs[1]["total_cost"] == "20.25"
    assert logs[1]["odometer_km"] == "1000.000"
    sessions = body["recent_usage_sessions"]
    assert [(item["vehicle_label"], item["km_travelled"], item["status"]) for item in sessions] == [
        (f"Mezzo {MISSING_VEHICLE}", "1.000", "closed"),
        ("V2 · Mezzo V2", "30.000", "closed"),
        ("V1 · Mezzo V1 · AA111AA", None, "open"),
        ("V1 · Mezzo V1 · AA111AA", None, "closed"),
        ("V1 · Mezzo V1 · AA111AA", "50.000", "closed"),
    ]
    assert sessions[2]["ended_at"] is None
    assert sessions[0]["vehicle_id"] == str(MISSING_VEHICLE)
    assert v2.code == "V2"


@pytest.mark.parametrize(
    ("fields", "link_driver", "sessions"),
    [
        ({"first_name": None, "last_name": None}, False, 0),
        ({"first_name": "", "last_name": "  "}, False, 0),
        ({"first_name": "Luca", "last_name": None}, True, 0),
        ({"first_name": None, "last_name": "Bianchi"}, False, 1),
    ],
)
def test_detail_empty_and_partial_identities(db, fields, link_driver, sessions) -> None:
    driver = _user(db, "driver-empty", "driver-empty@example.local", "viewer")
    if link_driver:
        fields = {**fields, "gaia_user_id": driver.id}
    operator = _operator(db, 20, **fields)
    vehicle = _vehicle(db, "VB", "BB")
    _session(db, vehicle.id, driver, 1, "5", "5", name="bianchi")
    response = _detail(db, operator.id)
    assert response.status_code == 200
    body = response.json()
    expected_km = "0.000" if sessions else "0"
    assert body["stats"] == {
        "fuel_cards_count": 0,
        "fuel_logs_count": 0,
        "usage_sessions_count": sessions,
        "total_liters": "0",
        "total_fuel_cost": "0",
        "total_km_travelled": "0",
        "most_used_vehicle": (
            {
                "vehicle_id": str(vehicle.id),
                "vehicle_label": "VB · Mezzo VB · BB",
                "usage_count": 1,
                "km_travelled": expected_km,
            }
            if sessions
            else None
        ),
        "last_used_vehicle_label": "VB · Mezzo VB · BB" if sessions else None,
    }
    assert body["current_fuel_cards"] == []
    assert body["operator"]["current_fuel_cards"] == []
    assert body["recent_fuel_logs"] == []
    assert len(body["recent_usage_sessions"]) == sessions


def test_detail_sql_statement_order(db: Session) -> None:
    seeded = _seed_rich(db, "gaia")
    headers = _headers(db)
    statements: list[str] = []

    def _capture(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement)

    event.listen(engine, "before_cursor_execute", _capture)
    try:
        response = client.get(f"{BASE}/{seeded['operator'].id}/detail", headers=headers)
    finally:
        event.remove(engine, "before_cursor_execute", _capture)
    assert response.status_code == 200
    route_statements = statements[-10:]
    heads = [" ".join(sql.split())[:60] for sql in route_statements]
    assert [sql.split("FROM ", 1)[1].split()[0] for sql in route_statements] == [
        "wc_operator",
        "fuel_card",
        "vehicle_fuel_log",
        "vehicle",
        "vehicle_fuel_log",
        "vehicle_usage_session",
        "vehicle_usage_session",
        "vehicle_usage_session",
        "vehicle",
        "vehicle",
    ], heads
    assert "LIMIT" in route_statements[2]
    assert "GROUP BY" in route_statements[7]
    assert "IN (" in route_statements[9]


@pytest.mark.parametrize(("role", "expected"), [("viewer", 403), ("super_admin", 200)])
def test_detail_requires_admin_roles(db: Session, role: str, expected: int) -> None:
    operator = _operator(db, 30)
    response = _detail(db, operator.id, role)
    assert response.status_code == expected


def test_detail_missing_operator_is_404(db: Session) -> None:
    response = _detail(db, uuid.uuid4())
    assert response.status_code == 404
    assert response.json() == {"detail": "Operator not found"}


def test_list_filters_pagination_and_cards(db: Session) -> None:
    headers = _headers(db)
    first = _operator(db, 1, username="anna", role="capo", last_name="Bassi", enabled=True)
    second = _operator(db, 2, email="zeta@example.local", role="capo", last_name="Arru")
    _operator(db, 3, tax="TAXCODE", role="op", enabled=False)
    _card(db, "P-1", "C1", first)
    _card(db, "P-2", None, second)
    _card(db, "P-3", "C0", second)
    cases = [
        ({}, 3, ["2", "1", "3"]),
        ({"search": "ZETA"}, 1, ["2"]),
        ({"search": "taxc"}, 1, ["3"]),
        ({"role": "capo"}, 2, ["2", "1"]),
        ({"enabled": "false"}, 1, ["3"]),
        ({"page": 2, "page_size": 2}, 3, ["3"]),
        ({"search": "nessuno"}, 0, []),
    ]
    for params, total, wc_ids in cases:
        body = client.get(BASE, params=params, headers=headers).json()
        assert body["total"] == total, params
        assert [str(item["wc_id"]) for item in body["items"]] == wc_ids, params
    body = client.get(BASE, headers=headers).json()
    assert [card["pan"] for card in body["items"][0]["current_fuel_cards"]] == ["P-3", "P-2"]
    assert [card["pan"] for card in body["items"][1]["current_fuel_cards"]] == ["P-1"]
    assert body["items"][2]["current_fuel_cards"] == []


def test_list_skips_cards_detached_in_session(db: Session) -> None:
    operator = _operator(db, 1, last_name="Solo")
    card = _card(db, "P-X", "X", operator)
    card.current_wc_operator_id = None
    result = operators_routes.list_operators_endpoint(
        current_user=None, db=db, search=None, role=None, enabled=None, page=1, page_size=25
    )
    assert result.total == 1
    assert result.items[0].current_fuel_cards == []


def test_unlinked_suggestions_and_auto_link(db: Session) -> None:
    headers = _headers(db)
    by_mail = _user(db, "mail-user", "Match@Example.local", "viewer")
    by_name = _user(db, "NameUser", "other@example.local", "viewer")
    _user(db, "", "blank-username@example.local", "viewer")
    _user(db, "blank-email", "", "viewer")
    _operator(db, 1, email="match@example.local", last_name="A")
    _operator(db, 2, email="nobody@example.local", username="nameuser", last_name="B")
    _operator(db, 3, last_name="C")
    _operator(db, 4, username="ghost", last_name="D")
    _operator(db, 5, last_name="E", gaia_user_id=by_mail.id)
    body = client.get(f"{BASE}/unlinked", headers=headers).json()
    assert body["total"] == 4
    assert [
        (item["wc_id"], (item["suggested_gaia_user"] or {}).get("id")) for item in body["items"]
    ] == [(1, by_mail.id), (2, by_name.id), (3, None), (4, None)]
    assert body["items"][0]["suggested_gaia_user"] == {
        "id": by_mail.id,
        "username": "mail-user",
        "email": "Match@Example.local",
        "is_active": True,
    }
    result = client.post(f"{BASE}/auto-link-gaia", headers=headers).json()
    assert result == {"linked": 2, "already_linked": 0, "skipped": 2}
    db.expire_all()
    linked = {op.wc_id: op.gaia_user_id for op in db.query(WCOperator).all()}
    assert linked == {1: by_mail.id, 2: by_name.id, 3: None, 4: None, 5: by_mail.id}


def test_gaia_users_search(db: Session) -> None:
    headers = _headers(db)
    _user(db, "beta", "beta@example.local", "viewer")
    _user(db, "alpha", "zz@example.local", "viewer")
    all_users = client.get(f"{BASE}/gaia-users", headers=headers).json()
    assert [user["username"] for user in all_users] == ["alpha", "beta", "r945-admin"]
    found = client.get(f"{BASE}/gaia-users", params={"search": "ZZ@"}, headers=headers).json()
    assert found == [
        {"id": found[0]["id"], "username": "alpha", "email": "zz@example.local", "is_active": True}
    ]


def test_link_unlink_console_and_get(db: Session) -> None:
    headers = _headers(db)
    target = _user(db, "target", "target@example.local", "viewer")
    operator = _operator(db, 1, last_name="Link")
    _card(db, "P-L", "L", operator)
    missing = uuid.uuid4()
    url = f"{BASE}/{operator.id}"
    cases = [
        (
            "post",
            f"{BASE}/{missing}/link-gaia",
            {"gaia_user_id": target.id},
            404,
            "Operator not found",
        ),
        ("post", f"{url}/link-gaia", {"gaia_user_id": 999}, 404, "GAIA user not found"),
        ("post", f"{BASE}/{missing}/unlink-gaia", None, 404, "Operator not found"),
        (
            "patch",
            f"{BASE}/{missing}/gate-mobile-console",
            {"enabled": False},
            404,
            "Operator not found",
        ),
        ("get", f"{BASE}/{missing}", None, 404, "Operator not found"),
    ]
    for method, path, payload, code, detail in cases:
        response = client.request(method, path, json=payload, headers=headers)
        assert (response.status_code, response.json()["detail"]) == (code, detail)
    linked = client.post(f"{url}/link-gaia", json={"gaia_user_id": target.id}, headers=headers)
    assert linked.json()["gaia_user_id"] == target.id
    assert [card["pan"] for card in linked.json()["current_fuel_cards"]] == ["P-L"]
    unlinked = client.post(f"{url}/unlink-gaia", headers=headers).json()
    assert (unlinked["gaia_user_id"], len(unlinked["current_fuel_cards"])) == (None, 1)
    enabled = client.patch(
        f"{url}/gate-mobile-console", json={"enabled": True, "role": "viewer"}, headers=headers
    ).json()
    assert (enabled["gate_mobile_console_enabled"], enabled["gate_mobile_console_role"]) == (
        True,
        "viewer",
    )
    disabled = client.patch(
        f"{url}/gate-mobile-console", json={"enabled": False, "role": "viewer"}, headers=headers
    ).json()
    assert (disabled["gate_mobile_console_enabled"], disabled["gate_mobile_console_role"]) == (
        False,
        None,
    )
    fetched = client.get(url, headers=headers).json()
    assert fetched["id"] == str(operator.id)
    assert [card["pan"] for card in fetched["current_fuel_cards"]] == ["P-L"]
