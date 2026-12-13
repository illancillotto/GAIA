"""R922 characterization of ``_resolve_peer_label``.

Pins the label returned for every input family: missing or malformed values
(including hostnames), reverse-DNS hits, the non-public scope gate that skips
RDAP (private, loopback, link-local, multicast, broadcast, reserved, IPv6 and
IPv4-mapped forms), RDAP transport failures and the RDAP payload parsing
(first ``fn`` vCard entry across entities, then ``name``/``handle``).
``socket.gethostbyaddr`` and ``urllib.request.urlopen`` are always replaced:
no real DNS or network call is made.
"""

import io
import ipaddress
import json
import socket
import urllib.error
from collections.abc import Iterator
from typing import Any

import pytest

from app.modules.network.router.helpers import traffic


class _Recorder:
    def __init__(self) -> None:
        self.dns_calls: list[str] = []
        self.rdap_calls: list[tuple[str, float]] = []
        self.hostname: str | None = None
        self.rdap_body: bytes = b"{}"
        self.rdap_error: BaseException | None = None

    def gethostbyaddr(self, ip_address: str) -> tuple[str, list[str], list[str]]:
        self.dns_calls.append(ip_address)
        if self.hostname is None:
            raise socket.herror("no reverse record")
        return self.hostname, [], []

    def urlopen(self, url: str, timeout: float) -> io.BytesIO:
        self.rdap_calls.append((url, timeout))
        if self.rdap_error is not None:
            raise self.rdap_error
        return io.BytesIO(self.rdap_body)


@pytest.fixture
def net(monkeypatch: pytest.MonkeyPatch) -> Iterator[_Recorder]:
    recorder = _Recorder()
    monkeypatch.setattr(traffic.socket, "gethostbyaddr", recorder.gethostbyaddr)
    monkeypatch.setattr(traffic.urllib.request, "urlopen", recorder.urlopen)
    traffic._resolve_peer_label.cache_clear()
    yield recorder
    traffic._resolve_peer_label.cache_clear()


@pytest.mark.parametrize(
    "value",
    [
        None,
        "",
        "bad",
        "example.com",
        "host.local",
        "999.1.1.1",
        "1.2.3",
        " 8.8.8.8",
        "8.8.8.8 ",
        "::gg",
        "10.0.0.0/8",
    ],
)
def test_missing_or_malformed_input_returns_none_without_lookups(
    net: _Recorder, value: str | None
) -> None:
    net.hostname = "never.example"
    assert traffic._resolve_peer_label(value) is None
    assert net.dns_calls == []
    assert net.rdap_calls == []


@pytest.mark.parametrize(
    ("ip_address", "hostname", "expected"),
    [
        ("8.8.8.8", "dns.google.", "dns.google"),
        ("8.8.8.8", " dns.google. ", "dns.google"),
        ("10.0.0.1", "host.lan", "host.lan"),
        ("127.0.0.1", "localhost", "localhost"),
        ("224.0.0.1", "all-systems.mcast.net", "all-systems.mcast.net"),
        ("::1", "ip6-localhost", "ip6-localhost"),
        ("2001:4860:4860::8888", "dns.google", "dns.google"),
    ],
)
def test_reverse_dns_hit_wins_before_scope_gate(
    net: _Recorder, ip_address: str, hostname: str, expected: str
) -> None:
    net.hostname = hostname
    assert traffic._resolve_peer_label(ip_address) == expected
    assert net.dns_calls == [ip_address]
    assert net.rdap_calls == []


@pytest.mark.parametrize("hostname", ["", "   ", ".", " . ", ".."])
def test_blank_reverse_dns_falls_through_to_rdap(net: _Recorder, hostname: str) -> None:
    net.hostname = hostname
    net.rdap_body = json.dumps({"name": "NET-1"}).encode()
    assert traffic._resolve_peer_label("8.8.8.8") == "NET-1"
    assert net.rdap_calls == [("https://rdap.org/ip/8.8.8.8", 4)]


@pytest.mark.parametrize(
    "ip_address",
    [
        "10.0.0.1",
        "172.16.5.4",
        "192.168.1.1",
        "127.0.0.1",
        "127.255.255.254",
        "169.254.1.1",
        "169.254.255.255",
        "0.0.0.0",
        "255.255.255.255",
        "224.0.0.1",
        "239.255.255.250",
        "240.0.0.1",
        "192.0.2.1",
        "198.18.0.1",
        "::",
        "::1",
        "fe80::1",
        "fe80::1%eth0",
        "febf::1",
        "fc00::1",
        "fd12:3456::1",
        "ff02::1",
        "ff05::1:3",
        "2001:db8::1",
        "::ffff:127.0.0.1",
        "::ffff:10.0.0.1",
        "::ffff:169.254.0.1",
    ],
)
def test_non_public_scope_skips_rdap(net: _Recorder, ip_address: str) -> None:
    net.rdap_body = json.dumps({"name": "SHOULD-NOT-BE-USED"}).encode()
    assert traffic._resolve_peer_label(ip_address) is None
    assert net.dns_calls == [ip_address]
    assert net.rdap_calls == []


@pytest.mark.parametrize(
    "ip_address",
    [
        "8.8.8.8",
        "1.1.1.1",
        "100.64.0.1",
        "192.0.0.9",
        "223.255.255.254",
        "2001:4860:4860::8888",
        "2a00:1450::1",
    ],
)
def test_public_scope_queries_rdap(net: _Recorder, ip_address: str) -> None:
    net.rdap_body = json.dumps({"handle": "H-1"}).encode()
    assert traffic._resolve_peer_label(ip_address) == "H-1"
    assert net.dns_calls == [ip_address]
    assert net.rdap_calls == [(f"https://rdap.org/ip/{ip_address}", 4)]


