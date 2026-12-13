"""R904 characterization of ``register_vpn_login_device``.

Pins, on a synthetic in-memory SQLite database only, the four outcomes of a GAIA
login against the VPN device registry: new device allowed, new device blocked by
the active-device limit, known device refreshed, known revoked/blocked device
refused. For each case the test fixes the device row values (None vs empty), the
recorded session row, the raised error, and the exact sequence of session calls
(add/flush/commit/refresh) interleaved with the SQL statements they emit.
No VPN or firewall is contacted.
"""

from datetime import UTC, datetime
from typing import Any

import pytest
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.application_user import ApplicationUser
from app.modules.network import vpn_access
from app.modules.network.models import NetworkVpnDevice, NetworkVpnSession

engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)

SEED_AT = datetime(2026, 1, 1, 8, 0)
NOW = datetime(2026, 10, 28, 9, 30, tzinfo=UTC)
REAL_NOW = vpn_access._now
UA = "  Mozilla/5.0 GAIA  "
UA_HASH = vpn_access.hash_user_agent(UA)
ID_FINGERPRINT = vpn_access.build_vpn_device_fingerprint(client_device_id=" dev-1 ", user_agent=UA)
UA_FINGERPRINT = vpn_access.build_vpn_device_fingerprint(client_device_id=None, user_agent=UA)

SELECT_DEVICE = ("sql", "SELECT network_vpn_devices")
COUNT_DEVICES = ("sql", "SELECT count")
INSERT_DEVICE = ("sql", "INSERT INTO network_vpn_devices")
UPDATE_DEVICE = ("sql", "UPDATE network_vpn_devices")
INSERT_SESSION = ("sql", "INSERT INTO network_vpn_sessions")
SELECT_SESSION = ("sql", "SELECT network_vpn_sessions")
ADD_DEVICE = ("add", "NetworkVpnDevice")
ADD_SESSION = ("add", "NetworkVpnSession")
REFRESH_DEVICE = ("refresh", "NetworkVpnDevice")
REFRESH_SESSION = ("refresh", "NetworkVpnSession")
FLUSH = ("flush",)
# Session.commit() flushes through the session's own flush(), recorded as well.
COMMIT = ("commit",)

NEW_ALLOWED_TRACE = [
    SELECT_DEVICE,
    COUNT_DEVICES,
    ADD_DEVICE,
    FLUSH,
    INSERT_DEVICE,
    ADD_SESSION,
    COMMIT,
    FLUSH,
    INSERT_SESSION,
    REFRESH_DEVICE,
    SELECT_DEVICE,
    REFRESH_SESSION,
    SELECT_SESSION,
]
KNOWN_ALLOWED_TRACE = [
    SELECT_DEVICE,
    ADD_DEVICE,
    ADD_SESSION,
    COMMIT,
    FLUSH,
    UPDATE_DEVICE,
    INSERT_SESSION,
    REFRESH_DEVICE,
    SELECT_DEVICE,
    REFRESH_SESSION,
    SELECT_SESSION,
]
LIMIT_BLOCKED_TRACE = [
    SELECT_DEVICE,
    COUNT_DEVICES,
    ADD_SESSION,
    COMMIT,
    FLUSH,
    INSERT_SESSION,
    REFRESH_SESSION,
    SELECT_SESSION,
]
# The error message reads ``device.status`` after the commit expired it: one reload.
KNOWN_REFUSED_TRACE = [SELECT_DEVICE, ADD_SESSION, COMMIT, FLUSH, INSERT_SESSION, SELECT_DEVICE]

SEEDED_DEVICE = {
    "client_device_id": "old-0",
    "display_name": "Old 0",
    "user_agent_hash": "old-hash",
    "user_agent_sample": "old-agent",
    "first_client_ip": "10.0.0.1",
    "last_client_ip": "10.0.0.2",
    "first_seen_at": SEED_AT,
    "last_seen_at": SEED_AT,
}


