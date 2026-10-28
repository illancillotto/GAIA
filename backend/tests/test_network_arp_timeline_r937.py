from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest

from app.models.application_user import ApplicationUser
from app.modules.network.models import NetworkDevice, NetworkScanDevice
from app.modules.network.router.helpers import tracking

BASE = datetime(2026, 10, 1, 12, 0, tzinfo=UTC)


def _row(
    row_id,
    *,
    device_id=None,
    ip="10.0.0.1",
    mac="aa",
    status="online",
    minutes=0,
    naive=False,
    **extra,
):
    observed_at = BASE + timedelta(minutes=minutes)
    if naive:
        observed_at = observed_at.replace(tzinfo=None)
    return NetworkScanDevice(
        id=row_id,
        scan_id=100 + row_id,
        device_id=device_id,
        ip_address=ip,
        mac_address=mac,
        status=status,
        observed_at=observed_at,
        **extra,
    )


def _db(rows, devices=()):
    db = MagicMock()
    db.scalars.side_effect = [
        SimpleNamespace(all=lambda: list(rows)),
        SimpleNamespace(all=lambda: list(devices)),
    ]
    return db


def _timeline(rows, devices=(), limit=10):
    return tracking._build_arp_timeline(_db(rows, devices), window_hours=24, limit=limit)


def test_arp_timeline_without_rows_skips_device_lookup() -> None:
    db = _db([])
    assert tracking._build_arp_timeline(db, window_hours=24, limit=10) == []
    assert db.scalars.call_count == 1


SCOPE_CASES = [
    pytest.param(
        [
            _row(
                1,
                device_id=None,
                ip="10.0.0.9",
                mac="",
                status="offline",
                naive=True,
                display_name="Disp",
                hostname="host",
            )
        ],
        [],
        {
            "scope_key": "ip:10.0.0.9",
            "scope_type": "ip",
            "device_id": None,
            "resolved_label": "Disp",
            "primary_ip_address": "10.0.0.9",
            "primary_mac_address": None,
            "distinct_ip_addresses": ["10.0.0.9"],
            "distinct_mac_addresses": [],
            "online_appearances": 0,
            "offline_appearances": 1,
        },
        id="ip-scope-display-name",
    ),
    pytest.param(
        [_row(1, device_id=None, ip="", mac=None, status="unknown", hostname="only-host")],
        [NetworkDevice(id=1, ip_address="10.0.0.1", display_name="Unrelated")],
        {
            "scope_key": "ip:",
            "scope_type": "ip",
            "device_id": None,
            "resolved_label": "only-host",
            "primary_ip_address": None,
            "primary_mac_address": None,
            "distinct_ip_addresses": [],
            "distinct_mac_addresses": [],
            "online_appearances": 0,
            "offline_appearances": 1,
        },
        id="ip-scope-hostname-empty-ip",
    ),
    pytest.param(
        [_row(1, device_id=None, ip="10.0.0.7", mac="cc", status="online")],
        [],
        {
            "scope_key": "ip:10.0.0.7",
            "scope_type": "ip",
            "resolved_label": "10.0.0.7",
            "primary_mac_address": "cc",
            "online_appearances": 1,
            "offline_appearances": 0,
        },
        id="ip-scope-ip-fallback",
    ),
    pytest.param(
        [_row(1, device_id=7, ip="10.0.0.5", mac="aa", display_name="RowName")],
        [NetworkDevice(id=7, ip_address="10.0.0.5", display_name="Device7")],
        {
            "scope_key": "device:7",
            "scope_type": "device",
            "device_id": 7,
            "resolved_label": "Device7",
        },
        id="device-scope-known-device",
    ),
    pytest.param(
        [_row(1, device_id=7, ip="10.0.0.5", mac="aa")],
        [
            NetworkDevice(
                id=7,
                ip_address="10.0.0.5",
                assigned_user=ApplicationUser(username="u", full_name="Mario Rossi"),
            )
        ],
        {"scope_type": "device", "resolved_label": "Mario Rossi"},
        id="device-scope-assigned-user",
    ),
    pytest.param(
        [_row(1, device_id=8, ip="10.0.0.6", mac="aa", display_name="RowName")],
        [NetworkDevice(id=7, ip_address="10.0.0.5", display_name="Device7")],
        {
            "scope_key": "device:8",
            "scope_type": "device",
            "device_id": 8,
            "resolved_label": "RowName",
        },
        id="device-scope-missing-device",
    ),
]


@pytest.mark.parametrize(("rows", "devices", "expected"), SCOPE_CASES)
def test_arp_timeline_scope_and_label(rows, devices, expected) -> None:
    (item,) = _timeline(rows, devices)
    for field, value in expected.items():
        assert getattr(item, field) == value, field


