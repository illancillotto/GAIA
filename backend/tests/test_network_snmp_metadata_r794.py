"""Characterization of the SNMP metadata resolver with fake pysnmp objects only (no network)."""

import asyncio

import pytest

from app.modules.network import services

SYS_NAME_OID = "1.3.6.1.2.1.1.5.0"
SYS_DESCR_OID = "1.3.6.1.2.1.1.1.0"


class _FakeOid:
    """Mimics a pysnmp ObjectName: only its string form is used by the resolver."""

    def __init__(self, oid: str) -> None:
        self._oid = oid

    def __str__(self) -> str:
        return self._oid


def _install_fakes(monkeypatch, communities, responses, *, timeout=7):
    calls: list[tuple] = []

    class FakeTarget:
        @staticmethod
        async def create(address, *, timeout, retries):
            calls.append(("create", address, timeout, retries))
            return ("transport", address)

    async def fake_get_cmd(engine, community_data, transport, context, *objects):
        calls.append(("get", community_data, transport, context, objects))
        response = responses.pop(0)
        if isinstance(response, Exception):
            raise response
        return response

    monkeypatch.setattr(services, "_snmp_profile_communities", lambda address: list(communities))
    monkeypatch.setattr(services.settings, "network_enrichment_timeout_seconds", timeout)
    monkeypatch.setattr(services, "UdpTransportTarget", FakeTarget)
    monkeypatch.setattr(services, "get_cmd", fake_get_cmd)
    monkeypatch.setattr(services, "SnmpEngine", lambda: "engine")
    monkeypatch.setattr(
        services, "CommunityData", lambda community, mpModel: ("community", community, mpModel)
    )
    monkeypatch.setattr(services, "ContextData", lambda: "context")
    monkeypatch.setattr(services, "ObjectType", lambda identity: ("type", identity))
    monkeypatch.setattr(services, "ObjectIdentity", lambda oid: ("identity", oid))
    return calls


def _ok(bindings):
    return (None, 0, 0, [(_FakeOid(oid), value) for oid, value in bindings])


@pytest.mark.parametrize(
    ("bindings", "expected"),
    [
        (
            [(SYS_NAME_OID, " Switch-01. "), (SYS_DESCR_OID, "Cisco IOS Software")],
            {"snmp_name": "Switch-01", "vendor": "Cisco", "operating_system": "Cisco IOS"},
        ),
        ([(SYS_NAME_OID, "   "), (SYS_DESCR_OID, " . ")], {}),
        ([(SYS_NAME_OID, "..."), (SYS_DESCR_OID, "")], {}),
        ([], {}),
        ([(SYS_NAME_OID, " a . ")], {"snmp_name": "a"}),
        (
            [(SYS_DESCR_OID, "MikroTik RouterOS 7")],
            {"vendor": "MikroTik", "operating_system": "RouterOS"},
        ),
        (
            [("1.3.6.1.2.1.1.3.0", "Cisco"), (SYS_NAME_OID, "core")],
            {"snmp_name": "core"},
        ),
        ([(SYS_NAME_OID, "first"), (SYS_NAME_OID, "second")], {"snmp_name": "second"}),
        ([(SYS_NAME_OID, "kept"), (SYS_NAME_OID, "  ")], {}),
    ],
)
def test_snmp_values_are_normalized_and_classified(monkeypatch, bindings, expected):
    _install_fakes(monkeypatch, ["public"], [_ok(bindings)])

    result = asyncio.run(services._resolve_snmp_metadata_async("10.0.0.5"))

    vendor, model_name, operating_system = services._classify_snmp_descr(
        services._safe_text(dict(bindings).get(SYS_DESCR_OID))
    )
    assert result == services.EnrichmentMetadata(
        snmp_name=expected.get("snmp_name"),
        vendor=vendor,
        model_name=model_name,
        operating_system=operating_system,
        metadata_sources={"snmp": "public"},
    )
    assert result.vendor == expected.get("vendor")
    assert result.operating_system == expected.get("operating_system")


def test_snmp_request_shape_order_and_timeout(monkeypatch):
    responses = [
        RuntimeError("boom"),
        ("timeout", 0, 0, []),
        (None, 2, 1, []),
        _ok([(SYS_NAME_OID, "edge")]),
        _ok([(SYS_NAME_OID, "never")]),
    ]
    calls = _install_fakes(monkeypatch, ["c1", "c2", "c3", "c4", "c5"], responses, timeout=3)

    result = asyncio.run(services._resolve_snmp_metadata_async("192.168.1.9"))

    assert result.snmp_name == "edge"
    assert result.metadata_sources == {"snmp": "c4"}
    expected_objects = (("type", ("identity", SYS_NAME_OID)), ("type", ("identity", SYS_DESCR_OID)))
    expected = []
    for community in ["c1", "c2", "c3", "c4"]:
        expected.append(("create", ("192.168.1.9", 161), 3, 0))
        expected.append(
            (
                "get",
                ("community", community, 1),
                ("transport", ("192.168.1.9", 161)),
                "context",
                expected_objects,
            )
        )
    assert calls == expected
    assert len(responses) == 1


def test_snmp_transport_failure_skips_to_next_community(monkeypatch):
    calls = _install_fakes(monkeypatch, ["a", "b"], [_ok([(SYS_NAME_OID, "only-b")])])
    created: list[str] = []

    class FlakyTarget:
        @staticmethod
        async def create(address, *, timeout, retries):
            created.append(address[0])
            if len(created) == 1:
                raise OSError("unreachable")
            return "transport"

    monkeypatch.setattr(services, "UdpTransportTarget", FlakyTarget)

    result = asyncio.run(services._resolve_snmp_metadata_async("10.1.1.1"))

    assert result.snmp_name == "only-b"
    assert result.metadata_sources == {"snmp": "b"}
    assert created == ["10.1.1.1", "10.1.1.1"]
    assert [call[0] for call in calls] == ["get"]


def test_snmp_all_communities_failing_returns_empty_metadata(monkeypatch):
    calls = _install_fakes(monkeypatch, ["x", "y"], [("err", 0, 0, []), OSError("down")])

    result = asyncio.run(services._resolve_snmp_metadata_async("10.2.2.2"))

    assert result == services.EnrichmentMetadata()
    assert [call[0] for call in calls] == ["create", "get", "create", "get"]
