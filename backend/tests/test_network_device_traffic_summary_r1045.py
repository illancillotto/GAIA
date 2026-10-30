"""R1045 characterization of ``_build_device_traffic_summary`` selection and counters.

Pins which events the query selects for a device (time window, device id,
source or destination IP; other devices excluded), the newest-first order seen
through ``last_observed_at`` and ``recent_events``, and the allowed/blocked
classification of event types (case-insensitive, one event can count in both).
Synthetic SQLite only; ``_resolve_peer_label`` is replaced so no network is used.
"""

import json
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.modules.network.models import NetworkDevice, NetworkFirewall, NetworkFirewallEvent
from app.modules.network.router.helpers import traffic

engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)

DEVICE_IP = "192.168.1.30"
OTHER_IP = "192.168.1.31"


@pytest.fixture
def db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture(autouse=True)
def _no_network(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(traffic, "_resolve_peer_label", lambda _ip: None)


def _seed(db, specs):
    """Store events from (event_type, src_ip, dst_ip, device_ref, minutes_ago) specs."""
    firewall = NetworkFirewall(
        vendor="Sophos", name="Sophos XGS87", management_ip="192.168.1.126", status="online"
    )
    db.add(firewall)
    now = datetime.now(UTC)
    devices = {
        ref: NetworkDevice(
            ip_address=ip,
            hostname=f"pc-{ref}",
            lifecycle_state="active",
            status="online",
            first_seen_at=now,
            last_seen_at=now,
        )
        for ref, ip in (("device", DEVICE_IP), ("other", OTHER_IP))
    }
    db.add_all(devices.values())
    db.flush()
    events = [
        NetworkFirewallEvent(
            firewall_id=firewall.id,
            device_id=devices[device_ref].id if device_ref else None,
            source="sophos_syslog",
            event_type=event_type,
            severity="info",
            src_ip=src_ip,
            dst_ip=dst_ip,
            protocol="TCP",
            raw_payload=json.dumps({"parsed": {"bytes_sent": "1"}}),
            observed_at=now - timedelta(minutes=minutes_ago),
        )
        for event_type, src_ip, dst_ip, device_ref, minutes_ago in specs
    ]
    db.add_all(events)
    db.commit()
    return devices["device"], events


SELECTION_SPECS = [
    # (event_type, src_ip, dst_ip, device_ref, minutes_ago)
    ("system.info", DEVICE_IP, "8.8.8.8", None, 30),  # 0: source IP match
    ("system.info", "9.9.9.9", DEVICE_IP, None, 10),  # 1: destination IP match
    ("system.info", None, None, "device", 20),  # 2: device id match only
    ("system.info", OTHER_IP, "8.8.8.8", "other", 5),  # 3: other device
    ("system.info", DEVICE_IP, "8.8.8.8", None, 200),  # 4: outside a 2h window
    ("system.info", "1.1.1.1", "2.2.2.2", None, 1),  # 5: unrelated traffic
]


@pytest.mark.parametrize(
    ("window_hours", "expected_indexes"),
    [
        (2, [1, 2, 0]),
        (4, [1, 2, 0, 4]),
    ],
)
def test_query_selects_device_events_in_window_newest_first(db, window_hours, expected_indexes):
    device, events = _seed(db, SELECTION_SPECS)

    summary = traffic._build_device_traffic_summary(db, device, window_hours=window_hours)

    assert summary.window_hours == window_hours
    assert summary.total_events == len(expected_indexes)
    assert [item.id for item in summary.recent_events] == [
        events[index].id for index in expected_indexes
    ]
    assert summary.last_observed_at == events[expected_indexes[0]].observed_at


def test_window_without_device_events_returns_empty_summary(db):
    device, _events = _seed(db, [("system.info", DEVICE_IP, "8.8.8.8", None, 200)])

    summary = traffic._build_device_traffic_summary(db, device, window_hours=1)

    assert summary.model_dump() == traffic.NetworkDeviceTrafficSummary(window_hours=1).model_dump()


@pytest.mark.parametrize(
    ("event_type", "allowed", "blocked"),
    [
        ("web.allowed", 1, 0),
        ("ALLOW", 1, 0),
        ("firewall.deny", 0, 1),
        ("Firewall.Denied", 0, 1),
        ("ips.BLOCK", 0, 1),
        ("packet.drop", 0, 1),
        ("allow-then-drop", 1, 1),
        ("system.info", 0, 0),
        ("", 0, 0),
    ],
)
def test_event_type_classification(db, event_type, allowed, blocked):
    device, _events = _seed(db, [(event_type, DEVICE_IP, "8.8.8.8", None, 5)])

    summary = traffic._build_device_traffic_summary(db, device)

    assert summary.total_events == 1
    assert (summary.allowed_events, summary.blocked_events) == (allowed, blocked)
