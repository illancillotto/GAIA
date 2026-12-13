"""Caratterizzazione R177: parametri della pipeline audit/support analytics Wiki.

Blocca il comportamento osservabile prima della rimozione del parametro morto
``_count_rows.limit`` e dell'eventuale raggruppamento dei filtri audit:
inoltro dei 7 filtri, corpi 422, precedenza auth, limite 6 dei top count.
"""

from __future__ import annotations

import csv
import uuid
from collections.abc import Generator
from datetime import date, datetime, timedelta
from io import StringIO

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
from app.modules.wiki.models import WikiRequest, WikiRequestEvent, WikiToolAuditLog
from app.modules.wiki.routes import support_analytics
from app.modules.wiki.schemas import WikiSupportAnalyticsCountRead, WikiSupportClusterRead

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
client = TestClient(app)

_EXPORT = "/wiki/audit/tool-calls/export"
_SUMMARY = "/wiki/audit/tool-calls/summary"
_CONVERSATION_ID = uuid.UUID("a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d")
_OTHER_CONVERSATION_ID = uuid.UUID("f0e1d2c3-b4a5-4968-8776-5a4b3c2d1e0f")

_BOOL_ERROR = {
    "type": "bool_parsing",
    "loc": ["query", "success"],
    "msg": "Input should be a valid boolean, unable to interpret input",
    "input": "maybe",
}
_UUID_ERROR = {
    "type": "uuid_parsing",
    "loc": ["query", "conversation_id"],
    "msg": "Input should be a valid UUID, invalid character: found `n` at 1",
    "input": "not-a-uuid",
    "ctx": {"error": "invalid character: found `n` at 1"},
}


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


def _token(username: str, role: str) -> dict[str, str]:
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


# ── audit: inoltro filtri ─────────────────────────────────────────────────────

_MATCHING_AUDIT = {
    "tool_name": "find_share_by_name",
    "module_key": "accessi",
    "username": "audit_user",
    "intent": "live_data",
    "mode": "live",
    "success": 1,
    "conversation_id": _CONVERSATION_ID,
}
_FILTER_QUERY = {
    "tool_name": "find_share_by_name",
    "module_key": "accessi",
    "username": "audit_user",
    "intent": "live_data",
    "mode": "live",
    "success": "true",
    "conversation_id": str(_CONVERSATION_ID),
}
_MISMATCH = {
    "tool_name": "other_tool",
    "module_key": "operazioni",
    "username": "other_user",
    "intent": "logic",
    "mode": "hybrid",
    "success": 0,
    "conversation_id": _OTHER_CONVERSATION_ID,
}


def _seed_audit_rows() -> None:
    """Una riga che soddisfa tutti i filtri + una riga per filtro che ne viola solo uno."""
    db = TestingSessionLocal()
    rows = [dict(_MATCHING_AUDIT, question_hash="match")]
    for field, value in _MISMATCH.items():
        rows.append(dict(_MATCHING_AUDIT, **{field: value}, question_hash=f"miss-{field}"))
    for index, row in enumerate(rows):
        db.add(
            WikiToolAuditLog(
                role="admin",
                question_preview=f"domanda {index}",
                found=1,
                latency_ms=10 * (index + 1),
                created_at=datetime(2026, 10, 1, 9, index),
                **row,
            )
        )
    db.commit()
    db.close()


def _export_hashes(response) -> list[str]:
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    assert (
        response.headers["content-disposition"]
        == 'attachment; filename="wiki-audit-tool-calls.csv"'
    )
    rows = list(csv.reader(StringIO(response.text)))
    header = rows[0]
    return sorted(row[header.index("question_hash")] for row in rows[1:])


def test_export_and_summary_forward_all_seven_filters() -> None:
    headers = _token("audit_all_filters", "admin")
    _seed_audit_rows()

    export = client.get(_EXPORT, params=_FILTER_QUERY, headers=headers)
    assert _export_hashes(export) == ["match"]

    summary = client.get(_SUMMARY, params=_FILTER_QUERY, headers=headers)
    assert summary.status_code == 200
    assert summary.json()["total"] == 1
    assert summary.json()["top_tools"] == [{"key": "find_share_by_name", "count": 1}]


