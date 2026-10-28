"""Characterize `_collect_enrichment` (R925): fields, source priority, None vs empty, call order.

Every resolver is replaced by a fake: no DNS, mDNS, NetBIOS, SNMP or HTTP traffic.
"""

import pytest

from app.modules.network import services

META = services.EnrichmentMetadata


def _install(monkeypatch, *, names, snmp, http):
    calls: list[tuple] = []

    def name_resolver(kind):
        def resolve(address):
            calls.append((kind, address))
            return names[kind]

        return resolve

    for kind in ("dns", "mdns", "netbios"):
        monkeypatch.setattr(services, f"_resolve_{kind}_name", name_resolver(kind))

    def resolve_snmp(address):
        calls.append(("snmp", address))
        return snmp

    def resolve_http(address, ports):
        calls.append(("http", address, list(ports)))
        return http

    monkeypatch.setattr(services, "_resolve_snmp_metadata", resolve_snmp)
    monkeypatch.setattr(services, "_resolve_http_metadata", resolve_http)
    return calls


NO_NAMES = {"dns": None, "mdns": None, "netbios": None}
ALL_NAMES = {"dns": "pc.dns", "mdns": "pc.local", "netbios": "PC"}
EMPTY_NAMES = {"dns": "", "mdns": "", "netbios": ""}
SNMP_FULL = META(
    snmp_name="sw-core",
    vendor="Cisco",
    model_name="IOS XE 17",
    operating_system="Cisco IOS XE",
    metadata_sources={"snmp": "public", "dns": "snmp-override"},
)
SNMP_EMPTY = META(snmp_name="", vendor="", model_name="", operating_system="", metadata_sources={})
HTTP_FULL = META(
    vendor="Canon",
    model_name="iR-ADV",
    operating_system="Embedded/Web appliance",
    http_title="Remote UI",
    http_server="nginx",
    metadata_sources={"http_title": "Remote UI", "http": "http:80", "snmp": "http-override"},
)
HTTP_EMPTY = META(
    vendor="",
    model_name="",
    operating_system="",
    http_title="",
    http_server="",
    metadata_sources=None,
)

FIELDS = (
    "dns_name",
    "mdns_name",
    "netbios_name",
    "snmp_name",
    "vendor",
    "model_name",
    "operating_system",
    "hostname_source",
    "http_title",
    "http_server",
)

