"""R771 characterization of ``_build_firewall_log_coverage_summary`` on synthetic SQLite.

Pins the full summary payload (families, counts, latest timestamps, examples, ordering,
top event types) and the single grouped SQL statement issued for synthetic firewall events.
"""

from datetime import datetime, timedelta

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.datetime_compat import UTC
from app.db.base import Base
from app.modules.network.models import NetworkFirewall, NetworkFirewallEvent
from app.modules.network.router.helpers import firewalls

FROZEN_NOW = datetime(2026, 10, 21, 9, 30, tzinfo=UTC)

engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)


class _FrozenDatetime(datetime):
    @classmethod
    def now(cls, tz=None):
        return FROZEN_NOW if tz is None else FROZEN_NOW.astimezone(tz)


def _at(hours_ago: float) -> datetime:
    return FROZEN_NOW - timedelta(hours=hours_ago)


# (event_type, hours ago) for firewall 1; the firewall-2 and out-of-window rows must be ignored.
EVENTS = [
    ("firewall.allow", 5),
    ("firewall.allow", 1),
    ("firewall.deny", 2),
    ("vpn.connect", 3),
    ("ips.alert", 4),
    ("ips.alert", 6),
    ("content_filtering.block", 1),
    ("content_filtering.block", 2),
    ("content_filtering.warn", 7),
    ("anti-virus.detect", 3),
    ("custom.a", 10),
    ("custom.b", 2),
    ("custom.c", 9),
    ("custom.d", 1),
    ("custom.d", 8),
    ("ZETA", 2),
    ("zeta", 3),
    ("system_health.cpu", 30),
]


@pytest.fixture
def db(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(firewalls, "datetime", _FrozenDatetime)
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    session = TestingSessionLocal()
    session.add_all(
        [
            NetworkFirewall(id=1, vendor="sophos", name="fw-1"),
            NetworkFirewall(id=2, vendor="sophos", name="fw-2"),
        ]
    )
    session.flush()
    session.add_all(
        [
            NetworkFirewallEvent(
                firewall_id=1, source="syslog", event_type=event_type, observed_at=_at(hours)
            )
            for event_type, hours in EVENTS
        ]
        + [
            NetworkFirewallEvent(
                firewall_id=2, source="syslog", event_type="vpn.other", observed_at=_at(1)
            )
        ]
    )
    session.commit()
    session.expunge_all()
    try:
        yield session
    finally:
        session.close()


def _family(item) -> tuple:
    return (
        item.family_key,
        item.label,
        item.expected,
        item.observed_count,
        item.last_observed_at.replace(tzinfo=None) if item.last_observed_at else None,
        item.status,
        item.examples,
    )


def _naive(hours_ago: float) -> datetime:
    return _at(hours_ago).replace(tzinfo=None)


def test_coverage_summary_pins_payload_and_single_grouped_query(db) -> None:
    statements: list[tuple[str, tuple]] = []

    def capture(_conn, _cursor, statement, parameters, _context, _many):
        statements.append((statement, tuple(parameters)))

    event.listen(engine, "before_cursor_execute", capture)
    try:
        result = firewalls._build_firewall_log_coverage_summary(
            db, firewall=db.get(NetworkFirewall, 1), window_hours=24
        )
    finally:
        event.remove(engine, "before_cursor_execute", capture)

    grouped = [sql for sql, _ in statements if "network_firewall_events" in sql]
    assert len(grouped) == 1
    assert "count(network_firewall_events.id)" in grouped[0]
    assert "max(network_firewall_events.observed_at)" in grouped[0]
    assert "GROUP BY network_firewall_events.event_type" in grouped[0]

    assert result.firewall_id == 1
    assert result.window_hours == 24
    assert result.generated_at == FROZEN_NOW
    assert result.total_events == 17
    assert [_family(item) for item in result.expected_families] == [
        ("firewall", "Firewall", True, 3, _naive(1), "ok", ["firewall.allow", "firewall.deny"]),
        ("vpn", "VPN", True, 1, _naive(3), "ok", ["vpn.connect"]),
        ("ips", "IPS", True, 2, _naive(4), "ok", ["ips.alert"]),
        ("authentication", "Authentication", True, 0, None, "missing", []),
        ("system", "System", True, 0, None, "missing", []),
    ]
    assert [_family(item) for item in result.additional_families] == [
        ("custom", "Custom", False, 5, _naive(1), "observed", ["custom.a", "custom.b", "custom.c"]),
        (
            "content_filtering",
            "Content Filtering",
            False,
            3,
            _naive(1),
            "observed",
            ["content_filtering.block", "content_filtering.warn"],
        ),
        ("zeta", "Zeta", False, 2, _naive(2), "observed", ["ZETA", "zeta"]),
        ("anti-virus", "Anti-Virus", False, 1, _naive(3), "observed", ["anti-virus.detect"]),
    ]
    assert result.missing_expected_families == ["authentication", "system"]
    assert [(item.key, item.label, item.count) for item in result.top_event_types] == [
        ("content_filtering.block", "content_filtering.block", 2),
        ("custom.d", "custom.d", 2),
        ("firewall.allow", "firewall.allow", 2),
        ("ips.alert", "ips.alert", 2),
        ("ZETA", "ZETA", 1),
        ("anti-virus.detect", "anti-virus.detect", 1),
    ]


def test_coverage_summary_without_events_reports_every_family_missing(db) -> None:
    result = firewalls._build_firewall_log_coverage_summary(
        db, firewall=db.get(NetworkFirewall, 1), window_hours=0
    )

    assert result.total_events == 0
    assert [
        (item.family_key, item.observed_count, item.status) for item in result.expected_families
    ] == [
        ("firewall", 0, "missing"),
        ("vpn", 0, "missing"),
        ("ips", 0, "missing"),
        ("authentication", 0, "missing"),
        ("system", 0, "missing"),
    ]
    assert result.additional_families == []
    assert result.missing_expected_families == [
        "firewall",
        "vpn",
        "ips",
        "authentication",
        "system",
    ]
    assert result.top_event_types == []


def test_coverage_summary_keeps_row_order_for_additional_families_with_equal_counts(db) -> None:
    result = firewalls._build_firewall_log_coverage_summary(
        db, firewall=db.get(NetworkFirewall, 1), window_hours=2
    )

    assert result.total_events == 7
    assert isinstance(result.total_events, int)
    assert _family(result.expected_families[0]) == (
        "firewall",
        "Firewall",
        True,
        2,
        _naive(1),
        "ok",
        ["firewall.allow", "firewall.deny"],
    )
    assert [(item.family_key, item.observed_count) for item in result.additional_families] == [
        ("content_filtering", 2),
        ("custom", 2),
        ("zeta", 1),
    ]
    assert result.missing_expected_families == ["vpn", "ips", "authentication", "system"]
