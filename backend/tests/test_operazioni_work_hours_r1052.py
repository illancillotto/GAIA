"""Work-hours aggregates: period keys, falsy operator ids, totals and lookup order (R1052)."""

import re
from datetime import datetime

import pytest
import test_operazioni_analytics as existing
from sqlalchemy import event
from test_operazioni_analytics_characterization import database as database
from test_operazioni_analytics_characterization import driver as driver

from app.models.application_user import ApplicationUser
from app.modules.operazioni.models.activities import ActivityCatalog
from app.modules.operazioni.models.organizational import Team
from app.modules.operazioni.routes import analytics

# operator "zero" has the falsy id 0: counted in totals, skipped per operator.
# (operator, team, category, started_at, declared, calculated, status)
ROWS = [
    ("anna", "nord", "verde", datetime(2026, 3, 30, 8), 5, None, "submitted"),
    ("bruno", "sud", "idraulica", datetime(2026, 3, 31, 8), 5, None, "approved"),
    ("zero", "sud", "verde", datetime(2026, 4, 1, 8), 5, None, "under_review"),
    ("anna", None, None, datetime(2026, 4, 1, 9), 50, 5, "submitted"),
    ("bruno", "nord", None, datetime(2026, 4, 6, 8), 12, None, "submitted"),
    ("carla", "nord", "idraulica", datetime(2026, 4, 6, 9), 1, None, "draft"),
]

CASES = [
    pytest.param(
        "day",
        [("2026-03-30", 0.1), ("2026-03-31", 0.1), ("2026-04-01", 0.2), ("2026-04-06", 0.2)],
        id="day",
    ),
    pytest.param("week", [("2026-W14", 0.3), ("2026-W15", 0.2)], id="week"),
    pytest.param("month", [("2026-03", 0.2), ("2026-04", 0.4)], id="month"),
]


def _work_hours_with_tables(session, granularity):
    tables: list[str] = []

    def capture(connection, cursor, statement, parameters, context, executemany):
        if statement.startswith("SELECT"):
            tables.append(re.search(r"\bFROM (\w+)", statement).group(1))

    event.listen(existing.engine, "before_cursor_execute", capture)
    try:
        result = analytics.work_hours_analytics(
            None, session, "2026-01-01", "2026-12-31", granularity
        )
    finally:
        event.remove(existing.engine, "before_cursor_execute", capture)
    return result, tables


def _seed(session, driver):
    driver.first_name = "Anna"
    driver.last_name = "Rossi"
    users = {"anna": driver}
    for key, first, user_id in (
        ("bruno", "Bruno", None),
        ("carla", "Carla", None),
        ("zero", "Zero", 0),
    ):
        user = ApplicationUser(
            id=user_id,
            username=f"r1052-{key}",
            email=f"r1052-{key}@example.local",
            password_hash="not-used-by-direct-route-tests",
            role="viewer",
            is_active=True,
            module_operazioni=True,
        )
        user.first_name = first
        user.last_name = "Test"
        users[key] = user
    teams = {"nord": Team(code="R1052-N", name="Nord"), "sud": Team(code="R1052-S", name="Sud")}
    catalogs = {
        "verde": ActivityCatalog(code="R1052-V", name="Sfalcio", category="verde"),
        "idraulica": ActivityCatalog(code="R1052-I", name="Canali", category="idraulica"),
        None: ActivityCatalog(code="R1052-X", name="Varie", category=None),
    }
    session.add_all([*users.values(), *teams.values(), *catalogs.values()])
    session.flush()
    for operator, team, category, started_at, declared, calculated, status in ROWS:
        existing._make_activity(
            session,
            catalogs[category],
            users[operator].id,
            started_at,
            declared,
            calculated,
            team_id=teams[team].id if team else None,
            status=status,
        )
    session.flush()
    return users, teams


@pytest.mark.parametrize(("granularity", "expected_series"), CASES)
def test_work_hours_aggregates_by_period_operator_team_and_category(
    database, driver, granularity, expected_series
):
    users, teams = _seed(database, driver)

    result, tables = _work_hours_with_tables(database, granularity)

    assert tables == ["operator_activity", "application_users", "team", "activity_catalog"]
    assert [(p.period, p.value) for p in result.time_series] == expected_series
    assert [
        (item.operator_id, item.operator_name, item.total_hours, item.activity_count)
        for item in result.top_operators
    ] == [
        (str(users["bruno"].id), "Bruno Test", 0.3, 2),
        (str(users["anna"].id), "Anna Rossi", 0.2, 2),
    ]
    assert [
        (item.team_id, item.team_name, item.total_hours, item.operator_count)
        for item in result.by_team
    ] == [
        (str(teams["nord"].id), "Nord", 0.3, 2),
        (str(teams["sud"].id), "Sud", 0.2, 1),
    ]
    assert [
        (item.category, item.total_hours, item.activity_count) for item in result.by_category
    ] == [
        ("Non categorizzato", 0.3, 2),
        ("verde", 0.2, 2),
        ("idraulica", 0.1, 1),
    ]
    assert result.total_hours == 0.5
    assert result.avg_hours_per_operator == 0.3


@pytest.mark.parametrize("granularity", ["day", "week", "month"])
def test_work_hours_without_activities_is_empty(database, granularity):
    result, tables = _work_hours_with_tables(database, granularity)

    assert tables == ["operator_activity"]
    assert result.time_series == []
    assert result.top_operators == []
    assert result.by_team == []
    assert result.by_category == []
    assert result.total_hours == 0.0
    assert result.avg_hours_per_operator == 0.0
