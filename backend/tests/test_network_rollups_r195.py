"""R195 characterization of the hourly firewall rollups refresh and summary.

Pins the rollup rows produced by ``refresh_network_firewall_hourly_rollups_for_range``
(bucketing, per-category dimensions, labels, tracked subjects, byte orientation and
allowed/blocked counters), the refresh window guard, raw event pruning, and the
edge cases of ``build_network_statistics_summary_from_rollups`` read from stored rows.
"""

import json
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.security import hash_password
from app.db.base import Base
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.modules.network import telemetry_rollups
from app.modules.network.models import (
    NetworkDevice,
    NetworkFirewall,
    NetworkFirewallEvent,
    NetworkFirewallHourlyRollup,
    NetworkTrackedSubject,
)
from app.modules.network.telemetry_rollups import (
    _find_tracked_subject_id,
    _normalize_tracked_value,
    build_network_statistics_summary_from_rollups,
    prune_network_firewall_events,
    refresh_network_firewall_hourly_rollups_for_range,
)

engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)

BASE = datetime(2026, 10, 21, 9, 0, tzinfo=UTC)


@pytest.fixture
def db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()


def _firewall(db) -> NetworkFirewall:
    firewall = NetworkFirewall(
        vendor="Sophos", name="Sophos XGS87", management_ip="192.168.1.126", status="online"
    )
    db.add(firewall)
    db.flush()
    return firewall


def _device(db, ip_address: str, **fields) -> NetworkDevice:
    device = NetworkDevice(
        ip_address=ip_address,
        lifecycle_state=fields.pop("lifecycle_state", "active"),
        status=fields.pop("status", "online"),
        first_seen_at=BASE,
        last_seen_at=BASE,
        **fields,
    )
    db.add(device)
    db.flush()
    return device


def _event(
    firewall, *, observed_at, event_type="web.allowed", parsed=None, raw_payload=None, **fields
):
    payload = raw_payload if raw_payload is not None else json.dumps({"parsed": parsed or {}})
    return NetworkFirewallEvent(
        firewall_id=firewall.id,
        source="sophos_syslog",
        event_type=event_type,
        severity=fields.pop("severity", "info"),
        raw_payload=payload,
        observed_at=observed_at,
        **fields,
    )


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def _stored_rows(db) -> dict[tuple[datetime, str, str], tuple]:
    rows = db.scalars(select(NetworkFirewallHourlyRollup)).all()
    return {
        (_utc(row.bucket_start), row.category, row.dimension_key): (
            row.label,
            row.ip_address,
            row.device_id,
            row.tracked_subject_id,
            row.events_count,
            row.allowed_events,
            row.blocked_events,
            row.bytes_in,
            row.bytes_out,
        )
        for row in rows
    }


def _tracked(db, entity_type: str, value: str) -> NetworkTrackedSubject:
    subject = NetworkTrackedSubject(
        entity_type=entity_type, normalized_value=value, value=value, is_active=True
    )
    db.add(subject)
    db.flush()
    return subject


