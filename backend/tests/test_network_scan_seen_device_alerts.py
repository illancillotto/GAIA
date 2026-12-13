"""Characterization of the seen-device alert refresh in run_network_scan (R185)."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.modules.network import services
from app.modules.network.models import NetworkAlert, NetworkDevice

PRESENCE_ALERTS = (
    "MISSING_DEVICE",
    "device_offline",
    "VPN_BYPASS_TRANSIENT_DEVICE",
    "ARP_EPHEMERAL_DEVICE",
    "ARP_MAC_CHANGE_SUSPECTED",
    "ARP_IP_ROTATION_SUSPECTED",
)


class _Recorder:
    def __init__(self, monkeypatch):
        self.events: list[tuple] = []
        real_create = services._create_alert
        real_resolve = services._resolve_alerts_for_device
        real_snapshot = services._create_or_refresh_snapshot_rows

        def create(db, **kwargs):
            created = real_create(db, **kwargs)
            self.events.append(("create", kwargs["device_id"], kwargs["alert_type"], created))
            return created

        def resolve(db, *, device_id, alert_types):
            self.events.append(("resolve", device_id, tuple(alert_types)))
            return real_resolve(db, device_id=device_id, alert_types=alert_types)

        def snapshot(db, scan):
            self.events.append(("snapshot",))
            return real_snapshot(db, scan)

        monkeypatch.setattr(services, "_create_alert", create)
        monkeypatch.setattr(services, "_resolve_alerts_for_device", resolve)
        monkeypatch.setattr(services, "_create_or_refresh_snapshot_rows", snapshot)

    def before_snapshot(self):
        return self.events[: self.events.index(("snapshot",))]


@pytest.fixture
def db(monkeypatch):
    monkeypatch.setattr(
        services,
        "_collect_enrichment",
        lambda ip_address, open_ports: services.EnrichmentMetadata(),
    )
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    yield session
    session.close()
    engine.dispose()


def _device(db, ip, *, known, hostname=None):
    now = datetime.now(UTC)
    device = NetworkDevice(
        ip_address=ip,
        hostname=hostname,
        is_known_device=known,
        status="online",
        is_monitored=True,
        first_seen_at=now - timedelta(days=3),
        last_seen_at=now - timedelta(hours=1),
    )
    db.add(device)
    db.commit()
    return device


def _open_alert(db, device, alert_type):
    db.add(
        NetworkAlert(
            device_id=device.id,
            alert_type=alert_type,
            title=alert_type,
            severity="warning",
            status="open",
        )
    )
    db.commit()


def _alerts(db, alert_type):
    return db.scalars(
        select(NetworkAlert)
        .where(NetworkAlert.alert_type == alert_type)
        .order_by(NetworkAlert.id.asc())
    ).all()


def _host(ip, mac):
    return services.DiscoveredHost(ip_address=ip, mac_address=mac)


def test_known_seen_device_resolves_presence_and_unknown_alerts(db, monkeypatch) -> None:
    recorder = _Recorder(monkeypatch)
    device = _device(db, "10.2.0.1", known=True)
    for alert_type in ("MISSING_DEVICE", "device_offline", "UNKNOWN_DEVICE", "NEW_DEVICE"):
        _open_alert(db, device, alert_type)

    result = services.run_network_scan(
        db, discovered_hosts=[_host("10.2.0.1", "AA:BB:CC:00:00:01")]
    )

    assert result.alerts_created == 0
    for alert_type in ("MISSING_DEVICE", "device_offline", "UNKNOWN_DEVICE", "NEW_DEVICE"):
        assert [alert.status for alert in _alerts(db, alert_type)] == ["resolved"]
    assert recorder.before_snapshot() == [
        ("resolve", device.id, PRESENCE_ALERTS),
        ("resolve", device.id, ("UNKNOWN_DEVICE", "NEW_DEVICE", "new_device")),
    ]


def test_unknown_seen_device_creates_single_unknown_alert(db, monkeypatch) -> None:
    recorder = _Recorder(monkeypatch)
    device = _device(db, "10.2.0.2", known=False, hostname="printer-2")
    _open_alert(db, device, "NEW_DEVICE")
    _open_alert(db, device, "MISSING_DEVICE")

    result = services.run_network_scan(
        db, discovered_hosts=[_host("10.2.0.2", "AA:BB:CC:00:00:02")]
    )

    assert result.alerts_created == 1
    assert [alert.status for alert in _alerts(db, "NEW_DEVICE")] == ["resolved"]
    assert [alert.status for alert in _alerts(db, "MISSING_DEVICE")] == ["resolved"]
    [alert] = _alerts(db, "UNKNOWN_DEVICE")
    assert (alert.severity, alert.status, alert.scan_id) == ("warning", "open", result.scan.id)
    assert alert.title == "Dispositivo non registrato: 10.2.0.2"
    assert alert.message == "Hostname: printer-2 | MAC: aa:bb:cc:00:00:02"
    assert recorder.before_snapshot() == [
        ("resolve", device.id, PRESENCE_ALERTS),
        ("resolve", device.id, ("NEW_DEVICE", "new_device")),
        ("create", device.id, "UNKNOWN_DEVICE", True),
    ]

    recorder.events.clear()
    second = services.run_network_scan(
        db, discovered_hosts=[_host("10.2.0.2", "AA:BB:CC:00:00:02")]
    )

    assert second.alerts_created == 0
    assert len(_alerts(db, "UNKNOWN_DEVICE")) == 1
    assert recorder.before_snapshot() == [
        ("resolve", device.id, PRESENCE_ALERTS),
        ("resolve", device.id, ("NEW_DEVICE", "new_device")),
        ("create", device.id, "UNKNOWN_DEVICE", False),
    ]


def test_new_discovered_device_is_flagged_unknown_with_placeholder_hostname(
    db, monkeypatch
) -> None:
    recorder = _Recorder(monkeypatch)

    result = services.run_network_scan(
        db, discovered_hosts=[_host("10.2.0.3", "AA:BB:CC:00:00:03")]
    )

    [device] = db.scalars(select(NetworkDevice)).all()
    assert result.alerts_created == 1
    [alert] = _alerts(db, "UNKNOWN_DEVICE")
    assert (alert.device_id, alert.scan_id) == (device.id, result.scan.id)
    assert alert.message == "Hostname: n/d | MAC: aa:bb:cc:00:00:03"
    assert recorder.before_snapshot() == [
        ("resolve", device.id, PRESENCE_ALERTS),
        ("resolve", device.id, ("NEW_DEVICE", "new_device")),
        ("create", device.id, "UNKNOWN_DEVICE", True),
    ]
