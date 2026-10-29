"""R954 characterization of ``ingest_sophos_syslog`` on synthetic SQLite.

Pins the firewall resolution (explicit id vs upsert), the device matching, the stored
event values, the VPN-bypass and firewall-event alerts with their deduplication, the
firewall status refresh and the single commit. Only synthetic in-memory rows are used:
no real firewall, syslog listener or network is involved.
"""

import json
from datetime import datetime

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.datetime_compat import UTC
from app.db.base import Base
from app.modules.network import sophos
from app.modules.network.models import (
    NetworkAlert,
    NetworkDevice,
    NetworkFirewall,
    NetworkFirewallEvent,
)

FROZEN_NOW = datetime(2026, 10, 28, 9, 30, tzinfo=UTC)
OBSERVED = datetime(2026, 10, 27, 8, 0, tzinfo=UTC)

engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)

VPN = (
    'log_type="Web Server" device_name="XGS87" log_component="HTTPS" priority="Info" '
    'src_ip=10.1.1.5 domain=api.nordvpn.com message="Allowed HTTPS"'
)
DANGER = (
    'log_type="Firewall" device_name="XGS87" priority="Error" src_ip=10.1.1.5 message="Blocked"'
)
CRITICAL = 'log_type="Firewall" device_name="XGS87" priority="Alert" dst_ip=10.1.1.6 message=" "'


class _FrozenDatetime(datetime):
    @classmethod
    def now(cls, tz=None):
        return FROZEN_NOW if tz is None else FROZEN_NOW.astimezone(tz)


@pytest.fixture()
def db(monkeypatch):
    monkeypatch.setattr(sophos, "datetime", _FrozenDatetime)
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    session = TestingSessionLocal()
    commits = []
    original_commit = session.commit

    def counting_commit():
        commits.append(True)
        return original_commit()

    monkeypatch.setattr(session, "commit", counting_commit)
    session.commits = commits
    session.add_all(
        [
            NetworkDevice(ip_address="10.1.1.5", dns_name="pc-five"),
            NetworkDevice(ip_address="10.9.9.9", dns_name="10.1.1.6"),
        ]
    )
    session.add(NetworkFirewall(vendor="Sophos", name="preset", status="offline"))
    session.commit()
    commits.clear()
    try:
        yield session
    finally:
        session.close()


def _alerts(db):
    rows = db.scalars(select(NetworkAlert).order_by(NetworkAlert.id)).all()
    return [(a.alert_type, a.device_id, a.severity, a.status, a.title, a.message) for a in rows]


def _event_values(event):
    return (
        event.firewall_id,
        event.device_id,
        event.source,
        event.event_type,
        event.severity,
        event.log_id,
        event.message,
        event.src_ip,
        event.dst_ip,
        event.protocol,
    )


@pytest.mark.parametrize(
    ("message", "kwargs", "expected_event", "expected_firewalls"),
    [
        (
            'log_type="Event" log_id=01 priority="Info" message="hello" protocol=TCP',
            {"firewall_id": 1},
            (1, None, "sophos_syslog", "event", "info", "01", "hello", None, None, "TCP"),
            [("preset", None, "online")],
        ),
        (
            'fw-edge log_type="Event" device_name="XGS87" priority="Warn" src_ip=10.1.1.5',
            {"firewall_id": 99, "management_ip": "192.0.2.1"},
            (
                2,
                1,
                "sophos_syslog",
                "event",
                "warning",
                None,
                'log_type="Event" device_name="XGS87" priority="Warn" src_ip=10.1.1.5',
                "10.1.1.5",
                None,
                None,
            ),
            [("preset", None, "offline"), ("XGS87", "192.0.2.1", "online")],
        ),
        (
            "<14>Oct 27 08:00:00 fw-host plain text without keys",
            {"firewall_name": "named"},
            (
                2,
                None,
                "sophos_syslog",
                "sophos.syslog",
                "info",
                None,
                "plain text without keys",
                None,
                None,
                None,
            ),
            [("preset", None, "offline"), ("named", "fw-host", "online")],
        ),
        (
            'log_type="Event" device_id=DEV1 dst_ip=10.1.1.6',
            {},
            (
                2,
                2,
                "sophos_syslog",
                "event",
                "info",
                None,
                'log_type="Event" device_id=DEV1 dst_ip=10.1.1.6',
                None,
                "10.1.1.6",
                None,
            ),
            [("preset", None, "offline"), ("DEV1", "DEV1", "online")],
        ),
    ],
)
def test_ingest_resolves_firewall_device_and_event_values(
    db, message, kwargs, expected_event, expected_firewalls
):
    event = sophos.ingest_sophos_syslog(db, message=message, observed_at=OBSERVED, **kwargs)

    assert _event_values(event) == expected_event
    assert event.observed_at.replace(tzinfo=UTC) == OBSERVED
    payload = json.loads(event.raw_payload)
    assert payload["raw"] == message
    firewalls = db.scalars(select(NetworkFirewall).order_by(NetworkFirewall.id)).all()
    assert [(f.name, f.management_ip, f.status) for f in firewalls] == expected_firewalls
    resolved = db.get(NetworkFirewall, event.firewall_id)
    assert resolved.last_seen_at.replace(tzinfo=UTC) == OBSERVED
    assert db.commits == [True]
    assert _alerts(db) == []


