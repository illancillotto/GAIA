from collections.abc import Generator
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import create_engine
from sqlalchemy import inspect as sa_inspect
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.application_user import ApplicationUser
from app.modules.network.models import NetworkDevice, NetworkScan, NetworkScanDevice
from app.modules.network.router.helpers import inference

ARP = '{"discovery": "arp"}'
NOW = datetime(2026, 10, 25, 12, 0, tzinfo=UTC)


@pytest.fixture
def db() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def _user(user_id: int, username: str, full_name: str | None) -> ApplicationUser:
    return ApplicationUser(
        id=user_id,
        username=username,
        email=f"{username}@example.local",
        password_hash="synthetic",
        role="viewer",
        full_name=full_name,
    )


def _device(
    device_id: int,
    ip: str,
    *,
    user_id: int | None,
    minutes_ago: int,
    metadata: str | None = ARP,
    status: str = "online",
    hostname: str | None = None,
    display_name: str | None = None,
) -> NetworkDevice:
    return NetworkDevice(
        id=device_id,
        ip_address=ip,
        assigned_user_id=user_id,
        metadata_sources=metadata,
        status=status,
        hostname=hostname,
        display_name=display_name,
        first_seen_at=NOW - timedelta(days=1),
        last_seen_at=NOW - timedelta(minutes=minutes_ago),
    )


def _seed(db: Session) -> None:
    db.add_all([_user(1, "mrossi", "Mario Rossi"), _user(2, "solo-user", None)])
    db.add_all(
        [
            _device(
                1, "10.0.0.1", user_id=1, minutes_ago=5, hostname="pc-a", display_name="Desk A"
            ),
            # Dangling user id: the relationship resolves to None.
            _device(2, "10.0.0.2", user_id=999, minutes_ago=5, display_name="Desk B"),
            _device(3, "10.0.0.3", user_id=2, minutes_ago=1, hostname="pc-c"),
            _device(4, "10.0.0.4", user_id=1, minutes_ago=0, status="offline"),
            _device(5, "10.0.0.5", user_id=None, minutes_ago=0),
            _device(6, "10.0.0.6", user_id=1, minutes_ago=0, metadata='{"discovery": "nmap"}'),
            _device(7, "10.0.0.7", user_id=1, minutes_ago=0, metadata="not-json"),
            _device(8, "10.0.0.8", user_id=1, minutes_ago=0, metadata=None),
            _device(9, "10.0.0.9", user_id=1, minutes_ago=0),
        ]
    )
    db.add(NetworkScan(id=50, network_range="10.0.0.0/24", scan_type="arp", status="completed"))
    db.add(
        NetworkScanDevice(
            scan_id=50,
            device_id=1,
            ip_address="10.0.0.1",
            mac_address="aa:bb",
            hostname="pc-a",
            status="online",
            open_ports="22",
            observed_at=NOW,
        )
    )
    db.commit()


def _build(db: Session, **kwargs: object) -> list:
    return inference._build_inferred_assigned_arp_subjects(
        db, active_subjects={("device", "9"): object()}, window_hours=24, **kwargs
    )


def test_arp_subjects_keep_query_order_payload_and_notes(db: Session) -> None:
    _seed(db)

    result = _build(db)

    assert [item.device_id for item in result] == [3, 2, 1]
    by_id = {item.device_id: item for item in result}
    assert by_id[1].notes == "Device rilevato via ARP e associato a Mario Rossi"
    assert by_id[2].notes == "Device rilevato via ARP e associato a Desk B"
    assert by_id[3].notes == "Device rilevato via ARP e associato a solo-user"
    first = by_id[1]
    assert first.id == inference._synthetic_subject_id("device", "1")
    assert first.id < 0
    assert (first.entity_type, first.normalized_value, first.value) == ("device", "1", "10.0.0.1")
    assert (first.label, first.resolved_label, first.device_label) == (
        None,
        "Mario Rossi",
        "Mario Rossi",
    )
    assert first.is_active is True
    assert (first.created_by_user_id, first.created_by_username) == (None, None)
    assert first.created_at.replace(tzinfo=UTC) == NOW - timedelta(days=1)
    assert first.updated_at.replace(tzinfo=UTC) == NOW - timedelta(minutes=5)
    assert first.activity_summary is not None
    assert first.activity_summary.window_hours == 24
    assert first.activity_summary.total_events == 0
    assert [
        (row.scan_id, row.status, row.hostname, row.ip_address, row.mac_address, row.open_ports)
        for row in first.scan_history
    ] == [(50, "online", "pc-a", "10.0.0.1", "aa:bb", "22")]
    assert by_id[2].scan_history == []


