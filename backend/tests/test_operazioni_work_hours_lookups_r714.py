"""Work-hours lookup queries: one IN query per referenced table, none for empty id sets."""

import re
from datetime import datetime

import pytest
import test_operazioni_analytics as existing
from sqlalchemy import event
from test_operazioni_analytics_characterization import database as database
from test_operazioni_analytics_characterization import driver as driver

from app.modules.operazioni.models.activities import ActivityCatalog
from app.modules.operazioni.models.organizational import Team
from app.modules.operazioni.routes import analytics

LOOKUP_TABLES = ("application_users", "team", "activity_catalog")


def _work_hours_with_selects(session):
    statements: list[str] = []

    def capture(connection, cursor, statement, parameters, context, executemany):
        if statement.startswith("SELECT"):
            statements.append(statement)

    event.listen(existing.engine, "before_cursor_execute", capture)
    try:
        result = analytics.work_hours_analytics(None, session, "2026-01-01", "2026-12-31", "month")
    finally:
        event.remove(existing.engine, "before_cursor_execute", capture)
    return result, statements


def _lookup_counts(statements: list[str]) -> dict[str, int]:
    return {
        table: sum(1 for statement in statements if re.search(rf"\bFROM {table}\b", statement))
        for table in LOOKUP_TABLES
    }


def test_empty_period_issues_only_the_activity_query(database):
    result, statements = _work_hours_with_selects(database)

    assert len(statements) == 1
    assert "FROM operator_activity" in statements[0]
    assert _lookup_counts(statements) == {table: 0 for table in LOOKUP_TABLES}
    assert result.top_operators == []
    assert result.by_team == []
    assert result.by_category == []
    assert result.total_hours == 0
    assert result.avg_hours_per_operator == 0


@pytest.mark.parametrize(
    ("with_team", "expected_lookups"),
    [
        (True, {"application_users": 1, "team": 1, "activity_catalog": 1}),
        (False, {"application_users": 1, "team": 0, "activity_catalog": 1}),
    ],
)
def test_referenced_rows_are_loaded_once_per_table(database, driver, with_team, expected_lookups):
    driver.first_name = "Anna"
    driver.last_name = "Verdi"
    catalog = ActivityCatalog(code="R714-CAT", name="Sfalcio", category="verde")
    team = Team(code="R714-TEAM", name="Squadra Nord")
    database.add_all([catalog, team])
    database.flush()
    team_id = team.id if with_team else None
    base = datetime(2026, 4, 2, 8)
    existing._make_activity(database, catalog, driver.id, base, 90, team_id=team_id)
    existing._make_activity(database, catalog, driver.id, base.replace(day=3), 30, team_id=team_id)
    database.flush()

    result, statements = _work_hours_with_selects(database)

    assert _lookup_counts(statements) == expected_lookups
    assert [
        (item.operator_id, item.operator_name, item.total_hours, item.activity_count)
        for item in result.top_operators
    ] == [(str(driver.id), "Anna Verdi", 2.0, 2)]
    assert [
        (item.category, item.total_hours, item.activity_count) for item in result.by_category
    ] == [("verde", 2.0, 2)]
    expected_teams = [(str(team.id), "Squadra Nord", 2.0, 1)] if with_team else []
    assert [
        (item.team_id, item.team_name, item.total_hours, item.operator_count)
        for item in result.by_team
    ] == expected_teams
    assert result.total_hours == 2.0
    assert result.avg_hours_per_operator == 2.0
