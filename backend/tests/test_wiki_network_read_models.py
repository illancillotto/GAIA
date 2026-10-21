from collections.abc import Generator
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.models.network import NetworkAlert, NetworkDevice, NetworkFirewall, NetworkFirewallEvent
from app.modules.wiki.services import network_read_models as read_models

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)


@pytest.fixture
def db() -> Generator[Session, None, None]:
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)


def _user(db: Session, username: str, role: str, full_name: str | None = None) -> ApplicationUser:
    user = ApplicationUser(
        username=username,
        email=f"{username}@example.local",
        full_name=full_name,
        password_hash="x",
        role=role,
        is_active=True,
        module_rete=True,
    )
    db.add(user)
    db.flush()
    return user


def _device(db: Session, ip_address: str, **overrides) -> NetworkDevice:
    now = datetime.now(UTC)
    device = NetworkDevice(
        ip_address=ip_address, status="online", first_seen_at=now, last_seen_at=now, **overrides
    )
    db.add(device)
    db.flush()
    return device


def test_dashboard_read_model_hides_restricted_alerts_from_non_admin(db: Session) -> None:
    viewer = _user(db, "viewer", ApplicationUserRole.VIEWER.value)
    admin = _user(db, "admin", ApplicationUserRole.ADMIN.value)
    for alert_type in ("MISSING_DEVICE", "VPN_BYPASS_SUSPECTED", "ARP_MAC_CHANGE_SUSPECTED"):
        db.add(
            NetworkAlert(
                alert_type=alert_type,
                severity="warning",
                status="open",
                title=alert_type,
                message="m",
            )
        )
    db.commit()

    assert read_models.get_network_dashboard_summary_read_model(db, admin)["open_alerts"] == 3
    viewer_payload = read_models.get_network_dashboard_summary_read_model(db, viewer)
    assert viewer_payload["open_alerts"] == 1
    assert viewer_payload["total_devices"] == 0


def test_firewall_summary_read_model_counts_recent_and_blocked_events(db: Session) -> None:
    viewer = _user(db, "viewer", ApplicationUserRole.VIEWER.value)
    now = datetime.now(UTC)
    firewalls = [
        NetworkFirewall(
            vendor="Sophos", name=f"fw-{index}", status=status, management_ip=f"10.0.0.{index}"
        )
        for index, status in enumerate(["online", "offline", "online", "online"], start=1)
    ]
    db.add_all(firewalls)
    db.flush()
    for event_type, observed_at in (
        ("firewall.rule.deny", now),
        ("firewall.rule.allowed", now),
        ("firewall.rule.drop", now - timedelta(hours=30)),
    ):
        db.add(
            NetworkFirewallEvent(
                firewall_id=firewalls[0].id,
                source="syslog",
                event_type=event_type,
                severity="info",
                observed_at=observed_at,
            )
        )
    db.commit()

    payload = read_models.get_network_firewall_summary_read_model(db, viewer)

    assert payload["firewall_count"] == 4
    assert payload["online_firewalls"] == 3
    assert payload["events_last_24h"] == 2
    assert payload["blocked_events_last_24h"] == 1
    assert len(payload["top_firewalls"]) == 3


def test_device_read_model_by_ip_and_by_text(db: Session) -> None:
    viewer = _user(db, "viewer", ApplicationUserRole.VIEWER.value)
    owner = _user(db, "mrossi", ApplicationUserRole.OPERATOR.value, full_name="Mario Rossi")
    _device(db, "10.0.0.5", hostname="pc-mario", assigned_user_id=owner.id)
    _device(db, "10.0.0.6", display_name="Stampante piano 1")
    db.commit()

    assert read_models.get_network_device_read_model(db, viewer, None) is None
    by_ip = read_models.get_network_device_read_model(db, viewer, "10.0.0.5")
    assert by_ip["resolved_label"] == "Mario Rossi"
    assert by_ip["assigned_user"]["username"] == "mrossi"
    by_text = read_models.get_network_device_read_model(db, viewer, " stampante ")
    assert by_text["resolved_label"] == "Stampante piano 1"
    assert by_text["assigned_user"] is None
    assert read_models.get_network_device_read_model(db, viewer, "10.9.9.9") is None
    assert read_models.get_network_device_read_model(db, viewer, "inesistente") is None


@pytest.mark.parametrize(
    ("owner_full_name", "display_name", "hostname", "expected"),
    [
        (None, None, None, "owner"),
        ("__none__", "Etichetta", "host-a", "Etichetta"),
        ("__none__", None, "host-a", "host-a"),
        ("__none__", None, None, "10.0.0.9"),
    ],
)
def test_device_label_fallbacks(
    db: Session,
    owner_full_name: str | None,
    display_name: str | None,
    hostname: str | None,
    expected: str,
) -> None:
    viewer = _user(db, "viewer", ApplicationUserRole.VIEWER.value)
    assigned_user_id = None
    if owner_full_name != "__none__":
        assigned_user_id = _user(
            db, "owner", ApplicationUserRole.OPERATOR.value, full_name=owner_full_name
        ).id
    _device(
        db,
        "10.0.0.9",
        display_name=display_name,
        hostname=hostname,
        assigned_user_id=assigned_user_id,
    )
    db.commit()

    assert (
        read_models.get_network_device_read_model(db, viewer, "10.0.0.9")["resolved_label"]
        == expected
    )


@pytest.mark.parametrize(
    ("question", "expected"),
    [
        ("che succede a 192.168.1.10?", "192.168.1.10"),
        ("info sul dispositivo pc-mario in rete", "pc-mario"),
        ("dispositivo '' rete", None),
        ("domanda generica", None),
    ],
)
def test_extract_network_device_identifier(question: str, expected: str | None) -> None:
    assert read_models.extract_network_device_identifier(question) == expected
