"""Caratterizzazione W1238: conteggi dei cluster e ticket collegati nel support analytics Wiki.

Fissa ``open_requests``/``duplicate_requests``/``canonical_case_count`` di
``_cluster_requests``, i flag 0/1 di ``_origin_signal_counts`` e il conteggio dei ticket
collegati (solo chiave, solo URL, entrambi, nessuno) esposto da riepilogo e insight.
"""

from __future__ import annotations

import uuid
from collections.abc import Generator
from datetime import date, datetime, time
from types import SimpleNamespace

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.modules.wiki.models import WikiRequest, WikiToolAuditLog
from app.modules.wiki.routes import support_analytics

_FIXED_TODAY = date(2026, 3, 10)
_ADMIN = SimpleNamespace(role="admin")
_ROOT_ID = uuid.UUID("a1111111-1111-4111-8111-111111111111")


class _FrozenDate(date):
    @classmethod
    def today(cls) -> date:
        return _FIXED_TODAY


@pytest.fixture(autouse=True)
def _frozen_today(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(support_analytics, "date", _FrozenDate)


@pytest.fixture
def db() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    yield session
    session.close()
    Base.metadata.drop_all(engine)


def _item(index: int, status: str, **fields: object) -> SimpleNamespace:
    values: dict[str, object] = {
        "id": uuid.uuid4(),
        "canonical_request_id": _ROOT_ID,
        "status": status,
        "created_by": f"utente-{index}",
        "created_at": datetime(2026, 3, 1, 12, index),
        "request_type": "help_request",
        "module_key": "wiki",
        "page_path": "/wiki",
        "user_question": f"Domanda {index}",
        "desired_outcome": None,
        "observed_behavior": None,
        "expected_behavior": None,
    }
    values.update(fields)
    return SimpleNamespace(**values)


@pytest.mark.parametrize(
    ("statuses", "open_requests", "duplicate_requests"),
    [
        (["pending"], 1, 0),
        (["resolved", "duplicate", "rejected"], 0, 1),
        (["duplicate", "duplicate", "in_review"], 1, 2),
        (["pending", "in_review", "resolved", "rejected", "duplicate", "triaged"], 3, 1),
        (["", "resolved"], 1, 0),
    ],
)
def test_cluster_counts_open_and_duplicate_by_status(
    statuses: list[str], open_requests: int, duplicate_requests: int
) -> None:
    items = [_item(index, status) for index, status in enumerate(statuses)]

    clusters = support_analytics._cluster_requests(items, limit=8)

    assert [cluster.cluster_key for cluster in clusters] == [f"canonical:{_ROOT_ID}"]
    assert clusters[0].total_requests == len(statuses)
    assert clusters[0].open_requests == open_requests
    assert clusters[0].duplicate_requests == duplicate_requests


def test_cluster_canonical_case_and_affected_users() -> None:
    root = _item(0, "pending", id=_ROOT_ID, canonical_request_id=None, created_by=None)
    linked_root = _item(1, "duplicate", created_by="utente-1")
    same_user = _item(2, "duplicate", created_by="utente-1")
    other_root_id = uuid.UUID("b2222222-2222-4222-8222-222222222222")
    child_and_root = _item(3, "resolved", id=other_root_id, created_by="utente-3")
    nested = _item(4, "pending", canonical_request_id=other_root_id, created_by="utente-4")

    clusters = support_analytics._cluster_requests(
        [root, linked_root, same_user, child_and_root, nested], limit=8
    )

    by_key = {cluster.cluster_key: cluster for cluster in clusters}
    assert sorted(by_key) == [f"canonical:{_ROOT_ID}", f"canonical:{other_root_id}"]
    main = by_key[f"canonical:{_ROOT_ID}"]
    assert main.total_requests == 4
    assert main.open_requests == 1
    assert main.duplicate_requests == 2
    assert main.affected_users == 2
    # ``child_and_root`` e anche canonico di ``nested`` ma ha un proprio canonical: non conta.
    assert main.canonical_case_count == 1
    other = by_key[f"canonical:{other_root_id}"]
    assert other.total_requests == 1
    assert other.canonical_case_count == 0


def test_cluster_without_canonical_links_uses_semantic_key() -> None:
    item = _item(
        0,
        "pending",
        canonical_request_id=None,
        user_question="Errore esportazione",
        module_key="wiki",
    )

    clusters = support_analytics._cluster_requests([item], limit=8)

    assert clusters[0].cluster_key.startswith("semantic:help_request:wiki:wiki:")
    assert clusters[0].canonical_case_count == 0


def _request(index: int, **fields: object) -> WikiRequest:
    created_at = datetime.combine(_FIXED_TODAY, time(12, index))
    values: dict[str, object] = {
        "id": uuid.uuid4(),
        "user_question": f"Domanda W1238 {index}",
        "category": "support_request",
        "request_type": "feature_request",
        "status": "pending",
        "priority": "medium",
        "severity": "medium",
        "created_at": created_at,
        "updated_at": created_at,
    }
    values.update(fields)
    return WikiRequest(**values)


def _audit(
    conversation_id: uuid.UUID, no_match: int, guardrail: int, docs_only: int, *, suffix: str
) -> WikiToolAuditLog:
    return WikiToolAuditLog(
        username="audit_user",
        role="admin",
        intent="docs",
        mode="docs_only" if docs_only else "live",
        tool_name="guardrail" if guardrail else "search",
        conversation_id=conversation_id,
        question_hash=f"hash-{suffix}",
        question_preview="domanda",
        found=0 if no_match else 1,
    )


@pytest.mark.parametrize(
    ("flags", "expected"),
    [
        ((1, 0, 0), (1, 0, 0)),
        ((0, 1, 0), (0, 1, 0)),
        ((0, 0, 1), (0, 0, 1)),
        ((1, 1, 1), (1, 1, 1)),
        ((0, 0, 0), (0, 0, 0)),
    ],
)
def test_origin_signal_counts_adds_each_flag_once(
    db: Session, flags: tuple[int, int, int], expected: tuple[int, int, int]
) -> None:
    conversation_id = uuid.UUID("c3333333-3333-4333-8333-333333333333")
    no_match, guardrail, docs_only = flags
    db.add(_request(0, conversation_id=conversation_id))
    # Due righe di log identiche: MAX(CASE ...) resta 1, quindi la richiesta conta una volta.
    db.add_all(
        [
            _audit(conversation_id, no_match, guardrail, docs_only, suffix=suffix)
            for suffix in ("a", "b")
        ]
    )
    db.commit()
    requests = db.query(WikiRequest).all()

    assert support_analytics._origin_signal_counts(db, requests) == expected


def _seed_linked_tickets(db: Session) -> None:
    db.add_all(
        [
            _request(0, external_ticket_key="GAIA-1"),
            _request(1, external_ticket_url="https://tracker.example.test/1"),
            _request(
                2,
                external_ticket_key="GAIA-3",
                external_ticket_url="https://tracker.example.test/3",
            ),
            *[_request(index) for index in range(3, 9)],
        ]
    )
    db.commit()


def test_linked_ticket_count_in_summary(db: Session) -> None:
    _seed_linked_tickets(db)

    summary = support_analytics.get_wiki_support_analytics_summary(
        days=30, delivery_status=None, ticket_linked=None, db=db, current_user=_ADMIN
    )

    assert summary.linked_ticket_requests == 3
    assert summary.total_requests == 9
    assert summary.feature_requests == 9
    assert summary.canonical_cases == 0


def test_linked_ticket_count_in_insights(db: Session) -> None:
    _seed_linked_tickets(db)

    response = support_analytics.get_wiki_support_analytics_insights(
        days=30, delivery_status=None, ticket_linked=None, db=db, current_user=_ADMIN
    )

    gap = next(item for item in response.items if item.insight_type == "delivery_bridge_gap")
    assert gap.metric_value == "33%"


def test_summary_canonical_cases_ignores_children_without_requests(db: Session) -> None:
    root_id = uuid.UUID("d4444444-4444-4444-8444-444444444444")
    missing_root_id = uuid.UUID("e5555555-5555-4555-8555-555555555555")
    db.add_all(
        [
            _request(0, id=root_id),
            _request(1, canonical_request_id=root_id, status="duplicate"),
            _request(2, canonical_request_id=missing_root_id, status="duplicate"),
        ]
    )
    db.commit()

    summary = support_analytics.get_wiki_support_analytics_summary(
        days=30, delivery_status=None, ticket_linked=None, db=db, current_user=_ADMIN
    )

    assert summary.canonical_cases == 1
    assert summary.duplicate_requests == 2
