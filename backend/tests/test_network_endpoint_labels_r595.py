"""R595 characterization of ``_resolve_firewall_event_endpoint_labels`` on synthetic SQLite.

Pins the resolved source/destination labels and the exact SQL statements (with parameters)
issued for synthetic firewall events: missing source/destination IPs, known and unknown
devices, devices with empty hostnames and an unknown linked device id.
"""

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.security import hash_password
from app.db.base import Base
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.modules.network.models import NetworkDevice
from app.modules.network.router.helpers.endpoints import _resolve_firewall_event_endpoint_labels

engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)

BY_IP = "network_devices.ip_address = ?"
BY_ID = "network_devices.id = ?"
USER = "FROM application_users"


@pytest.fixture
def db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    session = TestingSessionLocal()
    full_name_user = ApplicationUser(
        username="mrossi",
        email="mrossi@example.test",
        password_hash=hash_password("synthetic"),
        role=ApplicationUserRole.VIEWER.value,
        full_name="Mario Rossi",
    )
    username_user = ApplicationUser(
        username="lbianchi",
        email="lbianchi@example.test",
        password_hash=hash_password("synthetic"),
        role=ApplicationUserRole.VIEWER.value,
    )
    session.add_all([full_name_user, username_user])
    session.flush()
    session.add_all(
        [
            NetworkDevice(id=1, ip_address="10.0.0.1", assigned_user_id=full_name_user.id),
            NetworkDevice(id=2, ip_address="10.0.0.2", display_name="Stampante piano 1"),
            NetworkDevice(id=3, ip_address="10.0.0.3", hostname="pc-03"),
            NetworkDevice(id=4, ip_address="10.0.0.4", hostname="", display_name=""),
            NetworkDevice(id=5, ip_address="10.0.0.5", assigned_user_id=username_user.id),
        ]
    )
    session.commit()
    session.expunge_all()
    try:
        yield session
    finally:
        session.close()


CASES = [
    # (device_id, src_ip, dst_ip, expected labels, expected statements in order)
    (None, None, None, (None, None), []),
    (None, "", "", (None, None), []),
    (None, "10.0.0.2", None, ("Stampante piano 1", None), [(BY_IP, ("10.0.0.2",))]),
    (
        None,
        "10.0.0.9",
        "10.0.0.3",
        (None, "pc-03"),
        [(BY_IP, ("10.0.0.9",)), (BY_IP, ("10.0.0.3",))],
    ),
    (
        None,
        "10.0.0.1",
        "10.0.0.5",
        ("Mario Rossi", "lbianchi"),
        [(BY_IP, ("10.0.0.1",)), (USER, (1,)), (BY_IP, ("10.0.0.5",)), (USER, (2,))],
    ),
    (
        2,
        "10.0.0.2",
        "10.0.0.3",
        ("Stampante piano 1", "pc-03"),
        [(BY_IP, ("10.0.0.2",)), (BY_IP, ("10.0.0.3",))],
    ),
    (
        2,
        "10.0.0.2",
        "10.0.0.2",
        ("Stampante piano 1", "Stampante piano 1"),
        [(BY_IP, ("10.0.0.2",)), (BY_IP, ("10.0.0.2",))],
    ),
    (
        2,
        "10.0.0.2",
        "8.8.8.8",
        ("Stampante piano 1", None),
        [(BY_IP, ("10.0.0.2",)), (BY_IP, ("8.8.8.8",)), (BY_ID, (2,))],
    ),
    (
        3,
        "8.8.8.8",
        "10.0.0.3",
        (None, "pc-03"),
        [(BY_IP, ("8.8.8.8",)), (BY_IP, ("10.0.0.3",)), (BY_ID, (3,))],
    ),
    (
        1,
        "10.0.0.1",
        None,
        ("Mario Rossi", None),
        [(BY_IP, ("10.0.0.1",)), (USER, (1,)), (BY_ID, (1,)), (USER, (1,))],
    ),
    (4, "10.0.0.4", "", ("10.0.0.4", None), [(BY_IP, ("10.0.0.4",)), (BY_ID, (4,))]),
    (4, None, "10.0.0.4", (None, "10.0.0.4"), [(BY_IP, ("10.0.0.4",)), (BY_ID, (4,))]),
    (
        5,
        "8.8.4.4",
        "1.1.1.1",
        (None, None),
        [(BY_IP, ("8.8.4.4",)), (BY_IP, ("1.1.1.1",)), (BY_ID, (5,)), (USER, (2,))],
    ),
    (999, "8.8.4.4", None, (None, None), [(BY_IP, ("8.8.4.4",)), (BY_ID, (999,))]),
    (999, None, None, (None, None), [(BY_ID, (999,))]),
    (3, "", None, (None, None), [(BY_ID, (3,))]),
]


@pytest.mark.parametrize(("device_id", "src_ip", "dst_ip", "expected", "statements"), CASES)
def test_resolve_firewall_event_endpoint_labels_on_sqlite(
    db, device_id, src_ip, dst_ip, expected, statements
) -> None:
    captured: list[tuple[str, tuple]] = []

    def _capture(conn, cursor, statement, parameters, context, executemany) -> None:
        captured.append((statement, tuple(parameters)))

    event.listen(engine, "before_cursor_execute", _capture)
    try:
        labels = _resolve_firewall_event_endpoint_labels(
            db, device_id=device_id, src_ip=src_ip, dst_ip=dst_ip
        )
    finally:
        event.remove(engine, "before_cursor_execute", _capture)

    assert labels == expected
    assert len(captured) == len(statements)
    for (statement, parameters), (marker, expected_parameters) in zip(
        captured, statements, strict=True
    ):
        assert marker in statement
        assert parameters[: len(expected_parameters)] == expected_parameters
