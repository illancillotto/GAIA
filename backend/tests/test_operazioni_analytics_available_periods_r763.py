"""Characterization of ``available_periods`` month and quarter boundaries (R763)."""

from datetime import date, datetime

import pytest

from app.modules.operazioni.routes import analytics


class _Result:
    def __init__(self, rows: list) -> None:
        self._rows = rows

    def all(self) -> list:
        return self._rows


class _FakeDb:
    """Return one prepared row list per ``scalars`` call and record the statements."""

    def __init__(self, *row_lists: list) -> None:
        self._row_lists = list(row_lists)
        self.statements: list[str] = []

    def scalars(self, statement) -> _Result:
        self.statements.append(str(statement))
        return _Result(self._row_lists.pop(0))


def _assert_three_source_queries(db: _FakeDb) -> None:
    assert len(db.statements) == 3
    assert "vehicle_fuel_log.fueled_at" in db.statements[0]
    assert "vehicle_usage_session.started_at" in db.statements[1]
    assert "operator_activity.started_at" in db.statements[2]


@pytest.mark.parametrize(
    "row_lists",
    [([], [], []), ([None], [None, None], [None])],
    ids=["no_rows", "only_null_dates"],
)
def test_available_periods_without_dated_rows_returns_empty_lists(row_lists: tuple) -> None:
    db = _FakeDb(*row_lists)

    assert analytics.available_periods(None, db) == {"years": [], "quarters": [], "months": []}
    _assert_three_source_queries(db)


MONTH_END_2024 = [
    "2024-01-31",
    "2024-02-29",
    "2024-03-31",
    "2024-04-30",
    "2024-05-31",
    "2024-06-30",
    "2024-07-31",
    "2024-08-31",
    "2024-09-30",
    "2024-10-31",
    "2024-11-30",
    "2024-12-31",
]
MONTH_END_2023 = [
    "2023-01-31",
    "2023-02-28",
    "2023-03-31",
    "2023-04-30",
    "2023-05-31",
    "2023-06-30",
    "2023-07-31",
    "2023-08-31",
    "2023-09-30",
    "2023-10-31",
    "2023-11-30",
    "2023-12-31",
]
LABELS = ["Gen", "Feb", "Mar", "Apr", "Mag", "Giu", "Lug", "Ago", "Set", "Ott", "Nov", "Dic"]


def test_available_periods_full_years_month_and_quarter_boundaries() -> None:
    fuel = [datetime(2024, month, 15, 10) for month in range(1, 13)]
    sessions = [datetime(2023, month, 1) for month in range(1, 7)] + [None]
    activities = [datetime(2023, month, 28, 23, 59) for month in range(7, 13)] + [fuel[0]]
    db = _FakeDb(fuel, sessions, activities)

    periods = analytics.available_periods(None, db)

    _assert_three_source_queries(db)
    assert periods["years"] == [2024, 2023]
    expected_months = [
        {
            "year": year,
            "month": month,
            "label": f"{LABELS[month - 1]} {year}",
            "from_date": date(year, month, 1).isoformat(),
            "to_date": ends[month - 1],
        }
        for year, ends in [(2024, MONTH_END_2024), (2023, MONTH_END_2023)]
        for month in range(12, 0, -1)
    ]
    assert periods["months"] == expected_months
    expected_quarters = [
        {
            "year": year,
            "quarter": quarter,
            "label": f"Q{quarter} {year}",
            "from_date": f"{year}-{first:02d}-01",
            "to_date": f"{year}-{last}",
        }
        for year in [2024, 2023]
        for quarter, first, last in [
            (4, 10, "12-31"),
            (3, 7, "09-30"),
            (2, 4, "06-30"),
            (1, 1, "03-31"),
        ]
    ]
    assert periods["quarters"] == expected_quarters
    assert any(item["to_date"] == "2024-02-29" for item in periods["months"])
