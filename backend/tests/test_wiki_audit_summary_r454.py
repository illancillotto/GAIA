"""Caratterizzazione R454: riepilogo audit tool-call Wiki.

Fissa contatori, medie arrotondate, top count, latenza per modo e conteggi
giornalieri di ``summarize_wiki_tool_audit_logs`` su log sintetici, compreso
il caso tabella vuota (aggregati SQL senza righe) e i filtri.
"""

from __future__ import annotations

import uuid
from collections.abc import Generator
from datetime import datetime

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.modules.wiki.models import WikiToolAuditLog
from app.modules.wiki.services.audit_read_models import (
    WikiAuditCountReadModel,
    WikiAuditFilters,
    WikiAuditSummaryReadModel,
    list_related_wiki_tool_audit_logs,
    summarize_wiki_tool_audit_logs,
)


@pytest.fixture
def db() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    WikiToolAuditLog.__table__.create(engine)
    session = sessionmaker(bind=engine)()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def _log(**overrides: object) -> WikiToolAuditLog:
    values: dict[str, object] = {
        "username": "alice",
        "role": "viewer",
        "intent": "lookup",
        "mode": "docs_only",
        "tool_name": "search_docs",
        "module_key": "catasto",
        "question_hash": "h",
        "question_preview": "q",
        "success": 1,
        "found": 1,
        "latency_ms": 100,
        "created_at": datetime(2026, 10, 1, 9, 0),
    }
    values.update(overrides)
    return WikiToolAuditLog(**values)


def _count(key: str, count: int) -> WikiAuditCountReadModel:
    return WikiAuditCountReadModel(key=key, count=count)


def test_empty_table_returns_zero_summary(db: Session) -> None:
    summary = summarize_wiki_tool_audit_logs(db, filters=WikiAuditFilters())

    assert summary == WikiAuditSummaryReadModel(
        total=0,
        success_count=0,
        denied_count=0,
        no_match_count=0,
        docs_only_count=0,
        live_count=0,
        logic_count=0,
        hybrid_count=0,
        avg_latency_ms=0,
        top_tools=[],
        top_modules=[],
        top_intents=[],
        top_denied_tools=[],
        latency_by_mode=[],
        daily_counts=[],
    )
    assert type(summary.avg_latency_ms) is int


def _seed(db: Session) -> None:
    db.add_all(
        [
            _log(mode="docs_only", latency_ms=101, created_at=datetime(2026, 10, 1, 8)),
            _log(
                mode="docs_only",
                latency_ms=102,
                success=0,
                tool_name="sql",
                created_at=datetime(2026, 10, 1, 9),
            ),
            _log(
                mode="live_data",
                latency_ms=250,
                found=0,
                module_key=None,
                created_at=datetime(2026, 10, 2, 9),
            ),
            _log(
                mode="logic",
                latency_ms=33,
                success=0,
                tool_name="sql",
                intent="calc",
                created_at=datetime(2026, 10, 3),
            ),
            _log(
                mode="hybrid",
                latency_ms=7,
                success=0,
                tool_name="graph",
                created_at=datetime(2026, 10, 4),
            ),
            _log(
                mode="other",
                latency_ms=1,
                found=0,
                intent="calc",
                module_key="ruolo",
                created_at=datetime(2026, 10, 5),
            ),
        ]
        + [
            _log(mode="logic", latency_ms=10, created_at=datetime(2026, 10, day))
            for day in range(6, 12)
        ]
    )
    db.commit()


def test_populated_summary_aggregates_every_field(db: Session) -> None:
    _seed(db)

    summary = summarize_wiki_tool_audit_logs(db, filters=WikiAuditFilters())

    assert summary == WikiAuditSummaryReadModel(
        total=12,
        success_count=9,
        denied_count=3,
        no_match_count=2,
        docs_only_count=2,
        live_count=1,
        logic_count=7,
        hybrid_count=1,
        avg_latency_ms=46,
        top_tools=[_count("search_docs", 9), _count("sql", 2), _count("graph", 1)],
        top_modules=[_count("catasto", 10), _count("n/d", 1), _count("ruolo", 1)],
        top_intents=[_count("lookup", 10), _count("calc", 2)],
        top_denied_tools=[_count("sql", 2), _count("graph", 1)],
        latency_by_mode=[
            ("docs_only", 102),
            ("hybrid", 7),
            ("live_data", 250),
            ("logic", 13),
            ("other", 1),
        ],
        daily_counts=[
            ("2026-10-11", 1, 0),
            ("2026-10-10", 1, 0),
            ("2026-10-09", 1, 0),
            ("2026-10-08", 1, 0),
            ("2026-10-07", 1, 0),
            ("2026-10-06", 1, 0),
            ("2026-10-05", 1, 0),
        ],
    )
    assert all(type(value) is int for _mode, value in summary.latency_by_mode)


def test_filters_restrict_every_aggregate(db: Session) -> None:
    _seed(db)

    summary = summarize_wiki_tool_audit_logs(db, filters=WikiAuditFilters(success=False))

    assert (summary.total, summary.success_count, summary.denied_count) == (3, 0, 3)
    assert (
        summary.docs_only_count,
        summary.logic_count,
        summary.hybrid_count,
        summary.live_count,
    ) == (1, 1, 1, 0)
    assert summary.avg_latency_ms == 47
    assert summary.top_denied_tools == [_count("sql", 2), _count("graph", 1)]
    assert summary.latency_by_mode == [("docs_only", 102), ("hybrid", 7), ("logic", 33)]
    assert summary.daily_counts == [
        ("2026-10-04", 1, 1),
        ("2026-10-03", 1, 1),
        ("2026-10-01", 1, 1),
    ]


def test_related_logs_cover_missing_and_scope_variants(db: Session) -> None:
    bare = _log(
        question_hash="", entity_key=None, module_key=None, created_at=datetime(2026, 10, 1)
    )
    scoped = _log(question_hash="qh", entity_key="ek", created_at=datetime(2026, 10, 2))
    other_user = _log(username="bob", created_at=datetime(2026, 10, 3))
    db.add_all([bare, scoped, other_user])
    db.commit()

    assert list_related_wiki_tool_audit_logs(db, audit_id=uuid.uuid4()) == []
    assert [item.id for item in list_related_wiki_tool_audit_logs(db, audit_id=bare.id)] == [
        scoped.id
    ]
    assert list_related_wiki_tool_audit_logs(db, audit_id=scoped.id) == []
