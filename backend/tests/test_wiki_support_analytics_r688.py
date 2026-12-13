"""Caratterizzazione R688: serie giornaliera e segnali di origine del support analytics Wiki.

Fissa il payload completo di ``/wiki/support/analytics/series`` (bucket per giorno,
ordine crescente, contatori, filtri, gate admin) e i conteggi di
``_origin_signal_counts`` (no-match, guardrail, docs-only per richiesta distinta).
"""

from __future__ import annotations

import uuid
from collections.abc import Generator
from datetime import date, datetime, time, timedelta
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import get_db
from app.core.security import hash_password
from app.db.base import Base
from app.main import app
from app.models.application_user import ApplicationUser
from app.modules.wiki.models import WikiRequest, WikiToolAuditLog
from app.modules.wiki.routes import support_analytics

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
client = TestClient(app)

_SERIES = "/wiki/support/analytics/series"
# UUID con lettere: in SQLite un hex solo numerico verrebbe convertito in REAL dall'affinita.
_CONV_NO_MATCH = uuid.UUID("a1111111-1111-4111-8111-111111111111")
_CONV_GUARDRAIL = uuid.UUID("b2222222-2222-4222-8222-222222222222")
_CONV_ALL = uuid.UUID("c3333333-3333-4333-8333-333333333333")
_CONV_CLEAN = uuid.UUID("d4444444-4444-4444-8444-444444444444")
_CONV_NO_LOGS = uuid.UUID("e5555555-5555-4555-8555-555555555555")
_CONV_FOREIGN = uuid.UUID("f6666666-6666-4666-8666-666666666666")


def _override_get_db() -> Generator[Session, None, None]:
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True)
def _database() -> Generator[None, None, None]:
    app.dependency_overrides[get_db] = _override_get_db
    Base.metadata.create_all(engine)
    yield
    app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)


def _headers(username: str, role: str) -> dict[str, str]:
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
    response = client.post("/auth/login", json={"username": username, "password": "pass123"})
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


# Data fissa: le attese sono costanti di modulo e il runtime legge ``date.today()`` a ogni
# richiesta; con il clock reale una mezzanotte fra import e richiesta sfaserebbe i bucket.
_FIXED_TODAY = date(2026, 3, 10)


class _FrozenDate(date):
    @classmethod
    def today(cls) -> date:
        return _FIXED_TODAY