def test_refresh_builds_hourly_rows_per_category(db) -> None:
    firewall = _firewall(db)
    labelled = _device(db, "192.168.1.10", display_name="PC A")
    bare = _device(db, "192.168.1.20")
    retired = _device(db, "192.168.1.30", hostname="old-pc", lifecycle_state="retired")
    tracked_device = _tracked(db, "device", str(labelled.id))
    tracked_domain = _tracked(db, "domain", "example.org")
    tracked_ip = _tracked(db, "ip", "8.8.8.8")
    first_hour = BASE + timedelta(minutes=10)
    db.add_all(
        [
            _event(
                firewall,
                observed_at=first_hour,
                event_type="web.Allowed",
                severity="",
                protocol="tcp",
                src_ip=labelled.ip_address,
                dst_ip="8.8.8.8",
                parsed={
                    "domain": " Example.ORG ",
                    "bytes_sent": " 10 ",
                    "bytes_received": "20",
                    "fw_rule_name": " Rule 1 ",
                },
            ),
            _event(
                firewall,
                observed_at=first_hour,
                event_type="firewall.denied",
                severity="warning",
                src_ip=bare.ip_address,
                dst_ip="1.1.1.1",
                parsed={
                    "domain": "  ",
                    "url": "https://Sub.Test.com/x",
                    "bytes_sent": "abc",
                    "bytes_received": None,
                    "fw_rule_name": "   ",
                },
            ),
            _event(
                firewall,
                observed_at=first_hour,
                event_type="packet.drop",
                raw_payload=json.dumps({"parsed": "not-a-dict"}),
            ),
            _event(
                firewall,
                observed_at=first_hour,
                event_type="flow.log",
                protocol="udp",
                src_ip=retired.ip_address,
                dst_ip="not-an-ip",
                parsed={"url": "nohost", "bytes_sent": "-5", "bytes_received": "7"},
            ),
            _event(
                firewall,
                observed_at=BASE + timedelta(hours=2, minutes=59),
                event_type="web.blocked",
                protocol="tcp",
                src_ip="10.9.9.9",
                parsed={"url": "  ", "bytes_sent": "1", "bytes_received": "2"},
            ),
            _event(firewall, observed_at=BASE + timedelta(hours=3), event_type="outside.window"),
            _event(firewall, observed_at=BASE - timedelta(seconds=1), event_type="before.window"),
        ]
    )
    db.commit()

    created = refresh_network_firewall_hourly_rollups_for_range(
        db, start=BASE + timedelta(minutes=30), end=BASE + timedelta(hours=2, minutes=5)
    )

    second_hour = BASE + timedelta(hours=1)
    third_hour = BASE + timedelta(hours=2)
    expected = {
        (BASE, "summary", "all"): (None, None, None, None, 4, 1, 2, 27, 10),
        (BASE, "severity", "info"): ("info", None, None, None, 3, 0, 0, 0, 0),
        (BASE, "severity", "warning"): ("warning", None, None, None, 1, 0, 0, 0, 0),
        (BASE, "protocol", "TCP"): ("TCP", None, None, None, 1, 0, 0, 0, 0),
        (BASE, "protocol", "N/D"): ("N/D", None, None, None, 2, 0, 0, 0, 0),
        (BASE, "protocol", "UDP"): ("UDP", None, None, None, 1, 0, 0, 0, 0),
        (BASE, "event_type", "web.Allowed"): ("web.Allowed", None, None, None, 1, 0, 0, 0, 0),
        (BASE, "event_type", "firewall.denied"): (
            "firewall.denied",
            None,
            None,
            None,
            1,
            0,
            0,
            0,
            0,
        ),
        (BASE, "event_type", "packet.drop"): ("packet.drop", None, None, None, 1, 0, 0, 0, 0),
        (BASE, "event_type", "flow.log"): ("flow.log", None, None, None, 1, 0, 0, 0, 0),
        (BASE, "firewall_rule", "Rule 1"): ("Rule 1", None, None, None, 1, 0, 0, 0, 0),
        (BASE, "domain", "example.org"): (
            "example.org",
            None,
            None,
            tracked_domain.id,
            1,
            0,
            0,
            20,
            10,
        ),
        (BASE, "domain", "sub.test.com"): ("sub.test.com", None, None, None, 1, 0, 0, 0, 0),
        (BASE, "destination", "8.8.8.8"): (
            "example.org",
            "8.8.8.8",
            None,
            tracked_ip.id,
            1,
            0,
            0,
            20,
            10,
        ),
        (BASE, "destination", "1.1.1.1"): ("sub.test.com", "1.1.1.1", None, None, 1, 0, 0, 0, 0),
        (BASE, "destination", "not-an-ip"): (
            "not-an-ip",
            "not-an-ip",
            None,
            None,
            1,
            0,
            0,
            7,
            0,
        ),
        (BASE, "source_device", str(labelled.id)): (
            "PC A",
            labelled.ip_address,
            labelled.id,
            tracked_device.id,
            1,
            0,
            0,
            20,
            10,
        ),
        (BASE, "source_device", str(bare.id)): (
            bare.ip_address,
            bare.ip_address,
            bare.id,
            None,
            1,
            0,
            0,
            0,
            0,
        ),
        (second_hour, "summary", "all"): (None, None, None, None, 0, 0, 0, 0, 0),
        (third_hour, "summary", "all"): (None, None, None, None, 1, 0, 1, 2, 1),
        (third_hour, "severity", "info"): ("info", None, None, None, 1, 0, 0, 0, 0),
        (third_hour, "protocol", "TCP"): ("TCP", None, None, None, 1, 0, 0, 0, 0),
        (third_hour, "event_type", "web.blocked"): ("web.blocked", None, None, None, 1, 0, 0, 0, 0),
        (third_hour, "destination", "10.9.9.9"): (
            "10.9.9.9",
            "10.9.9.9",
            None,
            None,
            1,
            0,
            0,
            2,
            1,
        ),
    }
    assert _stored_rows(db) == expected
    assert created == len(expected)


