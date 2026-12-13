"""Work-hours aggregates: operator/team keys, falsy operator ids and lookup query plan (R806)."""

import re
from datetime import datetime

import test_operazioni_analytics as existing
from sqlalchemy import event
from test_operazioni_analytics_characterization import database as database
from test_operazioni_analytics_characterization import driver as driver

from app.models.application_user import ApplicationUser
from app.modules.operazioni.models.activities import ActivityCatalog
from app.modules.operazioni.models.organizational import Team
from app.modules.operazioni.routes import analytics


def _work_hours_with_tables(session):
    tables: list[str] = []

    def capture(connection, cursor, statement, parameters, context, executemany):
        if statement.startswith("SELECT"):
            tables.append(re.search(r"\bFROM (\w+)", statement).group(1))

    event.listen(existing.engine, "before_cursor_execute", capture)
    try:
        result = analytics.work_hours_analytics(None, session, "2026-01-01", "2026-12-31", "month")
    finally:
        event.remove(existing.engine, "before_cursor_execute", capture)
    return result, tables


def _user(session, user_id: int | None, username: str, first: str, last: str) -> ApplicationUser:
    user = ApplicationUser(
        id=user_id,
        username=username,
        email=f"{username}@example.local",
        password_hash="not-used-by-direct-route-tests",
        role="viewer",
        is_active=True,
        module_operazioni=True,
    )
    user.first_name = first
    user.last_name = last
    session.add(user)
    session.flush()
    return user


def test_operator_and_team_aggregates_skip_falsy_operator_ids(database, driver):
    driver.first_name = "Anna"
    driver.last_name = "Verdi"
    other = _user(database, None, "r806-other", "Bruno", "Neri")
    zero = _user(database, 0, "r806-zero", "Zero", "Id")
    verde = ActivityCatalog(code="R806-VERDE", name="Sfalcio", category="verde")
    plain = ActivityCatalog(code="R806-PLAIN", name="Varie", category=None)
    north = Team(code="R806-N", name="Squadra Nord")
    south = Team(code="R806-S", name="Squadra Sud")
    database.add_all([verde, plain, north, south])
    database.flush()
    base = datetime(2026, 4, 2, 8)
    existing._make_activity(database, verde, driver.id, base, 120, team_id=north.id)
    existing._make_activity(
        database, verde, other.id, base.replace(day=3), 60, 90, team_id=north.id
    )
    existing._make_activity(database, plain, other.id, base.replace(month=5), 30, team_id=south.id)
    existing._make_activity(database, plain, zero.id, base.replace(day=4), 60, team_id=south.id)
    existing._make_activity(database, plain, other.id, base.replace(day=5), 6)
    database.flush()

    result, tables = _work_hours_with_tables(database)

    assert tables == ["operator_activity", "application_users", "team", "activity_catalog"]
    assert [(p.period, p.value) for p in result.time_series] == [("2026-04", 4.6), ("2026-05", 0.5)]
    assert [
        (item.operator_id, item.operator_name, item.total_hours, item.activity_count)
        for item in result.top_operators
    ] == [(str(other.id), "Bruno Neri", 2.1, 3), (str(driver.id), "Anna Verdi", 2.0, 1)]
    assert [
        (item.team_id, item.team_name, item.total_hours, item.operator_count)
        for item in result.by_team
    ] == [(str(north.id), "Squadra Nord", 3.5, 2), (str(south.id), "Squadra Sud", 1.5, 1)]
    assert [
        (item.category, item.total_hours, item.activity_count) for item in result.by_category
    ] == [
        ("verde", 3.5, 2),
        ("Non categorizzato", 1.6, 3),
    ]
    assert result.total_hours == 5.1
    assert result.avg_hours_per_operator == 2.5


def test_only_falsy_operator_ids_yield_zero_average_and_no_user_lookup(database):
    zero = _user(database, 0, "r806-zero-only", "Zero", "Id")
    catalog = ActivityCatalog(code="R806-ONLY", name="Varie", category="verde")
    database.add(catalog)
    database.flush()
    existing._make_activity(database, catalog, zero.id, datetime(2026, 6, 1, 8), 45)
    database.flush()

    result, tables = _work_hours_with_tables(database)

    assert tables == ["operator_activity", "activity_catalog"]
    assert result.top_operators == []
    assert result.by_team == []
    assert [
        (item.category, item.total_hours, item.activity_count) for item in result.by_category
    ] == [("verde", 0.8, 1)]
    assert result.total_hours == 0.8
    assert result.avg_hours_per_operator == 0
