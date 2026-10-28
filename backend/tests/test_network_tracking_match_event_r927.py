"""Characterization of tracked-subject matching against a firewall event (R927)."""

from types import SimpleNamespace

import pytest

from app.modules.network.router.helpers import tracking


def _event(device_id=None, src_ip=None, dst_ip=None):
    return SimpleNamespace(device_id=device_id, src_ip=src_ip, dst_ip=dst_ip)


def _subject(entity_type, *, device_id=None, value="", normalized_value=""):
    return SimpleNamespace(
        entity_type=entity_type,
        device_id=device_id,
        value=value,
        normalized_value=normalized_value,
    )


DEVICE = _subject("device", device_id=7, value="10.0.0.7", normalized_value="7")
DEVICE_UNLINKED = _subject("device", device_id=None, value="10.0.0.7", normalized_value="7")
DEVICE_ZERO = _subject("device", device_id=0, value="10.0.0.7", normalized_value="0")
DEVICE_NO_IP = _subject("device", device_id=7, value="", normalized_value="7")
IP = _subject("ip", value="10.0.0.9", normalized_value="10.0.0.9")
IP_EMPTY = _subject("ip", value="", normalized_value="")
DOMAIN = _subject("domain", value="Example.test", normalized_value="example.test")
DOMAIN_EMPTY = _subject("domain", value="", normalized_value="")
URL = _subject("url", value="https://example.test/a", normalized_value="https://example.test/a")
URL_EMPTY = _subject("url", value="", normalized_value="")


@pytest.mark.parametrize(
    ("subject", "event", "expected"),
    [
        (DEVICE, _event(device_id=7), ("device", "10.0.0.7")),
        (DEVICE, _event(device_id=8, src_ip="10.0.0.7"), ("device", "10.0.0.7")),
        (DEVICE, _event(device_id=8, dst_ip="10.0.0.7"), ("device", "10.0.0.7")),
        (
            DEVICE,
            _event(device_id=None, src_ip="1.1.1.1", dst_ip="10.0.0.7"),
            ("device", "10.0.0.7"),
        ),
        (DEVICE, _event(device_id=8, src_ip="1.1.1.1", dst_ip="2.2.2.2"), None),
        (DEVICE, _event(), None),
        (DEVICE_UNLINKED, _event(device_id=None, src_ip="10.0.0.7"), None),
        (DEVICE_UNLINKED, _event(device_id=None), None),
        (DEVICE_ZERO, _event(device_id=0, src_ip="10.0.0.7"), None),
        (DEVICE_NO_IP, _event(device_id=8, src_ip="", dst_ip=""), ("device", "")),
        (DEVICE_NO_IP, _event(device_id=8, src_ip=None, dst_ip=None), None),
        (IP, _event(src_ip="10.0.0.9", dst_ip="10.0.0.9"), ("src_ip", "10.0.0.9")),
        (IP, _event(src_ip="1.1.1.1", dst_ip="10.0.0.9"), ("dst_ip", "10.0.0.9")),
        (IP, _event(device_id=9, src_ip="1.1.1.1", dst_ip="2.2.2.2"), None),
        (IP, _event(), None),
        (IP, _event(src_ip="10.0.0.90"), None),
        (IP_EMPTY, _event(src_ip=None, dst_ip=""), ("dst_ip", "")),
        (IP_EMPTY, _event(), None),
    ],
)
def test_device_and_ip_subjects_match_on_event_endpoints(subject, event, expected) -> None:
    assert tracking._match_tracked_subject_against_event(subject, event, parsed={}) == expected


@pytest.mark.parametrize(
    ("subject", "parsed", "expected"),
    [
        (DOMAIN, {"domain": " Example.TEST "}, ("domain", "example.test")),
        (
            DOMAIN,
            {"domain": "example.test", "url": "https://other.test/"},
            ("domain", "example.test"),
        ),
        (DOMAIN, {"domain": "other.test", "url": "https://example.test/"}, None),
        (DOMAIN, {"domain": "   ", "url": "https://EXAMPLE.test/x"}, ("domain", "example.test")),
        (DOMAIN, {"domain": 5, "url": " https://example.test:8443/x "}, ("domain", "example.test")),
        (DOMAIN, {"domain": None, "url": "https://other.test/"}, None),
        (DOMAIN, {"url": "example.test"}, None),
        (DOMAIN, {"url": "   "}, None),
        (DOMAIN, {"url": 3}, None),
        (DOMAIN, {}, None),
        (DOMAIN_EMPTY, {}, None),
        (DOMAIN_EMPTY, {"url": "no-scheme"}, None),
        (DOMAIN_EMPTY, {"url": "http:///path"}, None),
        (DOMAIN_EMPTY, {"domain": "  "}, None),
        (URL, {"url": " https://example.test/a "}, ("url", "https://example.test/a")),
        (URL, {"url": "https://example.test/A"}, None),
        (URL, {"url": None, "domain": "example.test"}, None),
        (URL, {"url": ["https://example.test/a"]}, None),
        (URL, {}, None),
        (URL_EMPTY, {"url": "   "}, ("url", "")),
        (URL_EMPTY, {"url": None}, None),
        (URL_EMPTY, {}, None),
    ],
)
def test_domain_and_url_subjects_match_on_parsed_payload(subject, parsed, expected) -> None:
    event = _event(device_id=7, src_ip="example.test", dst_ip="https://example.test/a")
    assert tracking._match_tracked_subject_against_event(subject, event, parsed=parsed) == expected


@pytest.mark.parametrize("entity_type", ["other", "", "DEVICE", "Ip", "hostname", "mac", None])
def test_unknown_entity_types_never_match(entity_type) -> None:
    subject = _subject(entity_type, device_id=7, value="10.0.0.7", normalized_value="10.0.0.7")
    event = _event(device_id=7, src_ip="10.0.0.7", dst_ip="10.0.0.7")
    parsed = {"domain": "10.0.0.7", "url": "10.0.0.7"}
    assert tracking._match_tracked_subject_against_event(subject, event, parsed=parsed) is None


def test_invalid_url_error_propagates_like_before() -> None:
    with pytest.raises(ValueError):
        tracking._match_tracked_subject_against_event(
            DOMAIN, _event(), parsed={"url": "http://[::1"}
        )
