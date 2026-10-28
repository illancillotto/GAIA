import io
import json
from collections.abc import Generator
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import get_db
from app.core.security import hash_password
from app.db.base import Base
from app.main import app
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.models.network import (
    DevicePosition,
    FloorPlan,
    NetworkAlert,
    NetworkDevice,
    NetworkFirewall,
    NetworkFirewallEvent,
    NetworkFirewallMetric,
    NetworkScan,
    NetworkScanDevice,
    NetworkSophosConfig,
    NetworkTrackedSubject,
    NetworkVpnDevice,
    NetworkVpnSession,
)

SQLALCHEMY_DATABASE_URL = "sqlite://"
engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)


def override_get_db() -> Generator[Session, None, None]:
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


client = TestClient(app)


@pytest.fixture(autouse=True)
def setup_database(monkeypatch: pytest.MonkeyPatch) -> Generator[None, None, None]:
    app.dependency_overrides[get_db] = override_get_db
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)

    db = TestingSessionLocal()
    user = ApplicationUser(
        username="network-admin",
        email="network@example.local",
        password_hash=hash_password("secret123"),
        role=ApplicationUserRole.ADMIN.value,
        is_active=True,
        module_accessi=True,
        module_rete=True,
    )
    db.add(user)
    db.flush()

    mapped_user = ApplicationUser(
        username="operatore.ced",
        email="operatore.ced@example.local",
        full_name="Operatore CED",
        office_location="CED piano terra",
        phone_extension="301",
        password_hash=hash_password("secret123"),
        role=ApplicationUserRole.VIEWER.value,
        is_active=True,
        module_accessi=True,
        module_rete=True,
    )
    db.add(mapped_user)
    db.flush()

    scan = NetworkScan(
        network_range="192.168.1.0/24",
        scan_type="incremental",
        status="completed",
        hosts_scanned=2,
        active_hosts=2,
        discovered_devices=2,
        initiated_by="seed",
        started_at=datetime.now(UTC),
        completed_at=datetime.now(UTC),
    )
    db.add(scan)
    db.flush()

    device_one = NetworkDevice(
        last_scan_id=scan.id,
        assigned_user_id=mapped_user.id,
        ip_address="192.168.1.10",
        mac_address="aa:bb:cc:dd:ee:01",
        hostname="switch-core",
        hostname_source="snmp",
        display_name="Core Switch",
        asset_label="SW-CORE-01",
        vendor="Cisco",
        model_name="CBS350",
        metadata_sources='{"snmp":"public","dns":"switch-core.local"}',
        device_type="network-service",
        dns_name="switch-core.local",
        location_hint="CED piano terra",
        notes="Switch principale edificio A",
        is_known_device=True,
        status="online",
        open_ports="22,443",
        first_seen_at=datetime.now(UTC),
        last_seen_at=datetime.now(UTC),
    )
    device_two = NetworkDevice(
        last_scan_id=scan.id,
        ip_address="192.168.1.20",
        mac_address="aa:bb:cc:dd:ee:02",
        hostname="pc-contabilita",
        vendor="Dell",
        device_type="workstation",
        is_known_device=True,
        status="offline",
        open_ports="3389",
        first_seen_at=datetime.now(UTC),
        last_seen_at=datetime.now(UTC) - timedelta(days=20),
    )
    db.add_all([device_one, device_two])
    db.flush()

    db.add_all(
        [
            NetworkScanDevice(
                scan_id=scan.id,
                device_id=device_one.id,
                ip_address=device_one.ip_address,
                mac_address=device_one.mac_address,
                hostname=device_one.hostname,
                hostname_source=device_one.hostname_source,
                display_name=device_one.display_name,
                asset_label=device_one.asset_label,
                vendor=device_one.vendor,
                model_name=device_one.model_name,
                device_type=device_one.device_type,
                operating_system=device_one.operating_system,
                dns_name=device_one.dns_name,
                location_hint=device_one.location_hint,
                metadata_sources=device_one.metadata_sources,
                status=device_one.status,
                open_ports=device_one.open_ports,
                observed_at=datetime.now(UTC),
            ),
            NetworkScanDevice(
                scan_id=scan.id,
                device_id=device_two.id,
                ip_address=device_two.ip_address,
                mac_address=device_two.mac_address,
                hostname=device_two.hostname,
                vendor=device_two.vendor,
                device_type=device_two.device_type,
                status=device_two.status,
                open_ports=device_two.open_ports,
                observed_at=datetime.now(UTC),
            ),
        ]
    )

    db.add(
        NetworkAlert(
            device_id=device_two.id,
            scan_id=scan.id,
            alert_type="MISSING_DEVICE",
            severity="danger",
            status="open",
            title="Dispositivo conosciuto assente dalla rete",
            message="Host assente oltre soglia",
        )
    )

    firewall = NetworkFirewall(
        vendor="Sophos",
        name="Sophos XGS87",
        model_name="XGS87",
        management_ip="192.168.1.1",
        status="online",
        metadata_sources='{"ingest":"seed"}',
        last_seen_at=datetime.now(UTC),
    )
    db.add(firewall)
    db.flush()
    db.add(
        NetworkFirewallEvent(
            firewall_id=firewall.id,
            device_id=device_one.id,
            source="sophos_syslog",
            event_type="firewall.firewall_rule.drop",
            severity="danger",
            log_id="010101600001",
            message="Traffico bloccato verso Internet",
            src_ip=device_one.ip_address,
            dst_ip="8.8.8.8",
            protocol="TCP",
            raw_payload='{"parsed":{"log_type":"Firewall"}}',
            observed_at=datetime.now(UTC),
        )
    )
    db.add(
        NetworkFirewallMetric(
            firewall_id=firewall.id,
            metric_key="sys_uptime_ticks",
            metric_value=12345,
            unit="ticks",
            severity="info",
            raw_payload='{"source":"seed"}',
            observed_at=datetime.now(UTC),
        )
    )

    floor_plan = FloorPlan(
        name="Palazzina A - Piano Terra",
        building="Sede centrale",
        floor_label="PT",
        svg_content="<svg viewBox='0 0 100 100'></svg>",
        width=100,
        height=100,
    )
    db.add(floor_plan)
    db.flush()
    db.add(
        DevicePosition(
            device_id=device_one.id,
            floor_plan_id=floor_plan.id,
            x=25,
            y=40,
            label="Rack principale",
        )
    )

    db.commit()
    db.close()

    def fake_run_network_scan(
        db: Session,
        initiated_by: str | None = None,
        network_range: str | None = None,
        scan_type: str = "incremental",
    ):
        new_scan = NetworkScan(
            network_range=network_range or "192.168.1.0/24",
            scan_type=scan_type,
            status="completed",
            hosts_scanned=1,
            active_hosts=1,
            discovered_devices=1,
            initiated_by=initiated_by,
            started_at=datetime.now(UTC),
            completed_at=datetime.now(UTC),
        )
        db.add(new_scan)
        db.commit()
        db.refresh(new_scan)

        class Result:
            scan = new_scan
            devices_upserted = 1
            alerts_created = 0

        return Result()

    monkeypatch.setattr("app.modules.network.router.run_network_scan", fake_run_network_scan)

    yield

    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def auth_headers() -> dict[str, str]:
    response = client.post("/auth/login", json={"username": "network-admin", "password": "secret123"})
    token = response.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_network_dashboard_summary() -> None:
    response = client.get("/network/dashboard", headers=auth_headers())

    assert response.status_code == 200
    payload = response.json()
    assert payload["total_devices"] == 2
    assert payload["online_devices"] == 1
    assert payload["offline_devices"] == 1
    assert payload["open_alerts"] == 1
    assert payload["firewalls_online"] == 1
    assert payload["floor_plans"] == 1


def test_network_devices_support_filters() -> None:
    response = client.get("/network/devices?search=pc&status=offline", headers=auth_headers())

    assert response.status_code == 200
    payload = response.json()
    assert payload["total"] == 1
    assert payload["items"][0]["hostname"] == "pc-contabilita"
    assert payload["items"][0]["status"] == "offline"
    assert payload["items"][0]["is_known_device"] is True


def test_network_device_detail_prefers_assigned_application_user_label() -> None:
    response = client.get("/network/devices/1", headers=auth_headers())

    assert response.status_code == 200
    payload = response.json()
    assert payload["resolved_label"] == "Operatore CED"
    assert payload["label_source"] == "application_user"
    assert payload["assigned_user"]["username"] == "operatore.ced"
    assert payload["assigned_user"]["phone_extension"] == "301"


def test_network_ip_whois_returns_internal_scope_without_external_lookup(monkeypatch: pytest.MonkeyPatch) -> None:
    def fail_urlopen(*args, **kwargs):
        raise AssertionError("urlopen should not be called for private IPs")

    monkeypatch.setattr("app.modules.network.router.urllib.request.urlopen", fail_urlopen)

    response = client.get("/network/ip-whois/192.168.1.10", headers=auth_headers())

    assert response.status_code == 200
    payload = response.json()
    assert payload["scope"] == "IP privato"
    assert payload["rdap_status"] == "not_applicable"
    assert payload["label"] == "Rete interna GAIA/LAN privata"


def test_network_ip_whois_returns_rdap_summary_for_public_ip(monkeypatch: pytest.MonkeyPatch) -> None:
    rdap_payload = {
        "name": "INFOSTRADA-CUSTOMERS-15112242",
        "handle": "NET-151-12-242-48-1",
        "country": "IT",
        "startAddress": "151.12.242.48",
        "endAddress": "151.12.242.55",
        "entities": [
            {
                "vcardArray": [
                    "vcard",
                    [
                        ["fn", {}, "text", "CONSORZIO DI BONIFICA DELL'ORISTANESE"],
                    ],
                ]
            }
        ],
    }

    class FakeResponse(io.StringIO):
        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            self.close()
            return False

    def fake_urlopen(url: str, timeout: int = 0):
        assert url == "https://rdap.org/ip/151.12.242.50"
        assert timeout == 4
        return FakeResponse(json.dumps(rdap_payload))

    monkeypatch.setattr("app.modules.network.router.urllib.request.urlopen", fake_urlopen)

    response = client.get("/network/ip-whois/151.12.242.50", headers=auth_headers())

    assert response.status_code == 200
    payload = response.json()
    assert payload["scope"] == "IP pubblico"
    assert payload["rdap_status"] == "ok"
    assert payload["label"] == "CONSORZIO DI BONIFICA DELL'ORISTANESE"
    assert payload["network_name"] == "INFOSTRADA-CUSTOMERS-15112242"
    assert payload["country"] == "IT"
    assert payload["cidr"] == ["151.12.242.48/29"]


def test_network_device_assignees_endpoint_returns_assignable_users() -> None:
    response = client.get("/network/device-assignees", headers=auth_headers())

    assert response.status_code == 200
    payload = response.json()
    assert any(item["username"] == "operatore.ced" for item in payload)


