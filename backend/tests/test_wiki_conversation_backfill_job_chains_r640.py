"""Characterization of wiki backfill job chain filtering and sorting (R640)."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta

import pytest

from app.core.datetime_compat import UTC
from app.modules.wiki.services import conversation_backfill_jobs as svc

BASE = datetime(2026, 1, 1, tzinfo=UTC)


def _job(
    name: str, *, requested_by: str, created: int
) -> svc.WikiConversationMetricsBackfillJobReadModel:
    return svc.WikiConversationMetricsBackfillJobReadModel(
        id=uuid.uuid5(uuid.NAMESPACE_URL, name),
        parent_job_id=None,
        retry_count=0,
        status="completed",
        requested_by=requested_by,
        start_date="2026-01-01",
        end_date="2026-01-02",
        data_complete_from=None,
        progress_total_days=1,
        progress_completed_days=1,
        progress_percent=100,
        progress_message=None,
        error_detail=None,
        created_at=BASE + timedelta(hours=created),
        started_at=None,
        finished_at=None,
    )


def _chain(
    name: str,
    *,
    status: str,
    active: bool,
    retries: int,
    oldest: int,
    latest: int,
    requesters: tuple[str, ...] = ("alice",),
) -> svc.WikiConversationMetricsBackfillJobChainReadModel:
    items = [
        _job(f"{name}-{index}", requested_by=who, created=latest)
        for index, who in enumerate(requesters)
    ]
    return svc.WikiConversationMetricsBackfillJobChainReadModel(
        root_job_id=uuid.uuid5(uuid.NAMESPACE_URL, name),
        chain_status=status,
        retry_count_total=retries,
        has_active_retry=active,
        oldest_created_at=BASE + timedelta(hours=oldest),
        latest_job=items[0],
        items=items,
    )


def _chains() -> list[svc.WikiConversationMetricsBackfillJobChainReadModel]:
    return [
        _chain("a", status="completed", active=False, retries=1, oldest=1, latest=5),
        _chain(
            "b", status="failed", active=False, retries=2, oldest=2, latest=3, requesters=("bob",)
        ),
        _chain(
            "c",
            status="running",
            active=True,
            retries=0,
            oldest=0,
            latest=4,
            requesters=("bob", "alice"),
        ),
        _chain("d", status="failed", active=True, retries=2, oldest=3, latest=6),
        _chain(
            "e", status="pending", active=True, retries=1, oldest=0, latest=2, requesters=("carol",)
        ),
        # f ties with b on every failed_first and retry_count_desc key: stability must keep b before f.
        _chain(
            "f", status="failed", active=False, retries=2, oldest=2, latest=3, requesters=("bob",)
        ),
        # g ties with c on every oldest_active_first key.
        _chain("g", status="running", active=True, retries=0, oldest=0, latest=4),
    ]


def _names(chains: list[svc.WikiConversationMetricsBackfillJobChainReadModel]) -> list[str]:
    by_root = {uuid.uuid5(uuid.NAMESPACE_URL, name): name for name in "abcdefg"}
    return [by_root[chain.root_job_id] for chain in chains]


@pytest.mark.parametrize(
    ("sort_by", "expected"),
    [
        ("failed_first", ["d", "b", "f", "c", "g", "e", "a"]),
        ("retry_count_desc", ["d", "b", "f", "a", "e", "c", "g"]),
        ("oldest_active_first", ["c", "g", "e", "d", "a", "b", "f"]),
        ("latest_created_desc", ["d", "a", "c", "g", "b", "f", "e"]),
        ("unknown_value", ["d", "a", "c", "g", "b", "f", "e"]),
    ],
)
def test_sort_modes_keep_order_and_stability(sort_by: str, expected: list[str]) -> None:
    assert _names(svc._filter_and_sort_job_chains(_chains(), sort_by=sort_by)) == expected


def test_default_sort_is_failed_first_and_sorts_input_in_place() -> None:
    chains = _chains()
    result = svc._filter_and_sort_job_chains(chains)
    assert result is chains
    assert _names(chains) == ["d", "b", "f", "c", "g", "e", "a"]


@pytest.mark.parametrize(
    ("filters", "expected"),
    [
        ({"latest_status": "failed"}, ["d", "b", "f"]),
        ({"latest_status": "missing"}, []),
        ({"requested_by": "alice"}, ["d", "c", "g", "a"]),
        ({"requested_by": "bob"}, ["b", "f", "c"]),
        ({"has_active_retry": True}, ["d", "c", "g", "e"]),
        ({"has_active_retry": False}, ["b", "f", "a"]),
        ({"latest_status": "failed", "requested_by": "bob", "has_active_retry": False}, ["b", "f"]),
        ({"latest_status": "running", "has_active_retry": False}, []),
    ],
)
def test_filters_combine_and_return_new_list(
    filters: dict[str, object], expected: list[str]
) -> None:
    chains = _chains()
    result = svc._filter_and_sort_job_chains(chains, **filters)
    assert _names(result) == expected
    assert result is not chains
    assert _names(chains) == list("abcdefg")
