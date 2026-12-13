"""Characterization of the network dashboard summary counters (R668)."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.db.base import Base
from app.modules.network import services
from app.modules.network.models import (
    FloorPlan,
    NetworkAlert,
    NetworkDevice,
    NetworkFirewall,
    NetworkScan,
)

ZERO_COUNTERS = {
    "total_devices": 0,
    "online_devices": 0,
    "offline_devices": 0,
    "open_alerts": 0,
    "firewalls_online": 0,
    "scans_last_24h": 0,
    "floor_plans": 0,
}


@pytest.fixture
def summary_db():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        yield session
    engine.dispose()


def _seed(db: Session) -> datetime:
    now = datetime.now(UTC)
    devices = [
        NetworkDevice(ip_address="10.0.0.1", status="online"),
        NetworkDevice(ip_address="10.0.0.2", status="online"),
        NetworkDevice(ip_address="10.0.0.3", status="offline"),
        NetworkDevice(ip_address="10.0.0.4", status="unknown"),
        NetworkDevice(ip_address="10.0.0.5", status="online", lifecycle_state="retired"),
        NetworkDevice(ip_address="10.0.0.6", status="offline", lifecycle_state="retired"),
    ]
    db.add_all(devices)
    db.flush()
    db.add_all(
        [
            NetworkAlert(device_id=devices[0].id, alert_type="A", title="A", status="open"),
            NetworkAlert(device_id=devices[1].id, alert_type="B", title="B", status="open"),
            NetworkAlert(device_id=devices[2].id, alert_type="C", title="C", status="resolved"),
            NetworkFirewall(vendor="sophos", name="fw-1", status="online"),
            NetworkFirewall(vendor="sophos", name="fw-2", status="offline"),
            FloorPlan(name="Ground", floor_label="0"),
            FloorPlan(name="First", floor_label="1"),
            FloorPlan(name="Second", floor_label="2"),
        ]
    )
    latest = now - timedelta(minutes=5)
    db.add_all(
        [
            NetworkScan(
                network_range="10.0.0.0/24",
                started_at=now - timedelta(hours=1),
                completed_at=latest,
            ),
            NetworkScan(
                network_range="10.0.0.0/24",
                started_at=now - timedelta(hours=48),
                completed_at=now - timedelta(hours=47),
            ),
        ]
    )
    db.flush()
    return latest


def test_empty_database_reports_integer_zero_counters(summary_db):
    summary = services.get_network_dashboard_summary(summary_db)

    assert summary == {**ZERO_COUNTERS, "latest_scan_at": None}
    for key in ZERO_COUNTERS:
        assert type(summary[key]) is int, key


@pytest.mark.parametrize(
    ("key", "expected"),
    [
        ("total_devices", 4),
        ("online_devices", 2),
        ("offline_devices", 1),
        ("open_alerts", 2),
        ("firewalls_online", 1),
        ("scans_last_24h", 1),
        ("floor_plans", 3),
    ],
)
def test_populated_counters_apply_their_filters(summary_db, key, expected):
    _seed(summary_db)

    summary = services.get_network_dashboard_summary(summary_db)

    assert summary[key] == expected
    assert type(summary[key]) is int


def test_populated_summary_exposes_latest_completed_scan(summary_db):
    latest = _seed(summary_db)

    summary = services.get_network_dashboard_summary(summary_db)

    assert list(summary) == [*ZERO_COUNTERS, "latest_scan_at"]
    assert summary["latest_scan_at"].replace(tzinfo=None) == latest.replace(tzinfo=None)
