"""R222 characterization of the traffic entries built from stored rollup rows.

Pins how ``build_network_statistics_summary_from_rollups`` accumulates the
``domain``, ``destination`` and ``source_device`` rows: the label is overwritten
by the latest row (falling back to the dimension key), counters and bytes are
summed, the first non-empty tracked subject is kept, ``ip_address`` and
``device_id`` follow the latest row, and the ranking uses bytes then events.
"""

from datetime import UTC, datetime

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.modules.network import telemetry_rollups
from app.modules.network.models import (
    NetworkDevice,
    NetworkFirewallHourlyRollup,
    NetworkTrackedSubject,
)
from app.modules.network.telemetry_rollups import build_network_statistics_summary_from_rollups

engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)

FROZEN_NOW = datetime(2026, 10, 22, 9, 30, tzinfo=UTC)
HOUR_0 = datetime(2026, 10, 22, 8, 0, tzinfo=UTC)
HOUR_1 = datetime(2026, 10, 22, 9, 0, tzinfo=UTC)


class _FrozenDatetime(datetime):
    @classmethod
    def now(cls, tz=None):
        return FROZEN_NOW if tz is not None else FROZEN_NOW.replace(tzinfo=None)


@pytest.fixture
def db(monkeypatch):
    monkeypatch.setattr(telemetry_rollups, "datetime", _FrozenDatetime)
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()


def _row(bucket_start: datetime, category: str, dimension_key: str, **fields):
    return NetworkFirewallHourlyRollup(
        bucket_start=bucket_start, category=category, dimension_key=dimension_key, **fields
    )


def _traffic(items) -> list[tuple]:
    return [
        (
            item.label,
            item.ip_address,
            item.device_id,
            item.events_count,
            item.bytes_in,
            item.bytes_out,
            item.bytes_total,
            item.tracked_subject_id,
        )
        for item in items
    ]


def test_summary_accumulates_traffic_entries_from_rollup_rows(db) -> None:
    first = NetworkTrackedSubject(
        entity_type="domain", normalized_value="a.example", value="a.example", is_active=True
    )
    second = NetworkTrackedSubject(
        entity_type="ip", normalized_value="8.8.8.8", value="8.8.8.8", is_active=True
    )
    device = NetworkDevice(
        ip_address="192.168.1.10",
        lifecycle_state="active",
        status="online",
        first_seen_at=HOUR_0,
        last_seen_at=HOUR_0,
    )
    db.add_all([first, second, device])
    db.flush()
    db.add_all(
        [
            _row(HOUR_0, "summary", "all"),
            _row(HOUR_1, "summary", "all"),
            # hour 0: first observation of every traffic dimension
            _row(
                HOUR_0,
                "domain",
                "a.example",
                label="A Label",
                ip_address="1.1.1.1",
                device_id=device.id,
                tracked_subject_id=first.id,
                events_count=1,
                bytes_in=10,
                bytes_out=5,
            ),
            _row(HOUR_0, "domain", "b.example", events_count=4, bytes_in=7, bytes_out=8),
            _row(
                HOUR_0,
                "destination",
                "8.8.8.8",
                label="dns.google",
                ip_address="8.8.8.8",
                events_count=2,
                bytes_in=100,
                bytes_out=1,
            ),
            _row(
                HOUR_0,
                "destination",
                "lan",
                ip_address="10.0.0.5",
                events_count=9,
                bytes_in=50,
                bytes_out=51,
            ),
            _row(
                HOUR_0,
                "source_device",
                "pc",
                label="PC",
                ip_address="192.168.1.10",
                device_id=device.id,
                events_count=3,
                bytes_in=20,
                bytes_out=30,
            ),
            # hour 1: later rows overwrite label/ip/device, keep the first tracked subject
            _row(
                HOUR_1,
                "domain",
                "a.example",
                tracked_subject_id=second.id,
                events_count=2,
                bytes_in=1,
                bytes_out=2,
            ),
            _row(
                HOUR_1,
                "destination",
                "8.8.8.8",
                tracked_subject_id=second.id,
                events_count=1,
                bytes_in=3,
                bytes_out=4,
            ),
            _row(
                HOUR_1,
                "source_device",
                "pc",
                label="PC renamed",
                tracked_subject_id=first.id,
                events_count=1,
                bytes_in=5,
                bytes_out=6,
            ),
        ]
    )
    db.commit()

    summary = build_network_statistics_summary_from_rollups(db, window_hours=1)

    assert summary is not None
    assert summary.unique_domains == 2
    assert summary.unique_external_peers == 1
    assert summary.devices_with_traffic == 1
    assert _traffic(summary.top_domains) == [
        ("a.example", None, None, 3, 11, 7, 18, first.id),
        ("b.example", None, None, 4, 7, 8, 15, None),
    ]
    assert _traffic(summary.top_destinations) == [
        ("8.8.8.8", None, None, 3, 103, 5, 108, second.id),
        ("lan", "10.0.0.5", None, 9, 50, 51, 101, None),
    ]
    assert _traffic(summary.top_source_devices) == [
        ("PC renamed", None, None, 4, 25, 36, 61, first.id),
    ]


def test_summary_ranks_traffic_ties_by_events_count(db) -> None:
    db.add_all(
        [
            _row(HOUR_0, "summary", "all"),
            _row(HOUR_1, "summary", "all"),
            _row(HOUR_0, "domain", "few.example", events_count=1, bytes_in=5, bytes_out=5),
            _row(HOUR_0, "domain", "many.example", events_count=3, bytes_in=4, bytes_out=6),
        ]
    )
    db.commit()

    summary = build_network_statistics_summary_from_rollups(db, window_hours=1)

    assert summary is not None
    assert [item.label for item in summary.top_domains] == ["many.example", "few.example"]
