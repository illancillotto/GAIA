"""R902 characterization of ``upsert_network_firewall`` on synthetic SQLite.

Pins the matching query (vendor + name/management_ip/serial), the created and updated
field values (None vs empty string, overwrite only with truthy values), the metadata
merge/normalization, the status/last_seen_at refresh, the single flush and no commit.
No real Sophos firewall or network is involved: only synthetic in-memory rows.
"""

from datetime import datetime

import pytest
from sqlalchemy import create_engine, event, func, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.datetime_compat import UTC
from app.db.base import Base
from app.modules.network import sophos
from app.modules.network.models import NetworkFirewall
from app.modules.network.sophos import upsert_network_firewall

FROZEN_NOW = datetime(2026, 10, 28, 9, 30, tzinfo=UTC)
SEEN_NAIVE = datetime(2026, 10, 27, 8, 15)
SEEN_AWARE = datetime(2026, 10, 27, 8, 15, tzinfo=UTC)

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


@pytest.fixture()
def db(monkeypatch):
    monkeypatch.setattr(sophos, "datetime", _FrozenDatetime)
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    session = TestingSessionLocal()
    calls = {"flush": 0, "commit": 0}
    original_flush = session.flush

    def counting_flush(*args, **kwargs):
        calls["flush"] += 1
        return original_flush(*args, **kwargs)

    def forbidden_commit():
        calls["commit"] += 1

    monkeypatch.setattr(session, "flush", counting_flush)
    monkeypatch.setattr(session, "commit", forbidden_commit)
    session.calls = calls
    try:
        yield session
    finally:
        session.close()


def _seed(db, **overrides) -> NetworkFirewall:
    values = {
        "vendor": "Sophos",
        "name": "fw-old",
        "management_ip": "10.0.0.1",
        "model_name": "XGS-old",
        "serial_number": "SN-OLD",
        "metadata_sources": None,
        "status": "offline",
        "last_seen_at": datetime(2026, 1, 1, tzinfo=UTC),
    }
    values.update(overrides)
    firewall = NetworkFirewall(**values)
    db.add(firewall)
    db.flush()
    db.calls["flush"] = 0
    return firewall


def _snapshot(firewall: NetworkFirewall) -> dict:
    return {
        "vendor": firewall.vendor,
        "name": firewall.name,
        "management_ip": firewall.management_ip,
        "model_name": firewall.model_name,
        "serial_number": firewall.serial_number,
        "metadata_sources": firewall.metadata_sources,
        "status": firewall.status,
        "last_seen_at": firewall.last_seen_at,
    }


CREATE_CASES = [
    pytest.param(
        {
            "name": "fw-1",
            "management_ip": "10.0.0.9",
            "model_name": "XGS87",
            "serial_number": "SN-9",
            "metadata_sources": {"parser": "sophos", "ingest": "syslog"},
            "seen_at": SEEN_NAIVE,
        },
        {
            "vendor": "Sophos",
            "name": "fw-1",
            "management_ip": "10.0.0.9",
            "model_name": "XGS87",
            "serial_number": "SN-9",
            "metadata_sources": '{"ingest": "syslog", "parser": "sophos"}',
            "status": "online",
            "last_seen_at": SEEN_AWARE,
        },
        id="all-fields-naive-seen-at-coerced-to-utc",
    ),
    pytest.param(
        {"name": "fw-2"},
        {
            "vendor": "Sophos",
            "name": "fw-2",
            "management_ip": None,
            "model_name": None,
            "serial_number": None,
            "metadata_sources": None,
            "status": "online",
            "last_seen_at": FROZEN_NOW,
        },
        id="only-name-defaults-and-now",
    ),
    pytest.param(
        {
            "name": "",
            "management_ip": "",
            "model_name": "",
            "serial_number": "",
            "metadata_sources": {},
            "seen_at": SEEN_AWARE,
        },
        {
            "vendor": "Sophos",
            "name": "",
            "management_ip": "",
            "model_name": "",
            "serial_number": "",
            "metadata_sources": None,
            "status": "online",
            "last_seen_at": SEEN_AWARE,
        },
        id="empty-strings-are-stored-as-given-empty-metadata-is-none",
    ),
]