@pytest.mark.parametrize(
    ("search", "expected_ids"),
    [
        ("  MARIO ", [1]),
        ("mrossi", [1]),
        ("solo-user", [3]),
        ("pc-a", [1]),
        ("pc-c", [3]),
        ("desk b", [2]),
        ("10.0.0.2", [2]),
        ("associato a desk", [2]),
        ("rilevato via arp", [3, 2, 1]),
        ("10.0.0.9", []),
        ("nomatch", []),
    ],
)
def test_arp_subjects_search_haystack(db: Session, search: str, expected_ids: list[int]) -> None:
    _seed(db)

    assert [item.device_id for item in _build(db, search=search)] == expected_ids


@pytest.mark.parametrize(
    ("entity_type", "expected_ids"),
    [(None, [3, 2, 1]), ("device", [3, 2, 1]), ("ip", []), ("domain", [])],
)
def test_arp_subjects_entity_type_filter(
    db: Session, entity_type: str | None, expected_ids: list[int]
) -> None:
    _seed(db)

    assert [item.device_id for item in _build(db, entity_type=entity_type)] == expected_ids


def test_arp_subjects_pass_transient_subject_before_scan_history(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    _seed(db)
    calls: list[tuple[str, object]] = []
    real_summary = inference._build_tracked_subject_activity_summary
    real_history = inference.get_device_scan_history

    def spy_summary(session: Session, subject: object, **kwargs: object) -> object:
        calls.append(("summary", subject))
        return real_summary(session, subject, **kwargs)

    def spy_history(session: Session, device_id: int, **kwargs: object) -> object:
        calls.append(("history", (device_id, kwargs)))
        return real_history(session, device_id, **kwargs)

    monkeypatch.setattr(inference, "_build_tracked_subject_activity_summary", spy_summary)
    monkeypatch.setattr(inference, "get_device_scan_history", spy_history)

    _build(db)

    assert [kind for kind, _ in calls] == ["summary", "history"] * 3
    assert [calls[index][1] for index in (1, 3, 5)] == [
        (3, {"limit": 8}),
        (2, {"limit": 8}),
        (1, {"limit": 8}),
    ]
    subject = calls[4][1]
    assert isinstance(subject, inference.NetworkTrackedSubject)
    assert sa_inspect(subject).transient
    assert subject not in db
    assert {
        column: getattr(subject, column)
        for column in (
            "id",
            "entity_type",
            "normalized_value",
            "value",
            "label",
            "notes",
            "is_active",
            "device_id",
            "created_by_user_id",
        )
    } == {
        "id": 0,
        "entity_type": "device",
        "normalized_value": "1",
        "value": "10.0.0.1",
        "label": None,
        "notes": "Device rilevato via ARP e associato a Mario Rossi",
        "is_active": True,
        "device_id": 1,
        "created_by_user_id": None,
    }
    assert subject.created_at.replace(tzinfo=UTC) == NOW - timedelta(days=1)
    assert subject.updated_at.replace(tzinfo=UTC) == NOW - timedelta(minutes=5)


def test_find_internal_device_by_ip_queries_the_device_table(db: Session) -> None:
    _seed(db)

    found = inference._find_internal_device_by_ip(db, "10.0.0.3")

    assert found is not None
    assert found.id == 3
    assert inference._find_internal_device_by_ip(db, "192.0.2.1") is None
    assert inference._find_internal_device_by_ip(db, "") is None
