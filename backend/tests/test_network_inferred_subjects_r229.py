import json
from datetime import UTC, datetime, timedelta
from unittest.mock import MagicMock

import pytest

from app.modules.network.models import NetworkDevice, NetworkFirewallEvent
from app.modules.network.router.helpers import inference

TAGS_BY_MESSAGE = {
    "vpn": ["vpn_suspected"],
    "proxy": ["proxy_suspected", "custom_tag"],
    "tor-dns": ["tor_suspected", "encrypted_dns"],
    "none": [],
}


def _event(
    event_id: int,
    *,
    event_type: str,
    message: str,
    observed_at: datetime,
    parsed: dict[str, str],
    src_ip: str | None = "10.0.0.5",
    dst_ip: str | None = "203.0.113.9",
) -> NetworkFirewallEvent:
    return NetworkFirewallEvent(
        id=event_id,
        firewall_id=7,
        device_id=3,
        event_type=event_type,
        severity="warning",
        protocol="TCP",
        message=message,
        src_ip=src_ip,
        dst_ip=dst_ip,
        raw_payload=json.dumps({"parsed": parsed}),
        observed_at=observed_at,
    )


def test_inferred_subjects_count_detection_tags_and_keep_candidate_values(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    now = datetime.now(UTC)
    device = NetworkDevice(
        id=3, ip_address="10.0.0.5", display_name="Laptop", first_seen_at=now, last_seen_at=now
    )
    events = [
        _event(
            11,
            event_type="ALLOW",
            message="vpn",
            observed_at=now,
            parsed={"domain": " VPN.Example ", "url": " https://vpn.example/x "},
        ),
        _event(
            10,
            event_type="Denied",
            message="proxy",
            observed_at=now - timedelta(minutes=5),
            parsed={"domain": "vpn.example"},
            src_ip="203.0.113.9",
            dst_ip="10.0.0.5",
        ),
        _event(
            9,
            event_type="drop",
            message="tor-dns",
            observed_at=now - timedelta(minutes=10),
            parsed={},
        ),
        _event(8, event_type="allow", message="none", observed_at=now, parsed={}),
    ]
    db = MagicMock()
    db.scalars.return_value.all.return_value = events
    db.get.side_effect = lambda _model, key: device if key == 3 else None
    monkeypatch.setattr(inference, "_active_detection_watchlist_entries", lambda _db: [])
    monkeypatch.setattr(inference, "_get_active_tracked_subject_map", lambda _db: {})
    monkeypatch.setattr(
        inference,
        "_find_internal_device_by_ip",
        lambda _db, value: device if value == "10.0.0.5" else None,
    )
    monkeypatch.setattr(inference, "get_device_scan_history", lambda *_args, **_kwargs: [])
    monkeypatch.setattr(
        inference,
        "_resolve_firewall_event_endpoint_labels",
        lambda *_args, **_kwargs: ("src-label", "dst-label"),
    )
    monkeypatch.setattr(
        inference, "_extract_event_traffic", lambda *_args, **_kwargs: (100, 20, None)
    )
    monkeypatch.setattr(
        inference,
        "event_detection_tags",
        lambda _type, message, *_args, **_kwargs: list(TAGS_BY_MESSAGE[message]),
    )

    items = inference._build_inferred_tracked_subjects(db, window_hours=6)

    by_type = {item.entity_type: item for item in items}
    assert [item.entity_type for item in items] == ["device", "ip", "domain", "url"]
    expected_counts = {
        "device": (3, 1, 2, 3, 1, 1, 1, 1, 300, 60),
        "ip": (3, 1, 2, 3, 1, 1, 1, 1, 0, 0),
        "domain": (2, 1, 1, 2, 1, 1, 0, 0, 0, 0),
        "url": (1, 1, 0, 1, 1, 0, 0, 0, 0, 0),
    }
    for entity_type, counts in expected_counts.items():
        summary = by_type[entity_type].activity_summary
        assert summary is not None
        assert (
            summary.total_events,
            summary.allowed_events,
            summary.blocked_events,
            summary.suspicious_events,
            summary.vpn_suspected_events,
            summary.proxy_suspected_events,
            summary.tor_suspected_events,
            summary.encrypted_dns_events,
            summary.bytes_in,
            summary.bytes_out,
        ) == counts
        assert summary.window_hours == 6

    device_item = by_type["device"]
    assert device_item.value == "10.0.0.5"
    assert device_item.normalized_value == "10.0.0.5"
    assert device_item.resolved_label == "Laptop"
    assert device_item.device_id == 3
    assert device_item.device_label == "Laptop"
    assert device_item.created_at == now - timedelta(minutes=10)
    assert device_item.updated_at == now
    assert device_item.activity_summary.top_detection_tags == [
        "vpn_suspected",
        "proxy_suspected",
        "custom_tag",
        "tor_suspected",
    ]
    assert [
        (event.id, event.matched_on, event.matched_value, event.detection_tags)
        for event in device_item.activity_summary.recent_events
    ] == [
        (11, "device", "10.0.0.5", ["vpn_suspected"]),
        (10, "device", "10.0.0.5", ["proxy_suspected", "custom_tag"]),
        (9, "device", "10.0.0.5", ["tor_suspected", "encrypted_dns"]),
    ]

    domain_item = by_type["domain"]
    assert domain_item.value == "vpn.example"
    assert domain_item.resolved_label == "vpn.example"
    assert domain_item.device_id is None
    assert domain_item.device_label is None
    assert [
        (event.matched_on, event.matched_value, event.domain, event.url)
        for event in domain_item.activity_summary.recent_events
    ] == [
        ("domain", "vpn.example", " VPN.Example ", " https://vpn.example/x "),
        ("domain", "vpn.example", "vpn.example", None),
    ]

    url_item = by_type["url"]
    assert url_item.value == "https://vpn.example/x"
    assert url_item.activity_summary.recent_events[0].matched_on == "url"

    ip_item = by_type["ip"]
    assert ip_item.value == "203.0.113.9"
    assert ip_item.notes == "Soggetto inferred da eventi firewall sospetti"
    assert [event.matched_on for event in ip_item.activity_summary.recent_events] == ["ip"] * 3
    assert all(item.id < 0 for item in items)