@pytest.fixture
def _frozen_today(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(support_analytics, "date", _FrozenDate)


def _day(offset: int) -> date:
    return _FIXED_TODAY - timedelta(days=offset)


def _request(offset: int, **fields: object) -> WikiRequest:
    created_at = datetime.combine(_day(offset), time(12, 0))
    values: dict[str, object] = {
        "id": uuid.uuid4(),
        "user_question": "Domanda sintetica R688",
        "category": "support_request",
        "request_type": "help_request",
        "status": "pending",
        "priority": "medium",
        "severity": "medium",
        "created_at": created_at,
        "updated_at": created_at,
    }
    values.update(fields)
    return WikiRequest(**values)


def _seed(*rows: object) -> None:
    db = TestingSessionLocal()
    db.add_all(rows)
    db.commit()
    db.close()


def _seed_series_requests() -> None:
    _seed(
        _request(
            0,
            request_type="feature_request",
            status="resolved",
            priority="urgent",
            severity="critical",
            delivery_status="released",
            external_ticket_key="GAIA-1",
        ),
        _request(
            0,
            request_type="bug_report",
            status="duplicate",
            severity="high",
            delivery_status="released",
        ),
        _request(0, request_type="access_issue", status="in_review"),
        _request(
            2, request_type="data_issue", status="rejected", priority="urgent", delivery_status=""
        ),
        _request(
            2,
            request_type="help_request",
            status="planned",
            external_ticket_url="https://tracker.example.test/x",
        ),
        _request(
            5,
            request_type="bug_report",
            status="resolved",
            severity="low",
            delivery_status="in_progress",
        ),
        _request(6, request_type="feature_request", status="pending", severity="high"),
        _request(7, request_type="bug_report", status="pending", priority="urgent"),
    )


def _point(offset: int, **counts: int) -> dict[str, object]:
    metric_date = _day(offset)
    point: dict[str, object] = {
        "metric_date": metric_date.isoformat(),
        "period_label": metric_date.strftime("%d/%m"),
    }
    for key in (
        "created_count",
        "resolved_count",
        "open_count",
        "feature_request_count",
        "bug_report_count",
        "help_request_count",
        "access_issue_count",
        "data_issue_count",
        "urgent_count",
        "high_severity_count",
    ):
        point[key] = counts.get(key, 0)
    return point


_TODAY = _point(
    0,
    created_count=3,
    resolved_count=1,
    open_count=1,
    feature_request_count=1,
    bug_report_count=1,
    access_issue_count=1,
    urgent_count=1,
    high_severity_count=2,
)
_DAY_2 = _point(
    2, created_count=2, open_count=1, help_request_count=1, data_issue_count=1, urgent_count=1
)
_DAY_5 = _point(5, created_count=1, resolved_count=1, bug_report_count=1)
_DAY_6 = _point(6, created_count=1, open_count=1, feature_request_count=1, high_severity_count=1)
_DAY_7 = _point(7, created_count=1, open_count=1, bug_report_count=1, urgent_count=1)


@pytest.mark.parametrize(
    ("params", "expected"),
    [
        ({"days": 7}, {"days": 7, "items": [_DAY_6, _DAY_5, _DAY_2, _TODAY]}),
        ({"days": 8}, {"days": 8, "items": [_DAY_7, _DAY_6, _DAY_5, _DAY_2, _TODAY]}),
        (
            {"days": 7, "delivery_status": "released"},
            {
                "days": 7,
                "items": [
                    _point(
                        0,
                        created_count=2,
                        resolved_count=1,
                        feature_request_count=1,
                        bug_report_count=1,
                        urgent_count=1,
                        high_severity_count=2,
                    )
                ],
            },
        ),
        (
            {"days": 7, "delivery_status": "missing"},
            {
                "days": 7,
                "items": [
                    _DAY_6,
                    _DAY_2,
                    _point(0, created_count=1, open_count=1, access_issue_count=1),
                ],
            },
        ),
        (
            {"days": 7, "ticket_linked": "true"},
            {
                "days": 7,
                "items": [
                    _point(2, created_count=1, open_count=1, help_request_count=1),
                    _point(
                        0,
                        created_count=1,
                        resolved_count=1,
                        feature_request_count=1,
                        urgent_count=1,
                        high_severity_count=1,
                    ),
                ],
            },
        ),
        (
            {"days": 7, "ticket_linked": "false", "delivery_status": "in_progress"},
            {"days": 7, "items": [_DAY_5]},
        ),
        ({"days": 7, "delivery_status": "triaged"}, {"days": 7, "items": []}),
    ],
)
@pytest.mark.usefixtures("_frozen_today")
def test_series_payload_buckets_counts_and_filters(
    params: dict[str, object], expected: dict[str, object]
) -> None:
    headers = _headers("series_admin", "admin")
    _seed_series_requests()

    response = client.get(_SERIES, params=params, headers=headers)

    assert response.status_code == 200, response.text
    assert response.json() == expected


@pytest.mark.parametrize("role", ["viewer", "reviewer"])
def test_series_requires_wiki_admin(role: str) -> None:
    headers = _headers(f"series_{role}", role)
    _seed_series_requests()

    response = client.get(_SERIES, params={"days": 7}, headers=headers)

    assert (response.status_code, response.json()) == (403, {"detail": "Accesso negato."})


def test_series_accepts_native_date_buckets(monkeypatch: pytest.MonkeyPatch) -> None:
    """Su PostgreSQL ``date()`` restituisce ``date``: il valore passa senza parsing."""
    row = SimpleNamespace(
        metric_date=date(2026, 3, 4),
        created_count=4,
        resolved_count=1,
        open_count=2,
        feature_request_count=1,
        bug_report_count=1,
        help_request_count=1,
        access_issue_count=0,
        data_issue_count=1,
        urgent_count=1,
        high_severity_count=3,
    )

    class _Rows:
        def group_by(self, *_args: object) -> _Rows:
            return self

        def order_by(self, *_args: object) -> _Rows:
            return self

        def all(self) -> list[SimpleNamespace]:
            return [row]

    class _Db:
        def query(self, *_args: object) -> _Db:
            return self

        def filter(self, *_args: object) -> _Db:
            return self

    monkeypatch.setattr(
        support_analytics, "_apply_request_filters", lambda query, **_kwargs: _Rows()
    )

    result = support_analytics.get_wiki_support_analytics_series(
        days=9,
        delivery_status=None,
        ticket_linked=None,
        db=_Db(),
        current_user=SimpleNamespace(role="super_admin"),
    )

    assert result.model_dump(mode="json") == {
        "days": 9,
        "items": [
            {
                "metric_date": "2026-03-04",
                "period_label": "04/03",
                "created_count": 4,
                "resolved_count": 1,
                "open_count": 2,
                "feature_request_count": 1,
                "bug_report_count": 1,
                "help_request_count": 1,
                "access_issue_count": 0,
                "data_issue_count": 1,
                "urgent_count": 1,
                "high_severity_count": 3,
            }
        ],
    }


def _audit(
    conversation_id: uuid.UUID,
    *,
    found: int = 1,
    tool_name: str = "search_docs",
    mode: str = "hybrid",
) -> WikiToolAuditLog:
    return WikiToolAuditLog(
        username="audit_user",
        role="admin",
        intent="docs",
        mode=mode,
        tool_name=tool_name,
        conversation_id=conversation_id,
        question_hash=f"hash-{conversation_id}-{tool_name}-{mode}-{found}",
        question_preview="domanda",
        found=found,
    )


def _seed_origin_logs() -> None:
    _seed(
        _audit(_CONV_NO_MATCH, found=0),
        _audit(_CONV_NO_MATCH),
        _audit(_CONV_GUARDRAIL, tool_name="guardrail"),
        _audit(_CONV_ALL, found=0, tool_name="guardrail"),
        _audit(_CONV_ALL, mode="docs_only"),
        _audit(_CONV_CLEAN),
        _audit(_CONV_FOREIGN, found=0, tool_name="guardrail", mode="docs_only"),
    )


def _origin_counts(*conversation_ids: uuid.UUID | None) -> tuple[int, int, int]:
    _seed_origin_logs()
    requests = [
        _request(0, conversation_id=conversation_id) for conversation_id in conversation_ids
    ]
    _seed(*requests)
    db = TestingSessionLocal()
    try:
        loaded = db.query(WikiRequest).order_by(WikiRequest.created_at.desc()).all()
        return support_analytics._origin_signal_counts(db, loaded)
    finally:
        db.close()


@pytest.mark.parametrize(
    ("conversation_ids", "expected"),
    [
        ((), (0, 0, 0)),
        ((None, None), (0, 0, 0)),
        ((_CONV_NO_LOGS, _CONV_CLEAN), (0, 0, 0)),
        ((_CONV_NO_MATCH,), (1, 0, 0)),
        ((_CONV_GUARDRAIL,), (0, 1, 0)),
        ((_CONV_ALL,), (1, 1, 1)),
        ((_CONV_NO_MATCH, _CONV_NO_MATCH, None), (2, 0, 0)),
        ((_CONV_ALL, _CONV_ALL, _CONV_GUARDRAIL, _CONV_CLEAN, _CONV_NO_LOGS, None), (2, 3, 2)),
    ],
)
def test_origin_signal_counts_per_distinct_request(
    conversation_ids: tuple[uuid.UUID | None, ...], expected: tuple[int, int, int]
) -> None:
    assert _origin_counts(*conversation_ids) == expected


def test_origin_signal_counts_count_each_request_once() -> None:
    _seed_origin_logs()
    _seed(_request(0, conversation_id=_CONV_ALL), _request(0, conversation_id=_CONV_NO_MATCH))
    db = TestingSessionLocal()
    try:
        loaded = db.query(WikiRequest).all()
        repeated = [*loaded, *loaded, loaded[0]]
        assert support_analytics._origin_signal_counts(db, repeated) == (2, 1, 1)
    finally:
        db.close()


@pytest.mark.usefixtures("_frozen_today")
def test_summary_and_insights_expose_origin_signal_counts() -> None:
    headers = _headers("origin_admin", "admin")
    _seed_origin_logs()
    _seed(
        _request(0, conversation_id=_CONV_ALL),
        _request(1, conversation_id=_CONV_NO_MATCH),
        _request(1, conversation_id=_CONV_GUARDRAIL),
        _request(2, conversation_id=_CONV_CLEAN),
        _request(3),
    )

    summary = client.get("/wiki/support/analytics/summary", params={"days": 7}, headers=headers)
    insights = client.get("/wiki/support/analytics/insights", params={"days": 7}, headers=headers)

    assert summary.status_code == 200, summary.text
    payload = summary.json()
    assert (
        payload["no_match_origin_requests"],
        payload["guardrail_origin_requests"],
        payload["docs_only_origin_requests"],
    ) == (2, 2, 1)
    assert insights.status_code == 200, insights.text
