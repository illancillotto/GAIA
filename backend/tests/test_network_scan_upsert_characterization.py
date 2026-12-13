"""Characterization of run_network_scan host upsert and ARP identity alerts.

No real network access: hosts are injected via ``discovered_hosts`` and
enrichment / MAC resolution are replaced by fakes.
"""

from datetime import UTC, datetime

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.db.base import Base
from app.modules.network import services
from app.modules.network.models import NetworkAlert, NetworkDevice


class EnrichmentRecorder:
    def __init__(self, metadata_sources=None):
        self.calls = []
        self.metadata_sources = metadata_sources

    def __call__(self, ip_address, open_ports):
        self.calls.append((ip_address, open_ports))
        sources = None if self.metadata_sources is None else dict(self.metadata_sources)
        return services.EnrichmentMetadata(metadata_sources=sources)


@pytest.fixture
def db(monkeypatch):
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    monkeypatch.setattr(services, "_resolve_mac_address", lambda address, mac: mac)
    with Session(engine) as session:
        yield session
    engine.dispose()


def _device(db, address, **values):
    now = datetime.now(UTC)
    device = NetworkDevice(ip_address=address, first_seen_at=now, last_seen_at=now, **values)
    db.add(device)
    db.flush()
    return device


def test_new_host_without_ports_uses_empty_port_list(db, monkeypatch):
    enrichment = EnrichmentRecorder()
    monkeypatch.setattr(services, "_collect_enrichment", enrichment)

    result = services.run_network_scan(
        db, discovered_hosts=[services.DiscoveredHost("10.0.0.5")], scan_type="arp"
    )

    assert enrichment.calls == [("10.0.0.5", [])]
    device = db.scalars(select(NetworkDevice)).one()
    assert device.open_ports is None
    assert device.device_type is None
    assert device.operating_system is None
    assert device.status == "online"
    assert device.last_scan_id == result.scan.id
    assert services.metadata_sources_to_dict(device.metadata_sources) == {"discovery": "arp"}
    assert result.devices_upserted == 1
    assert result.alerts_created == 1


def test_new_host_ports_drive_guesses_and_serialization(db, monkeypatch):
    enrichment = EnrichmentRecorder(metadata_sources={"dns": "pc.local"})
    monkeypatch.setattr(services, "_collect_enrichment", enrichment)
    ports = [22, 445]

    services.run_network_scan(
        db, discovered_hosts=[services.DiscoveredHost("10.0.0.6", open_ports=ports)]
    )

    assert enrichment.calls == [("10.0.0.6", ports)]
    assert enrichment.calls[0][1] is ports
    device = db.scalars(select(NetworkDevice)).one()
    assert device.open_ports == "22,445"
    assert device.device_type == "server"
    assert device.operating_system == "Linux/Unix server"
    assert services.metadata_sources_to_dict(device.metadata_sources) == {
        "dns": "pc.local",
        "discovery": "incremental",
    }


def test_existing_host_without_ports_keeps_stored_values(db, monkeypatch):
    enrichment = EnrichmentRecorder()
    monkeypatch.setattr(services, "_collect_enrichment", enrichment)
    device = _device(
        db,
        "10.0.0.7",
        open_ports="3389",
        device_type="printer",
        operating_system="Firmware",
        metadata_sources='{"snmp": "public"}',
        status="offline",
    )

    services.run_network_scan(
        db, discovered_hosts=[services.DiscoveredHost("10.0.0.7")], scan_type="weird"
    )

    assert enrichment.calls == [("10.0.0.7", [])]
    assert device.open_ports == "3389"
    assert device.device_type == "printer"
    assert device.operating_system == "Firmware"
    assert device.status == "online"
    assert services.metadata_sources_to_dict(device.metadata_sources) == {
        "snmp": "public",
        "discovery": "incremental",
    }


def test_existing_host_ports_override_and_fill_guesses(db, monkeypatch):
    monkeypatch.setattr(services, "_collect_enrichment", EnrichmentRecorder())
    device = _device(db, "10.0.0.8", open_ports="21")

    services.run_network_scan(
        db,
        discovered_hosts=[services.DiscoveredHost("10.0.0.8", open_ports=[3389, 80])],
    )

    assert device.open_ports == "3389,80"
    assert device.device_type == "workstation"
    assert device.operating_system == "Windows"
    assert services.metadata_sources_to_dict(device.metadata_sources) == {
        "discovery": "incremental"
    }


def test_arp_identity_alert_counts_and_write_order(db, monkeypatch):
    monkeypatch.setattr(services, "_collect_enrichment", EnrichmentRecorder())
    hosts = [
        services.DiscoveredHost("10.0.0.1", mac_address="first"),
        services.DiscoveredHost("10.0.0.2", mac_address="second"),
    ]
    first = services.run_network_scan(db, discovered_hosts=hosts, scan_type="arp")
    assert first.alerts_created == 2

    events = []
    real_create = services._create_alert
    real_resolve = services._resolve_alerts_for_device

    def create(db_session, **kwargs):
        created = real_create(db_session, **kwargs)
        events.append(("create", kwargs["device_id"], kwargs["alert_type"], created))
        return created

    def resolve(db_session, *, device_id, alert_types):
        events.append(("resolve", device_id, tuple(alert_types)))
        return real_resolve(db_session, device_id=device_id, alert_types=alert_types)

    monkeypatch.setattr(services, "_create_alert", create)
    monkeypatch.setattr(services, "_resolve_alerts_for_device", resolve)
    hosts[0].mac_address = "second"
    second = services.run_network_scan(db, discovered_hosts=hosts, scan_type="arp")

    assert second.alerts_created == 3
    mac_kind, ip_kind = "ARP_MAC_CHANGE_SUSPECTED", "ARP_IP_ROTATION_SUSPECTED"
    identity_keys = {mac_kind, ip_kind, (mac_kind,), (ip_kind,), (mac_kind, ip_kind)}
    identity_events = [event for event in events if event[2] in identity_keys]
    ids = {d.ip_address: d.id for d in db.scalars(select(NetworkDevice))}
    one, two = ids["10.0.0.1"], ids["10.0.0.2"]
    assert identity_events == [
        ("create", one, "ARP_MAC_CHANGE_SUSPECTED", True),
        ("create", one, "ARP_IP_ROTATION_SUSPECTED", True),
        ("resolve", two, ("ARP_MAC_CHANGE_SUSPECTED",)),
        ("create", two, "ARP_IP_ROTATION_SUSPECTED", True),
    ]
    mac_alert = db.scalars(
        select(NetworkAlert).where(NetworkAlert.alert_type == "ARP_MAC_CHANGE_SUSPECTED")
    ).one()
    assert mac_alert.severity == "danger"
    assert mac_alert.message == (
        "IP osservato con MAC multipli nelle ultime 12h | MAC: first, second | "
        "rilevazioni online: 2"
    )

    # Seen hosts resolve their ARP identity alerts first, so a repeated scan recreates them.
    events.clear()
    third = services.run_network_scan(db, discovered_hosts=hosts, scan_type="arp")
    assert third.alerts_created == 3
    assert [event for event in events if event[0] == "create" and event[3]] == [
        ("create", one, mac_kind, True),
        ("create", one, ip_kind, True),
        ("create", two, ip_kind, True),
    ]
