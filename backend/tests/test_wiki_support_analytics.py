from __future__ import annotations

import uuid
from collections.abc import Generator
from datetime import UTC, datetime

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import get_db
from app.core.security import hash_password
from app.db.base import Base
from app.main import app
from app.models.application_user import ApplicationUser
from app.modules.wiki.models import WikiRequest

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)


def override_get_db() -> Generator[Session, None, None]:
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


client = TestClient(app)


def setup_module() -> None:
    app.dependency_overrides[get_db] = override_get_db
    Base.metadata.create_all(engine)


def teardown_module() -> None:
    app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)


def setup_function() -> None:
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)


def _create_user(username: str, role: str) -> None:
    db = TestingSessionLocal()
    db.add(
        ApplicationUser(
            username=username,
            email=f"{username}@test.local",
            password_hash=hash_password("pass123"),
            role=role,
            is_active=True,
        )
    )
    db.commit()
    db.close()


def _login(username: str) -> str:
    response = client.post("/auth/login", json={"username": username, "password": "pass123"})
    assert response.status_code == 200
    return response.json()["access_token"]


def test_support_analytics_summary_includes_delivery_bridge_metrics() -> None:
    _create_user("admin_support_analytics", "admin")
    token = _login("admin_support_analytics")

    now = datetime.now(UTC)
    db = TestingSessionLocal()
    db.add_all(
        [
            WikiRequest(
                id=uuid.uuid4(),
                user_question="Feature con ticket",
                category="feature_request",
                request_type="feature_request",
                status="planned",
                priority="high",
                severity="medium",
                created_by="alice",
                external_ticket_key="GAIA-101",
                delivery_status="in_progress",
                created_at=now,
                updated_at=now,
            ),
            WikiRequest(
                id=uuid.uuid4(),
                user_question="Feature rilasciata",
                category="feature_request",
                request_type="feature_request",
                status="resolved",
                priority="medium",
                severity="medium",
                created_by="mario",
                external_ticket_url="https://tracker.example.test/browse/GAIA-102",
                delivery_status="released",
                created_at=now,
                updated_at=now,
            ),
            WikiRequest(
                id=uuid.uuid4(),
                user_question="Richiesta scartata",
                category="support_request",
                request_type="help_request",
                status="rejected",
                priority="low",
                severity="low",
                created_by="laura",
                delivery_status="wont_do",
                created_at=now,
                updated_at=now,
            ),
        ]
    )
    db.commit()
    db.close()

    response = client.get("/wiki/support/analytics/summary?days=30", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["linked_ticket_requests"] == 2
    assert payload["delivery_started_requests"] == 2
    assert payload["released_requests"] == 1
    assert payload["wont_do_requests"] == 1
    assert any(item["key"] == "in_progress" for item in payload["top_delivery_statuses"])


def _summary_request(**fields: object) -> WikiRequest:
    now = datetime.now(UTC)
    values: dict[str, object] = {
        "id": uuid.uuid4(),
        "user_question": "Domanda sintetica",
        "category": "support_request",
        "created_at": now,
        "updated_at": now,
    }
    values.update(fields)
    return WikiRequest(**values)


def test_support_analytics_summary_scalar_counts_and_admin_gate() -> None:
    _create_user("admin_summary_counts", "admin")
    _create_user("viewer_summary_counts", "viewer")
    canonical_id = uuid.uuid4()
    rows = [
        _summary_request(id=canonical_id, request_type="bug_report", status="pending", priority="urgent", severity="critical", assigned_to="ops"),
        _summary_request(request_type="bug_report", status="duplicate", canonical_request_id=canonical_id, delivery_status="in_progress"),
        _summary_request(request_type="feature_request", status="resolved", severity="high", delivery_status="released", external_ticket_key="GAIA-1"),
        _summary_request(request_type="feature_request", status="rejected", delivery_status="wont_do"),
        _summary_request(request_type="access_issue", status="in_review", priority="urgent", assigned_to="ops", delivery_status="released"),
        _summary_request(request_type="data_issue", status="planned", delivery_status=""),
        _summary_request(request_type="help_request", status="resolved", external_ticket_url="https://tracker.example.test/x"),
        _summary_request(request_type="help_request", status="duplicate", delivery_status="triaged"),
    ]
    db = TestingSessionLocal()
    db.add_all(rows)
    db.commit()
    db.close()

    forbidden = client.get(
        "/wiki/support/analytics/summary",
        headers={"Authorization": f"Bearer {_login('viewer_summary_counts')}"},
    )
    assert (forbidden.status_code, forbidden.json()) == (403, {"detail": "Accesso negato."})

    response = client.get(
        "/wiki/support/analytics/summary?days=30",
        headers={"Authorization": f"Bearer {_login('admin_summary_counts')}"},
    )
    assert response.status_code == 200, response.text
    payload = response.json()
    scalars = {key: value for key, value in payload.items() if not key.startswith("top_")}
    assert scalars == {
        "total_requests": 8,
        "open_requests": 3,
        "assigned_requests": 2,
        "resolved_requests": 2,
        "urgent_requests": 2,
        "high_severity_requests": 2,
        "feature_requests": 2,
        "bug_reports": 2,
        "access_issues": 1,
        "data_issues": 1,
        "help_requests": 2,
        "duplicate_requests": 2,
        "canonical_cases": 1,
        "reopened_requests": 0,
        "no_match_origin_requests": 0,
        "guardrail_origin_requests": 0,
        "docs_only_origin_requests": 0,
        "linked_ticket_requests": 2,
        "delivery_started_requests": 3,
        "released_requests": 2,
        "wont_do_requests": 1,
    }
