import json
from datetime import UTC, datetime, timedelta
from unittest.mock import MagicMock

import pytest

from app.modules.network.models import NetworkDevice, NetworkFirewallEvent
from app.modules.network.router.helpers import inference

WATCHLIST = [
    ("vpn", "detect", "keyword", "nordvpn"),
    ("vpn", "detect", "keyword", "surfshark"),
    ("proxy", "detect", "keyword", "proxy"),
    ("proxy", "allow", "keyword", "safeproxy"),
    ("tor", "detect", "keyword", "onion"),
    ("encrypted_dns", "detect", "domain", "dns.google"),
]


def _event(
    event_id: int,
    *,
    message: str,
    observed_at: datetime,
    parsed: dict[str, str],
) -> NetworkFirewallEvent:
    return NetworkFirewallEvent(
        id=event_id,
        firewall_id=7,
        device_id=3,
        event_type="deny",
        severity="warning",
        protocol="TCP",
        message=message,
        src_ip="10.0.0.5",
        dst_ip="203.0.113.9",
        raw_payload=json.dumps({"parsed": parsed}),
        observed_at=observed_at,
    )


def test_inferred_tag_counters_count_events_with_real_detection_tags(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    now = datetime.now(UTC)
    device = NetworkDevice(
        id=3, ip_address="10.0.0.5", display_name="Laptop", first_seen_at=now, last_seen_at=now
    )
    # Two VPN keywords plus a VPN port in the same event still tag vpn_suspected once.
    events = [
        _event(
            100 + offset,
            message="nordvpn surfshark",
            observed_at=now - timedelta(minutes=offset),
            parsed={"dst_port": "1194"},
        )
        for offset in range(11)
    ]
    events += [
        _event(90, message="proxy onion", observed_at=now - timedelta(hours=1), parsed={}),
        _event(
            89,
            message="lookup",
            observed_at=now - timedelta(hours=2),
            parsed={"domain": "dns.google", "dst_port": "853"},
        ),
        _event(
            88, message="tunnel", observed_at=now - timedelta(hours=3), parsed={"dst_port": "51820"}
        ),
        _event(87, message="safeproxy", observed_at=now - timedelta(hours=4), parsed={}),
    ]
    db = MagicMock()
    db.scalars.return_value.all.return_value = events
    db.get.side_effect = lambda _model, key: device if key == 3 else None
    monkeypatch.setattr(inference, "_active_detection_watchlist_entries", lambda _db: WATCHLIST)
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

    items = inference._build_inferred_tracked_subjects(db, window_hours=6)

    by_type = {item.entity_type: item for item in items}
    assert [item.entity_type for item in items] == ["device", "ip", "domain"]
    expected_counts = {
        "device": (14, 14, 12, 1, 1, 1),
        "ip": (14, 14, 12, 1, 1, 1),
        "domain": (1, 1, 0, 0, 0, 1),
    }
    for entity_type, counts in expected_counts.items():
        summary = by_type[entity_type].activity_summary
        assert summary is not None
        assert (
            summary.total_events,
            summary.suspicious_events,
            summary.vpn_suspected_events,
            summary.proxy_suspected_events,
            summary.tor_suspected_events,
            summary.encrypted_dns_events,
        ) == counts

    device_summary = by_type["device"].activity_summary
    assert len(device_summary.recent_events) == 10
    assert device_summary.recent_events[0].detection_tags == ["vpn_suspected", "vpn_port"]
    assert device_summary.top_detection_tags == [
        "vpn_suspected",
        "vpn_port",
        "proxy_suspected",
        "tor_suspected",
    ]
    assert by_type["domain"].activity_summary.top_detection_tags == ["encrypted_dns"]