@pytest.mark.parametrize("field", list(_FILTER_QUERY))
def test_export_and_summary_forward_each_filter(field: str) -> None:
    headers = _token(f"audit_filter_{field}", "admin")
    _seed_audit_rows()
    params = {field: _FILTER_QUERY[field]}
    expected = sorted(["match", *(f"miss-{other}" for other in _MISMATCH if other != field)])

    assert _export_hashes(client.get(_EXPORT, params=params, headers=headers)) == expected

    summary = client.get(_SUMMARY, params=params, headers=headers)
    assert summary.status_code == 200
    assert summary.json()["total"] == len(expected)


def test_export_and_summary_without_filters_return_all_rows() -> None:
    headers = _token("audit_no_filters", "admin")
    _seed_audit_rows()

    assert len(_export_hashes(client.get(_EXPORT, headers=headers))) == 1 + len(_MISMATCH)
    assert client.get(_SUMMARY, headers=headers).json()["total"] == 1 + len(_MISMATCH)


def test_export_and_summary_success_false_filter() -> None:
    headers = _token("audit_success_false", "admin")
    _seed_audit_rows()

    assert _export_hashes(client.get(_EXPORT, params={"success": "false"}, headers=headers)) == [
        "miss-success"
    ]
    assert client.get(_SUMMARY, params={"success": "false"}, headers=headers).json()["total"] == 1


# ── audit: errori 422 e precedenza auth ───────────────────────────────────────

_INVALID_QUERIES = [
    ("success=maybe", [_BOOL_ERROR]),
    ("conversation_id=not-a-uuid", [_UUID_ERROR]),
    ("success=maybe&conversation_id=not-a-uuid", [_BOOL_ERROR, _UUID_ERROR]),
    ("conversation_id=not-a-uuid&success=maybe", [_BOOL_ERROR, _UUID_ERROR]),
    ("success=1&success=maybe", [_BOOL_ERROR]),
]


@pytest.mark.parametrize("path", [_EXPORT, _SUMMARY])
@pytest.mark.parametrize(("query", "errors"), _INVALID_QUERIES)
def test_invalid_audit_filters_return_identical_422(
    path: str, query: str, errors: list[dict]
) -> None:
    headers = _token("audit_422_admin", "admin")

    response = client.get(f"{path}?{query}", headers=headers)

    assert response.status_code == 422
    assert response.json() == {"detail": errors}


@pytest.mark.parametrize("path", [_EXPORT, _SUMMARY])
@pytest.mark.parametrize(("query", "errors"), _INVALID_QUERIES)
def test_auth_is_checked_before_filter_validation(
    path: str, query: str, errors: list[dict]
) -> None:
    viewer_headers = _token("audit_422_viewer", "viewer")

    unauthenticated = client.get(f"{path}?{query}")
    forbidden = client.get(f"{path}?{query}", headers=viewer_headers)

    assert errors
    assert (unauthenticated.status_code, unauthenticated.json()) == (
        401,
        {"detail": "Not authenticated"},
    )
    assert (forbidden.status_code, forbidden.json()) == (403, {"detail": "Insufficient role"})


# ── audit: dettaglio e correlati (404) ────────────────────────────────────────


@pytest.mark.parametrize("suffix", ["", "/related"])
def test_audit_detail_and_related_return_404_for_invalid_or_missing_id(suffix: str) -> None:
    headers = _token("audit_detail_404", "admin")

    invalid = client.get(f"/wiki/audit/tool-calls/not-a-uuid{suffix}", headers=headers)
    missing = client.get(f"/wiki/audit/tool-calls/{uuid.uuid4()}{suffix}", headers=headers)

    for response in (invalid, missing):
        assert (response.status_code, response.json()) == (
            404,
            {"detail": "Audit tool call non trovato"},
        )


# ── support analytics: _count_rows (limite 6, ordinamento, null label) ────────


