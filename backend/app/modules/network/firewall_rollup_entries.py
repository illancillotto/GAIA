"""Accumulation of hourly firewall rollup entries.

Entries are keyed by ``(bucket_start, category, dimension_key)``. Each firewall
event contributes descriptive attributes, where the first non-empty value wins,
and counters, which are summed.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Any

RollupKey = tuple[datetime, str, str]


@dataclass(frozen=True, slots=True)
class RollupContribution:
    """Attributes and counters that one firewall event adds to a rollup entry."""

    label: str | None = None
    ip_address: str | None = None
    device_id: int | None = None
    tracked_subject_id: int | None = None
    events_count: int = 0
    allowed_events: int = 0
    blocked_events: int = 0
    bytes_in: int = 0
    bytes_out: int = 0


def upsert_rollup_entry(
    rows: dict[RollupKey, dict[str, Any]],
    key: RollupKey,
    contribution: RollupContribution,
) -> None:
    bucket_start, category, dimension_key = key
    entry = rows.setdefault(
        key,
        {
            "bucket_start": bucket_start,
            "category": category,
            "dimension_key": dimension_key,
            "label": contribution.label,
            "ip_address": contribution.ip_address,
            "device_id": contribution.device_id,
            "tracked_subject_id": contribution.tracked_subject_id,
            "events_count": 0,
            "allowed_events": 0,
            "blocked_events": 0,
            "bytes_in": 0,
            "bytes_out": 0,
        },
    )
    if contribution.label and not entry["label"]:
        entry["label"] = contribution.label
    if contribution.ip_address and not entry["ip_address"]:
        entry["ip_address"] = contribution.ip_address
    if contribution.device_id and not entry["device_id"]:
        entry["device_id"] = contribution.device_id
    if contribution.tracked_subject_id and not entry["tracked_subject_id"]:
        entry["tracked_subject_id"] = contribution.tracked_subject_id
    entry["events_count"] += contribution.events_count
    entry["allowed_events"] += contribution.allowed_events
    entry["blocked_events"] += contribution.blocked_events
    entry["bytes_in"] += contribution.bytes_in
    entry["bytes_out"] += contribution.bytes_out