def test_network_statistics_summary_returns_traffic_and_device_aggregates() -> None:
    response = client.get("/network/statistics?window_hours=24", headers=auth_headers())

    assert response.status_code == 200
    payload = response.json()
    assert payload["total_devices"] == 2
    assert payload["active_devices"] == 2
    assert payload["online_devices"] == 1
    assert payload["total_events"] == 1
    assert payload["blocked_events"] == 1
    assert payload["top_source_devices"][0]["ip_address"] == "192.168.1.10"
    assert payload["top_event_types"][0]["key"] == "firewall.firewall_rule.drop"


def test_network_device_metadata_can_be_updated() -> None:
    response = client.patch(
        "/network/devices/2",
        headers=auth_headers(),
        json={
            "display_name": "PC Contabilita 01",
            "asset_label": "PC-ACC-01",
            "location_hint": "Ufficio contabilita",
            "notes": "Postazione fissa piano primo",
            "is_known_device": False,
        },
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["display_name"] == "PC Contabilita 01"
    assert payload["asset_label"] == "PC-ACC-01"
    assert payload["location_hint"] == "Ufficio contabilita"
    assert payload["notes"] == "Postazione fissa piano primo"
    assert payload["is_known_device"] is False


def test_network_device_can_be_assigned_to_application_user() -> None:
    response = client.patch(
        "/network/devices/2",
        headers=auth_headers(),
        json={"assigned_user_id": 2},
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["assigned_user_id"] == 2
    assert payload["resolved_label"] == "Operatore CED"
    assert payload["label_source"] == "application_user"


def test_network_device_can_be_unassigned_from_application_user() -> None:
    response = client.patch(
        "/network/devices/1",
        headers=auth_headers(),
        json={"assigned_user_id": None},
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["assigned_user_id"] is None
    assert payload["assigned_user"] is None
    assert payload["resolved_label"] == "Core Switch"
    assert payload["label_source"] == "device"


def test_network_device_can_be_marked_retired() -> None:
    response = client.patch(
        "/network/devices/2",
        headers=auth_headers(),
        json={"assigned_user_id": 2, "lifecycle_state": "retired"},
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["lifecycle_state"] == "retired"
    assert payload["assigned_user_id"] is None
    assert payload["is_monitored"] is False
    assert payload["retired_at"] is not None

    dashboard_response = client.get("/network/dashboard", headers=auth_headers())
    assert dashboard_response.status_code == 200
    dashboard_payload = dashboard_response.json()
    assert dashboard_payload["total_devices"] == 1
    assert dashboard_payload["online_devices"] == 1
    assert dashboard_payload["offline_devices"] == 0


def test_network_devices_can_be_bulk_updated() -> None:
    response = client.post(
        "/network/devices/bulk-update",
        headers=auth_headers(),
        json={
            "device_ids": [1, 2],
            "is_known_device": True,
            "location_hint": "Censimento ARP",
            "notes_append": "Verifica operatore CED",
        },
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["updated_count"] == 2
    assert len(payload["items"]) == 2
    assert all(item["is_known_device"] is True for item in payload["items"])
    assert all(item["location_hint"] == "Censimento ARP" for item in payload["items"])
    assert all("Verifica operatore CED" in (item["notes"] or "") for item in payload["items"])


def test_network_device_can_toggle_known_state_and_create_unknown_alert() -> None:
    response = client.patch(
        "/network/devices/1",
        headers=auth_headers(),
        json={"is_known_device": False},
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["is_known_device"] is False

    alerts_response = client.get("/network/alerts", headers=auth_headers())
    assert alerts_response.status_code == 200
    alerts = alerts_response.json()
    assert any(item["alert_type"] == "UNKNOWN_DEVICE" and item["device_id"] == 1 for item in alerts)


def test_network_floor_plan_returns_positions() -> None:
    floor_plan_response = client.get("/network/floor-plans", headers=auth_headers())
    floor_plan_id = floor_plan_response.json()[0]["id"]

    response = client.get(f"/network/floor-plans/{floor_plan_id}", headers=auth_headers())

    assert response.status_code == 200
    payload = response.json()
    assert payload["floor_label"] == "PT"
    assert len(payload["positions"]) == 1
    assert payload["positions"][0]["label"] == "Rack principale"


def test_network_scan_detail_includes_snapshot_devices() -> None:
    response = client.get("/network/scans/1", headers=auth_headers())

    assert response.status_code == 200
    payload = response.json()
    assert payload["id"] == 1
    assert len(payload["devices"]) == 2
    assert payload["delta"]["new_devices_count"] == 2


def test_network_alert_can_be_resolved() -> None:
    response = client.patch("/network/alerts/1", headers=auth_headers(), json={"status": "resolved"})

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "resolved"
    assert payload["acknowledged_at"] is not None


def test_network_floor_plan_can_be_created() -> None:
    response = client.post(
        "/network/floor-plans",
        headers=auth_headers(),
        json={
            "name": "Palazzina B - Primo Piano",
            "floor_label": "P1",
            "building": "Sede distaccata",
            "svg_content": "<svg viewBox='0 0 200 200'></svg>",
        },
    )

    assert response.status_code == 201
    payload = response.json()
    assert payload["name"] == "Palazzina B - Primo Piano"
    assert payload["floor_label"] == "P1"


def test_network_device_position_can_be_upserted() -> None:
    response = client.put(
        "/network/devices/2/position",
        headers=auth_headers(),
        json={"floor_plan_id": 1, "x": 60, "y": 75, "label": "Scrivania contabilita"},
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["floor_plan_id"] == 1
    assert payload["device_id"] == 2
    assert payload["label"] == "Scrivania contabilita"


def test_network_floor_plan_devices_returns_device_pairs() -> None:
    response = client.get("/network/floor-plans/1/devices", headers=auth_headers())

    assert response.status_code == 200
    payload = response.json()
    assert len(payload) == 1
    assert payload[0]["device"]["hostname"] == "switch-core"


def test_network_scan_can_be_triggered() -> None:
    response = client.post("/network/scans", headers=auth_headers())

    assert response.status_code == 201
    payload = response.json()
    assert payload["devices_upserted"] == 1
    assert payload["scan"]["initiated_by"] == "network-admin"
    assert "delta" in payload["scan"]


def test_network_arp_scan_can_be_triggered() -> None:
    response = client.post(
        "/network/scans",
        headers=auth_headers(),
        json={"scan_type": "arp", "network_range": "192.168.1.0/24"},
    )

    assert response.status_code == 201
    payload = response.json()
    assert payload["scan"]["scan_type"] == "arp"
    assert payload["scan"]["network_range"] == "192.168.1.0/24"


def test_network_scan_trigger_returns_conflict_when_scan_already_running(monkeypatch) -> None:
    import app.modules.network.scan_lock as scan_lock

    scan_calls: list[str] = []

    def busy_lock(db: Session):
        raise scan_lock.NetworkScanAlreadyRunningError("Network scan already running")

    monkeypatch.setattr(scan_lock, "network_scan_lock", busy_lock)
    monkeypatch.setattr(
        "app.modules.network.router.run_network_scan",
        lambda *args, **kwargs: scan_calls.append("scan"),
    )
    db = TestingSessionLocal()
    scans_before = db.query(NetworkScan).count()
    db.close()

    response = client.post("/network/scans", headers=auth_headers())

    assert response.status_code == 409
    assert response.json() == {"detail": "Network scan already running"}
    assert scan_calls == []
    db = TestingSessionLocal()
    assert db.query(NetworkScan).count() == scans_before
    db.close()


def test_network_scan_trigger_documents_conflict_in_openapi() -> None:
    responses = app.openapi()["paths"]["/network/scans"]["post"]["responses"]

    assert responses["409"]["description"] == "Network scan already running"


def test_network_firewalls_are_listed() -> None:
    response = client.get("/network/firewalls", headers=auth_headers())

    assert response.status_code == 200
    payload = response.json()
    assert len(payload) == 1
    assert payload[0]["vendor"] == "Sophos"
    assert payload[0]["name"] == "Sophos XGS87"


def test_network_sophos_config_can_be_read_and_updated(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.core.config import settings

    monkeypatch.setattr(settings, "network_sophos_syslog_enabled", True)
    monkeypatch.setattr(settings, "network_sophos_snmp_enabled", True)

    response = client.get("/network/sophos-config", headers=auth_headers())

    assert response.status_code == 200
    payload = response.json()
    assert payload["syslog_enabled"] is True
    assert payload["snmp_enabled"] is True
    assert payload["operation_window_enabled"] is True
    assert payload["operation_start_hour"] == 19
    assert payload["operation_end_hour"] == 4
    assert payload["operation_timezone"] == "Europe/Rome"

    update_response = client.put(
        "/network/sophos-config",
        headers=auth_headers(),
        json={
            "syslog_enabled": False,
            "snmp_enabled": True,
            "operation_window_enabled": True,
            "operation_start_hour": 20,
            "operation_end_hour": 5,
            "operation_timezone": "Europe/Rome",
        },
    )

    assert update_response.status_code == 200
    updated_payload = update_response.json()
    assert updated_payload["syslog_enabled"] is False
    assert updated_payload["snmp_enabled"] is True
    assert updated_payload["operation_start_hour"] == 20
    assert updated_payload["operation_end_hour"] == 5
    assert updated_payload["operation_timezone"] == "Europe/Rome"

    db = TestingSessionLocal()
    try:
        config = db.get(NetworkSophosConfig, 1)
        assert config is not None
        assert config.syslog_enabled is False
        assert config.snmp_enabled is True
        assert config.operation_start_hour == 20
        assert config.operation_end_hour == 5
    finally:
        db.close()


def test_network_firewall_events_are_listed() -> None:
    response = client.get("/network/firewalls/1/events", headers=auth_headers())

    assert response.status_code == 200
    payload = response.json()
    assert len(payload) == 1
    assert payload[0]["event_type"] == "firewall.firewall_rule.drop"
    assert payload[0]["device_id"] == 1
    assert payload[0]["src_device_label"] == "Operatore CED"
    assert payload[0]["dst_device_label"] is None


def test_network_firewall_log_coverage_summary_is_returned() -> None:
    db = TestingSessionLocal()
    firewall = db.get(NetworkFirewall, 1)
    assert firewall is not None
    now = datetime.now(UTC)
    db.add_all(
        [
            NetworkFirewallEvent(
                firewall_id=firewall.id,
                device_id=1,
                source="sophos_syslog",
                event_type="event.vpn_portal_authentication.authentication",
                severity="info",
                log_id="vpn-auth-001",
                message="VPN login succeeded",
                src_ip="192.168.1.10",
                dst_ip="1.1.1.1",
                protocol="SSLVPN",
                raw_payload=json.dumps({"parsed": {"log_type": "Event", "log_component": "VPN Portal Authentication"}}),
                observed_at=now,
            ),
            NetworkFirewallEvent(
                firewall_id=firewall.id,
                device_id=1,
                source="sophos_syslog",
                event_type="system_health.cpu.usage",
                severity="warning",
                log_id="sys-001",
                message="CPU usage high",
                src_ip=None,
                dst_ip=None,
                protocol=None,
                raw_payload=json.dumps({"parsed": {"log_type": "System", "log_component": "Health"}}),
                observed_at=now,
            ),
            NetworkFirewallEvent(
                firewall_id=firewall.id,
                device_id=1,
                source="sophos_syslog",
                event_type="content_filtering.http.allowed",
                severity="info",
                log_id="web-001",
                message="Web traffic allowed",
                src_ip="192.168.1.10",
                dst_ip="8.8.4.4",
                protocol="HTTP",
                raw_payload=json.dumps({"parsed": {"log_type": "Content Filtering", "log_component": "HTTP"}}),
                observed_at=now,
            ),
        ]
    )
    db.commit()
    db.close()

    response = client.get("/network/firewalls/1/log-coverage?window_hours=168", headers=auth_headers())

    assert response.status_code == 200
    payload = response.json()
    expected = {item["family_key"]: item for item in payload["expected_families"]}
    assert payload["firewall_id"] == 1
    assert expected["firewall"]["status"] == "ok"
    assert expected["vpn"]["status"] == "ok"
    assert expected["system"]["status"] == "ok"
    assert expected["ips"]["status"] == "missing"
    assert "ips" in payload["missing_expected_families"]
    assert any(item["family_key"] == "content_filtering" for item in payload["additional_families"])


def test_network_tracked_subject_can_be_created_for_device() -> None:
    response = client.post(
        "/network/tracking",
        headers=auth_headers(),
        json={"entity_type": "device", "device_id": 1, "label": "Monitoraggio core"},
    )

    assert response.status_code == 201
    payload = response.json()
    assert payload["entity_type"] == "device"
    assert payload["device_id"] == 1
    assert payload["value"] == "192.168.1.10"
    assert payload["resolved_label"] == "Monitoraggio core"
    assert payload["scan_history"]
    assert payload["scan_history"][0]["ip_address"] == "192.168.1.10"


def test_network_tracking_list_reconciles_legacy_private_ip_subjects_to_device() -> None:
    db = TestingSessionLocal()
    legacy_subject = NetworkTrackedSubject(
        entity_type="ip",
        normalized_value="192.168.1.10",
        value="192.168.1.10",
        label="Legacy core",
        notes="Device interno associato a Operatore CED",
        is_active=True,
    )
    db.add(legacy_subject)
    db.commit()
    legacy_subject_id = legacy_subject.id
    db.close()

    response = client.get("/network/tracking", headers=auth_headers())

    assert response.status_code == 200
    payload = response.json()
    assert len(payload) == 1
    assert payload[0]["id"] == legacy_subject_id
    assert payload[0]["entity_type"] == "device"
    assert payload[0]["device_id"] == 1
    assert payload[0]["value"] == "192.168.1.10"
    assert payload[0]["scan_history"]


def test_network_tracked_subject_create_for_device_reuses_legacy_ip_subject_without_duplicates() -> None:
    db = TestingSessionLocal()
    legacy_subject = NetworkTrackedSubject(
        entity_type="ip",
        normalized_value="192.168.1.10",
        value="192.168.1.10",
        notes="Device interno associato a Operatore CED",
        is_active=False,
    )
    db.add(legacy_subject)
    db.commit()
    legacy_subject_id = legacy_subject.id
    db.close()

    response = client.post(
        "/network/tracking",
        headers=auth_headers(),
        json={"entity_type": "device", "device_id": 1, "label": "Core definitivo"},
    )

    assert response.status_code == 201
    payload = response.json()
    assert payload["id"] == legacy_subject_id
    assert payload["entity_type"] == "device"
    assert payload["device_id"] == 1
    assert payload["label"] == "Core definitivo"
    assert payload["is_active"] is True

    db = TestingSessionLocal()
    subjects = db.query(NetworkTrackedSubject).all()
    db.close()
    assert len(subjects) == 1
    assert subjects[0].entity_type == "device"
    assert subjects[0].device_id == 1


def test_network_tracked_subject_list_and_activity_summary_are_returned() -> None:
    db = TestingSessionLocal()
    db.add(
        NetworkTrackedSubject(
            entity_type="domain",
            normalized_value="google.com",
            value="google.com",
            label="Google",
            is_active=True,
        )
    )
    db.add(
        NetworkTrackedSubject(
            entity_type="ip",
            normalized_value="8.8.8.8",
            value="8.8.8.8",
            is_active=True,
        )
    )
    db.commit()
    db.close()

    response = client.get("/network/tracking", headers=auth_headers())

    assert response.status_code == 200
    payload = response.json()
    assert len(payload) == 2
    assert {item["entity_type"] for item in payload} == {"domain", "ip"}
    assert all("activity_summary" in item for item in payload)


def test_network_tracking_list_can_include_inferred_suspicious_subjects() -> None:
    db = TestingSessionLocal()
    firewall = db.get(NetworkFirewall, 1)
    device = db.get(NetworkDevice, 1)
    assert firewall is not None
    assert device is not None
    db.add(
        NetworkFirewallEvent(
            firewall_id=firewall.id,
            device_id=device.id,
            source="sophos_syslog",
            event_type="web.server.allowed",
            severity="info",
            log_id="vpn-inferred-001",
            message="Allowed outbound traffic",
            src_ip=device.ip_address,
            dst_ip="151.101.1.140",
            protocol="HTTPS",
            raw_payload=json.dumps(
                {
                    "parsed": {
                        "domain": "api.nordvpn.com",
                        "url": "https://api.nordvpn.com/v1/servers",
                    }
                }
            ),
            observed_at=datetime.now(UTC),
        )
    )
    db.commit()
    db.close()

    response = client.get("/network/tracking?include_inferred=true", headers=auth_headers())

    assert response.status_code == 200
    payload = response.json()
    assert any(item["entity_type"] == "device" and item["device_id"] == 1 for item in payload)
    assert any(item["entity_type"] == "domain" and item["value"] == "api.nordvpn.com" for item in payload)
    assert any(item["entity_type"] == "ip" and item["value"] == "151.101.1.140" for item in payload)


def test_network_tracking_list_can_include_assigned_arp_devices_without_manual_subject() -> None:
    db = TestingSessionLocal()
    device = db.get(NetworkDevice, 1)
    assert device is not None
    device.metadata_sources = '{"discovery":"arp","dns":"switch-core.local"}'
    device.status = "online"
    db.add(device)
    db.commit()
    db.close()

    response = client.get("/network/tracking?include_inferred=true", headers=auth_headers())

    assert response.status_code == 200
    payload = response.json()
    assert any(
        item["entity_type"] == "device"
        and item["device_id"] == 1
        and item["value"] == "192.168.1.10"
        for item in payload
    )


def test_network_tracked_subject_activities_match_firewall_events() -> None:
    db = TestingSessionLocal()
    subject = NetworkTrackedSubject(
        entity_type="ip",
        normalized_value="8.8.8.8",
        value="8.8.8.8",
        is_active=True,
    )
    db.add(subject)
    db.commit()
    db.refresh(subject)
    subject_id = subject.id
    db.close()

    response = client.get(f"/network/tracking/{subject_id}/activities", headers=auth_headers())

    assert response.status_code == 200
    payload = response.json()
    assert payload["total_events"] == 1
    assert payload["blocked_events"] == 1
    assert payload["recent_events"][0]["matched_on"] == "dst_ip"
    assert payload["recent_events"][0]["dst_ip"] == "8.8.8.8"


def test_network_tracked_subject_activities_flag_vpn_like_events() -> None:
    db = TestingSessionLocal()
    firewall = db.get(NetworkFirewall, 1)
    device = db.get(NetworkDevice, 1)
    assert firewall is not None
    assert device is not None
    db.add(
        NetworkFirewallEvent(
            firewall_id=firewall.id,
            device_id=device.id,
            source="sophos_syslog",
            event_type="web.server.allowed",
            severity="info",
            log_id="vpn-001",
            message="Allowed outbound traffic",
            src_ip=device.ip_address,
            dst_ip="104.18.0.1",
            protocol="HTTPS",
            raw_payload=json.dumps(
                {
                    "parsed": {
                        "domain": "api.nordvpn.com",
                        "url": "https://api.nordvpn.com/v1/servers",
                        "dst_port": "443",
                    }
                }
            ),
            observed_at=datetime.now(UTC),
        )
    )
    subject = NetworkTrackedSubject(
        entity_type="device",
        normalized_value=str(device.id),
        value=device.ip_address,
        device_id=device.id,
        label="Operatore CED",
        is_active=True,
    )
    db.add(subject)
    db.commit()
    db.refresh(subject)
    subject_id = subject.id
    db.close()

    response = client.get(f"/network/tracking/{subject_id}/activities", headers=auth_headers())

    assert response.status_code == 200
    payload = response.json()
    assert payload["suspicious_events"] >= 1
    assert payload["vpn_suspected_events"] >= 1
    assert "vpn_suspected" in payload["top_detection_tags"]
    assert any("vpn_suspected" in item["detection_tags"] for item in payload["recent_events"])


def test_network_detection_watchlist_endpoints_and_summary() -> None:
    response = client.get("/network/detection-watchlist", headers=auth_headers())
    assert response.status_code == 200
    initial_payload = response.json()
    assert any(item["category"] == "vpn" for item in initial_payload)

    create_response = client.post(
        "/network/detection-watchlist",
        headers=auth_headers(),
        json={
            "category": "proxy",
            "match_type": "domain",
            "pattern": "proxy.example.test",
            "label": "Proxy test",
        },
    )
    assert create_response.status_code == 201
    created_payload = create_response.json()
    assert created_payload["pattern"] == "proxy.example.test"

    patch_response = client.patch(
        f"/network/detection-watchlist/{created_payload['id']}",
        headers=auth_headers(),
        json={"is_active": False},
    )
    assert patch_response.status_code == 200
    assert patch_response.json()["is_active"] is False

    db = TestingSessionLocal()
    firewall = db.get(NetworkFirewall, 1)
    device = db.get(NetworkDevice, 1)
    assert firewall is not None
    assert device is not None
    db.add(
        NetworkFirewallEvent(
            firewall_id=firewall.id,
            device_id=device.id,
            source="sophos_syslog",
            event_type="web.server.allowed",
            severity="info",
            log_id="vpn-summary-001",
            message="Allowed traffic to proxy",
            src_ip=device.ip_address,
            dst_ip="104.18.0.2",
            protocol="HTTPS",
            raw_payload=json.dumps({"parsed": {"domain": "api.nordvpn.com", "url": "https://api.nordvpn.com/v1/servers"}}),
            observed_at=datetime.now(UTC),
        )
    )
    subject = NetworkTrackedSubject(
        entity_type="device",
        normalized_value=str(device.id),
        value=device.ip_address,
        device_id=device.id,
        label="Operatore CED",
        is_active=True,
    )
    db.add(subject)
    db.add(
        NetworkAlert(
            device_id=device.id,
            scan_id=None,
            alert_type="VPN_BYPASS_TRANSIENT_DEVICE",
            severity="danger",
            status="open",
            title="Device sparito dopo segnali bypass",
            message="Segnali recenti: vpn_suspected",
        )
    )
    db.add(
        NetworkAlert(
            device_id=device.id,
            scan_id=None,
            alert_type="ARP_EPHEMERAL_DEVICE",
            severity="warning",
            status="open",
            title="Presenza ARP effimera",
            message="Device ARP apparso e sparito rapidamente",
        )
    )
    db.add(
        NetworkAlert(
            device_id=device.id,
            scan_id=None,
            alert_type="ARP_MAC_CHANGE_SUSPECTED",
            severity="danger",
            status="open",
            title="Identita ARP instabile",
            message="IP osservato con MAC multipli",
        )
    )
    db.add(
        NetworkAlert(
            device_id=device.id,
            scan_id=None,
            alert_type="ARP_IP_ROTATION_SUSPECTED",
            severity="danger",
            status="open",
            title="MAC osservato su IP multipli",
            message="Possibile spoofing o masquerading ARP",
        )
    )
    db.commit()
    db.close()

    summary_response = client.get("/network/vpn-bypass/summary", headers=auth_headers())
    assert summary_response.status_code == 200
    summary_payload = summary_response.json()
    assert summary_payload["vpn_subjects"] >= 1
    assert summary_payload["total_suspicious_events"] >= 1
    assert summary_payload["transient_device_alerts"] >= 1
    assert summary_payload["arp_ephemeral_alerts"] >= 1
    assert summary_payload["arp_identity_alerts"] >= 1
    assert summary_payload["arp_spoofing_alerts"] >= 1
    assert summary_payload["open_alerts"] >= 1
    assert summary_payload["watchlist_rules"] >= 1


def test_network_vpn_bypass_arp_timeline_lists_suspicious_histories() -> None:
    db = TestingSessionLocal()
    device = db.get(NetworkDevice, 1)
    assert device is not None
    now = datetime.now(UTC)
    scan_a = NetworkScan(
        network_range="192.168.1.0/24",
        scan_type="arp",
        status="completed",
        hosts_scanned=1,
        active_hosts=1,
        discovered_devices=1,
        initiated_by="tester",
        started_at=now - timedelta(minutes=20),
        completed_at=now - timedelta(minutes=20),
    )
    scan_b = NetworkScan(
        network_range="192.168.1.0/24",
        scan_type="arp",
        status="completed",
        hosts_scanned=1,
        active_hosts=1,
        discovered_devices=1,
        initiated_by="tester",
        started_at=now - timedelta(minutes=5),
        completed_at=now - timedelta(minutes=5),
    )
    db.add_all([scan_a, scan_b])
    db.flush()
    db.add_all(
        [
            NetworkScanDevice(
                scan_id=scan_a.id,
                device_id=device.id,
                ip_address="192.168.1.55",
                mac_address="aa:bb:cc:dd:ee:55",
                hostname="arp-a",
                status="online",
                observed_at=scan_a.completed_at,
            ),
            NetworkScanDevice(
                scan_id=scan_b.id,
                device_id=device.id,
                ip_address="192.168.1.56",
                mac_address="aa:bb:cc:dd:ee:55",
                hostname="arp-b",
                status="online",
                observed_at=scan_b.completed_at,
            ),
        ]
    )
    db.commit()
    db.close()

    response = client.get("/network/vpn-bypass/arp-timeline?window_hours=168&limit=10", headers=auth_headers())

    assert response.status_code == 200
    payload = response.json()
    assert len(payload) >= 1
    first_item = payload[0]
    assert "same_mac_multiple_ips" in first_item["suspicious_reasons"]
    assert "192.168.1.55" in first_item["distinct_ip_addresses"]
    assert "192.168.1.56" in first_item["distinct_ip_addresses"]


def test_network_firewall_events_include_tracked_subject_ids() -> None:
    db = TestingSessionLocal()
    tracked_ip = NetworkTrackedSubject(
        entity_type="ip",
        normalized_value="8.8.8.8",
        value="8.8.8.8",
        is_active=True,
    )
    db.add(tracked_ip)
    db.commit()
    db.refresh(tracked_ip)
    tracked_ip_id = tracked_ip.id
    db.close()

    response = client.get("/network/firewalls/1/events", headers=auth_headers())

    assert response.status_code == 200
    payload = response.json()
    assert payload[0]["tracked_dst_ip_subject_id"] == tracked_ip_id


def test_network_firewall_metrics_are_listed() -> None:
    response = client.get("/network/firewalls/1/metrics", headers=auth_headers())

    assert response.status_code == 200
    payload = response.json()
    assert len(payload) == 1
    assert payload[0]["metric_key"] == "sys_uptime_ticks"
    assert payload[0]["metric_value"] == 12345


def test_network_alert_can_be_assigned_and_classified() -> None:
    response = client.patch(
        "/network/alerts/1",
        headers=auth_headers(),
        json={
            "assigned_to_user_id": 2,
            "verification_status": "investigating",
            "verification_notes": "Analisi iniziale del caso.",
        },
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["assigned_to_user_id"] == 2
    assert payload["assigned_to_username"] == "operatore.ced"
    assert payload["verification_status"] == "investigating"
    assert payload["verification_notes"] == "Analisi iniziale del caso."


def test_sophos_syslog_can_be_ingested_via_api() -> None:
    response = client.post(
        "/network/firewalls/sophos/syslog",
        headers=auth_headers(),
        json={
            "firewall_id": 1,
            "message": 'device_name="XGS87" log_type="Firewall" log_component="Firewall Rule" log_subtype="Drop" priority="Critical" src_ip=192.168.1.10 dst_ip=1.1.1.1 message="Tentativo bloccato"',
        },
    )

    assert response.status_code == 201
    payload = response.json()
    assert payload["firewall_id"] == 1
    assert payload["severity"] == "critical"
    assert payload["device_id"] == 1


def test_sophos_snmp_metrics_can_be_polled_via_api(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.modules.network.router.poll_sophos_firewall_metrics", lambda db: [
        NetworkFirewallMetric(
            id=99,
            firewall_id=1,
            metric_key="if_number",
            metric_value=9,
            metric_text=None,
            unit="count",
            severity="info",
            raw_payload='{"source":"snmp"}',
            observed_at=datetime.now(UTC),
        )
    ])

    response = client.post("/network/firewalls/1/metrics/poll", headers=auth_headers())

    assert response.status_code == 201
    payload = response.json()
    assert len(payload) == 1
    assert payload[0]["metric_key"] == "if_number"


def test_vpn_access_devices_and_sessions_are_listed_and_device_status_can_change() -> None:
    headers = auth_headers()
    db = TestingSessionLocal()
    admin = db.query(ApplicationUser).filter(ApplicationUser.username == "network-admin").one()
    admin_id = admin.id
    device = NetworkVpnDevice(
        user_id=admin_id,
        device_fingerprint="fingerprint-1",
        client_device_id="browser-1",
        display_name="Windows",
        status="active",
        last_client_ip="10.250.10.20",
    )
    db.add(device)
    db.flush()
    db.add(
        NetworkVpnSession(
            user_id=admin_id,
            device_id=device.id,
            source="gaia_login",
            event_type="login_allowed",
            username=admin.username,
            client_ip="10.250.10.20",
            device_fingerprint=device.device_fingerprint,
        )
    )
    db.commit()
    device_id = device.id
    db.close()

    devices_response = client.get(f"/network/vpn-access/devices?user_id={admin_id}&status=active", headers=headers)
    sessions_response = client.get(f"/network/vpn-access/sessions?user_id={admin_id}&event_type=login_allowed", headers=headers)
    patch_response = client.patch(
        f"/network/vpn-access/devices/{device_id}",
        headers=headers,
        json={"status": "revoked"},
    )
    missing_response = client.patch(
        "/network/vpn-access/devices/999999",
        headers=headers,
        json={"status": "blocked"},
    )

    assert devices_response.status_code == 200
    assert any(item["client_device_id"] == "browser-1" for item in devices_response.json()["items"])
    assert sessions_response.status_code == 200
    assert any(item["device_fingerprint"] == "fingerprint-1" for item in sessions_response.json()["items"])
    assert patch_response.status_code == 200
    assert patch_response.json()["status"] == "revoked"
    assert missing_response.status_code == 404


def test_network_missing_resources_return_not_found() -> None:
    headers = auth_headers()
    requests = [
        client.get("/network/devices/999999", headers=headers),
        client.patch("/network/devices/999999", headers=headers, json={"notes": "missing"}),
        client.post("/network/devices/bulk-update", headers=headers, json={"device_ids": [999999]}),
        client.put(
            "/network/devices/999999/position",
            headers=headers,
            json={"floor_plan_id": 1, "x": 1, "y": 2},
        ),
        client.put(
            "/network/devices/1/position",
            headers=headers,
            json={"floor_plan_id": 999999, "x": 1, "y": 2},
        ),
        client.get("/network/scans/999999", headers=headers),
        client.get("/network/scans/999999/diff/1", headers=headers),
        client.get("/network/scans/1/diff/999999", headers=headers),
        client.get("/network/floor-plans/999999", headers=headers),
        client.get("/network/floor-plans/999999/devices", headers=headers),
        client.get("/network/firewalls/999999/log-coverage", headers=headers),
        client.patch("/network/alerts/999999", headers=headers, json={"status": "resolved"}),
        client.patch(
            "/network/alerts/1",
            headers=headers,
            json={"assigned_to_user_id": 999999},
        ),
        client.patch("/network/tracking/999999", headers=headers, json={"notes": "missing"}),
        client.get("/network/tracking/999999/activities", headers=headers),
        client.patch(
            "/network/detection-watchlist/999999",
            headers=headers,
            json={"is_active": False},
        ),
    ]

    assert all(response.status_code == 404 for response in requests)


def test_network_device_update_edge_cases() -> None:
    headers = auth_headers()

    missing_assignee = client.patch(
        "/network/devices/2",
        headers=headers,
        json={"assigned_user_id": 999999},
    )
    activated = client.patch(
        "/network/devices/2",
        headers=headers,
        json={"lifecycle_state": "active"},
    )
    sparse_bulk = client.post(
        "/network/devices/bulk-update",
        headers=headers,
        json={"device_ids": [1], "location_hint": "", "notes_append": "   "},
    )

    assert missing_assignee.status_code == 404
    assert activated.status_code == 200
    assert activated.json()["retired_at"] is None
    assert sparse_bulk.status_code == 200
    assert sparse_bulk.json()["items"][0]["location_hint"] is None


def test_network_tracking_filters_existing_updates_and_errors() -> None:
    headers = auth_headers()
    db = TestingSessionLocal()
    db.add(
        NetworkTrackedSubject(
            entity_type="domain",
            normalized_value="inactive.example",
            value="inactive.example",
            label="Inactive target",
            notes="searchable note",
            is_active=False,
        )
    )
    db.commit()
    db.close()

    filtered = client.get(
        "/network/tracking?include_inactive=true&entity_type=domain&search=Inactive",
        headers=headers,
    )
    missing_device = client.post(
        "/network/tracking",
        headers=headers,
        json={"entity_type": "device", "device_id": 999999},
    )
    missing_value = client.post(
        "/network/tracking",
        headers=headers,
        json={"entity_type": "domain"},
    )
    first = client.post(
        "/network/tracking",
        headers=headers,
        json={"entity_type": "domain", "value": "EXAMPLE.TEST", "label": "First", "notes": "old"},
    )
    second = client.post(
        "/network/tracking",
        headers=headers,
        json={"entity_type": "domain", "value": "example.test", "label": "Second", "notes": "new"},
    )

    assert filtered.status_code == 200
    assert [item["value"] for item in filtered.json()] == ["inactive.example"]
    assert missing_device.status_code == 404
    assert missing_value.status_code == 422
    assert first.status_code == 201
    assert second.status_code == 201
    assert second.json()["id"] == first.json()["id"]
    assert second.json()["label"] == "Second"
    assert second.json()["notes"] == "new"


def test_network_watchlist_duplicate_is_updated() -> None:
    headers = auth_headers()
    payload = {
        "category": "vpn",
        "rule_mode": "detect",
        "match_type": "domain",
        "pattern": "duplicate.example",
        "label": "First",
        "notes": "old",
    }
    created = client.post("/network/detection-watchlist", headers=headers, json=payload)
    updated = client.post(
        "/network/detection-watchlist",
        headers=headers,
        json={**payload, "label": "Updated", "notes": "new", "is_active": False},
    )

    assert created.status_code == 201
    assert updated.status_code == 201
    assert updated.json()["id"] == created.json()["id"]
    assert updated.json()["label"] == "Updated"
    assert updated.json()["is_active"] is False


def test_network_scan_diff_returns_changes() -> None:
    db = TestingSessionLocal()
    target = NetworkScan(
        network_range="192.168.1.0/24",
        scan_type="incremental",
        status="completed",
        started_at=datetime.now(UTC),
        completed_at=datetime.now(UTC),
    )
    db.add(target)
    db.flush()
    db.add(
        NetworkScanDevice(
            scan_id=target.id,
            ip_address="192.168.1.30",
            mac_address="aa:bb:cc:dd:ee:30",
            hostname="new-device",
            status="online",
            observed_at=datetime.now(UTC),
        )
    )
    db.commit()
    target_id = target.id
    db.close()

    response = client.get(f"/network/scans/1/diff/{target_id}", headers=auth_headers())

    assert response.status_code == 200
    assert response.json()["changes"]


def test_network_route_remaining_success_branches() -> None:
    headers = auth_headers()
    scans_response = client.get("/network/scans", headers=headers)
    bulk_response = client.post(
        "/network/devices/bulk-update",
        headers=headers,
        json={"device_ids": [1]},
    )
    tracked = client.post(
        "/network/tracking",
        headers=headers,
        json={"entity_type": "domain", "value": "patch.example"},
    )
    patched = client.patch(
        f"/network/tracking/{tracked.json()['id']}",
        headers=headers,
        json={"label": "Patched", "notes": "Updated"},
    )

    assert scans_response.status_code == 200
    assert scans_response.json()
    assert bulk_response.status_code == 200
    assert patched.status_code == 200
    assert patched.json()["label"] == "Patched"


def test_network_existing_device_subject_and_legacy_defaults() -> None:
    headers = auth_headers()
    first = client.post(
        "/network/tracking",
        headers=headers,
        json={"entity_type": "device", "device_id": 1},
    )
    second = client.post(
        "/network/tracking",
        headers=headers,
        json={"entity_type": "device", "device_id": 1},
    )
    assert first.status_code == 201
    assert second.status_code == 201
    assert second.json()["id"] == first.json()["id"]

    db = TestingSessionLocal()
    db.query(NetworkTrackedSubject).delete()
    db.add(
        NetworkTrackedSubject(
            entity_type="ip",
            normalized_value="192.168.1.10",
            value="192.168.1.10",
            is_active=False,
        )
    )
    db.commit()
    db.close()
    reconciled = client.post(
        "/network/tracking",
        headers=headers,
        json={"entity_type": "device", "device_id": 1, "notes": "Reconciled note"},
    )
    assert reconciled.status_code == 201
    assert reconciled.json()["notes"] == "Reconciled note"


def test_network_statistics_prefers_rollup(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.modules.network.router.routes import overview
    from app.modules.network.schemas import NetworkStatisticsSummary

    expected = NetworkStatisticsSummary(
        generated_at=datetime.now(UTC),
        total_devices=0,
        active_devices=0,
        retired_devices=0,
        online_devices=0,
        offline_devices=0,
        known_devices=0,
        unknown_devices=0,
        monitored_devices=0,
        assigned_devices=0,
        unassigned_devices=0,
        placeholder_profiles=0,
        devices_with_traffic=0,
        firewall_count=0,
        open_alerts=0,
    )
    monkeypatch.setattr(overview, "build_network_statistics_summary_from_rollups", lambda *_args, **_kwargs: expected)

    response = client.get("/network/statistics", headers=auth_headers())

    assert response.status_code == 200
    assert response.json()["total_devices"] == 0


def test_vpn_summary_counts_every_detection_category(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.modules.network.router.routes import tracking as tracking_routes
    from app.modules.network.schemas import NetworkTrackedSubjectActivitySummary

    activity = NetworkTrackedSubjectActivitySummary(
        window_hours=24,
        suspicious_events=4,
        vpn_suspected_events=1,
        proxy_suspected_events=1,
        tor_suspected_events=1,
        encrypted_dns_events=1,
    )
    subject = SimpleNamespace(activity_summary=activity)
    empty = SimpleNamespace(activity_summary=None)
    monkeypatch.setattr(tracking_routes, "get_tracked_subjects", lambda **_kwargs: [subject, empty])
    db = MagicMock()
    db.scalar.return_value = 0
    user = SimpleNamespace(module_rete=True, is_super_admin=False)

    result = tracking_routes.get_vpn_bypass_summary(user, db, window_hours=24)

    assert result.vpn_subjects == 1
    assert result.proxy_subjects == 1
    assert result.tor_subjects == 1
    assert result.encrypted_dns_subjects == 1


VPN_SUMMARY_COUNT_SQL = [
    (
        "SELECT count(*) AS count_1 \nFROM network_alerts \n"
        "WHERE network_alerts.status = ? AND network_alerts.alert_type IN (?, ?, ?, ?, ?)",
        (
            "open",
            "VPN_BYPASS_SUSPECTED",
            "VPN_BYPASS_TRANSIENT_DEVICE",
            "ARP_EPHEMERAL_DEVICE",
            "ARP_MAC_CHANGE_SUSPECTED",
            "ARP_IP_ROTATION_SUSPECTED",
        ),
    ),
    *[
        (
            "SELECT count(*) AS count_1 \nFROM network_alerts \n"
            "WHERE network_alerts.status = ? AND network_alerts.alert_type = ?",
            ("open", alert_type),
        )
        for alert_type in (
            "VPN_BYPASS_TRANSIENT_DEVICE",
            "ARP_EPHEMERAL_DEVICE",
            "ARP_MAC_CHANGE_SUSPECTED",
            "ARP_IP_ROTATION_SUSPECTED",
        )
    ],
    ("SELECT count(*) AS count_1 \nFROM network_detection_watchlist", ()),
]


def _vpn_summary_with_captured_counts(
    monkeypatch: pytest.MonkeyPatch, db: Session
) -> tuple[object, list[tuple[str, tuple]]]:
    from sqlalchemy import event

    from app.modules.network.router.routes import tracking as tracking_routes

    monkeypatch.setattr(tracking_routes, "get_tracked_subjects", lambda **_kwargs: [])
    captured: list[tuple[str, tuple]] = []

    def _capture(_conn, _cursor, statement, parameters, _context, _executemany) -> None:
        if statement.startswith("SELECT count(*)"):
            captured.append((statement, tuple(parameters)))

    event.listen(engine, "before_cursor_execute", _capture)
    try:
        user = SimpleNamespace(module_rete=True, is_super_admin=False)
        result = tracking_routes.get_vpn_bypass_summary(user, db, window_hours=24)
    finally:
        event.remove(engine, "before_cursor_execute", _capture)
    return result, captured


def test_vpn_summary_counts_are_zero_integers_on_empty_tables(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.modules.network.models import NetworkDetectionWatchlist
    from app.modules.network.router.routes import tracking as tracking_routes

    monkeypatch.setattr(tracking_routes, "_ensure_detection_watchlist_seeded", lambda _db: None)
    db = TestingSessionLocal()
    try:
        db.query(NetworkAlert).delete()
        db.query(NetworkDetectionWatchlist).delete()
        db.commit()

        result, captured = _vpn_summary_with_captured_counts(monkeypatch, db)
    finally:
        db.close()

    assert captured == VPN_SUMMARY_COUNT_SQL
    assert result.model_dump() == {
        "total_subjects": 0,
        "vpn_subjects": 0,
        "proxy_subjects": 0,
        "tor_subjects": 0,
        "encrypted_dns_subjects": 0,
        "total_suspicious_events": 0,
        "open_alerts": 0,
        "transient_device_alerts": 0,
        "arp_ephemeral_alerts": 0,
        "arp_identity_alerts": 0,
        "arp_spoofing_alerts": 0,
        "watchlist_rules": 0,
    }
    for field_name in ("open_alerts", "transient_device_alerts", "arp_ephemeral_alerts", "watchlist_rules"):
        assert type(getattr(result, field_name)) is int


def test_vpn_summary_alert_counters_count_only_open_alerts_of_each_type(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from sqlalchemy import select

    from app.modules.network.models import NetworkDetectionWatchlist

    alert_rows = [
        ("VPN_BYPASS_SUSPECTED", "open", 1),
        ("VPN_BYPASS_SUSPECTED", "resolved", 2),
        ("VPN_BYPASS_TRANSIENT_DEVICE", "open", 2),
        ("VPN_BYPASS_TRANSIENT_DEVICE", "resolved", 1),
        ("ARP_EPHEMERAL_DEVICE", "open", 3),
        ("ARP_MAC_CHANGE_SUSPECTED", "open", 1),
        ("ARP_MAC_CHANGE_SUSPECTED", "acknowledged", 1),
        ("ARP_IP_ROTATION_SUSPECTED", "open", 4),
        ("UNKNOWN_DEVICE", "open", 5),
    ]
    db = TestingSessionLocal()
    try:
        db.query(NetworkAlert).delete()
        for alert_type, alert_status, copies in alert_rows:
            for index in range(copies):
                db.add(
                    NetworkAlert(
                        alert_type=alert_type,
                        severity="warning",
                        status=alert_status,
                        title=f"{alert_type} {alert_status} {index}",
                        message="synthetic",
                    )
                )
        db.commit()

        result, captured = _vpn_summary_with_captured_counts(monkeypatch, db)
        watchlist_rows = len(db.scalars(select(NetworkDetectionWatchlist)).all())
    finally:
        db.close()

    assert captured == VPN_SUMMARY_COUNT_SQL
    assert watchlist_rows > 0
    assert (
        result.open_alerts,
        result.transient_device_alerts,
        result.arp_ephemeral_alerts,
        result.arp_identity_alerts,
        result.arp_spoofing_alerts,
        result.watchlist_rules,
    ) == (11, 2, 3, 1, 4, watchlist_rows)
    assert (result.total_subjects, result.total_suspicious_events) == (0, 0)


# F06: tracking, detection watchlist e segnali VPN/proxy sono riservati ad admin e super_admin.
TRACKING_ENDPOINTS = [
    ("get", "/network/tracking", None),
    ("post", "/network/tracking", {"entity_type": "domain", "value": "example.org"}),
    ("patch", "/network/tracking/999", {"label": "x"}),
    ("get", "/network/tracking/999/activities", None),
    ("get", "/network/detection-watchlist", None),
    (
        "post",
        "/network/detection-watchlist",
        {"category": "vpn", "match_type": "domain", "pattern": "vpn.test"},
    ),
    ("patch", "/network/detection-watchlist/999", {"is_active": False}),
    ("get", "/network/vpn-bypass/summary", None),
    ("get", "/network/vpn-bypass/arp-timeline", None),
]


def _create_network_user(username: str, role: str, *, module_rete: bool) -> None:
    db = TestingSessionLocal()
    db.add(
        ApplicationUser(
            username=username,
            email=f"{username}@example.local",
            password_hash=hash_password("secret123"),
            role=role,
            is_active=True,
            module_rete=module_rete,
        )
    )
    db.commit()
    db.close()


def _headers_for(username: str) -> dict[str, str]:
    response = client.post("/auth/login", json={"username": username, "password": "secret123"})
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def _call(method: str, path: str, body: dict | None, headers: dict[str, str]):
    if body is None:
        return getattr(client, method)(path, headers=headers)
    return getattr(client, method)(path, headers=headers, json=body)


@pytest.mark.parametrize(("method", "path", "body"), TRACKING_ENDPOINTS)
def test_tracking_endpoints_reject_viewer_with_network_module(
    method: str, path: str, body: dict | None
) -> None:
    response = _call(method, path, body, _headers_for("operatore.ced"))

    assert response.status_code == 403
    assert response.json()["detail"] == "Insufficient role"


@pytest.mark.parametrize(
    "role",
    [
        ApplicationUserRole.OPERATOR.value,
        ApplicationUserRole.REVIEWER.value,
        ApplicationUserRole.HR_MANAGER.value,
    ],
)
@pytest.mark.parametrize(("method", "path", "body"), TRACKING_ENDPOINTS)
def test_tracking_endpoints_reject_other_non_admin_roles(
    role: str, method: str, path: str, body: dict | None
) -> None:
    _create_network_user(f"rete-{role}", role, module_rete=True)

    response = _call(method, path, body, _headers_for(f"rete-{role}"))

    assert response.status_code == 403
    assert response.json()["detail"] == "Insufficient role"


@pytest.mark.parametrize(("method", "path", "body"), TRACKING_ENDPOINTS)
def test_tracking_endpoints_keep_network_module_check_for_admin(
    method: str, path: str, body: dict | None
) -> None:
    _create_network_user("admin-senza-rete", ApplicationUserRole.ADMIN.value, module_rete=False)

    response = _call(method, path, body, _headers_for("admin-senza-rete"))

    assert response.status_code == 403
    assert response.json()["detail"] == "Network module not enabled"


@pytest.mark.parametrize("username", ["network-admin", "rete-super-admin"])
def test_tracking_endpoints_allow_admin_and_super_admin(username: str) -> None:
    _create_network_user(
        "rete-super-admin", ApplicationUserRole.SUPER_ADMIN.value, module_rete=False
    )
    headers = _headers_for(username)

    created = client.post(
        "/network/tracking",
        headers=headers,
        json={"entity_type": "domain", "value": "Example.org"},
    )
    assert created.status_code == 201
    subject_id = created.json()["id"]
    assert client.get("/network/tracking", headers=headers).status_code == 200
    assert (
        client.patch(
            f"/network/tracking/{subject_id}", headers=headers, json={"label": "x"}
        ).status_code
        == 200
    )
    assert (
        client.get(f"/network/tracking/{subject_id}/activities", headers=headers).status_code == 200
    )
    rule = client.post(
        "/network/detection-watchlist",
        headers=headers,
        json={"category": "vpn", "match_type": "domain", "pattern": "vpn.test"},
    )
    assert rule.status_code == 201
    assert client.get("/network/detection-watchlist", headers=headers).status_code == 200
    rule_patch = client.patch(
        f"/network/detection-watchlist/{rule.json()['id']}",
        headers=headers,
        json={"is_active": False},
    )
    assert rule_patch.status_code == 200
    assert client.get("/network/vpn-bypass/summary", headers=headers).status_code == 200
    assert client.get("/network/vpn-bypass/arp-timeline", headers=headers).status_code == 200


def test_create_tracked_subject_rejects_missing_value_bypassing_schema_validation() -> None:
    from fastapi import HTTPException

    from app.modules.network.router.routes import tracking as tracking_routes
    from app.modules.network.schemas import NetworkTrackedSubjectCreateRequest

    payload = NetworkTrackedSubjectCreateRequest.model_construct(
        entity_type="domain", value=None, device_id=None, label=None, notes=None
    )
    user = SimpleNamespace(module_rete=True, is_super_admin=False, id=1)

    with pytest.raises(HTTPException) as excinfo:
        tracking_routes.create_tracked_subject(payload, user, MagicMock())

    assert excinfo.value.status_code == 422
    assert excinfo.value.detail == "Missing tracking value"


# F06c: nelle viste condivise (statistiche, eventi firewall, dettaglio dispositivo) gli id
# di tracking sono visibili solo ad admin e super_admin; per gli altri ruoli valgono None.
def _seed_tracked_ip_and_device() -> tuple[int, int]:
    db = TestingSessionLocal()
    tracked_ip = NetworkTrackedSubject(
        entity_type="ip", normalized_value="8.8.8.8", value="8.8.8.8", is_active=True
    )
    tracked_device = NetworkTrackedSubject(
        entity_type="device",
        normalized_value="1",
        value="192.168.1.10",
        device_id=1,
        is_active=True,
    )
    db.add_all([tracked_ip, tracked_device])
    db.commit()
    ids = (tracked_ip.id, tracked_device.id)
    db.close()
    return ids


def _tracking_ids(payload) -> list:
    if isinstance(payload, list):
        return [value for item in payload for value in _tracking_ids(item)]
    if isinstance(payload, dict):
        values = []
        for key, value in payload.items():
            if key.startswith("tracked_") and key.endswith("_id"):
                values.append(value)
            else:
                values.extend(_tracking_ids(value))
        return values
    return []


def _shared_view_payloads(headers: dict[str, str]) -> dict[str, object]:
    statistics = client.get("/network/statistics?window_hours=24", headers=headers)
    events = client.get("/network/firewalls/1/events", headers=headers)
    device = client.get("/network/devices/1", headers=headers)
    patched = client.patch("/network/devices/1", headers=headers, json={"notes": "F06c"})
    for response in (statistics, events, device, patched):
        assert response.status_code == 200
    return {
        "statistics": statistics.json(),
        "events": events.json(),
        "device": device.json()["traffic_summary"],
        "patched": patched.json()["traffic_summary"],
    }


@pytest.mark.parametrize("username", ["network-admin", "rete-super-admin"])
def test_shared_network_views_expose_tracking_ids_to_admins(username: str) -> None:
    _create_network_user(
        "rete-super-admin", ApplicationUserRole.SUPER_ADMIN.value, module_rete=False
    )
    tracked_ip_id, tracked_device_id = _seed_tracked_ip_and_device()

    payloads = _shared_view_payloads(_headers_for(username))

    assert tracked_ip_id in _tracking_ids(payloads["statistics"])
    assert tracked_device_id in _tracking_ids(payloads["statistics"])
    assert payloads["events"][0]["tracked_dst_ip_subject_id"] == tracked_ip_id
    assert tracked_ip_id in _tracking_ids(payloads["device"])
    assert tracked_ip_id in _tracking_ids(payloads["patched"])


@pytest.mark.parametrize(
    "role",
    [
        ApplicationUserRole.VIEWER.value,
        ApplicationUserRole.OPERATOR.value,
        ApplicationUserRole.REVIEWER.value,
        ApplicationUserRole.HR_MANAGER.value,
    ],
)
def test_shared_network_views_hide_tracking_ids_from_other_roles(role: str) -> None:
    _create_network_user(f"rete-shared-{role}", role, module_rete=True)
    _seed_tracked_ip_and_device()
    admin_payloads = _shared_view_payloads(auth_headers())

    payloads = _shared_view_payloads(_headers_for(f"rete-shared-{role}"))

    for name, payload in payloads.items():
        ids = _tracking_ids(payload)
        assert ids, name
        assert all(value is None for value in ids), name
    assert payloads["events"][0]["dst_ip"] == admin_payloads["events"][0]["dst_ip"]
    assert payloads["statistics"]["top_destinations"] == [
        {**item, "tracked_subject_id": None}
        for item in admin_payloads["statistics"]["top_destinations"]
    ]
    assert payloads["device"]["top_peers"] == [
        {**item, "tracked_subject_id": None} for item in admin_payloads["device"]["top_peers"]
    ]


def test_statistics_rollup_hides_tracking_ids_from_non_admin(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.modules.network.router.routes import overview
    from app.modules.network.schemas import NetworkStatisticsSummary, NetworkStatisticsTrafficItem

    summary = NetworkStatisticsSummary(
        generated_at=datetime.now(UTC),
        total_devices=0,
        active_devices=0,
        retired_devices=0,
        online_devices=0,
        offline_devices=0,
        known_devices=0,
        unknown_devices=0,
        monitored_devices=0,
        assigned_devices=0,
        unassigned_devices=0,
        placeholder_profiles=0,
        devices_with_traffic=0,
        firewall_count=0,
        open_alerts=0,
        top_domains=[
            NetworkStatisticsTrafficItem(label="vpn.test", events_count=1, tracked_subject_id=7)
        ],
    )
    monkeypatch.setattr(
        overview, "build_network_statistics_summary_from_rollups", lambda *_args, **_kwargs: summary
    )

    viewer = client.get("/network/statistics", headers=_headers_for("operatore.ced"))
    admin = client.get("/network/statistics", headers=auth_headers())

    assert viewer.json()["top_domains"][0]["tracked_subject_id"] is None
    assert viewer.json()["top_domains"][0]["label"] == "vpn.test"
    assert admin.json()["top_domains"][0]["tracked_subject_id"] == 7


def test_strip_tracking_ids_keeps_non_model_values_and_nested_models() -> None:
    from app.modules.network.router.helpers.tracking_visibility import _strip_tracking_ids
    from app.modules.network.schemas import (
        NetworkDeviceTrafficPeerSummary,
        NetworkDeviceTrafficSummary,
    )

    peer = NetworkDeviceTrafficPeerSummary(
        ip_address="8.8.8.8", events_count=1, bytes_in=0, bytes_out=0, tracked_subject_id=3
    )
    summary = NetworkDeviceTrafficSummary(top_peers=[peer])

    stripped = _strip_tracking_ids([summary, None, "testo", {"tracked_subject_id": 5}])

    assert stripped[0].top_peers[0].tracked_subject_id is None
    assert stripped[0].top_peers[0].ip_address == "8.8.8.8"
    assert stripped[1:] == [None, "testo", {"tracked_subject_id": 5}]
    assert peer.tracked_subject_id == 3


NON_ADMIN_TRACKING_ROLES = [
    ApplicationUserRole.VIEWER.value,
    ApplicationUserRole.OPERATOR.value,
    ApplicationUserRole.REVIEWER.value,
    ApplicationUserRole.HR_MANAGER.value,
]
SYSLOG_TRACKED_MESSAGE = (
    'device_name="XGS87" log_type="Firewall" log_component="Firewall Rule" log_subtype="Allowed" '
    'priority="Information" src_ip=192.168.1.10 dst_ip=8.8.8.8 message="Traffico verso IP tracciato"'
)


@pytest.mark.parametrize("username", ["network-admin", "rete-super-admin"])
def test_sophos_syslog_response_exposes_tracking_ids_to_admins(username: str) -> None:
    _create_network_user(
        "rete-super-admin", ApplicationUserRole.SUPER_ADMIN.value, module_rete=False
    )
    tracked_ip_id, _ = _seed_tracked_ip_and_device()

    response = client.post(
        "/network/firewalls/sophos/syslog",
        headers=_headers_for(username),
        json={"firewall_id": 1, "message": SYSLOG_TRACKED_MESSAGE},
    )

    assert response.status_code == 201
    assert response.json()["tracked_dst_ip_subject_id"] == tracked_ip_id


@pytest.mark.parametrize("role", NON_ADMIN_TRACKING_ROLES)
def test_sophos_syslog_response_hides_tracking_ids_from_other_roles(role: str) -> None:
    _create_network_user(f"syslog-{role}", role, module_rete=True)
    _seed_tracked_ip_and_device()

    response = client.post(
        "/network/firewalls/sophos/syslog",
        headers=_headers_for(f"syslog-{role}"),
        json={"firewall_id": 1, "message": SYSLOG_TRACKED_MESSAGE},
    )

    assert response.status_code == 201
    payload = response.json()
    assert payload["dst_ip"] == "8.8.8.8"
    assert _tracking_ids(payload)
    assert all(value is None for value in _tracking_ids(payload))


# F06d (decisione B2): gli alert VPN_BYPASS_* e ARP_* e la loro gestione sono riservati ad admin e super_admin.
RESTRICTED_ALERT_TYPES = [
    "VPN_BYPASS_SUSPECTED",
    "VPN_BYPASS_TRANSIENT_DEVICE",
    "ARP_EPHEMERAL_DEVICE",
    "ARP_MAC_CHANGE_SUSPECTED",
    "ARP_IP_ROTATION_SUSPECTED",
]
NON_ADMIN_NETWORK_ROLES = [
    ApplicationUserRole.VIEWER.value,
    ApplicationUserRole.OPERATOR.value,
    ApplicationUserRole.REVIEWER.value,
    ApplicationUserRole.HR_MANAGER.value,
]


def _seed_restricted_alerts() -> list[int]:
    db = TestingSessionLocal()
    alerts = [
        NetworkAlert(
            device_id=1,
            alert_type=alert_type,
            severity="warning",
            status="open",
            title=f"Alert {alert_type}",
            message="segnale riservato",
        )
        for alert_type in RESTRICTED_ALERT_TYPES
    ]
    db.add_all(alerts)
    db.commit()
    ids = [alert.id for alert in alerts]
    db.close()
    return ids


def _alert_types(headers: dict[str, str]) -> set[str]:
    response = client.get("/network/alerts", headers=headers)
    assert response.status_code == 200
    return {item["alert_type"] for item in response.json()}


@pytest.mark.parametrize("role", NON_ADMIN_NETWORK_ROLES)
def test_restricted_alerts_are_hidden_from_non_admin_roles(role: str) -> None:
    _create_network_user(f"alert-{role}", role, module_rete=True)
    restricted_ids = _seed_restricted_alerts()
    headers = _headers_for(f"alert-{role}")

    assert _alert_types(headers) == {"MISSING_DEVICE"}
    assert client.get("/network/dashboard", headers=headers).json()["open_alerts"] == 1
    assert (
        client.get("/network/statistics?window_hours=24", headers=headers).json()["open_alerts"]
        == 1
    )
    for alert_id in restricted_ids:
        response = client.patch(
            f"/network/alerts/{alert_id}", headers=headers, json={"status": "resolved"}
        )
        assert response.status_code == 404
        assert response.json()["detail"] == "Alert not found"
    allowed = client.patch("/network/alerts/1", headers=headers, json={"status": "resolved"})
    assert allowed.status_code == 200
    assert allowed.json()["status"] == "resolved"
    assert client.get("/network/dashboard", headers=headers).json()["open_alerts"] == 0
    admin_alerts = client.get("/network/alerts?status=open", headers=auth_headers()).json()
    assert {item["alert_type"] for item in admin_alerts} == set(RESTRICTED_ALERT_TYPES)


@pytest.mark.parametrize("username", ["network-admin", "alert-super-admin"])
def test_restricted_alerts_are_visible_and_manageable_by_admins(username: str) -> None:
    _create_network_user(
        "alert-super-admin", ApplicationUserRole.SUPER_ADMIN.value, module_rete=False
    )
    restricted_ids = _seed_restricted_alerts()
    headers = _headers_for(username)

    assert _alert_types(headers) == {"MISSING_DEVICE", *RESTRICTED_ALERT_TYPES}
    assert client.get("/network/dashboard", headers=headers).json()["open_alerts"] == 6
    assert (
        client.get("/network/statistics?window_hours=24", headers=headers).json()["open_alerts"]
        == 6
    )
    response = client.patch(
        f"/network/alerts/{restricted_ids[0]}",
        headers=headers,
        json={"assigned_to_user_id": 1, "verification_status": "investigating"},
    )
    assert response.status_code == 200
    assert response.json()["verification_status"] == "investigating"
    assert response.json()["assigned_to_user_id"] == 1


def test_missing_alert_still_returns_not_found_for_non_admin() -> None:
    response = client.patch(
        "/network/alerts/999", headers=_headers_for("operatore.ced"), json={"status": "resolved"}
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Alert not found"


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("get", "/network/alerts", None),
        ("patch", "/network/alerts/1", {"status": "resolved"}),
        ("get", "/network/dashboard", None),
        ("get", "/network/statistics", None),
    ],
)
def test_alert_surfaces_keep_network_module_check_for_admin(
    method: str, path: str, body: dict | None
) -> None:
    _create_network_user(
        "alert-admin-senza-rete", ApplicationUserRole.ADMIN.value, module_rete=False
    )

    response = _call(method, path, body, _headers_for("alert-admin-senza-rete"))

    assert response.status_code == 403
    assert response.json()["detail"] == "Network module not enabled"


def test_statistics_rollup_counts_only_visible_alerts_for_non_admin(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.modules.network.router.routes import overview
    from app.modules.network.schemas import NetworkStatisticsSummary

    _seed_restricted_alerts()
    summary = NetworkStatisticsSummary(
        generated_at=datetime.now(UTC),
        total_devices=0,
        active_devices=0,
        retired_devices=0,
        online_devices=0,
        offline_devices=0,
        known_devices=0,
        unknown_devices=0,
        monitored_devices=0,
        assigned_devices=0,
        unassigned_devices=0,
        placeholder_profiles=0,
        devices_with_traffic=0,
        firewall_count=0,
        open_alerts=6,
    )
    monkeypatch.setattr(
        overview, "build_network_statistics_summary_from_rollups", lambda *_args, **_kwargs: summary
    )

    assert (
        client.get("/network/statistics", headers=_headers_for("operatore.ced")).json()[
            "open_alerts"
        ]
        == 1
    )
    assert client.get("/network/statistics", headers=auth_headers()).json()["open_alerts"] == 6


def _user_id(username: str) -> int:
    db = TestingSessionLocal()
    user_id = db.query(ApplicationUser).filter(ApplicationUser.username == username).one().id
    db.close()
    return user_id


def _fake_scan_creating_alerts(alert_types: list[str], alerts_created: int):
    def fake_run_network_scan(
        db: Session, initiated_by=None, network_range=None, scan_type="incremental"
    ):
        new_scan = NetworkScan(
            network_range=network_range or "192.168.1.0/24",
            scan_type=scan_type,
            status="completed",
            hosts_scanned=1,
            active_hosts=1,
            discovered_devices=1,
            initiated_by=initiated_by,
            started_at=datetime.now(UTC),
            completed_at=datetime.now(UTC),
        )
        db.add(new_scan)
        db.flush()
        for alert_type in alert_types:
            db.add(
                NetworkAlert(
                    device_id=1,
                    scan_id=new_scan.id,
                    alert_type=alert_type,
                    severity="warning",
                    status="open",
                    title=alert_type,
                    message="creato dalla scansione",
                )
            )
        db.commit()
        db.refresh(new_scan)
        return SimpleNamespace(scan=new_scan, devices_upserted=1, alerts_created=alerts_created)

    return fake_run_network_scan


SCAN_ALERT_TYPES = ["UNKNOWN_DEVICE", "ARP_EPHEMERAL_DEVICE", "ARP_MAC_CHANGE_SUSPECTED"]


@pytest.mark.parametrize("role", NON_ADMIN_NETWORK_ROLES)
def test_scan_alerts_created_excludes_restricted_types_for_non_admin(
    role: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    _create_network_user(f"scan-{role}", role, module_rete=True)
    monkeypatch.setattr(
        "app.modules.network.router.run_network_scan",
        _fake_scan_creating_alerts(SCAN_ALERT_TYPES, 3),
    )

    response = client.post("/network/scans", headers=_headers_for(f"scan-{role}"))

    assert response.status_code == 201
    assert response.json()["alerts_created"] == 1


@pytest.mark.parametrize("username", ["network-admin", "scan-super-admin"])
def test_scan_alerts_created_counts_every_type_for_admins(
    username: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    _create_network_user(
        "scan-super-admin", ApplicationUserRole.SUPER_ADMIN.value, module_rete=False
    )
    monkeypatch.setattr(
        "app.modules.network.router.run_network_scan",
        _fake_scan_creating_alerts(SCAN_ALERT_TYPES, 3),
    )

    response = client.post("/network/scans", headers=_headers_for(username))

    assert response.status_code == 201
    assert response.json()["alerts_created"] == 3


def test_scan_alerts_created_never_goes_below_zero_for_non_admin(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        "app.modules.network.router.run_network_scan",
        _fake_scan_creating_alerts(["ARP_EPHEMERAL_DEVICE"], 0),
    )

    response = client.post("/network/scans", headers=_headers_for("operatore.ced"))

    assert response.json()["alerts_created"] == 0


@pytest.mark.parametrize("username", ["network-admin", "assign-super-admin"])
def test_restricted_alert_cannot_be_assigned_to_non_admin(username: str) -> None:
    _create_network_user(
        "assign-super-admin", ApplicationUserRole.SUPER_ADMIN.value, module_rete=False
    )
    restricted_id = _seed_restricted_alerts()[0]
    viewer_id = _user_id("operatore.ced")
    headers = _headers_for(username)

    rejected = client.patch(
        f"/network/alerts/{restricted_id}", headers=headers, json={"assigned_to_user_id": viewer_id}
    )
    unassigned = client.patch(
        f"/network/alerts/{restricted_id}", headers=headers, json={"assigned_to_user_id": None}
    )

    assert rejected.status_code == 422
    assert (
        rejected.json()["detail"]
        == "Restricted network alerts can only be assigned to admin or super_admin users"
    )
    assert unassigned.status_code == 200
    assert unassigned.json()["assigned_to_user_id"] is None


def test_regular_alert_can_still_be_assigned_to_non_admin() -> None:
    viewer_id = _user_id("operatore.ced")

    response = client.patch(
        "/network/alerts/1", headers=auth_headers(), json={"assigned_to_user_id": viewer_id}
    )

    assert response.status_code == 200
    assert response.json()["assigned_to_user_id"] == viewer_id


def test_alert_update_with_unknown_assignee_returns_not_found_first() -> None:
    restricted_id = _seed_restricted_alerts()[0]

    response = client.patch(
        f"/network/alerts/{restricted_id}",
        headers=_headers_for("operatore.ced"),
        json={"assigned_to_user_id": 9999},
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Assigned user not found"


# R928: caratterizzazione di POST /network/tracking (validazione, normalizzazione, duplicati).
@pytest.mark.parametrize(
    ("body", "expected_status", "expected_detail"),
    [
        ({"entity_type": "mac", "value": "aa:bb"}, 422, None),
        ({"entity_type": "device"}, 422, None),
        ({"entity_type": "domain"}, 422, None),
        ({"entity_type": "ip", "value": ""}, 422, None),
        ({"entity_type": "ip", "value": "   "}, 422, None),
        ({"entity_type": "url", "value": " \t "}, 422, None),
        ({"entity_type": "device", "device_id": 999999}, 404, "Device not found"),
        ({"entity_type": "ip", "value": " 999.1.1.1 "}, 422, "Invalid IP address: 999.1.1.1"),
        ({"entity_type": "domain", "value": " ... "}, 422, "Invalid domain value"),
    ],
)
def test_create_tracked_subject_rejects_invalid_input(
    body: dict[str, object], expected_status: int, expected_detail: str | None
) -> None:
    response = client.post("/network/tracking", headers=auth_headers(), json=body)

    assert response.status_code == expected_status
    if expected_detail is None:
        assert isinstance(response.json()["detail"], list)
        assert "Missing tracking value" not in response.text
    else:
        assert response.json()["detail"] == expected_detail
    db = TestingSessionLocal()
    assert db.query(NetworkTrackedSubject).count() == 0
    db.close()


@pytest.mark.parametrize(
    ("body", "expected"),
    [
        (
            {"entity_type": "ip", "value": "  10.0.0.1 ", "label": "", "notes": ""},
            ("ip", "10.0.0.1", "10.0.0.1", None, None, None),
        ),
        (
            {"entity_type": "ip", "value": "2001:DB8::1", "label": "V6", "notes": "n"},
            ("ip", "2001:db8::1", "2001:DB8::1", "V6", "n", None),
        ),
        (
            {"entity_type": "domain", "value": " https://Sub.Example.COM./path "},
            ("domain", "sub.example.com", "https://Sub.Example.COM./path", None, None, None),
        ),
        (
            {"entity_type": "domain", "value": "Example.ORG."},
            ("domain", "example.org", "Example.ORG.", None, None, None),
        ),
        (
            {"entity_type": "url", "value": " https://x.test/A?b=1 ", "label": "U"},
            ("url", "https://x.test/A?b=1", "https://x.test/A?b=1", "U", None, None),
        ),
        (
            {"entity_type": "device", "device_id": 2, "value": "ignored", "label": "Dev"},
            ("device", "2", "192.168.1.20", "Dev", None, 2),
        ),
    ],
)
def test_create_tracked_subject_normalizes_new_rows(
    body: dict[str, object], expected: tuple[object, ...]
) -> None:
    response = client.post("/network/tracking", headers=auth_headers(), json=body)

    assert response.status_code == 201
    payload = response.json()
    assert (
        payload["entity_type"],
        payload["normalized_value"],
        payload["value"],
        payload["label"],
        payload["notes"],
        payload["device_id"],
    ) == expected
    assert payload["is_active"] is True
    assert payload["activity_summary"] is None
    assert payload["created_by_username"] == "network-admin"
    db = TestingSessionLocal()
    rows = db.query(NetworkTrackedSubject).all()
    assert [(row.id, row.normalized_value, row.created_by_user_id) for row in rows] == [
        (payload["id"], expected[1], payload["created_by_user_id"])
    ]
    db.close()


@pytest.mark.parametrize(
    ("update", "expected_label", "expected_notes"),
    [
        ({}, "Old label", "Old notes"),
        ({"label": "", "notes": ""}, None, None),
        ({"label": "New", "notes": None}, "New", "Old notes"),
        ({"label": None, "notes": "New notes"}, "Old label", "New notes"),
    ],
)
@pytest.mark.parametrize(
    ("seed", "body"),
    [
        (
            {"entity_type": "domain", "normalized_value": "dup.example", "value": "DUP.example"},
            {"entity_type": "domain", "value": "https://DUP.example/x"},
        ),
        (
            {"entity_type": "device", "normalized_value": "1", "value": "10.9.9.9"},
            {"entity_type": "device", "device_id": 1},
        ),
        (
            {"entity_type": "ip", "normalized_value": "192.168.1.10", "value": "192.168.1.10"},
            {"entity_type": "device", "device_id": 1},
        ),
    ],
)
def test_create_tracked_subject_reactivates_existing_row(
    seed: dict[str, str],
    body: dict[str, object],
    update: dict[str, object],
    expected_label: str | None,
    expected_notes: str | None,
) -> None:
    db = TestingSessionLocal()
    seeded = NetworkTrackedSubject(**seed, label="Old label", notes="Old notes", is_active=False)
    db.add(seeded)
    db.commit()
    seeded_id = seeded.id
    db.close()

    response = client.post("/network/tracking", headers=auth_headers(), json={**body, **update})

    assert response.status_code == 201
    payload = response.json()
    assert payload["id"] == seeded_id
    assert payload["label"] == expected_label
    assert payload["notes"] == expected_notes
    assert payload["is_active"] is True
    assert payload["activity_summary"] is None
    assert payload["created_by_user_id"] is None
    db = TestingSessionLocal()
    rows = db.query(NetworkTrackedSubject).all()
    assert len(rows) == 1
    row = rows[0]
    if body["entity_type"] == "device":
        assert (row.entity_type, row.normalized_value, row.value, row.device_id) == (
            "device",
            "1",
            "192.168.1.10",
            1,
        )
    else:
        assert (row.entity_type, row.normalized_value, row.value, row.device_id) == (
            "domain",
            "dup.example",
            "DUP.example",
            None,
        )
    db.close()


def test_create_tracked_subject_merges_legacy_ip_into_existing_device_subject() -> None:
    db = TestingSessionLocal()
    canonical = NetworkTrackedSubject(
        entity_type="device", normalized_value="1", value="old", is_active=False, device_id=1
    )
    legacy = NetworkTrackedSubject(
        entity_type="ip",
        normalized_value="192.168.1.10",
        value="192.168.1.10",
        label="Legacy label",
        notes="Legacy notes",
        is_active=False,
    )
    db.add_all([canonical, legacy])
    db.commit()
    canonical_id = canonical.id
    db.close()

    response = client.post(
        "/network/tracking",
        headers=auth_headers(),
        json={"entity_type": "device", "device_id": 1, "notes": "Fresh"},
    )

    assert response.status_code == 201
    assert response.json()["id"] == canonical_id
    assert response.json()["label"] == "Legacy label"
    assert response.json()["notes"] == "Fresh"
    db = TestingSessionLocal()
    rows = db.query(NetworkTrackedSubject).all()
    assert [(row.id, row.entity_type, row.value, row.is_active) for row in rows] == [
        (canonical_id, "device", "192.168.1.10", True)
    ]
    db.close()


def test_create_tracked_subject_reactivates_public_legacy_ip_without_reconciling() -> None:
    db = TestingSessionLocal()
    device = db.get(NetworkDevice, 2)
    device.ip_address = "8.8.8.8"
    db.add(
        NetworkTrackedSubject(
            entity_type="ip", normalized_value="8.8.8.8", value="8.8.8.8", is_active=False
        )
    )
    db.commit()
    db.close()

    response = client.post(
        "/network/tracking",
        headers=auth_headers(),
        json={"entity_type": "device", "device_id": 2, "label": "Public"},
    )

    assert response.status_code == 201
    payload = response.json()
    assert (payload["entity_type"], payload["value"], payload["device_id"]) == (
        "ip",
        "8.8.8.8",
        None,
    )
    assert payload["label"] == "Public"
    assert payload["is_active"] is True