@pytest.mark.parametrize(
    "ip_address",
    [
        "127.0.0.1",
        "127.1.2.3",
        "169.254.0.1",
        "169.254.255.254",
        "::1",
        "fe80::1",
        "febf:ffff::1",
        "fe80::1%eth0",
    ],
)
def test_loopback_and_link_local_are_private(ip_address: str) -> None:
    # Premise of R922: the loopback and link-local checks are subsumed by is_private.
    parsed = ipaddress.ip_address(ip_address)
    assert parsed.is_loopback or parsed.is_link_local
    assert parsed.is_private


@pytest.mark.parametrize(
    "error",
    [
        urllib.error.URLError("down"),
        urllib.error.HTTPError("https://rdap.org/ip/8.8.8.8", 404, "nf", {}, None),
        TimeoutError("slow"),
        ValueError("bad url"),
        OSError("reset"),
    ],
)
def test_rdap_transport_failures_return_none(net: _Recorder, error: BaseException) -> None:
    net.rdap_error = error
    assert traffic._resolve_peer_label("8.8.8.8") is None
    assert len(net.rdap_calls) == 1


@pytest.mark.parametrize("body", [b"", b"not json", b"{"])
def test_rdap_invalid_json_returns_none(net: _Recorder, body: bytes) -> None:
    net.rdap_body = body
    assert traffic._resolve_peer_label("8.8.8.8") is None


def test_rdap_non_object_payload_raises_attribute_error(net: _Recorder) -> None:
    net.rdap_body = b"[]"
    with pytest.raises(AttributeError):
        traffic._resolve_peer_label("8.8.8.8")


def _fn(value: Any) -> list[Any]:
    return ["fn", {}, "text", value]


def _entity(*items: Any) -> dict[str, Any]:
    return {"vcardArray": ["vcard", list(items)]}


@pytest.mark.parametrize(
    ("payload", "expected"),
    [
        ({}, None),
        ({"name": " NET-A "}, "NET-A"),
        ({"name": "   ", "handle": " H1 "}, "H1"),
        ({"name": 5, "handle": "H2"}, "H2"),
        ({"name": None, "handle": ["H3"]}, None),
        ({"handle": ""}, None),
        ({"name": "N", "handle": "H"}, "N"),
        ({"entities": None, "name": "N"}, "N"),
        ({"entities": {"vcardArray": ["vcard", [_fn("X")]]}, "name": "N"}, "N"),
        ({"entities": "fn", "name": "N"}, "N"),
        ({"entities": [], "name": "N"}, "N"),
        ({"entities": ["x", 1, None, ["fn"]], "name": "N"}, "N"),
        ({"entities": [{}], "name": "N"}, "N"),
        ({"entities": [{"vcardArray": None}], "name": "N"}, "N"),
        ({"entities": [{"vcardArray": {"0": "vcard", "1": [_fn("X")]}}], "name": "N"}, "N"),
        ({"entities": [{"vcardArray": ["vcard"]}], "name": "N"}, "N"),
        ({"entities": [{"vcardArray": ["vcard", [_fn("X")], []]}], "name": "N"}, "N"),
        ({"entities": [{"vcardArray": ["vcard", "fn"]}], "name": "N"}, "N"),
        ({"entities": [{"vcardArray": ["vcard", {"fn": "X"}]}], "name": "N"}, "N"),
        ({"entities": [_entity("fnxx", {"a": 1, "b": 2, "c": 3, "d": 4})], "name": "N"}, "N"),
        ({"entities": [_entity(["fn", {}, "text"])], "name": "N"}, "N"),
        ({"entities": [_entity(["org", {}, "text", "Org"])], "name": "N"}, "N"),
        ({"entities": [_entity(_fn(7))], "name": "N"}, "N"),
        ({"entities": [_entity(_fn("  "))], "name": "N"}, "N"),
        ({"entities": [_entity(_fn(" Owner "))], "name": "N"}, "Owner"),
        ({"entities": [_entity(["fn", {}, "text", "Five", "extra"])]}, "Five"),
        ({"entities": [_entity(["version", {}, "text", "4.0"], _fn("Owner"))]}, "Owner"),
        ({"entities": [_entity(["org", {}, "text", "Org"], _fn("Person"))]}, "Person"),
        ({"entities": [_entity(_fn("First")), _entity(_fn("Second"))]}, "First"),
        ({"entities": [_entity(_fn(" ")), _entity(_fn("Second"))]}, "Second"),
        ({"entities": ["x", {"vcardArray": ["vcard"]}, _entity(_fn("Third"))]}, "Third"),
        ({"entities": [_entity(_fn("A"), _fn("B"))]}, "A"),
        ({"entities": [_entity()], "name": "N"}, "N"),
    ],
)
def test_rdap_payload_label(net: _Recorder, payload: dict[str, Any], expected: str | None) -> None:
    net.rdap_body = json.dumps(payload).encode()
    assert traffic._resolve_peer_label("8.8.8.8") == expected


def test_result_is_cached_per_address(net: _Recorder) -> None:
    net.hostname = "cached.example"
    assert traffic._resolve_peer_label("8.8.8.8") == "cached.example"
    net.hostname = "changed.example"
    assert traffic._resolve_peer_label("8.8.8.8") == "cached.example"
    assert net.dns_calls == ["8.8.8.8"]
