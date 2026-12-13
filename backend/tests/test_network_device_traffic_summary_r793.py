"""R793 characterization of ``_build_device_traffic_summary`` tracked ids.

Pins the ``tracked_*_subject_id`` fields of the recent events and the
``tracked_subject_id`` of the top peers, for tracked and untracked peer IPs,
domains and URLs (including a non-string URL), together with the full
payload, the ordering and the totals. Synthetic SQLite only; the DNS lookup
of ``_resolve_peer_label`` is replaced so no network is used.
"""

import json
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.modules.network.models import (
    NetworkDevice,
    NetworkFirewall,
    NetworkFirewallEvent,
    NetworkTrackedSubject,
)
from app.modules.network.router.helpers import traffic

engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)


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
def no_dns(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(traffic, "_resolve_peer_label", lambda ip: f"resolved-{ip}")


def _seed(db):
    firewall = NetworkFirewall(
        vendor="Sophos", name="Sophos XGS87", management_ip="192.168.1.126", status="online"
    )
    db.add(firewall)
    now = datetime.now(UTC)
    device = NetworkDevice(
        ip_address="192.168.1.10",
        hostname="pc-r793",
        lifecycle_state="active",
        status="online",
        first_seen_at=now,
        last_seen_at=now,
    )
    db.add(device)
    db.flush()
    subjects = {
        "ip": NetworkTrackedSubject(
            entity_type="ip", normalized_value="8.8.8.8", value="8.8.8.8", is_active=True
        ),
        "domain": NetworkTrackedSubject(
            entity_type="domain",
            normalized_value="tracked.example",
            value="tracked.example",
            is_active=True,
        ),
        "url": NetworkTrackedSubject(
            entity_type="url",
            normalized_value="https://tracked.example/path",
            value="https://tracked.example/path",
            is_active=True,
        ),
    }
    db.add_all(subjects.values())
    specs = [
        # (event_type, parsed, src_ip, dst_ip, minutes_ago)
        (
            "web.allowed",
            {
                "domain": "Tracked.Example",
                "url": "https://tracked.example/path",
                "bytes_sent": "10",
                "bytes_received": "30",
            },
            device.ip_address,
            "8.8.8.8",
            1,
        ),
        (
            "firewall.deny",
            {"url": 123, "bytes_sent": "5", "bytes_received": "7"},
            "1.1.1.1",
            device.ip_address,
            2,
        ),
        (
            "web.allowed",
            {"url": "https://plain.example/x", "bytes_sent": "100", "bytes_received": "1"},
            device.ip_address,
            "9.9.9.9",
            3,
        ),
        (
            "system.info",
            {"domain": "tracked.example", "bytes_sent": "2", "bytes_received": "4"},
            device.ip_address,
            "8.8.8.8",
            4,
        ),
    ]
    events = [
        NetworkFirewallEvent(
            firewall_id=firewall.id,
            source="sophos_syslog",
            event_type=event_type,
            severity="info",
            src_ip=src_ip,
            dst_ip=dst_ip,
            protocol="TCP",
            raw_payload=json.dumps({"parsed": parsed}),
            observed_at=now - timedelta(minutes=minutes_ago),
        )
        for event_type, parsed, src_ip, dst_ip, minutes_ago in specs
    ]
    db.add_all(events)
    db.commit()
    return device, {key: subject.id for key, subject in subjects.items()}, events


def test_recent_events_pin_tracked_subject_ids(db):
    device, ids, events = _seed(db)

    summary = traffic._build_device_traffic_summary(db, device, window_hours=6)

    assert summary.window_hours == 6
    assert summary.total_events == 4
    assert summary.allowed_events == 2
    assert summary.blocked_events == 1
    assert summary.bytes_in == 30 + 5 + 1 + 4
    assert summary.bytes_out == 10 + 7 + 100 + 2
    assert summary.last_observed_at == events[0].observed_at
    assert [
        (
            item.id,
            item.event_type,
            item.src_ip,
            item.dst_ip,
            item.peer_ip,
            item.peer_label,
            item.bytes_in,
            item.bytes_out,
            item.tracked_peer_ip_subject_id,
            item.tracked_peer_label_subject_id,
            item.tracked_url_subject_id,
        )
        for item in summary.recent_events
    ] == [
        (
            events[0].id,
            "web.allowed",
            "192.168.1.10",
            "8.8.8.8",
            "8.8.8.8",
            "Tracked.Example",
            30,
            10,
            ids["ip"],
            ids["domain"],
            ids["url"],
        ),
        (
            events[1].id,
            "firewall.deny",
            "1.1.1.1",
            "192.168.1.10",
            "1.1.1.1",
            "resolved-1.1.1.1",
            5,
            7,
            None,
            None,
            None,
        ),
        (
            events[2].id,
            "web.allowed",
            "192.168.1.10",
            "9.9.9.9",
            "9.9.9.9",
            "plain.example",
            1,
            100,
            None,
            None,
            None,
        ),
        (
            events[3].id,
            "system.info",
            "192.168.1.10",
            "8.8.8.8",
            "8.8.8.8",
            "tracked.example",
            4,
            2,
            ids["ip"],
            ids["domain"],
            None,
        ),
    ]


def test_top_peers_pin_tracked_subject_id_and_order(db):
    device, ids, _events = _seed(db)

    summary = traffic._build_device_traffic_summary(db, device)

    assert [
        (
            peer.ip_address,
            peer.label,
            peer.events_count,
            peer.bytes_in,
            peer.bytes_out,
            peer.tracked_subject_id,
        )
        for peer in summary.top_peers
    ] == [
        ("9.9.9.9", "plain.example", 1, 1, 100, None),
        ("8.8.8.8", "Tracked.Example", 2, 34, 12, ids["ip"]),
        ("1.1.1.1", "resolved-1.1.1.1", 1, 5, 7, None),
    ]
