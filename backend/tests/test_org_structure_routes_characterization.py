"""Characterization of the org-structure admin routes (synthetic SQLite only)."""

from __future__ import annotations

import uuid
from collections.abc import Generator
from dataclasses import dataclass, field
from typing import Any

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import get_db
from app.core.security import hash_password
from app.db.base import Base
from app.main import app
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.modules.accessi.org_structure import OrgStructureAssignment
from app.modules.accessi.routes import org_structure as routes
from app.modules.accessi.wc_org_charts import WCOrgChart, WCOrgChartEntry
from app.modules.operazioni.models.wc_operator import WCOperator

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
client = TestClient(app)


def override_get_db() -> Generator[Session, None, None]:
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True)
def setup_database() -> Generator[None, None, None]:
    app.dependency_overrides[get_db] = override_get_db
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def create_user(
    username: str,
    role: str = ApplicationUserRole.VIEWER.value,
    *,
    is_active: bool = True,
    module_accessi: bool = True,
    full_name: str | None = None,
) -> ApplicationUser:
    db = TestingSessionLocal()
    user = ApplicationUser(
        username=username,
        email=f"{username}@example.local",
        full_name=full_name,
        password_hash=hash_password("secret123"),
        role=role,
        is_active=is_active,
        module_accessi=module_accessi,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    db.close()
    return user


def auth_headers(username: str) -> dict[str, str]:
    response = client.post("/auth/login", json={"username": username, "password": "secret123"})
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def add_operator(db: Session, wc_id: int, gaia_user_id: int | None, role: str | None) -> WCOperator:
    operator = WCOperator(
        wc_id=wc_id, username=f"wc{wc_id}", role=role, enabled=True, gaia_user_id=gaia_user_id
    )
    db.add(operator)
    db.flush()
    return operator


def add_chart(db: Session, wc_id: int, name: str, operator_ids: list[uuid.UUID | None]) -> None:
    chart = WCOrgChart(wc_id=wc_id, chart_type="area", name=name)
    db.add(chart)
    db.flush()
    for index, operator_id in enumerate(operator_ids):
        db.add(
            WCOrgChartEntry(
                org_chart_id=chart.id, wc_id=wc_id * 100 + index, wc_operator_id=operator_id
            )
        )
    db.flush()


# --- authorization -----------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("role", "module_accessi", "expected_status"),
    [
        (ApplicationUserRole.ADMIN.value, True, 200),
        (ApplicationUserRole.SUPER_ADMIN.value, False, 200),
        (ApplicationUserRole.ADMIN.value, False, 403),
        (ApplicationUserRole.VIEWER.value, True, 403),
        (ApplicationUserRole.OPERATOR.value, True, 403),
    ],
)
def test_bootstrap_authorization(role: str, module_accessi: bool, expected_status: int) -> None:
    create_user("caller", role, module_accessi=module_accessi)
    response = client.post("/admin/org-structure/bootstrap", headers=auth_headers("caller"))
    assert response.status_code == expected_status
    if expected_status == 200:
        assert response.json() == {"created": 0, "updated": 0, "skipped": 0}


def test_bootstrap_requires_authentication() -> None:
    assert client.post("/admin/org-structure/bootstrap").status_code == 401


# --- bootstrap ---------------------------------------------------------------------------------


@dataclass(frozen=True)
class BootstrapCase:
    name: str
    operator_role: str | None
    existing: dict[str, Any] | None
    chart_names: tuple[str, ...]
    expected_counter: str
    expected: dict[str, Any] = field(default_factory=dict)


FILLED = {
    "title": "Titolo",
    "source_wc_role": "Ruolo",
    "source_chart_summary": "Area A",
    "link_operator": True,
}
EMPTY = {
    "title": None,
    "source_wc_role": None,
    "source_chart_summary": None,
    "link_operator": False,
}