def test_arp_timeline_counts_distinct_values_and_primary_by_frequency() -> None:
    rows = [
        _row(1, device_id=3, ip="10.0.0.2", mac="bb", status="online", minutes=0),
        _row(2, device_id=3, ip="10.0.0.1", mac="aa", status="offline", minutes=10),
        _row(3, device_id=3, ip="10.0.0.1", mac="aa", status="unknown", minutes=20),
        _row(4, device_id=3, ip="", mac="", status="online", minutes=30),
        _row(5, device_id=3, ip="10.0.0.3", mac="cc", status="online", minutes=40),
    ]
    (item,) = _timeline(rows)
    assert item.distinct_ip_addresses == ["10.0.0.3", "10.0.0.1", "10.0.0.2"]
    assert item.distinct_mac_addresses == ["cc", "aa", "bb"]
    assert item.primary_ip_address == "10.0.0.1"
    assert item.primary_mac_address == "aa"
    assert item.observations_count == 5
    assert item.online_appearances == 3
    assert item.offline_appearances == 2
    assert item.first_observed_at == BASE
    assert item.last_observed_at == BASE + timedelta(minutes=40)
    assert item.suspicious_reasons == [
        "same_ip_multiple_macs",
        "same_mac_multiple_ips",
        "rapid_reappearances",
    ]
    assert item.rapid_reappearances == 2


def test_arp_timeline_primary_tie_keeps_most_recent_first() -> None:
    rows = [
        _row(1, device_id=3, ip="10.0.0.1", mac="aa", minutes=0),
        _row(2, device_id=3, ip="10.0.0.2", mac="bb", minutes=5),
    ]
    (item,) = _timeline(rows)
    assert item.primary_ip_address == "10.0.0.2"
    assert item.primary_mac_address == "bb"


@pytest.mark.parametrize(
    ("latest_mac", "expected_reasons"),
    [
        pytest.param("aa", ["same_mac_multiple_ips"], id="latest-mac-present"),
        pytest.param("", [], id="latest-mac-empty"),
        pytest.param(None, [], id="latest-mac-none"),
    ],
)
def test_arp_timeline_same_mac_multiple_ips_needs_latest_mac(latest_mac, expected_reasons) -> None:
    rows = [
        _row(1, device_id=4, ip="10.0.0.1", mac="aa", status="offline", minutes=0),
        _row(2, device_id=4, ip="10.0.0.2", mac=latest_mac, status="offline", minutes=10),
    ]
    (item,) = _timeline(rows)
    assert item.suspicious_reasons == expected_reasons


@pytest.mark.parametrize(
    ("gaps_minutes", "statuses", "naive", "expected"),
    [
        pytest.param([0, 120, 240], ["online"] * 3, False, 2, id="two-hour-boundary-counts"),
        pytest.param([0, 121, 242], ["online"] * 3, False, 0, id="over-two-hours"),
        pytest.param(
            [0, 60, 90], ["online", "offline", "online"], True, 1, id="offline-skipped-naive"
        ),
        pytest.param(
            [0, 30, 60],
            ["offline", "online", "online"],
            False,
            1,
            id="first-online-has-no-previous",
        ),
        pytest.param([0, 10], ["offline", "offline"], False, 0, id="never-online"),
    ],
)
def test_arp_timeline_rapid_reappearances(gaps_minutes, statuses, naive, expected) -> None:
    rows = [
        _row(
            index + 1,
            device_id=None,
            ip="10.0.0.1",
            mac="aa",
            status=status,
            minutes=minutes,
            naive=naive,
        )
        for index, (minutes, status) in enumerate(zip(gaps_minutes, statuses, strict=True))
    ]
    (item,) = _timeline(rows)
    assert item.rapid_reappearances == expected
    assert ("rapid_reappearances" in item.suspicious_reasons) is (expected > 1)


def test_arp_timeline_observations_are_latest_six_with_group_label() -> None:
    rows = [
        _row(index, device_id=2, ip="10.0.0.1", mac="aa", minutes=index, hostname=f"h{index}")
        for index in range(1, 9)
    ]
    (item,) = _timeline(rows, [NetworkDevice(id=2, ip_address="10.0.0.1", hostname="dev2")])
    assert [obs.scan_id for obs in item.observations] == [108, 107, 106, 105, 104, 103]
    assert [obs.hostname for obs in item.observations] == ["h8", "h7", "h6", "h5", "h4", "h3"]
    assert {obs.resolved_label for obs in item.observations} == {"dev2"}
    assert {obs.device_id for obs in item.observations} == {2}


def test_arp_timeline_same_timestamp_orders_by_id_desc() -> None:
    rows = [_row(1, device_id=2, ip="10.0.0.1"), _row(2, device_id=2, ip="10.0.0.2")]
    (item,) = _timeline(rows)
    assert [obs.ip_address for obs in item.observations] == ["10.0.0.2", "10.0.0.1"]
    assert item.distinct_ip_addresses == ["10.0.0.2", "10.0.0.1"]


def test_arp_timeline_sorting_and_limit() -> None:
    rows = [
        _row(1, device_id=None, ip="10.0.0.50", mac="aa", status="offline", minutes=50),
        _row(2, device_id=1, ip="10.0.0.1", mac="aa", status="offline", minutes=0),
        _row(3, device_id=1, ip="10.0.0.1", mac="bb", status="offline", minutes=5),
        _row(4, device_id=None, ip="10.0.0.60", mac="aa", status="offline", minutes=60),
        _row(5, device_id=9, ip="10.0.0.9", mac="aa", status="offline", minutes=1),
        _row(6, device_id=9, ip="10.0.0.8", mac="aa", status="offline", minutes=2),
    ]
    timeline = _timeline(rows)
    assert [item.scope_key for item in timeline] == [
        "device:1",
        "device:9",
        "ip:10.0.0.60",
        "ip:10.0.0.50",
    ]
    limited = _timeline(rows, limit=2)
    assert [item.scope_key for item in limited] == ["device:1", "device:9"]
