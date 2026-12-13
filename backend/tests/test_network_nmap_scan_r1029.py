"""R1029: port-scan / ping-scan fallbacks of _run_nmap_scan (fake scanner, nmap never executed)."""

import pytest

from app.modules.network import services

HOST_A = "10.1.0.5"
HOST_B = "10.1.0.9"


class _HostState(dict):
    def state(self) -> str:
        return self.get("status", "down")


class _RecordingScanner:
    ping_scan: dict = {}
    port_scan: dict = {}
    calls: list = []

    def __init__(self) -> None:
        self._scan_result: dict = {}

    def scan(self, hosts: str, arguments: str) -> None:
        _RecordingScanner.calls.append((hosts, arguments))
        source = self.ping_scan if "-sn" in arguments else self.port_scan
        self._scan_result = {"scan": source} if source is not None else {}

    def all_hosts(self) -> list[str]:
        return list(self._scan_result.get("scan", {}))

    def __getitem__(self, host: str) -> _HostState:
        return _HostState(self._scan_result["scan"][host])


def _install(monkeypatch, *, ping_scan: dict, port_scan: dict | None) -> None:
    _RecordingScanner.ping_scan = ping_scan
    _RecordingScanner.port_scan = port_scan
    _RecordingScanner.calls = []
    monkeypatch.setattr(
        services, "nmap", type("FakeNmapModule", (), {"PortScanner": _RecordingScanner})
    )
    monkeypatch.setattr(
        services.shutil, "which", lambda value: "/usr/bin/nmap" if value == "nmap" else None
    )
    monkeypatch.setattr(services.settings, "network_scan_ping_timeout_ms", 750)
    monkeypatch.setattr(
        services,
        "_collect_enrichment",
        lambda ip_address, open_ports: services.EnrichmentMetadata(),
    )


PING_A = {
    "status": "up",
    "addresses": {"mac": "00-11-22-33-44-AA"},
    "vendor": {"00:11:22:33:44:AA": "PingVendor"},
    "hostnames": [{"name": "ping-name"}],
}

FALLBACK_CASES = [
    # (port-scan entry, ping-scan entry, expected (mac, hostname, vendor))
    (
        {
            "addresses": {"mac": "00:11:22:33:44:BB"},
            "vendor": {"x": "PortVendor"},
            "hostnames": [{"name": "port-name"}],
        },
        PING_A,
        ("00:11:22:33:44:bb", "port-name", "PortVendor"),
    ),
    ({}, PING_A, ("00:11:22:33:44:aa", "ping-name", "PingVendor")),
    (
        {"addresses": {}, "vendor": {}, "hostnames": []},
        PING_A,
        ("00:11:22:33:44:aa", "ping-name", "PingVendor"),
    ),
    (
        {"addresses": None, "vendor": None, "hostnames": None},
        PING_A,
        ("00:11:22:33:44:aa", "ping-name", "PingVendor"),
    ),
    ({}, {"status": "up"}, (None, None, None)),
    ({}, {"status": "up", "addresses": {}, "vendor": {}, "hostnames": None}, (None, None, None)),
    ({}, {"status": "up", "hostnames": ""}, (None, None, None)),
]


@pytest.mark.parametrize(("port_entry", "ping_entry", "expected"), FALLBACK_CASES)
def test_port_scan_values_fall_back_to_ping_scan_then_defaults(
    monkeypatch, port_entry, ping_entry, expected
) -> None:
    _install(monkeypatch, ping_scan={HOST_A: ping_entry}, port_scan={HOST_A: port_entry})

    hosts = services._run_nmap_scan("10.1.0.0/24", "22")

    assert [(host.mac_address, host.hostname, host.vendor) for host in hosts] == [expected]


def test_port_scan_arguments_order_and_open_ports(monkeypatch) -> None:
    ping_scan = {
        HOST_A: {"status": "up"},
        "10.1.0.7": {"status": "down"},
        HOST_B: {"status": "up"},
    }
    port_scan = {
        HOST_B: {"tcp": {443: {}, 22: {}}},
        HOST_A: {"tcp": {}},
    }
    _install(monkeypatch, ping_scan=ping_scan, port_scan=port_scan)

    hosts = services._run_nmap_scan("10.1.0.0/24", "22,443")

    assert _RecordingScanner.calls == [
        ("10.1.0.0/24", "-sn -PE -n --host-timeout 750ms"),
        (f"{HOST_A} {HOST_B}", "-Pn -n -p 22,443 --open"),
    ]
    assert [(host.ip_address, host.open_ports) for host in hosts] == [
        (HOST_A, []),
        (HOST_B, [22, 443]),
    ]


@pytest.mark.parametrize("port_scan", [None, {}, {HOST_A: {"tcp": None}}])
def test_port_scan_missing_results_keep_ping_host_without_ports(monkeypatch, port_scan) -> None:
    _install(monkeypatch, ping_scan={HOST_A: PING_A}, port_scan=port_scan)

    hosts = services._run_nmap_scan("10.1.0.0/24", "22")

    assert [(host.ip_address, host.hostname, host.open_ports) for host in hosts] == [
        (HOST_A, "ping-name", [])
    ]


def test_no_active_hosts_skips_port_scan(monkeypatch) -> None:
    _install(monkeypatch, ping_scan={HOST_A: {"status": "down"}}, port_scan={})

    assert services._run_nmap_scan("10.1.0.0/24", "22") == []
    assert _RecordingScanner.calls == [("10.1.0.0/24", "-sn -PE -n --host-timeout 750ms")]
