"""R895 characterization of the per-peer aggregation in ``_build_device_traffic_summary``.

Pins the top-peer ranking (top 5, ties kept in insertion order), the label vote
(most frequent hint, first seen wins on ties, resolver fallback when no hint),
the per-peer tracked subject id, the recent-events cap of 8 and events without
a peer IP. Synthetic SQLite only; ``_resolve_peer_label`` is replaced so no
network is used.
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

DEVICE_IP = "192.168.1.20"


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
def fake_resolver(monkeypatch: pytest.MonkeyPatch) -> list[str | None]:
    calls: list[str | None] = []

    def resolve(ip: str | None) -> str | None:
        calls.append(ip)
        return None if ip in {"7.7.7.7", "6.6.6.6"} else f"resolved-{ip}"

    monkeypatch.setattr(traffic, "_resolve_peer_label", resolve)
    return calls


def _seed(db):
    firewall = NetworkFirewall(
        vendor="Sophos", name="Sophos XGS87", management_ip="192.168.1.126", status="online"
    )
    db.add(firewall)
    now = datetime.now(UTC)
    device = NetworkDevice(
        ip_address=DEVICE_IP,
        hostname="pc-r895",
        lifecycle_state="active",
        status="online",
        first_seen_at=now,
        last_seen_at=now,
    )
    db.add(device)
    db.flush()
    tracked = {
        ip: NetworkTrackedSubject(entity_type="ip", normalized_value=ip, value=ip, is_active=True)
        for ip in ("2.2.2.2", "5.5.5.5")
    }
    tracked["inactive"] = NetworkTrackedSubject(
        entity_type="ip", normalized_value="3.3.3.3", value="3.3.3.3", is_active=False
    )
    db.add_all(tracked.values())
    specs = [
        # (event_type, parsed, src_ip, dst_ip, device_id)
        ("web.allowed", {"domain": "b.example", "bytes_sent": "10"}, DEVICE_IP, "2.2.2.2", None),
        ("web.allowed", {"domain": "a.example", "bytes_sent": "10"}, DEVICE_IP, "2.2.2.2", None),
        ("web.allowed", {"domain": "a.example", "bytes_received": "5"}, DEVICE_IP, "2.2.2.2", None),
        ("web.allowed", {"domain": "x.example", "bytes_sent": "4"}, DEVICE_IP, "3.3.3.3", None),
        ("web.allowed", {"domain": "y.example", "bytes_sent": "4"}, DEVICE_IP, "3.3.3.3", None),
        ("firewall.drop", {"bytes_sent": "6", "bytes_received": "2"}, "4.4.4.4", DEVICE_IP, None),
        ("web.allowed", {"bytes_sent": "8"}, DEVICE_IP, "5.5.5.5", None),
        ("firewall.blocked", {}, DEVICE_IP, "6.6.6.6", None),
        ("system.info", {"bytes_sent": "9"}, DEVICE_IP, "7.7.7.7", None),
        ("system.info", {"bytes_sent": "50"}, None, None, "device"),
        ("web.allowed", {"bytes_sent": "1"}, DEVICE_IP, "8.8.4.4", None),
    ]
    events = [
        NetworkFirewallEvent(
            firewall_id=firewall.id,
            device_id=device.id if device_ref else None,
            source="sophos_syslog",
            event_type=event_type,
            severity="info",
            src_ip=src_ip,
            dst_ip=dst_ip,
            protocol="TCP",
            raw_payload=json.dumps({"parsed": parsed}),
            observed_at=now - timedelta(minutes=index + 1),
        )
        for index, (event_type, parsed, src_ip, dst_ip, device_ref) in enumerate(specs)
    ]
    db.add_all(events)
    db.commit()
    return device, {ip: tracked[ip].id for ip in ("2.2.2.2", "5.5.5.5")}, events


def test_top_peers_rank_labels_and_tracked_ids(db, fake_resolver):
    device, ids, _events = _seed(db)

    summary = traffic._build_device_traffic_summary(db, device)

    assert summary.total_events == 11
    assert summary.allowed_events == 7
    assert summary.blocked_events == 2
    assert summary.bytes_in == 5 + 6
    assert summary.bytes_out == 10 + 10 + 4 + 4 + 2 + 8 + 9 + 1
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
        ("2.2.2.2", "a.example", 3, 5, 20, ids["2.2.2.2"]),
        ("7.7.7.7", None, 1, 0, 9, None),
        ("3.3.3.3", "x.example", 2, 0, 8, None),
        ("4.4.4.4", "resolved-4.4.4.4", 1, 6, 2, None),
        ("5.5.5.5", "resolved-5.5.5.5", 1, 0, 8, ids["5.5.5.5"]),
    ]
    # One resolver call per event with a peer IP and no hostname, plus one
    # fallback call per top peer without any label hint (7.7.7.7 only).
    assert fake_resolver == [
        "4.4.4.4",
        "5.5.5.5",
        "6.6.6.6",
        "7.7.7.7",
        "8.8.4.4",
        "7.7.7.7",
    ]


def test_recent_events_are_capped_at_eight_newest(db):
    device, ids, events = _seed(db)

    summary = traffic._build_device_traffic_summary(db, device)

    assert summary.last_observed_at == events[0].observed_at
    assert [
        (item.id, item.peer_ip, item.peer_label, item.tracked_peer_ip_subject_id)
        for item in summary.recent_events
    ] == [
        (events[0].id, "2.2.2.2", "b.example", ids["2.2.2.2"]),
        (events[1].id, "2.2.2.2", "a.example", ids["2.2.2.2"]),
        (events[2].id, "2.2.2.2", "a.example", ids["2.2.2.2"]),
        (events[3].id, "3.3.3.3", "x.example", None),
        (events[4].id, "3.3.3.3", "y.example", None),
        (events[5].id, "4.4.4.4", "resolved-4.4.4.4", None),
        (events[6].id, "5.5.5.5", "resolved-5.5.5.5", ids["5.5.5.5"]),
        (events[7].id, "6.6.6.6", None, None),
    ]


def test_event_without_peer_ip_counts_only_in_totals(db):
    device, _ids, _events = _seed(db)

    summary = traffic._build_device_traffic_summary(db, device, window_hours=1)

    assert summary.total_events == 11
    assert "None" not in {peer.ip_address for peer in summary.top_peers}
    assert sum(peer.events_count for peer in summary.top_peers) == 8