@pytest.mark.parametrize(("kwargs", "expected"), CREATE_CASES)
def test_upsert_creates_firewall_when_nothing_matches(db, kwargs, expected):
    firewall = upsert_network_firewall(db, vendor="Sophos", **kwargs)

    assert firewall.id is not None
    assert _snapshot(firewall) == expected
    assert db.scalar(select(func.count(NetworkFirewall.id))) == 1
    assert db.calls == {"flush": 1, "commit": 0}


MATCH_CASES = [
    pytest.param({"name": "fw-old"}, True, id="same-name"),
    pytest.param({"name": "other", "management_ip": "10.0.0.1"}, True, id="same-management-ip"),
    pytest.param({"name": "other", "serial_number": "SN-OLD"}, True, id="same-serial"),
    pytest.param(
        {"name": "other", "management_ip": "10.9.9.9", "serial_number": "SN-X"},
        False,
        id="no-key-matches",
    ),
    pytest.param({"name": "fw-old", "vendor": "Fortinet"}, False, id="other-vendor-same-name"),
    pytest.param(
        {"name": "", "management_ip": "", "serial_number": ""},
        False,
        id="empty-keys-ignored-for-ip-and-serial",
    ),
]


@pytest.mark.parametrize(("kwargs", "matches"), MATCH_CASES)
def test_upsert_matches_existing_firewall_by_vendor_and_any_key(db, kwargs, matches):
    existing = _seed(db)
    call = {"vendor": "Sophos", **kwargs}

    firewall = upsert_network_firewall(db, **call)

    assert (firewall.id == existing.id) is matches
    assert db.scalar(select(func.count(NetworkFirewall.id))) == (1 if matches else 2)
    assert db.calls == {"flush": 1, "commit": 0}


UPDATE_FIELD_CASES = [
    pytest.param(
        {
            "name": "fw-new",
            "management_ip": "10.0.0.1",
            "model_name": "XGS-new",
            "serial_number": "SN-NEW",
        },
        {
            "name": "fw-new",
            "management_ip": "10.0.0.1",
            "model_name": "XGS-new",
            "serial_number": "SN-NEW",
        },
        id="truthy-values-overwrite",
    ),
    pytest.param(
        {"name": "fw-old"},
        {
            "name": "fw-old",
            "management_ip": "10.0.0.1",
            "model_name": "XGS-old",
            "serial_number": "SN-OLD",
        },
        id="none-values-keep-existing",
    ),
    pytest.param(
        {"name": "", "management_ip": "10.0.0.1", "model_name": "", "serial_number": ""},
        {
            "name": "fw-old",
            "management_ip": "10.0.0.1",
            "model_name": "XGS-old",
            "serial_number": "SN-OLD",
        },
        id="empty-strings-keep-existing",
    ),
    pytest.param(
        {"name": "renamed", "serial_number": "SN-OLD", "model_name": " "},
        {
            "name": "renamed",
            "management_ip": "10.0.0.1",
            "model_name": " ",
            "serial_number": "SN-OLD",
        },
        id="whitespace-is-truthy-and-overwrites",
    ),
]


@pytest.mark.parametrize(("kwargs", "expected_fields"), UPDATE_FIELD_CASES)
def test_upsert_updates_only_truthy_fields_and_refreshes_status(db, kwargs, expected_fields):
    existing = _seed(db)

    firewall = upsert_network_firewall(db, vendor="Sophos", seen_at=SEEN_NAIVE, **kwargs)

    assert firewall is existing
    assert _snapshot(firewall) == {
        "vendor": "Sophos",
        **expected_fields,
        "metadata_sources": None,
        "status": "online",
        "last_seen_at": SEEN_AWARE,
    }
    assert db.calls == {"flush": 1, "commit": 0}


def test_upsert_update_without_seen_at_uses_now(db):
    _seed(db)

    firewall = upsert_network_firewall(db, vendor="Sophos", name="fw-old")

    assert firewall.last_seen_at == FROZEN_NOW


