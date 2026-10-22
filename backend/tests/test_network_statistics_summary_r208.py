"""R208 characterization of the live network statistics traffic maps.

Pins every field of the domain, destination and source-device rows of
``_build_network_statistics_summary`` (counts, bytes, totals, labels, device id
and ``tracked_subject_id`` for tracked and untracked keys) and checks that the
F06c redaction of ``tracked_*_id`` for non-admin users still applies.
"""

import json
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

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
from app.modules.network.router.helpers.tracking_visibility import (
    _hide_tracking_ids_for_non_admin,
)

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


def _event(firewall, *, parsed, src_ip, dst_ip, minutes_ago):
    return NetworkFirewallEvent(
        firewall_id=firewall.id,
        source="sophos_syslog",
        event_type="web.allowed",
        severity="info",
        src_ip=src_ip,
        dst_ip=dst_ip,
        protocol="TCP",
        raw_payload=json.dumps({"parsed": parsed}),
        observed_at=datetime.now(UTC) - timedelta(minutes=minutes_ago),
    )


def _rows(items):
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


def _seed(db):
    firewall = NetworkFirewall(
        vendor="Sophos", name="Sophos XGS87", management_ip="192.168.1.126", status="online"
    )
    db.add(firewall)
    now = datetime.now(UTC)
    tracked_device = NetworkDevice(
        ip_address="192.168.1.10",
        hostname="pc-tracked",
        lifecycle_state="active",
        status="online",
        first_seen_at=now,
        last_seen_at=now,
    )
    plain_device = NetworkDevice(
        ip_address="192.168.1.20",
        hostname="pc-plain",
        lifecycle_state="active",
        status="online",
        first_seen_at=now,
        last_seen_at=now,
    )
    db.add_all([tracked_device, plain_device])
    db.flush()
    subjects = {
        "ip": NetworkTrackedSubject(
            entity_type="ip",
            normalized_value="8.8.8.8",
            value="8.8.8.8",
            label="Tracked ip",
            is_active=True,
        ),
        "domain": NetworkTrackedSubject(
            entity_type="domain",
            normalized_value="tracked.example",
            value="tracked.example",
            label="Tracked domain",
            is_active=True,
        ),
        "device": NetworkTrackedSubject(
            entity_type="device",
            normalized_value=str(tracked_device.id),
            value=str(tracked_device.id),
            label="Tracked device",
            is_active=True,
        ),
    }
    db.add_all(subjects.values())
    db.add_all(
        [
            # tracked device -> tracked ip with tracked domain (device is source)
            _event(
                firewall,
                parsed={"domain": "Tracked.Example", "bytes_sent": "10", "bytes_received": "30"},
                src_ip=tracked_device.ip_address,
                dst_ip="8.8.8.8",
                minutes_ago=5,
            ),
            # same keys again: counts accumulate
            _event(
                firewall,
                parsed={"domain": "tracked.example", "bytes_sent": "1", "bytes_received": "2"},
                src_ip=tracked_device.ip_address,
                dst_ip="8.8.8.8",
                minutes_ago=6,
            ),
            # untracked device -> untracked ip and domain
            _event(
                firewall,
                parsed={"domain": "plain.example", "bytes_sent": "4", "bytes_received": "6"},
                src_ip=plain_device.ip_address,
                dst_ip="9.9.9.9",
                minutes_ago=7,
            ),
            # unknown source, no domain: only a destination row, labelled with the ip
            _event(
                firewall,
                parsed={"bytes_sent": "100", "bytes_received": "200"},
                src_ip="192.168.1.99",
                dst_ip="1.0.0.1",
                minutes_ago=8,
            ),
        ]
    )
    db.commit()
    return tracked_device, plain_device, subjects


def test_live_summary_traffic_maps_pin_every_row_field(db) -> None:
    tracked_device, plain_device, subjects = _seed(db)

    summary = traffic._build_network_statistics_summary(db, window_hours=1)

    assert _rows(summary.top_domains) == [
        ("tracked.example", None, None, 2, 32, 11, 43, subjects["domain"].id),
        ("plain.example", None, None, 1, 6, 4, 10, None),
    ]
    assert _rows(summary.top_destinations) == [
        ("1.0.0.1", "1.0.0.1", None, 1, 200, 100, 300, None),
        ("tracked.example", "8.8.8.8", None, 2, 32, 11, 43, subjects["ip"].id),
        ("plain.example", "9.9.9.9", None, 1, 6, 4, 10, None),
    ]
    assert _rows(summary.top_source_devices) == [
        (
            "pc-tracked",
            tracked_device.ip_address,
            tracked_device.id,
            2,
            32,
            11,
            43,
            subjects["device"].id,
        ),
        ("pc-plain", plain_device.ip_address, plain_device.id, 1, 6, 4, 10, None),
    ]
    assert (summary.bytes_in, summary.bytes_out) == (238, 115)
    assert summary.devices_with_traffic == 2


@pytest.mark.parametrize(
    ("role", "redacted"),
    [
        ("super_admin", False),
        ("admin", False),
        ("viewer", True),
        ("operator", True),
        ("reviewer", True),
        ("hr_manager", True),
        ("ced", True),
    ],
)
def test_live_summary_tracked_ids_are_redacted_for_non_admin(db, role, redacted) -> None:
    _seed(db)
    summary = traffic._build_network_statistics_summary(db, window_hours=1)

    visible = _hide_tracking_ids_for_non_admin(summary, SimpleNamespace(role=role))

    tracked_ids = [
        item.tracked_subject_id
        for item in [*visible.top_domains, *visible.top_destinations, *visible.top_source_devices]
    ]
    if redacted:
        assert tracked_ids == [None] * 7
    else:
        assert sum(value is not None for value in tracked_ids) == 3
    assert len(visible.top_destinations) == 3