def test_ingest_without_observed_at_uses_now(db):
    event = sophos.ingest_sophos_syslog(db, message='log_type="Event"', firewall_id=1)

    assert event.observed_at.replace(tzinfo=UTC) == FROZEN_NOW


@pytest.mark.parametrize(
    ("messages", "expected_alerts"),
    [
        (
            [DANGER, DANGER],
            [
                (
                    "FIREWALL_EVENT",
                    1,
                    "danger",
                    "open",
                    "Evento firewall danger: firewall",
                    "Blocked",
                )
            ],
        ),
        (
            [CRITICAL],
            [
                (
                    "FIREWALL_EVENT",
                    2,
                    "critical",
                    "open",
                    "Evento firewall critical: firewall",
                    CRITICAL,
                )
            ],
        ),
        ([VPN, VPN], []),
        (
            [VPN, VPN, VPN, VPN],
            [
                (
                    "VPN_BYPASS_SUSPECTED",
                    1,
                    "danger",
                    "open",
                    "Possibile bypass blocchi rete",
                    "Segnali rilevati: vpn_suspected. Allowed HTTPS",
                )
            ],
        ),
    ],
)
def test_ingest_alerts_are_created_once_per_open_key(db, messages, expected_alerts):
    for message in messages:
        sophos.ingest_sophos_syslog(db, message=message, firewall_id=1, observed_at=OBSERVED)

    assert _alerts(db) == expected_alerts
    assert len(db.commits) == len(messages)


@pytest.mark.parametrize(
    "raw_payload",
    [
        None,
        "not json",
        json.dumps({"parsed": ["domain", "x.nordvpn.com"]}),
        json.dumps({"parsed": {}}),
    ],
)
def test_ingest_vpn_window_ignores_recent_payloads_without_parsed_dict(db, raw_payload):
    for _ in range(2):
        db.add(
            NetworkFirewallEvent(
                firewall_id=1,
                device_id=1,
                source="seed",
                event_type="event",
                severity="info",
                message="seed",
                raw_payload=raw_payload,
                observed_at=OBSERVED,
            )
        )
    db.commit()
    db.commits.clear()

    sophos.ingest_sophos_syslog(db, message=VPN, firewall_id=1, observed_at=OBSERVED)

    assert _alerts(db) == []


def test_ingest_vpn_window_counts_recent_parsed_dict_matches(db):
    for _ in range(2):
        db.add(
            NetworkFirewallEvent(
                firewall_id=1,
                device_id=1,
                source="seed",
                event_type="event",
                severity="info",
                message="seed",
                raw_payload=json.dumps({"parsed": {"domain": "api.nordvpn.com"}}),
                observed_at=OBSERVED,
            )
        )
    db.commit()

    sophos.ingest_sophos_syslog(db, message=VPN, firewall_id=1, observed_at=OBSERVED)

    assert [alert[0] for alert in _alerts(db)] == ["VPN_BYPASS_SUSPECTED"]


def test_ingest_vpn_alert_message_without_event_message(db):
    message = 'log_type="Web Server" domain=api.nordvpn.com'
    for _ in range(3):
        event = sophos.ingest_sophos_syslog(
            db, message=message, firewall_id=1, observed_at=OBSERVED
        )

    assert event.message == message
    assert _alerts(db) == [
        (
            "VPN_BYPASS_SUSPECTED",
            None,
            "danger",
            "open",
            "Possibile bypass blocchi rete",
            f"Segnali rilevati: vpn_suspected. {message}",
        )
    ]