METADATA_CASES = [
    pytest.param(None, None, None, id="none-stored-none-given"),
    pytest.param(None, {}, None, id="none-stored-empty-given"),
    pytest.param(None, {"snmp": "c"}, '{"snmp": "c"}', id="none-stored-new-given"),
    pytest.param('{"a": 1}', {"b": 2}, '{"a": 1, "b": 2}', id="merge-keeps-old-keys"),
    pytest.param('{"a": 1, "b": 1}', {"b": 2}, '{"a": 1, "b": 2}', id="merge-overwrites-same-key"),
    pytest.param('{"b":1,"a":2}', None, '{"a": 2, "b": 1}', id="stored-dict-is-renormalized"),
    pytest.param("not-json", None, "not-json", id="invalid-stored-kept-without-new"),
    pytest.param("not-json", {"x": 1}, '{"x": 1}', id="invalid-stored-replaced-by-new"),
    pytest.param("[1, 2]", {}, "[1, 2]", id="non-dict-stored-kept-without-new"),
    pytest.param("{}", None, "{}", id="empty-dict-stored-kept"),
    pytest.param("", None, "", id="empty-string-stored-kept"),
]


@pytest.mark.parametrize(("stored", "given", "expected"), METADATA_CASES)
def test_upsert_merges_metadata_sources(db, stored, given, expected):
    _seed(db, metadata_sources=stored)

    firewall = upsert_network_firewall(db, vendor="Sophos", name="fw-old", metadata_sources=given)

    assert firewall.metadata_sources == expected
    assert db.calls == {"flush": 1, "commit": 0}


def test_upsert_update_emits_one_update_with_only_changed_columns(db):
    _seed(db, metadata_sources='{"a": 1}')
    statements: list[tuple[str, tuple]] = []

    def capture(conn, cursor, statement, parameters, context, executemany):
        statements.append((statement, parameters))

    event.listen(engine, "before_cursor_execute", capture)
    try:
        upsert_network_firewall(
            db,
            vendor="Sophos",
            name="fw-old",
            management_ip="",
            model_name="XGS-new",
            metadata_sources={"a": 1},
            seen_at=SEEN_AWARE,
        )
    finally:
        event.remove(engine, "before_cursor_execute", capture)

    assert len(statements) == 2
    select_sql, select_params = statements[0]
    assert select_sql.startswith("SELECT network_firewalls.id")
    assert "WHERE network_firewalls.vendor = ? AND network_firewalls.name = ?" in select_sql
    assert "management_ip" not in select_sql.split("WHERE", 1)[1]
    assert select_params == ("Sophos", "fw-old")
    update_sql, update_params = statements[1]
    assert update_sql.startswith(
        "UPDATE network_firewalls SET model_name=?, status=?, last_seen_at=?, updated_at="
    )
    assert update_params[:2] == ("XGS-new", "online")


def test_upsert_create_emits_select_with_all_keys_then_insert(db):
    statements: list[tuple[str, tuple]] = []

    def capture(conn, cursor, statement, parameters, context, executemany):
        statements.append((statement, parameters))

    event.listen(engine, "before_cursor_execute", capture)
    try:
        upsert_network_firewall(
            db,
            vendor="Sophos",
            name="fw-1",
            management_ip="10.0.0.9",
            serial_number="SN-9",
            metadata_sources={"ingest": "snmp"},
            seen_at=SEEN_AWARE,
        )
    finally:
        event.remove(engine, "before_cursor_execute", capture)

    assert len(statements) == 2
    select_sql, select_params = statements[0]
    assert (
        "WHERE network_firewalls.vendor = ? AND (network_firewalls.name = ? "
        "OR network_firewalls.management_ip = ? OR network_firewalls.serial_number = ?)"
    ) in select_sql
    assert select_params == ("Sophos", "fw-1", "10.0.0.9", "SN-9")
    insert_sql, insert_params = statements[1]
    assert insert_sql.startswith(
        "INSERT INTO network_firewalls (vendor, name, model_name, serial_number, management_ip, "
        "status, metadata_sources, last_seen_at)"
    )
    assert insert_params[:7] == (
        "Sophos",
        "fw-1",
        None,
        "SN-9",
        "10.0.0.9",
        "online",
        '{"ingest": "snmp"}',
    )