CASES = [
    pytest.param(
        NO_NAMES,
        [],
        {},
        [],
        dict.fromkeys(FIELDS),
        id="nothing-resolved-no-ports",
    ),
    pytest.param(
        ALL_NAMES,
        [22],
        {"dns": "pc.dns", "mdns": "pc.local", "netbios": "PC"},
        [],
        {
            **dict.fromkeys(FIELDS),
            "dns_name": "pc.dns",
            "mdns_name": "pc.local",
            "netbios_name": "PC",
            "hostname_source": "netbios",
        },
        id="names-only-netbios-wins",
    ),
    pytest.param(
        {"dns": "pc.dns", "mdns": "pc.local", "netbios": None},
        [],
        {"dns": "pc.dns", "mdns": "pc.local"},
        [],
        {
            **dict.fromkeys(FIELDS),
            "dns_name": "pc.dns",
            "mdns_name": "pc.local",
            "hostname_source": "mdns",
        },
        id="mdns-before-dns",
    ),
    pytest.param(
        {"dns": "pc.dns", "mdns": None, "netbios": None},
        [],
        {"dns": "pc.dns"},
        [],
        {**dict.fromkeys(FIELDS), "dns_name": "pc.dns", "hostname_source": "dns"},
        id="dns-only",
    ),
    pytest.param(
        EMPTY_NAMES,
        [],
        {},
        [],
        {**dict.fromkeys(FIELDS), "dns_name": "", "mdns_name": "", "netbios_name": ""},
        id="empty-names-kept-but-not-sources",
    ),
    pytest.param(
        ALL_NAMES,
        [161, 80],
        {
            "dns": "snmp-override",
            "mdns": "pc.local",
            "netbios": "PC",
            "snmp": "http-override",
            "http_title": "Remote UI",
            "http": "http:80",
        },
        ["snmp", "http"],
        {
            "dns_name": "pc.dns",
            "mdns_name": "pc.local",
            "netbios_name": "PC",
            "snmp_name": "sw-core",
            "vendor": "Cisco",
            "model_name": "IOS XE 17",
            "operating_system": "Cisco IOS XE",
            "hostname_source": "snmp",
            "http_title": "Remote UI",
            "http_server": "nginx",
        },
        id="snmp-wins-over-http-and-sources-merge-in-order",
    ),
    pytest.param(
        NO_NAMES,
        [443, 161],
        {"http_title": "Remote UI", "http": "http:80", "snmp": "http-override"},
        ["snmp_empty", "http"],
        {
            **dict.fromkeys(FIELDS),
            "vendor": "Canon",
            "model_name": "iR-ADV",
            "operating_system": "Embedded/Web appliance",
            "http_title": "Remote UI",
            "http_server": "nginx",
        },
        id="empty-snmp-lets-http-fill",
    ),
    pytest.param(
        NO_NAMES,
        [161, 80],
        {},
        ["snmp_empty", "http_empty"],
        {**dict.fromkeys(FIELDS), "vendor": "", "model_name": "", "operating_system": ""},
        id="empty-http-identity-fills-empty-strings",
    ),
    pytest.param(
        NO_NAMES,
        [161, 443],
        {"snmp": "public", "dns": "snmp-override"},
        ["snmp", "http_empty"],
        {
            **dict.fromkeys(FIELDS),
            "snmp_name": "sw-core",
            "vendor": "Cisco",
            "model_name": "IOS XE 17",
            "operating_system": "Cisco IOS XE",
            "hostname_source": "snmp",
        },
        id="empty-http-keeps-snmp-and-empty-title-stays-none",
    ),
    pytest.param(
        ALL_NAMES,
        [161],
        {"dns": "pc.dns", "mdns": "pc.local", "netbios": "PC"},
        ["snmp_empty"],
        {
            **dict.fromkeys(FIELDS),
            "dns_name": "pc.dns",
            "mdns_name": "pc.local",
            "netbios_name": "PC",
            "hostname_source": "netbios",
        },
        id="empty-snmp-values-stay-none",
    ),
]

SOURCES = {
    "snmp": SNMP_FULL,
    "snmp_empty": SNMP_EMPTY,
    "http": HTTP_FULL,
    "http_empty": HTTP_EMPTY,
}


@pytest.mark.parametrize(("names", "ports", "expected_sources", "fakes", "expected"), CASES)
def test_collect_enrichment_table(monkeypatch, names, ports, expected_sources, fakes, expected):
    snmp = next((SOURCES[name] for name in fakes if name.startswith("snmp")), None)
    http = next((SOURCES[name] for name in fakes if name.startswith("http")), None)
    calls = _install(monkeypatch, names=names, snmp=snmp, http=http)

    result = services._collect_enrichment("10.0.0.9", ports)

    assert {field: getattr(result, field) for field in FIELDS} == expected
    assert list(result.metadata_sources.items()) == list(expected_sources.items())
    expected_calls = [("dns", "10.0.0.9"), ("mdns", "10.0.0.9"), ("netbios", "10.0.0.9")]
    if snmp is not None:
        expected_calls.append(("snmp", "10.0.0.9"))
    if http is not None:
        expected_calls.append(("http", "10.0.0.9", ports))
    assert calls == expected_calls


def test_collect_enrichment_does_not_mutate_source_metadata(monkeypatch):
    snmp = META(vendor="Cisco", metadata_sources={"snmp": "public"})
    http = META(vendor="Canon", http_title="UI", metadata_sources={"http": "http:80"})
    _install(monkeypatch, names=ALL_NAMES, snmp=snmp, http=http)

    result = services._collect_enrichment("10.0.0.9", [161, 80])

    assert result.vendor == "Cisco"
    assert snmp == META(vendor="Cisco", metadata_sources={"snmp": "public"})
    assert http == META(vendor="Canon", http_title="UI", metadata_sources={"http": "http:80"})
    assert result.metadata_sources is not snmp.metadata_sources
    assert result.metadata_sources is not http.metadata_sources
