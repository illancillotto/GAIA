"""R249 characterization of the device counters of the network statistics summary.

Pins every device counter and the per-device ``top_*`` breakdowns of
``_build_network_statistics_summary`` over a fleet that mixes lifecycle states
(active, retired, other), statuses, known/monitored flags, assignments and
placeholder profiles, so that only active devices feed the active-only counters.
"""

from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest

from app.modules.network.router.helpers import traffic


def _user(*, name, email, active=True, office=None, full_name=None):
    return SimpleNamespace(
        username=name,
        email=email,
        is_active=active,
        office_location=office,
        full_name=full_name,
    )


def _device(
    ip,
    *,
    lifecycle="active",
    status="online",
    known=False,
    monitored=True,
    user=None,
    device_type=None,
    vendor=None,
    location_hint=None,
):
    return SimpleNamespace(
        id=int(ip.rsplit(".", 1)[1]),
        ip_address=ip,
        lifecycle_state=lifecycle,
        status=status,
        is_known_device=known,
        is_monitored=monitored,
        assigned_user_id=None if user is None else id(user),
        assigned_user=user,
        device_type=device_type,
        vendor=vendor,
        location_hint=location_hint,
    )


def _fleet():
    placeholder = _user(name="ph", email="ph@users.local", active=False, office="HQ")
    inactive_real = _user(name="old", email="old@example.local", active=False)
    active_ph_domain = _user(name="act", email="act@users.local", full_name="Active Local")
    named = _user(name="mrossi", email="m@example.local", office="Branch", full_name="Mario Rossi")
    return [
        _device(
            "10.0.0.1",
            status="online",
            known=True,
            monitored=True,
            user=placeholder,
            device_type="workstation",
            vendor="Dell",
        ),
        _device(
            "10.0.0.2",
            status="offline",
            known=False,
            monitored=False,
            user=named,
            device_type="workstation",
            vendor="HP",
            location_hint="Ignored",
        ),
        _device(
            "10.0.0.3",
            status="unknown",
            known=True,
            monitored=True,
            user=inactive_real,
            device_type="printer",
            location_hint="Lab",
        ),
        _device(
            "10.0.0.4",
            status="online",
            known=False,
            monitored=True,
            user=active_ph_domain,
            vendor="Dell",
        ),
        _device("10.0.0.5", status="offline", known=True, monitored=False, location_hint="Lab"),
        _device(
            "10.0.0.6",
            lifecycle="retired",
            status="online",
            known=True,
            monitored=True,
            user=placeholder,
            device_type="server",
            vendor="IBM",
            location_hint="DC",
        ),
        _device("10.0.0.7", lifecycle="retired", status="offline", known=False, monitored=False),
        _device(
            "10.0.0.8",
            lifecycle="quarantined",
            status="online",
            known=True,
            monitored=True,
            user=named,
            device_type="server",
            vendor="IBM",
        ),
    ]


def _summary(monkeypatch, devices):
    db = MagicMock()
    db.scalars.return_value.all.return_value = devices
    db.execute.return_value.mappings.return_value = []
    monkeypatch.setattr(traffic, "_get_active_tracked_subject_map", lambda _db: {})
    monkeypatch.setattr(traffic, "list_network_firewalls", lambda _db: [])
    monkeypatch.setattr(traffic, "list_network_alerts", lambda *_args, **_kwargs: [])
    return traffic._build_network_statistics_summary(db, window_hours=6)


def _items(items):
    return [(item.label, item.count) for item in items]


def test_device_counters_only_count_active_devices(monkeypatch: pytest.MonkeyPatch) -> None:
    result = _summary(monkeypatch, _fleet())

    assert result.window_hours == 6
    assert result.total_devices == 8
    assert result.active_devices == 5
    assert result.retired_devices == 2
    assert result.online_devices == 2
    assert result.offline_devices == 2
    assert result.known_devices == 3
    assert result.unknown_devices == 2
    assert result.monitored_devices == 3
    assert result.assigned_devices == 4
    assert result.unassigned_devices == 1
    assert result.placeholder_profiles == 1
    assert result.devices_with_traffic == 0
    assert _items(result.top_device_types) == [("workstation", 2), ("printer", 1)]
    assert _items(result.top_vendors) == [("Dell", 2), ("HP", 1)]
    assert _items(result.top_offices) == [("Lab", 2), ("HQ", 1), ("Branch", 1)]
    assert _items(result.top_assignees) == [
        ("ph", 1),
        ("Mario Rossi", 1),
        ("old", 1),
        ("Active Local", 1),
    ]


def test_device_counters_are_zero_without_active_devices(monkeypatch: pytest.MonkeyPatch) -> None:
    fleet = [device for device in _fleet() if device.lifecycle_state != "active"]

    result = _summary(monkeypatch, fleet)

    assert result.total_devices == 3
    assert result.active_devices == 0
    assert result.retired_devices == 2
    assert (
        result.online_devices,
        result.offline_devices,
        result.known_devices,
        result.unknown_devices,
        result.monitored_devices,
        result.assigned_devices,
        result.unassigned_devices,
        result.placeholder_profiles,
    ) == (0, 0, 0, 0, 0, 0, 0, 0)
    assert result.top_device_types == []
    assert result.top_vendors == []
    assert result.top_offices == []
    assert result.top_assignees == []