BOOTSTRAP_CASES = [
    BootstrapCase(
        "create_without_chart",
        "Operatore",
        None,
        (),
        "created",
        {"title": "Operatore", "source_wc_role": "Operatore", "source_chart_summary": None},
    ),
    BootstrapCase(
        "create_with_empty_role_and_charts",
        "",
        None,
        ("Zeta", "Alfa"),
        "created",
        {"title": "", "source_wc_role": "", "source_chart_summary": "Alfa · Zeta"},
    ),
    BootstrapCase(
        "create_with_null_role",
        None,
        None,
        ("Area A",),
        "created",
        {"title": None, "source_wc_role": None, "source_chart_summary": "Area A"},
    ),
    BootstrapCase(
        "fill_every_empty_field",
        "Operatore",
        EMPTY,
        ("Area B",),
        "updated",
        {
            "title": "Operatore",
            "source_wc_role": "Operatore",
            "source_chart_summary": "Area B",
            "linked": True,
        },
    ),
    BootstrapCase(
        "untouched_when_already_filled",
        "Operatore",
        FILLED,
        ("Area A",),
        "skipped",
        {
            "title": "Titolo",
            "source_wc_role": "Ruolo",
            "source_chart_summary": "Area A",
            "linked": False,
        },
    ),
    BootstrapCase(
        "chart_change_only",
        "Operatore",
        FILLED,
        ("Area C",),
        "updated",
        {
            "title": "Titolo",
            "source_wc_role": "Ruolo",
            "source_chart_summary": "Area C",
            "linked": False,
        },
    ),
    BootstrapCase(
        "missing_chart_keeps_previous_summary",
        "Operatore",
        FILLED,
        (),
        "skipped",
        {
            "title": "Titolo",
            "source_wc_role": "Ruolo",
            "source_chart_summary": "Area A",
            "linked": False,
        },
    ),
    BootstrapCase(
        "link_operator_only_with_null_role",
        None,
        {**EMPTY, "source_chart_summary": "Area A"},
        (),
        "updated",
        {"title": None, "source_wc_role": None, "source_chart_summary": "Area A", "linked": True},
    ),
    BootstrapCase(
        "empty_role_does_not_fill",
        "",
        {**FILLED, "title": "", "source_wc_role": ""},
        ("Area A",),
        "skipped",
        {"title": "", "source_wc_role": "", "source_chart_summary": "Area A", "linked": False},
    ),
    BootstrapCase(
        "fill_source_role_only",
        "Operatore",
        {**FILLED, "source_wc_role": ""},
        ("Area A",),
        "updated",
        {
            "title": "Titolo",
            "source_wc_role": "Operatore",
            "source_chart_summary": "Area A",
            "linked": False,
        },
    ),
    BootstrapCase(
        "fill_title_only",
        "Operatore",
        {**FILLED, "title": None},
        ("Area A",),
        "updated",
        {
            "title": "Operatore",
            "source_wc_role": "Ruolo",
            "source_chart_summary": "Area A",
            "linked": False,
        },
    ),
]


@pytest.mark.parametrize("case", BOOTSTRAP_CASES, ids=[case.name for case in BOOTSTRAP_CASES])
def test_bootstrap_cases(case: BootstrapCase) -> None:
    admin = create_user("admin", ApplicationUserRole.ADMIN.value)
    target = create_user("target")
    db = TestingSessionLocal()
    operator = add_operator(db, 1, target.id, case.operator_role)
    previous_operator_id = uuid.uuid4()
    if case.existing is not None:
        db.add(
            OrgStructureAssignment(
                application_user_id=target.id,
                manager_user_id=admin.id,
                source_mode="manual",
                title=case.existing["title"],
                area_label="Area manuale",
                is_active=False,
                source_wc_operator_id=None
                if not case.existing["link_operator"]
                else previous_operator_id,
                source_wc_role=case.existing["source_wc_role"],
                source_chart_summary=case.existing["source_chart_summary"],
            )
        )
    for index, chart_name in enumerate(case.chart_names):
        add_chart(db, 10 + index, chart_name, [operator.id])
    operator_id = operator.id
    db.commit()
    db.close()

    response = client.post("/admin/org-structure/bootstrap", headers=auth_headers("admin"))

    assert response.status_code == 200
    counters = {"created": 0, "updated": 0, "skipped": 0}
    counters[case.expected_counter] = 1
    assert response.json() == counters

    db = TestingSessionLocal()
    rows = db.query(OrgStructureAssignment).all()
    assert len(rows) == 1
    row = rows[0]
    assert row.application_user_id == target.id
    assert row.title == case.expected["title"]
    assert row.source_wc_role == case.expected["source_wc_role"]
    assert row.source_chart_summary == case.expected["source_chart_summary"]
    assert row.last_synced_from_source_at is not None
    if case.existing is None:
        assert row.manager_user_id is None
        assert row.source_mode == "whitecompany"
        assert row.area_label is None
        assert row.is_active is True
        assert row.source_wc_operator_id == operator_id
    else:
        assert row.manager_user_id == admin.id
        assert row.source_mode == "manual"
        assert row.area_label == "Area manuale"
        assert row.is_active is False
        expected_link = operator_id if case.expected["linked"] else previous_operator_id
        assert row.source_wc_operator_id == expected_link
    db.close()