def test_refresh_orients_bytes_on_the_active_source_device(db) -> None:
    firewall = _firewall(db)
    blank = _device(db, "")
    db.add_all(
        [
            _event(
                firewall,
                observed_at=BASE,
                event_type="a",
                dst_ip="",
                parsed={"bytes_sent": "3", "bytes_received": "5"},
            ),
            _event(
                firewall,
                observed_at=BASE,
                event_type="b",
                dst_ip="203.0.113.9",
                parsed={"bytes_sent": "100", "bytes_received": "1000"},
            ),
        ]
    )
    db.commit()

    refresh_network_firewall_hourly_rollups_for_range(db, start=BASE, end=BASE)

    rows = _stored_rows(db)
    # Event "a" matches the device on dst_ip: bytes are swapped (in=sent, out=received).
    assert rows[(BASE, "summary", "all")][7:] == (3 + 1000, 5 + 100)
    assert rows[(BASE, "source_device", str(blank.id))] == (
        "",
        "",
        blank.id,
        None,
        2,
        0,
        0,
        1003,
        105,
    )
    assert rows[(BASE, "destination", "203.0.113.9")][7:] == (1000, 100)


def test_refresh_rejects_reversed_window(db) -> None:
    with pytest.raises(ValueError, match="end must be greater than or equal to start"):
        refresh_network_firewall_hourly_rollups_for_range(
            db, start=BASE + timedelta(hours=1), end=BASE
        )


def test_refresh_replaces_rows_inside_window_only(db) -> None:
    db.add_all(
        [
            NetworkFirewallHourlyRollup(
                bucket_start=BASE, category="severity", dimension_key="stale", events_count=9
            ),
            NetworkFirewallHourlyRollup(
                bucket_start=BASE + timedelta(hours=5),
                category="summary",
                dimension_key="all",
                events_count=4,
            ),
        ]
    )
    db.commit()

    assert refresh_network_firewall_hourly_rollups_for_range(db, start=BASE, end=BASE) == 1

    assert _stored_rows(db) == {
        (BASE, "summary", "all"): (None, None, None, None, 0, 0, 0, 0, 0),
        (BASE + timedelta(hours=5), "summary", "all"): (None, None, None, None, 4, 0, 0, 0, 0),
    }


def test_prune_deletes_events_older_than_retention(db) -> None:
    firewall = _firewall(db)
    now = datetime.now(UTC)
    db.add_all(
        [
            _event(firewall, observed_at=now - timedelta(days=3), event_type="old"),
            _event(firewall, observed_at=now - timedelta(hours=12), event_type="recent"),
        ]
    )
    db.commit()

    assert prune_network_firewall_events(db, retention_days=0) == 1

    remaining = db.scalars(select(NetworkFirewallEvent.event_type)).all()
    assert remaining == ["recent"]


FROZEN_NOW = BASE + timedelta(minutes=30)


class _FrozenDatetime(datetime):
    @classmethod
    def now(cls, tz=None):
        return FROZEN_NOW if tz is not None else FROZEN_NOW.replace(tzinfo=None)


@pytest.fixture
def frozen_now(monkeypatch):
    monkeypatch.setattr(telemetry_rollups, "datetime", _FrozenDatetime)
    return FROZEN_NOW


def _summary_hours(window_hours: int) -> list[datetime]:
    now = FROZEN_NOW.replace(minute=0, second=0, microsecond=0)
    return [now - timedelta(hours=offset) for offset in range(window_hours, -1, -1)]


def test_summary_requires_summary_rows_covering_the_window(db, frozen_now) -> None:
    assert build_network_statistics_summary_from_rollups(db, window_hours=1) is None

    hours = _summary_hours(1)
    db.add(
        NetworkFirewallHourlyRollup(bucket_start=hours[-1], category="summary", dimension_key="all")
    )
    db.commit()

    assert build_network_statistics_summary_from_rollups(db, window_hours=1) is None