def _add_request(db: Session, **fields: object) -> WikiRequest:
    values: dict[str, object] = {
        "id": uuid.uuid4(),
        "user_question": "Domanda supporto",
        "category": "feature_request",
        "request_type": "feature_request",
        "status": "pending",
        "priority": "medium",
        "severity": "medium",
        "source_channel": "widget",
        "created_at": datetime.combine(date.today(), datetime.min.time()) + timedelta(hours=8),
    }
    values.update(fields)
    request = WikiRequest(**values)
    db.add(request)
    return request


def _seed_eight_modules() -> None:
    db = TestingSessionLocal()
    # module_N con N+1 richieste: m7 (8) ... m0 (1) + 2 richieste senza modulo.
    for module_index in range(8):
        for _ in range(module_index + 1):
            _add_request(db, module_key=f"m{module_index}", page_path=f"/p{module_index % 2}")
    _add_request(db, module_key=None)
    _add_request(db, module_key="")
    db.commit()
    db.close()


def test_summary_top_counts_are_limited_to_six_and_ordered() -> None:
    headers = _token("support_limit_admin", "admin")
    _seed_eight_modules()

    response = client.get("/wiki/support/analytics/summary", headers=headers)

    assert response.status_code == 200
    top_modules = response.json()["top_modules"]
    assert top_modules == [
        {"key": "m7", "count": 8},
        {"key": "m6", "count": 7},
        {"key": "m5", "count": 6},
        {"key": "m4", "count": 5},
        {"key": "m3", "count": 4},
        {"key": "m2", "count": 3},
    ]
    assert response.json()["top_request_types"] == [{"key": "feature_request", "count": 38}]


def test_count_rows_groups_null_label_and_applies_default_limit() -> None:
    _seed_eight_modules()
    db = TestingSessionLocal()
    try:
        with_label = support_analytics._count_rows(
            db,
            start_date=date.today(),
            column=WikiRequest.module_key,
            include_null_label="Modulo non dichiarato",
            delivery_status=None,
            ticket_linked=None,
        )
        without_label = support_analytics._count_rows(
            db, start_date=date.today(), column=WikiRequest.module_key
        )
    finally:
        db.close()

    assert len(with_label) == 6
    assert [item.key for item in with_label] == ["m7", "m6", "m5", "m4", "m3", "m2"]
    # Senza label i NULL/"" restano gruppi propri e vengono scartati se falsy.
    assert [item.model_dump() for item in without_label] == [
        item.model_dump() for item in with_label
    ]


def test_count_rows_null_label_wins_when_dominant() -> None:
    db = TestingSessionLocal()
    for _ in range(3):
        _add_request(db, module_key=None)
    _add_request(db, module_key="")
    _add_request(db, module_key="accessi")
    db.commit()
    try:
        rows = support_analytics._count_rows(
            db,
            start_date=date.today(),
            column=WikiRequest.module_key,
            include_null_label="Modulo non dichiarato",
        )
        bare = support_analytics._count_rows(
            db, start_date=date.today(), column=WikiRequest.module_key
        )
    finally:
        db.close()

    assert [item.model_dump() for item in rows] == [
        {"key": "Modulo non dichiarato", "count": 4},
        {"key": "accessi", "count": 1},
    ]
    assert [item.model_dump() for item in bare] == [{"key": "accessi", "count": 1}]


@pytest.mark.parametrize(
    ("params", "expected_total"),
    [
        ({"delivery_status": "missing"}, 2),
        ({"delivery_status": "released"}, 1),
        ({"ticket_linked": "true"}, 1),
        ({"ticket_linked": "false"}, 2),
    ],
)
def test_summary_request_filters(params: dict[str, str], expected_total: int) -> None:
    headers = _token("support_filters_admin", "admin")
    db = TestingSessionLocal()
    _add_request(db, module_key="a", delivery_status=None)
    _add_request(db, module_key="b", delivery_status="")
    _add_request(db, module_key="c", delivery_status="released", external_ticket_key="GAIA-1")
    db.commit()
    db.close()

    response = client.get("/wiki/support/analytics/summary", params=params, headers=headers)

    assert response.status_code == 200
    assert response.json()["total_requests"] == expected_total
    assert sum(item["count"] for item in response.json()["top_modules"]) == expected_total