def test_bootstrap_counts_mixed_operators_and_ignores_unlinked() -> None:
    create_user("admin", ApplicationUserRole.ADMIN.value)
    first = create_user("first")
    second = create_user("second")
    db = TestingSessionLocal()
    add_operator(db, 1, first.id, "Capo")
    add_operator(db, 2, second.id, "Operaio")
    add_operator(db, 3, None, "Esterno")
    db.add(
        OrgStructureAssignment(
            application_user_id=second.id, source_mode="manual", title="T", source_wc_role="R"
        )
    )
    db.commit()
    db.close()

    response = client.post("/admin/org-structure/bootstrap", headers=auth_headers("admin"))

    assert response.json() == {"created": 1, "updated": 1, "skipped": 0}
    db = TestingSessionLocal()
    assert {row.application_user_id for row in db.query(OrgStructureAssignment).all()} == {
        first.id,
        second.id,
    }
    db.close()


def test_bootstrap_skips_operator_unlinked_in_session_state() -> None:
    admin = create_user("admin", ApplicationUserRole.ADMIN.value)
    target = create_user("target")
    db = TestingSessionLocal()
    operator = add_operator(db, 1, target.id, "Operatore")
    db.commit()
    operator.gaia_user_id = None  # pending, not flushed: the session runs with autoflush disabled

    result = routes.bootstrap_org_structure_from_whitecompany(db=db, _=admin)

    assert result.model_dump() == {"created": 0, "updated": 0, "skipped": 1}
    assert db.query(OrgStructureAssignment).count() == 0
    db.close()


def test_chart_summary_ignores_unmapped_entries_and_blank_names() -> None:
    target = create_user("target")
    db = TestingSessionLocal()
    linked = add_operator(db, 1, target.id, "Operatore")
    unlinked = add_operator(db, 2, None, "Esterno")
    add_chart(db, 10, "  Area Nord  ", [linked.id, None, unlinked.id])
    add_chart(db, 11, "   ", [linked.id])
    add_chart(db, 12, "", [linked.id])
    add_chart(db, 13, "Area Nord", [linked.id])
    db.commit()

    assert routes._whitecompany_chart_summary_by_gaia_user(db) == {target.id: "Area Nord"}
    db.close()


# --- workspace / suggestions -------------------------------------------------------------------


def test_workspace_excludes_inactive_users_and_their_suggestions() -> None:
    create_user("admin", ApplicationUserRole.ADMIN.value, full_name="Admin")
    active = create_user("active", full_name="Attivo")
    inactive = create_user("inactive", is_active=False)
    db = TestingSessionLocal()
    add_operator(db, 1, active.id, "Operatore")
    add_operator(db, 2, inactive.id, "Operatore")
    db.add(OrgStructureAssignment(application_user_id=inactive.id, source_mode="manual"))
    db.commit()
    db.close()

    response = client.get(
        "/admin/org-structure?include_inactive=false", headers=auth_headers("admin")
    )

    assert response.status_code == 200
    body = response.json()
    assert body["items"] == []
    assert [item["application_user_id"] for item in body["suggestions"]] == [active.id]
    assert body["metrics"] == {
        "total_users": 2,
        "published_nodes": 1,
        "root_nodes": 0,
        "unassigned_users": 2,
        "linked_whitecompany_users": 1,
    }


def test_build_suggestions_skips_operator_unlinked_in_session_state() -> None:
    target = create_user("target")
    db = TestingSessionLocal()
    operator = add_operator(db, 1, target.id, "Operatore")
    db.commit()
    users = routes._load_users(db, include_inactive=True)
    operator.gaia_user_id = None  # pending, not flushed

    assert routes._build_suggestions(db, users, []) == []
    db.close()


