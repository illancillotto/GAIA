"""R811 characterization of ``_serialize_firewall_event`` tracked ids.

Pins the four ``tracked_*_subject_id`` fields together with the full payload
of a serialized firewall event, for tracked and untracked source/destination
IPs, domains and URLs (including non-string parsed values). Synthetic SQLite
only.
"""

import json
from datetime import UTC, datetime

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.modules.network.models import (
    NetworkFirewall,
    NetworkFirewallEvent,
    NetworkTrackedSubject,
)
from app.modules.network.router.helpers import firewalls

engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)

OBSERVED_AT = datetime(2026, 10, 26, 8, 30, tzinfo=UTC)


@pytest.fixture
def db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()


def _seed(db):
    firewall = NetworkFirewall(
        vendor="Sophos", name="Sophos XGS87", management_ip="192.168.1.126", status="online"
    )
    db.add(firewall)
    db.flush()
    subjects = {
        "src": NetworkTrackedSubject(
            entity_type="ip", normalized_value="10.0.0.5", value="10.0.0.5", is_active=True
        ),
        "dst": NetworkTrackedSubject(
            entity_type="ip", normalized_value="8.8.8.8", value="8.8.8.8", is_active=True
        ),
        "domain": NetworkTrackedSubject(
            entity_type="domain",
            normalized_value="tracked.example",
            value="tracked.example",
            is_active=True,
        ),
        "url": NetworkTrackedSubject(
            entity_type="url",
            normalized_value="https://tracked.example/path",
            value="https://tracked.example/path",
            is_active=True,
        ),
        "inactive": NetworkTrackedSubject(
            entity_type="ip", normalized_value="9.9.9.9", value="9.9.9.9", is_active=False
        ),
    }
    db.add_all(subjects.values())
    db.commit()
    return firewall, {key: subject.id for key, subject in subjects.items()}


def _event(db, firewall, *, src_ip, dst_ip, parsed):
    event = NetworkFirewallEvent(
        firewall_id=firewall.id,
        source="sophos_syslog",
        event_type="web.allowed",
        severity="info",
        log_id="010101",
        message="msg",
        src_ip=src_ip,
        dst_ip=dst_ip,
        protocol="TCP",
        raw_payload=json.dumps({"parsed": parsed}),
        observed_at=OBSERVED_AT,
    )
    db.add(event)
    db.commit()
    return event


def _expected(event, firewall, *, src_ip, dst_ip, parsed, tracked):
    return {
        "id": event.id,
        "firewall_id": firewall.id,
        "device_id": None,
        "source": "sophos_syslog",
        "event_type": "web.allowed",
        "severity": "info",
        "log_id": "010101",
        "message": "msg",
        "src_ip": src_ip,
        "src_device_label": None,
        "dst_ip": dst_ip,
        "dst_device_label": None,
        "protocol": "TCP",
        "raw_payload": {"parsed": parsed},
        "observed_at": OBSERVED_AT.replace(tzinfo=None),
        "tracked_src_ip_subject_id": tracked[0],
        "tracked_dst_ip_subject_id": tracked[1],
        "tracked_domain_subject_id": tracked[2],
        "tracked_url_subject_id": tracked[3],
    }


def test_all_tracked_subjects_resolve_to_their_ids(db):
    firewall, ids = _seed(db)
    parsed = {"domain": "Tracked.Example", "url": "https://tracked.example/path"}
    event = _event(db, firewall, src_ip="10.0.0.5", dst_ip="8.8.8.8", parsed=parsed)

    response = firewalls._serialize_firewall_event(event, db)

    assert response.model_dump() == _expected(
        event,
        firewall,
        src_ip="10.0.0.5",
        dst_ip="8.8.8.8",
        parsed=parsed,
        tracked=(ids["src"], ids["dst"], ids["domain"], ids["url"]),
    )


@pytest.mark.parametrize(
    ("src_ip", "dst_ip", "parsed"),
    [
        ("1.1.1.1", "9.9.9.9", {"domain": "plain.example", "url": "https://plain.example/x"}),
        (None, None, {"domain": 123, "url": ["https://tracked.example/path"]}),
        ("1.1.1.1", "2.2.2.2", {}),
    ],
)
def test_untracked_or_non_string_values_serialize_as_none(db, src_ip, dst_ip, parsed):
    firewall, _ids = _seed(db)
    event = _event(db, firewall, src_ip=src_ip, dst_ip=dst_ip, parsed=parsed)

    response = firewalls._serialize_firewall_event(event, db)

    assert response.model_dump() == _expected(
        event,
        firewall,
        src_ip=src_ip,
        dst_ip=dst_ip,
        parsed=parsed,
        tracked=(None, None, None, None),
    )


def test_mixed_tracking_keeps_each_field_independent(db):
    firewall, ids = _seed(db)
    parsed = {"domain": "other.example", "url": "https://tracked.example/path"}
    event = _event(db, firewall, src_ip="1.1.1.1", dst_ip="8.8.8.8", parsed=parsed)

    response = firewalls._serialize_firewall_event(event, db)

    assert (
        response.tracked_src_ip_subject_id,
        response.tracked_dst_ip_subject_id,
        response.tracked_domain_subject_id,
        response.tracked_url_subject_id,
    ) == (None, ids["dst"], None, ids["url"])
