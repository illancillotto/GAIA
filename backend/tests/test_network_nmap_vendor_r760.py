"""R760: vendor resolution shared by the nmap ARP and port-scan twins (fake scanner, no real network)."""

import pytest

from app.modules.network import services

HOST = "10.20.30.40"
MAC = "AA-BB-CC-DD-EE-01"


class _HostState(dict):
    def state(self) -> str:
        return self.get("status", "down")


class _ConfiguredScanner:
    ping_entry: dict = {}
    port_entry: dict = {}

    def __init__(self) -> None:
        self._scan_result: dict[str, dict] = {"scan": {}}

    def scan(self, hosts: str, arguments: str) -> None:
        entry = self.ping_entry if "-sn" in arguments else self.port_entry
        self._scan_result = {"scan": {HOST: entry}}

    def all_hosts(self) -> list[str]:
        return list(self._scan_result["scan"])

    def __getitem__(self, host: str) -> _HostState:
        return _HostState(self._scan_result["scan"][host])


def _install(
    monkeypatch, *, ping_entry: dict, port_entry: dict, enrichment_vendor: str | None
) -> None:
    _ConfiguredScanner.ping_entry = ping_entry
    _ConfiguredScanner.port_entry = port_entry
    monkeypatch.setattr(
        services, "nmap", type("FakeNmapModule", (), {"PortScanner": _ConfiguredScanner})
    )
    monkeypatch.setattr(
        services.shutil, "which", lambda value: "/usr/bin/nmap" if value == "nmap" else None
    )
    monkeypatch.setattr(
        services,
        "_collect_enrichment",
        lambda ip_address, open_ports: services.EnrichmentMetadata(vendor=enrichment_vendor),
    )


VENDOR_CASES = [
    # (scanned vendor map, enrichment vendor, expected vendor)
    ({"AA:BB:CC:DD:EE:01": "Cisco"}, "Enriched", "Cisco"),
    ({"AA:BB:CC:DD:EE:01": "Cisco"}, None, "Cisco"),
    ({"AA:BB:CC:DD:EE:01": ""}, "Enriched", "Enriched"),
    ({"AA:BB:CC:DD:EE:01": None}, None, None),
    ({}, "Enriched", "Enriched"),
    ({}, None, None),
    (["Cisco"], "Enriched", "Enriched"),
    ("Cisco", None, None),
]


@pytest.mark.parametrize(("vendor_map", "enrichment_vendor", "expected"), VENDOR_CASES)
def test_arp_scan_vendor_prefers_scanned_dict_then_enrichment(
    monkeypatch, vendor_map, enrichment_vendor, expected
) -> None:
    entry = {
        "status": "up",
        "addresses": {"mac": MAC},
        "hostnames": [{"name": "edge"}],
        "vendor": vendor_map,
    }
    _install(monkeypatch, ping_entry=entry, port_entry={}, enrichment_vendor=enrichment_vendor)

    hosts = services._run_nmap_arp_scan("10.20.30.0/24")

    assert [(host.ip_address, host.mac_address, host.hostname, host.vendor) for host in hosts] == [
        (HOST, "aa:bb:cc:dd:ee:01", "edge", expected)
    ]


@pytest.mark.parametrize(("vendor_map", "enrichment_vendor", "expected"), VENDOR_CASES)
def test_port_scan_vendor_prefers_port_scan_dict_then_enrichment(
    monkeypatch, vendor_map, enrichment_vendor, expected
) -> None:
    ping_entry = {
        "status": "up",
        "addresses": {"mac": MAC},
        "hostnames": [{"name": "edge"}],
        "vendor": {"x": "PingVendor"},
    }
    port_entry = {"vendor": vendor_map, "tcp": {22: {"state": "open"}}}
    _install(
        monkeypatch,
        ping_entry=ping_entry,
        port_entry=port_entry,
        enrichment_vendor=enrichment_vendor,
    )

    hosts = services._run_nmap_scan("10.20.30.0/24", "22")

    # A truthy port-scan vendor value replaces the ping one; an empty dict falls back to the ping vendor map.
    fallback_to_ping = vendor_map == {}
    assert [
        (host.ip_address, host.mac_address, host.hostname, host.vendor, host.open_ports)
        for host in hosts
    ] == [(HOST, "aa:bb:cc:dd:ee:01", "edge", "PingVendor" if fallback_to_ping else expected, [22])]


@pytest.mark.parametrize(
    ("enrichment_vendor", "expected"), [("Enriched", "Enriched"), (None, None)]
)
def test_port_scan_vendor_uses_enrichment_when_ping_vendor_is_not_a_dict(
    monkeypatch, enrichment_vendor, expected
) -> None:
    ping_entry = {
        "status": "up",
        "addresses": {"mac": MAC},
        "hostnames": [],
        "vendor": ["PingVendor"],
    }
    _install(monkeypatch, ping_entry=ping_entry, port_entry={}, enrichment_vendor=enrichment_vendor)

    hosts = services._run_nmap_scan("10.20.30.0/24", "22")

    assert [(host.ip_address, host.hostname, host.vendor, host.open_ports) for host in hosts] == [
        (HOST, None, expected, [])
    ]