def test_summary_reads_stored_rows_and_device_inventory(db, frozen_now) -> None:
    user = ApplicationUser(
        username="op.rete",
        email="op.rete@example.local",
        full_name=None,
        password_hash=hash_password("secret123"),
        role=ApplicationUserRole.VIEWER.value,
        is_active=True,
        module_rete=True,
    )
    db.add(user)
    db.flush()
    _device(db, "192.168.1.11", device_type="pc", vendor="Dell", location_hint="Sede")
    _device(db, "192.168.1.12", assigned_user_id=user.id)
    _device(db, "192.168.1.13", device_type="pc", vendor="HP", lifecycle_state="retired")
    hours = _summary_hours(1)
    db.add_all(
        [
            *(
                NetworkFirewallHourlyRollup(
                    bucket_start=hour, category="summary", dimension_key="all", events_count=2
                )
                for hour in hours
            ),
            NetworkFirewallHourlyRollup(
                bucket_start=hours[0], category="severity", dimension_key="", events_count=5
            ),
            NetworkFirewallHourlyRollup(
                bucket_start=hours[0], category="severity", dimension_key="info", events_count=1
            ),
            NetworkFirewallHourlyRollup(
                bucket_start=hours[0], category="destination", dimension_key="no-ip", events_count=1
            ),
            NetworkFirewallHourlyRollup(
                bucket_start=hours[0],
                category="destination",
                dimension_key="bad",
                ip_address="bad-ip",
                events_count=1,
            ),
            NetworkFirewallHourlyRollup(
                bucket_start=hours[0],
                category="destination",
                dimension_key="10.0.0.1",
                ip_address="10.0.0.1",
                events_count=1,
            ),
            NetworkFirewallHourlyRollup(
                bucket_start=hours[0],
                category="destination",
                dimension_key="8.8.8.8",
                ip_address="8.8.8.8",
                events_count=1,
            ),
            NetworkFirewallHourlyRollup(
                bucket_start=hours[0],
                category="source_device",
                dimension_key="ghost",
                events_count=1,
            ),
            NetworkFirewallHourlyRollup(
                bucket_start=hours[0], category="unknown", dimension_key="x", events_count=1
            ),
        ]
    )
    db.commit()

    summary = build_network_statistics_summary_from_rollups(db, window_hours=1)

    assert summary is not None
    assert summary.total_events == 4
    assert summary.active_devices == 2
    assert summary.retired_devices == 1
    assert [(item.key, item.count) for item in summary.top_device_types] == [("pc", 1)]
    assert [(item.key, item.count) for item in summary.top_vendors] == [("Dell", 1)]
    assert [(item.key, item.count) for item in summary.top_offices] == [("Sede", 1)]
    assert [(item.key, item.count) for item in summary.top_assignees] == [("op.rete", 1)]
    assert [(item.key, item.label) for item in summary.severity_breakdown] == [("info", "Info")]
    assert summary.unique_external_peers == 1
    assert summary.devices_with_traffic == 0
    assert [item.label for item in summary.top_source_devices] == ["ghost"]
    assert {item.label: item.ip_address for item in summary.top_destinations} == {
        "no-ip": None,
        "bad": "bad-ip",
        "10.0.0.1": "10.0.0.1",
        "8.8.8.8": "8.8.8.8",
    }


def test_tracked_subject_lookup_edge_cases() -> None:
    assert _normalize_tracked_value("url", " https://Example.org/A ") == "https://Example.org/A"
    assert _normalize_tracked_value("other", " X ") == "X"
    assert _find_tracked_subject_id({}, entity_type="ip", value="") is None
    assert _find_tracked_subject_id({}, entity_type="ip", value=None) is None


def test_upsert_rollup_entry_keeps_first_non_empty_attributes_and_sums_counters() -> None:
    from app.modules.network.firewall_rollup_entries import RollupContribution, upsert_rollup_entry

    rows: dict = {}
    key = (BASE, "destination", "8.8.8.8")
    upsert_rollup_entry(rows, key, RollupContribution(events_count=1, bytes_in=2))
    assert rows[key] == {
        "bucket_start": BASE,
        "category": "destination",
        "dimension_key": "8.8.8.8",
        "label": None,
        "ip_address": None,
        "device_id": None,
        "tracked_subject_id": None,
        "events_count": 1,
        "allowed_events": 0,
        "blocked_events": 0,
        "bytes_in": 2,
        "bytes_out": 0,
    }

    upsert_rollup_entry(
        rows,
        key,
        RollupContribution(
            label="dns.google",
            ip_address="8.8.8.8",
            device_id=7,
            tracked_subject_id=3,
            events_count=1,
            allowed_events=1,
            blocked_events=1,
            bytes_in=5,
            bytes_out=11,
        ),
    )
    upsert_rollup_entry(
        rows,
        key,
        RollupContribution(label="other", ip_address="1.1.1.1", device_id=8, tracked_subject_id=4),
    )

    assert rows[key] == {
        "bucket_start": BASE,
        "category": "destination",
        "dimension_key": "8.8.8.8",
        "label": "dns.google",
        "ip_address": "8.8.8.8",
        "device_id": 7,
        "tracked_subject_id": 3,
        "events_count": 2,
        "allowed_events": 1,
        "blocked_events": 1,
        "bytes_in": 7,
        "bytes_out": 11,
    }
    assert list(rows) == [key]


def test_refresh_minimal_window_without_events_still_writes_summary_row(db) -> None:
    created = refresh_network_firewall_hourly_rollups_for_range(
        db, start=BASE + timedelta(minutes=40), end=BASE + timedelta(minutes=5)
    )

    assert created == 1
    assert _stored_rows(db) == {
        (BASE, "summary", "all"): (None, None, None, None, 0, 0, 0, 0, 0),
    }