def test_summary_empty_window() -> None:
    headers = _token("support_empty_admin", "admin")

    response = client.get("/wiki/support/analytics/summary", headers=headers)

    assert response.status_code == 200
    assert response.json()["total_requests"] == 0
    assert response.json()["reopened_requests"] == 0
    assert response.json()["top_modules"] == []


def test_support_window_requests_orders_by_created_at_desc() -> None:
    db = TestingSessionLocal()
    older = _add_request(
        db, user_question="vecchia", created_at=datetime.combine(date.today(), datetime.min.time())
    )
    newer = _add_request(db, user_question="nuova")
    _add_request(db, user_question="fuori finestra", created_at=datetime(2000, 1, 1))
    db.commit()
    try:
        rows = support_analytics._support_window_requests(db, start_date=date.today())
        assert [row.id for row in rows] == [newer.id, older.id]
    finally:
        db.close()


# ── support analytics: insights (route + builder) ─────────────────────────────


def test_insights_route_end_to_end() -> None:
    headers = _token("support_insights_admin", "admin")
    db = TestingSessionLocal()
    canonical = _add_request(
        db,
        request_type="bug_report",
        module_key="accessi",
        page_path="/accessi",
        user_question="Errore login",
    )
    db.flush()
    for index in range(3):
        _add_request(
            db,
            request_type="bug_report",
            status="duplicate",
            module_key="accessi",
            page_path="/accessi",
            canonical_request_id=canonical.id,
            created_by=f"user{index}",
            user_question="Errore login",
        )
    no_match_conv = uuid.uuid4()
    guardrail_conv = uuid.uuid4()
    docs_conv = uuid.uuid4()
    _add_request(
        db, conversation_id=no_match_conv, user_question="a", module_key=None, page_path=None
    )
    _add_request(db, conversation_id=guardrail_conv, user_question="di", page_path="/x")
    _add_request(db, conversation_id=docs_conv, user_question="per")
    _add_request(db, conversation_id=uuid.uuid4(), user_question="senza audit")
    for conv, tool, mode, found in (
        (no_match_conv, "search", "live", 0),
        (guardrail_conv, "guardrail", "live", 1),
        (docs_conv, "search", "docs_only", 1),
    ):
        db.add(
            WikiToolAuditLog(
                username="u",
                role="viewer",
                intent="live_data",
                mode=mode,
                tool_name=tool,
                question_hash=str(conv),
                question_preview="p",
                conversation_id=conv,
                found=found,
            )
        )
    db.add(
        WikiRequestEvent(request_id=canonical.id, event_type="reopened_by_user", actor_username="u")
    )
    db.commit()
    db.close()

    response = client.get("/wiki/support/analytics/insights", headers=headers)

    assert response.status_code == 200
    items = response.json()["items"]
    assert response.json()["days"] == 30
    assert [item["insight_type"] for item in items] == [
        "duplicate_pressure",
        "guardrail_pressure",
        "feature_demand",
        "bug_hotspot",
        "delivery_bridge_gap",
        "top_cluster",
    ]
    assert items[0]["severity"] == "warning"
    assert items[0]["metric_value"] == "38%"
    assert items[1]["metric_value"] == "12%"
    # Pareggio 4-4 con "accessi": ordinamento key asc, le maiuscole precedono.
    assert items[2]["related_key"] == "Modulo non dichiarato"
    assert items[3]["related_key"] == "/accessi"
    assert items[5]["metric_value"] == 4
    assert items[5]["severity"] == "warning"
    assert items[5]["related_key"] == "accessi · bug report · errore / login"


def _cluster(total: int) -> WikiSupportClusterRead:
    return WikiSupportClusterRead(
        cluster_key="semantic:x",
        title="cluster x",
        request_type="bug_report",
        total_requests=total,
        open_requests=total,
        duplicate_requests=0,
        affected_users=2,
        latest_created_at=datetime(2026, 10, 1, 9, 0),
    )