@pytest.fixture
def db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture(autouse=True)
def fixed_now(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(vpn_access, "_now", lambda: NOW)


@pytest.fixture
def recorder(db, monkeypatch: pytest.MonkeyPatch):
    calls: list[tuple[str, ...]] = []

    def start() -> list[tuple[str, ...]]:
        for name in ("add", "flush", "commit", "refresh"):
            original = getattr(db, name)

            def record(
                *args: Any, _name: str = name, _original: Any = original, **kwargs: Any
            ) -> Any:
                calls.append((_name, *(type(arg).__name__ for arg in args)))
                return _original(*args, **kwargs)

            monkeypatch.setattr(db, name, record)
        event.listen(engine, "before_cursor_execute", on_execute)
        return calls

    def on_execute(_conn: Any, _cursor: Any, statement: str, *_args: Any) -> None:
        words = statement.split()
        if words[0] == "SELECT":
            table = "count" if words[1].startswith("count(") else words[1].split(".")[0]
            calls.append(("sql", f"SELECT {table}"))
        elif words[0] == "INSERT":
            calls.append(("sql", " ".join(words[:3])))
        else:
            calls.append(("sql", " ".join(words[:2])))

    yield start
    if event.contains(engine, "before_cursor_execute", on_execute):
        event.remove(engine, "before_cursor_execute", on_execute)


def _user(db) -> ApplicationUser:
    user = ApplicationUser(
        username="vpn.user",
        email="vpn.user@example.local",
        password_hash="synthetic",
        role="admin",
        is_active=True,
    )
    db.add(user)
    db.commit()
    return user


def _seed_device(db, user: ApplicationUser, *, fingerprint: str, status: str, index: int) -> None:
    db.add(
        NetworkVpnDevice(
            user_id=user.id,
            device_fingerprint=fingerprint,
            client_device_id=f"old-{index}",
            display_name=f"Old {index}",
            status=status,
            user_agent_hash="old-hash",
            user_agent_sample="old-agent",
            first_client_ip="10.0.0.1",
            last_client_ip="10.0.0.2",
            first_seen_at=SEED_AT,
            last_seen_at=SEED_AT,
            created_at=SEED_AT,
            updated_at=SEED_AT,
        )
    )
    db.commit()


def _seed_active(db, user: ApplicationUser, count: int) -> None:
    for index in range(count):
        _seed_device(db, user, fingerprint=f"other-{index}", status="active", index=index + 1)


def _device_values(device: NetworkVpnDevice) -> dict[str, Any]:
    return {key: getattr(device, key) for key in SEEDED_DEVICE}


def _session_values(session: NetworkVpnSession) -> dict[str, Any]:
    return {
        "user_id": session.user_id,
        "device_id": session.device_id,
        "source": session.source,
        "event_type": session.event_type,
        "username": session.username,
        "client_ip": session.client_ip,
        "device_fingerprint": session.device_fingerprint,
        "user_agent_hash": session.user_agent_hash,
        "user_agent_sample": session.user_agent_sample,
        "blocked_reason": session.blocked_reason,
        "observed_at": session.observed_at,
    }


def _login(db, user: ApplicationUser, **overrides: Any) -> vpn_access.VpnAccessDecision:
    kwargs: dict[str, Any] = {
        "client_device_id": " dev-1 ",
        "device_label": "  Laptop  ",
        "user_agent": UA,
        "client_ip": " 192.168.1.5 ",
        "max_devices": 3,
        "enforcement_enabled": True,
    }
    kwargs.update(overrides)
    return vpn_access.register_vpn_login_device(db, user=user, **kwargs)


NEW_DEVICE_CASES = [
    # name, active seeded, overrides, expected device values (minus timestamps)
    (
        "under_limit_full_values",
        2,
        {},
        {
            "client_device_id": "dev-1",
            "display_name": "Laptop",
            "user_agent_hash": UA_HASH,
            "user_agent_sample": "Mozilla/5.0 GAIA",
            "first_client_ip": "192.168.1.5",
            "last_client_ip": "192.168.1.5",
        },
    ),
    (
        "over_limit_enforcement_disabled_blank_values",
        5,
        {
            "client_device_id": "   ",
            "device_label": "",
            "client_ip": None,
            "enforcement_enabled": False,
        },
        {
            "client_device_id": None,
            "display_name": None,
            "user_agent_hash": UA_HASH,
            "user_agent_sample": "Mozilla/5.0 GAIA",
            "first_client_ip": None,
            "last_client_ip": None,
        },
    ),
    (
        "no_user_agent_and_zero_max_without_enforcement",
        1,
        {"user_agent": None, "device_label": None, "max_devices": 0, "enforcement_enabled": False},
        {
            "client_device_id": "dev-1",
            "display_name": None,
            "user_agent_hash": None,
            "user_agent_sample": None,
            "first_client_ip": "192.168.1.5",
            "last_client_ip": "192.168.1.5",
        },
    ),
]


@pytest.mark.parametrize(
    ("name", "active", "overrides", "expected"),
    NEW_DEVICE_CASES,
    ids=[case[0] for case in NEW_DEVICE_CASES],
)
def test_new_device_is_created_and_allowed(db, recorder, name, active, overrides, expected) -> None:
    user = _user(db)
    _seed_active(db, user, active)
    db.refresh(user)
    calls = recorder()

    decision = _login(db, user, **overrides)

    assert calls == NEW_ALLOWED_TRACE
    assert decision.allowed is True
    assert decision.reason is None
    device = decision.device
    assert device is not None
    assert device.user_id == user.id
    assert device.status == "active"
    fingerprint = vpn_access.build_vpn_device_fingerprint(
        client_device_id=overrides.get("client_device_id", " dev-1 "),
        user_agent=overrides.get("user_agent", UA),
    )
    assert device.device_fingerprint == fingerprint
    assert {key: getattr(device, key) for key in expected} == expected
    stamps = (device.first_seen_at, device.last_seen_at, device.created_at, device.updated_at)
    assert stamps == (NOW.replace(tzinfo=None),) * 4
    assert _session_values(decision.session) == {
        "user_id": user.id,
        "device_id": device.id,
        "source": "gaia_login",
        "event_type": "login_allowed",
        "username": "vpn.user",
        "client_ip": expected["last_client_ip"],
        "device_fingerprint": fingerprint,
        "user_agent_hash": expected["user_agent_hash"],
        "user_agent_sample": expected["user_agent_sample"],
        "blocked_reason": None,
        "observed_at": NOW.replace(tzinfo=None),
    }
    assert db.scalar(select(NetworkVpnDevice.id).order_by(NetworkVpnDevice.id.desc())) == device.id
    assert db.query(NetworkVpnDevice).count() == active + 1
    assert db.query(NetworkVpnSession).count() == 1


LIMIT_CASES = [
    # name, active seeded, max_devices, normalized limit in the reason
    ("at_limit", 3, 3, 3),
    ("above_limit", 4, 3, 3),
    ("zero_max_normalized_to_one", 1, 0, 1),
    ("negative_max_normalized_to_one", 1, -5, 1),
]


@pytest.mark.parametrize(
    ("name", "active", "max_devices", "limit"),
    LIMIT_CASES,
    ids=[case[0] for case in LIMIT_CASES],
)
def test_new_device_over_limit_is_blocked(db, recorder, name, active, max_devices, limit) -> None:
    user = _user(db)
    _seed_active(db, user, active)
    _seed_device(db, user, fingerprint="revoked-other", status="revoked", index=99)
    db.refresh(user)
    calls = recorder()

    with pytest.raises(vpn_access.VpnDeviceLimitExceeded) as exc_info:
        _login(db, user, max_devices=max_devices, client_device_id=None)

    assert calls == LIMIT_BLOCKED_TRACE
    assert exc_info.value.max_devices == limit
    assert str(exc_info.value) == f"Limite dispositivi VPN raggiunto ({limit})"
    assert db.query(NetworkVpnDevice).count() == active + 1
    session = db.query(NetworkVpnSession).one()
    assert _session_values(session) == {
        "user_id": user.id,
        "device_id": None,
        "source": "gaia_login",
        "event_type": "login_blocked",
        "username": "vpn.user",
        "client_ip": "192.168.1.5",
        "device_fingerprint": UA_FINGERPRINT,
        "user_agent_hash": UA_HASH,
        "user_agent_sample": "Mozilla/5.0 GAIA",
        "blocked_reason": f"max_active_devices:{limit}",
        "observed_at": NOW.replace(tzinfo=None),
    }


KNOWN_DEVICE_CASES = [
    # name, overrides, expected device values after login
    (
        "full_values_replace_seed",
        {},
        {
            "client_device_id": "dev-1",
            "display_name": "Laptop",
            "user_agent_hash": UA_HASH,
            "user_agent_sample": "Mozilla/5.0 GAIA",
            "first_client_ip": "10.0.0.1",
            "last_client_ip": "192.168.1.5",
            "first_seen_at": SEED_AT,
            "last_seen_at": NOW.replace(tzinfo=None),
        },
    ),
    (
        "blank_label_keeps_name_other_blanks_become_none",
        {"device_label": "   ", "client_ip": "", "max_devices": 1},
        {
            "client_device_id": "dev-1",
            "display_name": "Old 0",
            "user_agent_hash": UA_HASH,
            "user_agent_sample": "Mozilla/5.0 GAIA",
            "first_client_ip": "10.0.0.1",
            "last_client_ip": None,
            "first_seen_at": SEED_AT,
            "last_seen_at": NOW.replace(tzinfo=None),
        },
    ),
]


@pytest.mark.parametrize(
    ("name", "overrides", "expected"),
    KNOWN_DEVICE_CASES,
    ids=[case[0] for case in KNOWN_DEVICE_CASES],
)
def test_known_active_device_is_refreshed_without_limit_check(
    db, recorder, name, overrides, expected
) -> None:
    user = _user(db)
    _seed_device(db, user, fingerprint=ID_FINGERPRINT, status="active", index=0)
    _seed_active(db, user, 4)
    seeded_id = db.scalar(
        select(NetworkVpnDevice.id).where(NetworkVpnDevice.device_fingerprint == ID_FINGERPRINT)
    )
    db.refresh(user)
    calls = recorder()

    decision = _login(db, user, **overrides)

    assert calls == KNOWN_ALLOWED_TRACE
    assert decision.allowed is True
    device = decision.device
    assert device is not None
    assert device.id == seeded_id
    assert device.status == "active"
    assert _device_values(device) == expected
    assert device.created_at == SEED_AT
    assert db.query(NetworkVpnDevice).count() == 5
    assert _session_values(decision.session) == {
        "user_id": user.id,
        "device_id": seeded_id,
        "source": "gaia_login",
        "event_type": "login_allowed",
        "username": "vpn.user",
        "client_ip": expected["last_client_ip"],
        "device_fingerprint": ID_FINGERPRINT,
        "user_agent_hash": UA_HASH,
        "user_agent_sample": "Mozilla/5.0 GAIA",
        "blocked_reason": None,
        "observed_at": NOW.replace(tzinfo=None),
    }


@pytest.mark.parametrize("status", ["revoked", "blocked"])
def test_known_refused_device_records_blocked_session(db, recorder, status) -> None:
    user = _user(db)
    _seed_device(db, user, fingerprint=UA_FINGERPRINT, status=status, index=0)
    seeded_id = db.scalar(select(NetworkVpnDevice.id))
    db.refresh(user)
    calls = recorder()

    with pytest.raises(vpn_access.VpnDeviceRevoked) as exc_info:
        _login(db, user, client_device_id="", device_label="New label", enforcement_enabled=False)

    assert calls == KNOWN_REFUSED_TRACE
    assert str(exc_info.value) == f"Dispositivo VPN {status}"
    db.expire_all()
    device = db.query(NetworkVpnDevice).one()
    assert device.status == status
    assert _device_values(device) == SEEDED_DEVICE
    session = db.query(NetworkVpnSession).one()
    assert _session_values(session) == {
        "user_id": user.id,
        "device_id": seeded_id,
        "source": "gaia_login",
        "event_type": "login_blocked",
        "username": "vpn.user",
        "client_ip": "192.168.1.5",
        "device_fingerprint": UA_FINGERPRINT,
        "user_agent_hash": UA_HASH,
        "user_agent_sample": "Mozilla/5.0 GAIA",
        "blocked_reason": f"device_{status}",
        "observed_at": NOW.replace(tzinfo=None),
    }


def _second_user(db) -> ApplicationUser:
    user = ApplicationUser(
        username="vpn.other",
        email="vpn.other@example.local",
        password_hash="synthetic",
        role="viewer",
        is_active=True,
    )
    db.add(user)
    db.commit()
    return user


LIST_FILTER_CASES = [
    # name, filter on first user, value filter, skip, limit, expected labels, expected total
    ("no_filters", False, None, 0, 100, ["c", "b", "a", "z"], 4),
    ("empty_value_filter_is_ignored", False, "", 0, 100, ["c", "b", "a", "z"], 4),
    ("user_filter", True, None, 0, 100, ["c", "b", "a"], 3),
    ("value_filter", False, "x", 0, 100, ["c", "a", "z"], 3),
    ("user_and_value_filter", True, "x", 0, 100, ["c", "a"], 2),
    ("paging_keeps_total", False, None, 1, 2, ["b", "a"], 4),
]


def _seed_listing(db) -> ApplicationUser:
    user = _user(db)
    other = _second_user(db)
    rows = [
        (user, "a", "x", datetime(2026, 1, 1)),
        (user, "b", "y", datetime(2026, 1, 2)),
        (user, "c", "x", datetime(2026, 1, 3)),
        (other, "z", "x", datetime(2025, 12, 31)),
    ]
    for owner, label, value, seen_at in rows:
        db.add(
            NetworkVpnDevice(
                user_id=owner.id,
                device_fingerprint=f"fp-{label}",
                display_name=label,
                status=value,
                last_seen_at=seen_at,
            )
        )
        db.add(
            NetworkVpnSession(
                user_id=owner.id,
                event_type=value,
                username=label,
                observed_at=seen_at,
            )
        )
    db.commit()
    return user


@pytest.mark.parametrize(
    ("name", "by_user", "value", "skip", "limit", "labels", "total"),
    LIST_FILTER_CASES,
    ids=[case[0] for case in LIST_FILTER_CASES],
)
def test_list_devices_and_sessions_filters(
    db, name, by_user, value, skip, limit, labels, total
) -> None:
    user = _seed_listing(db)
    user_id = user.id if by_user else None

    devices, device_total = vpn_access.list_vpn_devices(
        db, user_id=user_id, status=value, skip=skip, limit=limit
    )
    sessions, session_total = vpn_access.list_vpn_sessions(
        db, user_id=user_id, event_type=value, skip=skip, limit=limit
    )

    assert [device.display_name for device in devices] == labels
    assert device_total == total
    assert [session.username for session in sessions] == labels
    assert session_total == total


def test_update_vpn_device_status(db) -> None:
    user = _user(db)
    _seed_device(db, user, fingerprint=ID_FINGERPRINT, status="active", index=0)
    device_id = db.scalar(select(NetworkVpnDevice.id))

    assert (
        vpn_access.update_vpn_device_status(db, device_id=device_id + 1, status="revoked") is None
    )
    updated = vpn_access.update_vpn_device_status(db, device_id=device_id, status="revoked")

    assert updated is not None
    assert (updated.id, updated.status, updated.updated_at) == (
        device_id,
        "revoked",
        NOW.replace(tzinfo=None),
    )
    assert _device_values(updated) == SEEDED_DEVICE


def test_now_is_timezone_aware_utc() -> None:
    before = datetime.now(UTC)
    value = REAL_NOW()
    assert value.tzinfo is UTC
    assert before <= value <= datetime.now(UTC)