# --- Full-file coverage of sophos.py helpers and residual ingest branches (D-NW1) ---


@pytest.fixture()
def plain_db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.mark.parametrize(
    ("value", "expected"),
    [(None, None), ("  ", None), (" x ", "x")],
)
def test_safe_text(value, expected):
    assert sophos._safe_text(value) == expected


@pytest.mark.parametrize(
    ("message", "expected"),
    [
        ('a="b c" d=e', {"a": "b c", "d": "e"}),
        ("q='x y'", {"q": "x y"}),
        ('k="ab\\"', {"k": "ab\\"}),
    ],
)
def test_parse_sophos_syslog_message_quotes_and_unclosed_fallback(message, expected):
    assert sophos.parse_sophos_syslog_message(message) == expected


@pytest.mark.parametrize(
    ("message", "expected"),
    [
        ("   ", ("", None)),
        ("<13>fw01 log_type=Event", ("log_type=Event", "<13>fw01")),
        ("log_type=Event x=1", ("log_type=Event x=1", None)),
        ("<13>Oct 27 08:15:00 fw01 hello world", ("hello world", "fw01")),
        ("<13>2026-10-27T08:15:00Z fw02 body text", ("body text", "fw02")),
        ("single", ("single", None)),
    ],
)
def test_strip_syslog_prefix(message, expected):
    assert sophos.strip_syslog_prefix(message) == expected


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("Emergency", "critical"),
        ("error", "danger"),
        (" WARN ", "warning"),
        ("warning", "warning"),
        ("notice", "info"),
        (None, "info"),
    ],
)
def test_normalize_severity(value, expected):
    assert sophos._normalize_severity(value) == expected


def test_find_network_device_id_without_candidates_returns_none(plain_db):
    assert sophos._find_network_device_id(plain_db, src_ip=None, dst_ip="") is None


def test_ingest_vpn_window_skips_untagged_recent_events_and_reuses_open_alerts(plain_db):
    observed = datetime(2026, 10, 27, 8, 0, tzinfo=UTC)
    plain = 'device_name="XGS87" log_type="Event" priority="Info" message="plain"'
    plain_event = sophos.ingest_sophos_syslog(plain_db, message=plain, observed_at=observed)
    vpn = (
        'device_name="XGS87" log_type="Web Server" log_component="HTTPS" priority="Info" '
        'domain=api.nordvpn.com url=https://api.nordvpn.com/v1/servers message="Allowed HTTPS"'
    )
    for _ in range(3):
        sophos.ingest_sophos_syslog(plain_db, message=vpn, observed_at=observed)
    danger = 'device_name="XGS87" log_type="Firewall" priority="Error" message="Blocked"'
    for _ in range(2):
        sophos.ingest_sophos_syslog(plain_db, message=danger, observed_at=observed)

    alerts = plain_db.scalars(select(sophos.NetworkAlert).order_by(sophos.NetworkAlert.id)).all()
    assert [(alert.alert_type, alert.title) for alert in alerts] == [
        ("VPN_BYPASS_SUSPECTED", "Possibile bypass blocchi rete"),
        ("FIREWALL_EVENT", "Evento firewall danger: firewall"),
    ]
    assert plain_event.firewall_id is not None


def test_list_network_firewall_events_filters_by_severity(plain_db):
    observed = datetime(2026, 10, 27, 8, 0, tzinfo=UTC)
    for priority in ("Info", "Error", "Info"):
        sophos.ingest_sophos_syslog(
            plain_db,
            message=f'device_name="XGS87" log_type="Event" priority="{priority}" message="m"',
            observed_at=observed,
        )
    firewall = sophos.list_network_firewalls(plain_db)[0]

    info = sophos.list_network_firewall_events(plain_db, firewall_id=firewall.id, severity="info")
    everything = sophos.list_network_firewall_events(plain_db, firewall_id=firewall.id, limit=2)

    assert [event.severity for event in info] == ["info", "info"]
    assert [event.id for event in everything] == [3, 2]