def _insights(**overrides: object) -> list[tuple[str, str, object, str | None]]:
    values: dict[str, object] = {
        "total_requests": 10,
        "clusters": [],
        "top_modules": [],
        "top_pages": [],
        "duplicate_requests": 0,
        "reopened_requests": 0,
        "no_match_origin_requests": 0,
        "guardrail_origin_requests": 0,
        "docs_only_origin_requests": 0,
        "feature_requests": 0,
        "bug_reports": 0,
        "linked_ticket_requests": 0,
        "delivery_started_requests": 0,
    }
    values.update(overrides)
    return [
        (item.insight_type, item.severity, item.metric_value, item.related_key)
        for item in support_analytics._build_support_insights(**values)
    ]


def test_build_support_insights_no_requests() -> None:
    assert _insights(total_requests=0, duplicate_requests=5) == []


def test_build_support_insights_below_thresholds() -> None:
    assert _insights(total_requests=100) == []


def test_build_support_insights_warning_tier_capped_at_six() -> None:
    assert _insights(
        duplicate_requests=3,
        no_match_origin_requests=2,
        docs_only_origin_requests=3,
        guardrail_origin_requests=2,
        reopened_requests=3,
        feature_requests=4,
        bug_reports=3,
        linked_ticket_requests=4,
        delivery_started_requests=3,
        clusters=[_cluster(2)],
    ) == [
        ("duplicate_pressure", "warning", "30%", None),
        ("wiki_coverage_gap", "warning", "20%", None),
        ("docs_only_pressure", "warning", "30%", None),
        ("guardrail_pressure", "warning", "20%", None),
        ("negative_feedback_loop", "warning", 3, None),
        ("feature_demand", "info", "40%", None),
    ]


def test_build_support_insights_critical_tier_and_related_keys() -> None:
    assert _insights(
        duplicate_requests=4,
        no_match_origin_requests=4,
        reopened_requests=5,
        feature_requests=4,
        top_modules=[WikiSupportAnalyticsCountRead(key="accessi", count=3)],
    ) == [
        ("duplicate_pressure", "critical", "40%", None),
        ("wiki_coverage_gap", "critical", "40%", None),
        ("negative_feedback_loop", "critical", 5, None),
        ("feature_demand", "info", "40%", "accessi"),
        ("delivery_bridge_gap", "warning", "0%", None),
    ]


def test_build_support_insights_bug_bridge_gap_and_cluster() -> None:
    assert _insights(
        feature_requests=3,
        linked_ticket_requests=1,
        bug_reports=3,
        top_pages=[WikiSupportAnalyticsCountRead(key="/accessi", count=2)],
        clusters=[_cluster(5)],
    ) == [
        ("bug_hotspot", "warning", "30%", "/accessi"),
        ("delivery_bridge_gap", "warning", "33%", None),
        ("top_cluster", "warning", 5, "cluster x"),
    ]


def test_build_support_insights_coverage_gap_text_is_unchanged() -> None:
    insights = support_analytics._build_support_insights(
        total_requests=10,
        clusters=[],
        top_modules=[],
        top_pages=[],
        duplicate_requests=0,
        reopened_requests=0,
        no_match_origin_requests=2,
        guardrail_origin_requests=0,
        docs_only_origin_requests=0,
        feature_requests=0,
        bug_reports=0,
        linked_ticket_requests=0,
        delivery_started_requests=0,
    )

    assert [item.description for item in insights] == [
        "Una quota rilevante delle richieste nasce dopo un no-match del Wiki, "
        "segnale che l\u2019assistente non trova contesto utile."
    ]


def test_build_support_insights_delivery_visibility() -> None:
    assert _insights(
        linked_ticket_requests=4, delivery_started_requests=3, clusters=[_cluster(3)]
    ) == [
        ("delivery_visibility", "info", "40%", None),
        ("top_cluster", "info", 3, "cluster x"),
    ]
