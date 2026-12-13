"""Characterize the scan_history payload shared by the network router helpers."""

import json
from datetime import UTC, datetime, timedelta
from unittest.mock import MagicMock

import pytest

from app.modules.network.models import (
    NetworkDevice,
    NetworkFirewallEvent,
    NetworkScanDevice,
    NetworkTrackedSubject,
)
from app.modules.network.router.helpers import devices, inference, tracking

NOW = datetime(2026, 10, 26, 9, 30, tzinfo=UTC)

EXPECTED_JSON = (
    '[{"scan_id": 41, "observed_at": "2026-10-26T09:30:00Z", "status": "online",'
    ' "hostname": "pc-a", "ip_address": "10.0.0.5", "mac_address": "aa:bb:cc",'
    ' "open_ports": "22,443"},'
    ' {"scan_id": 40, "observed_at": "2026-10-26T08:30:00Z", "status": "offline",'
    ' "hostname": null, "ip_address": "10.0.0.5", "mac_address": null,'
    ' "open_ports": null}]'
)


def _history() -> list[NetworkScanDevice]:
    return [
        NetworkScanDevice(
            scan_id=41,
            device_id=3,
            observed_at=NOW,
            status="online",
            hostname="pc-a",
            ip_address="10.0.0.5",
            mac_address="aa:bb:cc",
            open_ports="22,443",
        ),
        NetworkScanDevice(
            scan_id=40,
            device_id=3,
            observed_at=NOW - timedelta(hours=1),
            status="offline",
            hostname=None,
            ip_address="10.0.0.5",
            mac_address=None,
            open_ports=None,
        ),
    ]


def _device() -> NetworkDevice:
    return NetworkDevice(
        id=3,
        ip_address="10.0.0.5",
        display_name="Laptop",
        status="online",
        lifecycle_state="active",
        is_monitored=False,
        is_known_device=False,
        first_seen_at=NOW,
        last_seen_at=NOW,
        created_at=NOW,
        updated_at=NOW,
    )


def _scan_history_json(response: object) -> str:
    return json.dumps(response.model_dump(mode="json")["scan_history"])


def _record_history_calls(monkeypatch: pytest.MonkeyPatch, module: object) -> list[tuple]:
    calls: list[tuple] = []

    def fake_history(db: object, device_id: int, limit: int = 10) -> list[NetworkScanDevice]:
        calls.append((device_id, limit))
        return _history()

    monkeypatch.setattr(module, "get_device_scan_history", fake_history)
    return calls


@pytest.mark.parametrize(
    ("scan_history", "expected"),
    [(_history(), EXPECTED_JSON), (None, "[]"), ([], "[]")],
)
def test_serialize_device_scan_history_payload(
    scan_history: list[NetworkScanDevice] | None, expected: str
) -> None:
    response = devices._serialize_device(_device(), scan_history=scan_history)

    assert _scan_history_json(response) == expected


def test_serialize_tracked_subject_scan_history_payload(monkeypatch: pytest.MonkeyPatch) -> None:
    calls = _record_history_calls(monkeypatch, tracking)
    device = _device()
    db = MagicMock()
    db.get.side_effect = lambda model, key: device if model is NetworkDevice else None
    subject = NetworkTrackedSubject(
        id=5,
        entity_type="device",
        normalized_value="3",
        value="10.0.0.5",
        label=None,
        is_active=True,
        device_id=3,
        created_at=NOW,
        updated_at=NOW,
    )

    response = tracking._serialize_tracked_subject(db, subject, include_activity_summary=False)

    assert _scan_history_json(response) == EXPECTED_JSON
    assert calls == [(3, 8)]

    subject.device_id = None
    no_device = tracking._serialize_tracked_subject(db, subject, include_activity_summary=False)
    assert _scan_history_json(no_device) == "[]"
    assert calls == [(3, 8)]


def test_inferred_candidate_scan_history_payload(monkeypatch: pytest.MonkeyPatch) -> None:
    calls = _record_history_calls(monkeypatch, inference)
    device = _device()
    event = NetworkFirewallEvent(
        id=11,
        firewall_id=7,
        device_id=3,
        event_type="ALLOW",
        severity="warning",
        protocol="TCP",
        message="vpn",
        src_ip="10.0.0.5",
        dst_ip="203.0.113.9",
        raw_payload=json.dumps({"parsed": {}}),
        observed_at=datetime.now(UTC),
    )
    db = MagicMock()
    db.scalars.return_value.all.return_value = [event]
    db.get.side_effect = lambda _model, key: device if key == 3 else None
    monkeypatch.setattr(inference, "_active_detection_watchlist_entries", lambda _db: [])
    monkeypatch.setattr(inference, "_get_active_tracked_subject_map", lambda _db: {})
    monkeypatch.setattr(inference, "_find_internal_device_by_ip", lambda _db, _value: None)
    monkeypatch.setattr(
        inference,
        "_resolve_firewall_event_endpoint_labels",
        lambda *_args, **_kwargs: ("src-label", "dst-label"),
    )
    monkeypatch.setattr(inference, "_extract_event_traffic", lambda *_a, **_k: (1, 1, None))
    monkeypatch.setattr(inference, "event_detection_tags", lambda *_a, **_k: ["vpn_suspected"])

    items = inference._build_inferred_tracked_subjects(db, window_hours=6)

    by_type = {item.entity_type: item for item in items}
    assert _scan_history_json(by_type["device"]) == EXPECTED_JSON
    assert _scan_history_json(by_type["ip"]) == "[]"
    assert calls == [(3, 8)]


def test_inferred_arp_subject_scan_history_payload(monkeypatch: pytest.MonkeyPatch) -> None:
    calls = _record_history_calls(monkeypatch, inference)
    device = _device()
    device.metadata_sources = '{"discovery": "arp"}'
    device.assigned_user_id = 1
    db = MagicMock()
    db.scalars.return_value.all.return_value = [device]
    monkeypatch.setattr(
        inference,
        "_build_tracked_subject_activity_summary",
        lambda *_args, **_kwargs: None,
    )

    items = inference._build_inferred_assigned_arp_subjects(db, active_subjects={}, window_hours=24)

    assert [item.device_id for item in items] == [3]
    assert _scan_history_json(items[0]) == EXPECTED_JSON
    assert calls == [(3, 8)]
