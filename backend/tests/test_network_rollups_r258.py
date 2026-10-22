"""R258 characterization of the domain and peer label derivation in the rollup refresh.

Pins how ``refresh_network_firewall_hourly_rollups_for_range`` derives the
``domain`` row and the ``destination`` label from the parsed payload: a non-blank
``domain`` wins (stripped and lowercased), otherwise the hostname of a non-blank
``url`` is used; a hostname that is blank after stripping produces no domain row
but is still used verbatim as the peer label when truthy; every other case falls
back to the peer IP (``dst_ip`` first, then ``src_ip``).
"""

import json
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.modules.network.models import (
    NetworkFirewall,
    NetworkFirewallEvent,
    NetworkFirewallHourlyRollup,
    NetworkTrackedSubject,
)
from app.modules.network.telemetry_rollups import refresh_network_firewall_hourly_rollups_for_range

engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)

BASE = datetime(2026, 10, 22, 9, 0, tzinfo=UTC)


@pytest.fixture
def db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()


def _event(firewall_id: int, parsed, **fields) -> NetworkFirewallEvent:
    return NetworkFirewallEvent(
        firewall_id=firewall_id,
        source="sophos_syslog",
        event_type="web.allowed",
        severity="info",
        raw_payload=json.dumps({"parsed": parsed}),
        observed_at=BASE + timedelta(minutes=5),
        **fields,
    )


def _peer_rows(db) -> dict[tuple[str, str], tuple]:
    rows = db.scalars(
        select(NetworkFirewallHourlyRollup).where(
            NetworkFirewallHourlyRollup.category.in_(("domain", "destination"))
        )
    ).all()
    return {
        (row.category, row.dimension_key): (
            row.label,
            row.ip_address,
            row.tracked_subject_id,
            row.events_count,
            row.bytes_in,
            row.bytes_out,
        )
        for row in rows
    }


def test_refresh_derives_domain_rows_and_peer_labels(db) -> None:
    firewall = NetworkFirewall(
        vendor="Sophos", name="Sophos XGS87", management_ip="192.168.1.126", status="online"
    )
    db.add(firewall)
    db.flush()
    tracked_domain = NetworkTrackedSubject(
        entity_type="domain", normalized_value="foo.com", value="foo.com", is_active=True
    )
    db.add(tracked_domain)
    db.flush()
    fid = firewall.id
    db.add_all(
        [
            # Non-blank domain wins over the url and is normalized.
            _event(
                fid,
                {"domain": "  Foo.COM ", "url": "http://ignored.example/", "bytes_sent": "3"},
                src_ip="10.0.0.1",
                dst_ip="1.0.0.1",
            ),
            # Blank domain falls back to the url hostname.
            _event(
                fid,
                {"domain": "   ", "url": "  http://Bar.ORG/x ", "bytes_received": "4"},
                src_ip="10.0.0.1",
                dst_ip="1.0.0.2",
            ),
            # Url without hostname: no domain row, label falls back to the peer IP.
            _event(fid, {"url": "http:///path"}, src_ip="10.0.0.1", dst_ip="1.0.0.3"),
            # Url whose hostname is blank after stripping: no domain row, hostname kept as label.
            _event(fid, {"url": "http:// /x"}, src_ip="10.0.0.1", dst_ip="1.0.0.4"),
            # Non-string domain and no url: label falls back to the peer IP.
            _event(fid, {"domain": 123}, src_ip="10.0.0.1", dst_ip="1.0.0.5"),
            # Blank domain and blank url: label falls back to the peer IP.
            _event(fid, {"domain": "  ", "url": "   "}, src_ip="10.0.0.1", dst_ip="1.0.0.6"),
            # Non-string url: label falls back to the peer IP.
            _event(fid, {"url": 42}, src_ip="10.0.0.1", dst_ip="1.0.0.7"),
            # Missing dst_ip: the source IP is the peer and still gets the domain label.
            _event(fid, {"domain": "foo.com"}, src_ip="10.0.0.9"),
            # No IP at all: domain row only, no destination row.
            _event(fid, {"url": "https://only.domain.test/a"}),
        ]
    )
    db.commit()

    refresh_network_firewall_hourly_rollups_for_range(db, start=BASE, end=BASE)

    assert _peer_rows(db) == {
        ("domain", "foo.com"): ("foo.com", None, tracked_domain.id, 2, 0, 3),
        ("domain", "bar.org"): ("bar.org", None, None, 1, 4, 0),
        ("domain", "only.domain.test"): ("only.domain.test", None, None, 1, 0, 0),
        ("destination", "1.0.0.1"): ("foo.com", "1.0.0.1", None, 1, 0, 3),
        ("destination", "1.0.0.2"): ("bar.org", "1.0.0.2", None, 1, 4, 0),
        ("destination", "1.0.0.3"): ("1.0.0.3", "1.0.0.3", None, 1, 0, 0),
        ("destination", "1.0.0.4"): (" ", "1.0.0.4", None, 1, 0, 0),
        ("destination", "1.0.0.5"): ("1.0.0.5", "1.0.0.5", None, 1, 0, 0),
        ("destination", "1.0.0.6"): ("1.0.0.6", "1.0.0.6", None, 1, 0, 0),
        ("destination", "1.0.0.7"): ("1.0.0.7", "1.0.0.7", None, 1, 0, 0),
        ("destination", "10.0.0.9"): ("foo.com", "10.0.0.9", None, 1, 0, 0),
    }
