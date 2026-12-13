"""Characterization of the public wiki backfill chain listing and summary (W1241)."""

from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta
from typing import Any

import pytest

from app.core.datetime_compat import UTC
from app.modules.wiki.models import WikiConversationMetricsBackfillJob
from app.modules.wiki.services import conversation_backfill_jobs as svc

BASE = datetime(2026, 1, 1, tzinfo=UTC)
FILTERS: dict[str, Any] = {
    "latest_status": "failed",
    "requested_by": "bob",
    "has_active_retry": False,
    "sort_by": "retry_count_desc",
}


def _row(
    name: str, *, status: str, requested_by: str, created: int, parent: str | None = None
) -> WikiConversationMetricsBackfillJob:
    return WikiConversationMetricsBackfillJob(
        id=uuid.uuid5(uuid.NAMESPACE_URL, name),
        parent_job_id=uuid.uuid5(uuid.NAMESPACE_URL, parent) if parent else None,
        retry_count=1 if parent else 0,
        status=status,
        requested_by=requested_by,
        start_date=date(2026, 1, 1),
        end_date=date(2026, 1, 2),
        progress_total_days=2,
        progress_completed_days=0,
        created_at=BASE + timedelta(hours=created),
    )


def _rows() -> list[WikiConversationMetricsBackfillJob]:
    return [
        _row("c", status="pending", requested_by="alice", created=4),
        _row("a-retry", status="failed", requested_by="bob", created=3, parent="a"),
        _row("b", status="failed", requested_by="bob", created=2),
        _row("a", status="failed", requested_by="bob", created=1),
        _row("d", status="completed", requested_by="carol", created=0),
    ]


@pytest.fixture
def load_calls(monkeypatch: pytest.MonkeyPatch) -> list[object]:
    calls: list[object] = []

    def _load(db: object) -> list[WikiConversationMetricsBackfillJob]:
        calls.append(db)
        return _rows()

    monkeypatch.setattr(svc, "_load_backfill_job_rows", _load)
    return calls


def _root_names(chains: list[svc.WikiConversationMetricsBackfillJobChainReadModel]) -> list[str]:
    by_root = {uuid.uuid5(uuid.NAMESPACE_URL, name): name for name in "abcd"}
    return [by_root[chain.root_job_id] for chain in chains]


def test_list_defaults_to_latest_created_desc_and_applies_limit(load_calls: list[object]) -> None:
    db = object()
    assert _root_names(svc.list_wiki_conversation_metrics_backfill_job_chains(db)) == [
        "c",
        "a",
        "b",
        "d",
    ]
    assert _root_names(svc.list_wiki_conversation_metrics_backfill_job_chains(db, limit=2)) == [
        "c",
        "a",
    ]
    assert load_calls == [db, db]


def test_list_applies_filters_and_sort_before_limit(load_calls: list[object]) -> None:
    db = object()
    chains = svc.list_wiki_conversation_metrics_backfill_job_chains(db, limit=1, **FILTERS)
    assert _root_names(chains) == ["a"]
    assert chains[0].retry_count_total == 1
    assert load_calls == [db]


def test_summary_applies_filters_on_the_same_chains(load_calls: list[object]) -> None:
    db = object()
    summary = svc.summarize_wiki_conversation_metrics_backfill_job_chains(db, **FILTERS)
    assert summary.total_chains == 2
    assert summary.failed_chains == 2
    assert summary.chains_with_active_retry == 0
    assert summary.completed_chains == 0
    assert summary.avg_retries_per_chain == 0.5
    assert summary.oldest_active_chain_created_at is None
    assert load_calls == [db]


@pytest.mark.parametrize(
    ("call", "kwargs", "expected_sort"),
    [
        (svc.list_wiki_conversation_metrics_backfill_job_chains, {}, "latest_created_desc"),
        (svc.summarize_wiki_conversation_metrics_backfill_job_chains, {}, "failed_first"),
        (svc.list_wiki_conversation_metrics_backfill_job_chains, FILTERS, "retry_count_desc"),
        (svc.summarize_wiki_conversation_metrics_backfill_job_chains, FILTERS, "retry_count_desc"),
    ],
)
def test_public_entry_points_forward_every_filter_once(
    monkeypatch: pytest.MonkeyPatch,
    load_calls: list[object],
    call: Any,
    kwargs: dict[str, Any],
    expected_sort: str,
) -> None:
    seen: list[tuple[list[Any], dict[str, Any]]] = []

    def _spy(chains: list[Any], **received: Any) -> list[Any]:
        seen.append((chains, received))
        return []

    monkeypatch.setattr(svc, "_filter_and_sort_job_chains", _spy)
    db = object()
    call(db, **kwargs)

    assert load_calls == [db]
    assert len(seen) == 1
    chains, received = seen[0]
    assert _root_names(chains) == ["c", "a", "b", "d"]
    assert received == {
        "latest_status": kwargs.get("latest_status"),
        "requested_by": kwargs.get("requested_by"),
        "has_active_retry": kwargs.get("has_active_retry"),
        "sort_by": expected_sort,
    }


def test_get_chain_uses_the_same_loaded_chains(load_calls: list[object]) -> None:
    db = object()
    root_id = uuid.uuid5(uuid.NAMESPACE_URL, "a")
    chain = svc.get_wiki_conversation_metrics_backfill_job_chain(db, root_job_id=root_id)
    assert chain is not None
    assert [item.id for item in chain.items] == [root_id, uuid.uuid5(uuid.NAMESPACE_URL, "a-retry")]
    assert (
        svc.get_wiki_conversation_metrics_backfill_job_chain(db, root_job_id=uuid.uuid4()) is None
    )
    assert load_calls == [db, db]
