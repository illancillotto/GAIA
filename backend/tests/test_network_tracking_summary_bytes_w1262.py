"""Characterize byte parsing in the tracked subject activity summary (W1262)."""

import json
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any
from unittest.mock import MagicMock

import pytest

from app.modules.network.models import NetworkFirewallEvent
from app.modules.network.router.helpers import tracking

IP_SUBJECT = SimpleNamespace(
    entity_type="ip", device_id=None, value="10.0.0.5", normalized_value="10.0.0.5"
)


def _event(event_id: int, parsed: dict[str, Any]) -> NetworkFirewallEvent:
    return NetworkFirewallEvent(
        id=event_id,
        firewall_id=1,
        event_type="allow",
        severity="info",
        protocol="TCP",
        message="msg",
        src_ip="10.0.0.5",
        dst_ip="1.2.3.4",
        raw_payload=json.dumps({"parsed": parsed}),
        observed_at=datetime.now(UTC),
    )


def _summary(
    monkeypatch: pytest.MonkeyPatch, events: list[NetworkFirewallEvent], subject: Any = IP_SUBJECT
):
    db = MagicMock()
    db.scalars.return_value.all.return_value = events
    monkeypatch.setattr(tracking, "_active_detection_watchlist_entries", lambda _db: [])
    monkeypatch.setattr(tracking, "event_detection_tags", lambda *_args, **_kwargs: [])
    monkeypatch.setattr(
        tracking, "_resolve_firewall_event_endpoint_labels", lambda *_args, **_kwargs: (None, None)
    )
    return tracking._build_tracked_subject_activity_summary(db, subject, window_hours=24, limit=25)


@pytest.mark.parametrize(
    ("parsed", "expected_out", "expected_in"),
    [
        ({"bytes_sent": "10", "bytes_received": "7"}, 10, 7),
        ({"bytes_sent": " 12 ", "bytes_received": "\t3\n"}, 12, 3),
        ({"bytes_sent": "-5", "bytes_received": "-1"}, 0, 0),
        ({"bytes_sent": 9, "bytes_received": 0}, 9, 0),
        ({"bytes_sent": "bad", "bytes_received": "4"}, 0, 4),
        ({"bytes_sent": "6", "bytes_received": "bad"}, 6, 0),
        ({"bytes_sent": None, "bytes_received": []}, 0, 0),
        ({"bytes_sent": "1.5", "bytes_received": 2.0}, 0, 0),
        ({"bytes_sent": True, "bytes_received": {}}, 0, 0),
        ({}, 0, 0),
        ({"bytes_sent": "+8", "bytes_received": "0x10"}, 8, 0),
    ],
)
def test_non_device_summary_parses_byte_fields(
    monkeypatch: pytest.MonkeyPatch, parsed: dict[str, Any], expected_out: int, expected_in: int
) -> None:
    summary = _summary(monkeypatch, [_event(1, parsed)])

    assert summary.total_events == 1
    assert summary.bytes_out == expected_out
    assert summary.bytes_in == expected_in
    assert [(item.bytes_out, item.bytes_in) for item in summary.recent_events] == [
        (expected_out, expected_in)
    ]


def test_non_device_summary_sums_bytes_and_device_subject_without_value_uses_payload(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    events = [
        _event(1, {"bytes_sent": "10", "bytes_received": "1"}),
        _event(2, {"bytes_sent": "bad", "bytes_received": "2"}),
        _event(3, {"bytes_sent": "5", "bytes_received": "-3"}),
    ]
    summary = _summary(monkeypatch, events)
    assert (summary.bytes_out, summary.bytes_in) == (15, 3)
    assert [(item.bytes_out, item.bytes_in) for item in summary.recent_events] == [
        (10, 1),
        (0, 2),
        (5, 0),
    ]

    device_without_value = SimpleNamespace(
        entity_type="device", device_id=7, value="", normalized_value="7"
    )
    event = _event(4, {"bytes_sent": "11", "bytes_received": "13"})
    event.device_id = 7
    summary = _summary(monkeypatch, [event], subject=device_without_value)
    assert (summary.bytes_out, summary.bytes_in) == (11, 13)


class _RecordingParsed(dict):
    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self.keys_read: list[str] = []

    def get(self, key: str, default: Any = None) -> Any:
        self.keys_read.append(key)
        return super().get(key, default)


class _StrRaises:
    def __init__(self, exc: Exception) -> None:
        self.exc = exc

    def __str__(self) -> str:
        raise self.exc


def _summary_with_parsed(monkeypatch: pytest.MonkeyPatch, parsed: dict[str, Any]):
    monkeypatch.setattr(tracking, "_extract_firewall_event_parsed", lambda _event: parsed)
    return _summary(monkeypatch, [_event(1, {})])


def test_byte_fields_are_read_sent_then_received(monkeypatch: pytest.MonkeyPatch) -> None:
    parsed = _RecordingParsed(bytes_sent="1", bytes_received="2")
    summary = _summary_with_parsed(monkeypatch, parsed)

    assert (summary.bytes_out, summary.bytes_in) == (1, 2)
    byte_reads = [key for key in parsed.keys_read if key.startswith("bytes_")]
    assert byte_reads == ["bytes_sent", "bytes_received"]


@pytest.mark.parametrize("exc", [TypeError("boom"), ValueError("boom")])
def test_byte_field_str_type_or_value_error_falls_back_to_zero(
    monkeypatch: pytest.MonkeyPatch, exc: Exception
) -> None:
    summary = _summary_with_parsed(
        monkeypatch, {"bytes_sent": _StrRaises(exc), "bytes_received": "4"}
    )
    assert (summary.bytes_out, summary.bytes_in) == (0, 4)


@pytest.mark.parametrize("field", ["bytes_sent", "bytes_received"])
def test_byte_field_other_str_errors_propagate(monkeypatch: pytest.MonkeyPatch, field: str) -> None:
    parsed: dict[str, Any] = {"bytes_sent": "1", "bytes_received": "2"}
    parsed[field] = _StrRaises(RuntimeError(field))
    with pytest.raises(RuntimeError, match=field):
        _summary_with_parsed(monkeypatch, parsed)
