"""W1246: characterization of diff, discovery chain and ARP vendor (fakes only, no real network)."""

import re
from unittest.mock import MagicMock

import pytest

from app.modules.network import services


def _device(ip_address: str, mac_address: str | None, hostname: str) -> services.NetworkScanDevice:
    return services.NetworkScanDevice(
        ip_address=ip_address, mac_address=mac_address, hostname=hostname
    )


DIFF_CASES = [
    # (previous [(ip, mac, hostname)], current [...], expected summary, expected [(key, change_type)])
    ([], [], (0, 0, 0), []),
    ([], [("10.0.0.2", None, "b")], (1, 0, 0), [("10.0.0.2", "new")]),
    ([("10.0.0.2", None, "b")], [], (0, 1, 0), [("10.0.0.2", "missing")]),
    ([("10.0.0.1", "aa:01", "a")], [("10.0.0.9", "aa:01", "a")], (0, 0, 1), [("aa:01", "changed")]),
    ([("10.0.0.1", "aa:01", "a")], [("10.0.0.1", "aa:01", "a")], (0, 0, 0), []),
    (
        [("10.0.0.3", None, "c"), ("10.0.0.1", "aa:01", "a"), ("10.0.0.5", "aa:05", "e")],
        [
            ("10.0.0.4", None, "d"),
            ("10.0.0.1", "aa:01", "z"),
            ("10.0.0.2", None, "b"),
            ("10.0.0.5", "aa:05", "e"),
        ],
        (2, 1, 1),
        [("10.0.0.2", "new"), ("10.0.0.4", "new"), ("10.0.0.3", "missing"), ("aa:01", "changed")],
    ),
]


@pytest.mark.parametrize(("previous", "current", "counts", "expected"), DIFF_CASES)
def test_build_diff_classifies_keys_from_both_snapshots(
    previous, current, counts, expected
) -> None:
    previous_items = [_device(*row) for row in previous]
    current_items = [_device(*row) for row in current]

    summary, changes = services._build_diff(previous_items, current_items)

    assert summary == {
        "new_devices_count": counts[0],
        "missing_devices_count": counts[1],
        "changed_devices_count": counts[2],
    }
    assert [(item["key"], item["change_type"]) for item in changes] == expected
    previous_by_key = {services._snapshot_key(item): item for item in previous_items}
    current_by_key = {services._snapshot_key(item): item for item in current_items}
    for item in changes:
        expected_before = None if item["change_type"] == "new" else previous_by_key[item["key"]]
        expected_after = None if item["change_type"] == "missing" else current_by_key[item["key"]]
        assert item["before"] is expected_before
        assert item["after"] is expected_after


DISCOVERY_CASES = [
    # (scan_type, nmap result, scapy result, expected calls in order, expected winner)
    ("arp", ["n"], ["s"], ["arp"], "n"),
    ("arp", [], ["s"], ["arp", "scapy"], "s"),
    ("arp", [], [], ["arp", "scapy", "fallback"], "f"),
    ("incremental", ["n"], ["s"], ["nmap"], "n"),
    ("incremental", [], ["s"], ["nmap", "scapy"], "s"),
    ("full", [], [], ["nmap", "scapy", "fallback"], "f"),
]


@pytest.mark.parametrize(
    ("scan_type", "nmap_hosts", "scapy_hosts", "calls", "winner"), DISCOVERY_CASES
)
def test_discover_hosts_runs_chain_with_resolved_arguments(
    monkeypatch, scan_type, nmap_hosts, scapy_hosts, calls, winner
) -> None:
    fallback_hosts = ["f"]
    results = {"n": nmap_hosts, "s": scapy_hosts, "f": fallback_hosts}
    recorded: list[tuple] = []

    def record(name, result):
        def call(*args):
            recorded.append((name, *args))
            return result

        return call

    monkeypatch.setattr(services.settings, "network_range", "192.168.5.0/24")
    monkeypatch.setattr(services.settings, "network_scan_ports", "22,80")
    monkeypatch.setattr(services, "_run_nmap_arp_scan", record("arp", nmap_hosts))
    monkeypatch.setattr(services, "_run_nmap_scan", record("nmap", nmap_hosts))
    monkeypatch.setattr(services, "_run_scapy_scan", record("scapy", scapy_hosts))
    monkeypatch.setattr(services, "_fallback_hosts", record("fallback", fallback_hosts))

    assert services.discover_hosts(scan_type=scan_type) is results[winner]

    expected_args = {
        "arp": ("arp", "192.168.5.0/24"),
        "nmap": ("nmap", "192.168.5.0/24", "22,80"),
        "scapy": ("scapy", "192.168.5.0/24"),
        "fallback": ("fallback",),
    }
    assert recorded == [expected_args[name] for name in calls]


def test_discover_hosts_rejects_invalid_range_before_scanning(monkeypatch) -> None:
    scanner = MagicMock()
    monkeypatch.setattr(services, "_run_nmap_arp_scan", scanner)
    monkeypatch.setattr(services, "_run_nmap_scan", scanner)

    with pytest.raises(
        ValueError, match=re.escape("Invalid network range: 300.1.1.0/24")
    ) as excinfo:
        services.discover_hosts("300.1.1.0/24", scan_type="arp")

    assert excinfo.value.__suppress_context__ is True
    scanner.assert_not_called()


class _HostState(dict):
    def state(self) -> str:
        return self.get("status", "down")


@pytest.mark.parametrize("vendor_entry", ["missing", None, {}, "", [], 0, False])
@pytest.mark.parametrize("enrichment_vendor", ["Enriched", None])
def test_arp_scan_falsy_vendor_falls_back_to_enrichment(
    monkeypatch, vendor_entry, enrichment_vendor
) -> None:
    entry = {"status": "up", "addresses": {"mac": "AA-BB-CC-DD-EE-02"}, "hostnames": []}
    if vendor_entry != "missing":
        entry["vendor"] = vendor_entry

    class _Scanner:
        def __init__(self) -> None:
            self._scan_result = {"scan": {"10.9.9.9": entry}}

        def scan(self, hosts: str, arguments: str) -> None:
            assert arguments.startswith("-sn -PR -n")

        def all_hosts(self) -> list[str]:
            return ["10.9.9.9"]

        def __getitem__(self, host: str) -> _HostState:
            return _HostState(self._scan_result["scan"][host])

    monkeypatch.setattr(services, "nmap", type("FakeNmap", (), {"PortScanner": _Scanner}))
    monkeypatch.setattr(services.shutil, "which", lambda value: "/usr/bin/nmap")
    monkeypatch.setattr(
        services,
        "_collect_enrichment",
        lambda ip_address, open_ports: services.EnrichmentMetadata(
            vendor=enrichment_vendor, operating_system="OS"
        ),
    )

    hosts = services._run_nmap_arp_scan("10.9.9.0/24")

    assert hosts == [
        services.DiscoveredHost(
            ip_address="10.9.9.9",
            mac_address="aa:bb:cc:dd:ee:02",
            hostname=None,
            vendor=enrichment_vendor,
            device_type="unknown-host",
            operating_system="OS",
            open_ports=[],
        )
    ]