# --- upsert ------------------------------------------------------------------------------------


def test_upsert_creates_manual_assignment_with_cleaned_text() -> None:
    create_user("admin", ApplicationUserRole.ADMIN.value)
    target = create_user("target", full_name="Target")

    response = client.put(
        f"/admin/org-structure/users/{target.id}",
        headers=auth_headers("admin"),
        json={
            "manager_user_id": None,
            "title": "  Capo  ",
            "area_label": "   ",
            "notes": None,
            "is_active": True,
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["source_mode"] == "manual"
    assert body["title"] == "Capo"
    assert body["area_label"] is None
    assert body["notes"] is None
    assert body["depth"] == 0


@pytest.mark.parametrize(
    ("target_kind", "manager_kind", "expected_status", "expected_detail"),
    [
        ("missing", "none", 404, "User not found"),
        ("existing", "self", 400, "A user cannot manage themselves"),
        ("existing", "missing", 404, "Manager user not found"),
    ],
)
def test_upsert_rejects_invalid_payloads(
    target_kind: str, manager_kind: str, expected_status: int, expected_detail: str
) -> None:
    create_user("admin", ApplicationUserRole.ADMIN.value)
    target = create_user("target")
    user_id = target.id if target_kind == "existing" else 9999
    manager_ids = {"none": None, "self": user_id, "missing": 8888}

    response = client.put(
        f"/admin/org-structure/users/{user_id}",
        headers=auth_headers("admin"),
        json={"manager_user_id": manager_ids[manager_kind], "title": None, "is_active": True},
    )

    assert response.status_code == expected_status
    assert response.json()["detail"] == expected_detail


def test_cycle_detection_stops_on_preexisting_loop() -> None:
    first = create_user("first")
    second = create_user("second")
    third = create_user("third")
    db = TestingSessionLocal()
    db.add(
        OrgStructureAssignment(
            application_user_id=first.id, manager_user_id=second.id, source_mode="manual"
        )
    )
    db.add(
        OrgStructureAssignment(
            application_user_id=second.id, manager_user_id=first.id, source_mode="manual"
        )
    )
    db.commit()

    assert routes._would_create_cycle(db, user_id=third.id, manager_user_id=first.id) is True
    assert routes._would_create_cycle(db, user_id=third.id, manager_user_id=9999) is False
    db.close()


# --- delete ------------------------------------------------------------------------------------


def test_delete_detaches_children() -> None:
    create_user("admin", ApplicationUserRole.ADMIN.value)
    manager = create_user("manager")
    child = create_user("child")
    db = TestingSessionLocal()
    db.add(OrgStructureAssignment(application_user_id=manager.id, source_mode="manual"))
    db.add(
        OrgStructureAssignment(
            application_user_id=child.id, manager_user_id=manager.id, source_mode="manual"
        )
    )
    db.commit()
    db.close()

    response = client.delete(
        f"/admin/org-structure/users/{manager.id}", headers=auth_headers("admin")
    )

    assert response.status_code == 204
    db = TestingSessionLocal()
    rows = db.query(OrgStructureAssignment).all()
    assert [(row.application_user_id, row.manager_user_id) for row in rows] == [(child.id, None)]
    db.close()


def test_delete_missing_assignment_returns_404() -> None:
    create_user("admin", ApplicationUserRole.ADMIN.value)
    response = client.delete("/admin/org-structure/users/9999", headers=auth_headers("admin"))
    assert response.status_code == 404
    assert response.json()["detail"] == "Org structure assignment not found"


# --- serialization helper ----------------------------------------------------------------------


def test_serialize_assignment_loads_assignments_and_rejects_unknown_users() -> None:
    target = create_user("target")
    db = TestingSessionLocal()
    assignment = OrgStructureAssignment(application_user_id=target.id, source_mode="manual")
    db.add(assignment)
    db.commit()

    assert routes._serialize_assignment(db, assignment).application_user_id == target.id

    orphan = OrgStructureAssignment(application_user_id=9999, source_mode="manual")
    with pytest.raises(HTTPException) as excinfo:
        routes._serialize_assignment(db, orphan, [orphan])
    assert excinfo.value.status_code == 500
    assert excinfo.value.detail == "Unable to serialize org structure assignment"
    db.close()
