from __future__ import annotations

from datetime import datetime
from types import SimpleNamespace
from typing import Any
from uuid import UUID

import pytest

from app.models.application_user import ApplicationUser
from app.modules.wiki.services import tool_registry_operazioni_workflow as workflow

USER = ApplicationUser(id=1, username="r845", email="r845@example.test", password_hash="x")
ROW_ID = UUID("00000000-0000-4000-8000-000000000845")
CATALOG_ID = UUID("00000000-0000-4000-8000-000000000846")
VEHICLE_ID = UUID("00000000-0000-4000-8000-000000000847")
T1 = datetime(2026, 10, 3, 7, 45)
QUESTION = f"dettaglio attività {ROW_ID}"


class _MapSession:
    """Fake session: `get` returns the configured row and records model/ident order."""

    def __init__(self, rows: dict[tuple[str, object], object]) -> None:
        self.rows = rows
        self.calls: list[tuple[str, object]] = []

    def get(self, model: type, ident: object) -> object | None:
        self.calls.append((model.__name__, ident))
        return self.rows.get((model.__name__, ident))


def _activity() -> SimpleNamespace:
    return SimpleNamespace(
        id=ROW_ID,
        activity_catalog_id=CATALOG_ID,
        operator_user_id=9,
        team_id=None,
        vehicle_id=VEHICLE_ID,
        vehicle_usage_session_id=None,
        status="submitted",
        started_at=T1,
        ended_at=None,
        duration_minutes_declared=None,
        duration_minutes_calculated=None,
        text_note=None,
        submitted_at=None,
        reviewed_by_user_id=None,
        reviewed_at=None,
        review_outcome="",
        review_note=None,
        server_received_at=None,
    )


# The activity references a vehicle id whose row is missing: the payload keeps the
# id with empty code/name and the answer falls back to `n/d`, never to the id.
ACTIVITY_CASES = [
    (
        {("ApplicationUser", 9): SimpleNamespace(username="luca.bianchi")},
        (
            f"Lookup attività Operazioni: Attività ({CATALOG_ID}), stato submitted, "
            "operatore luca.bianchi, mezzo n/d, review non presente."
        ),
        f"Activity {ROW_ID}, catalog {CATALOG_ID}, status submitted, operator luca.bianchi.",
        {
            "activity_catalog_code": None,
            "activity_catalog_name": None,
            "activity_category": None,
            "operator_username": "luca.bianchi",
        },
    ),
    (
        {
            ("ActivityCatalog", CATALOG_ID): SimpleNamespace(
                code="CAT-845", name="Spurgo", category="canali"
            )
        },
        (
            "Lookup attività Operazioni: Spurgo (CAT-845), stato submitted, "
            "operatore 9, mezzo n/d, review non presente."
        ),
        f"Activity {ROW_ID}, catalog CAT-845, status submitted, operator 9.",
        {
            "activity_catalog_code": "CAT-845",
            "activity_catalog_name": "Spurgo",
            "activity_category": "canali",
            "operator_username": None,
        },
    ),
]


@pytest.mark.parametrize(("related", "answer", "excerpt", "variable"), ACTIVITY_CASES)
def test_find_activity_with_missing_vehicle_row(
    related: dict[tuple[str, object], object],
    answer: str,
    excerpt: str,
    variable: dict[str, Any],
) -> None:
    session = _MapSession({("OperatorActivity", ROW_ID): _activity(), **related})

    response = workflow._find_operazioni_activity_by_id(session, USER, QUESTION)

    assert response.answer == answer
    assert response.mode == "live_data"
    assert response.found is True
    assert [call.tool_name for call in response.tool_calls] == ["find_operazioni_activity_by_id"]
    assert len(response.evidences) == 1
    evidence = response.evidences[0]
    assert evidence.label == "Dettaglio attività Operazioni"
    assert evidence.source_key == f"operazioni.activities.{ROW_ID}"
    assert evidence.excerpt == excerpt
    assert list(evidence.payload) == [
        "id",
        "activity_catalog_id",
        "activity_catalog_code",
        "activity_catalog_name",
        "activity_category",
        "operator_user_id",
        "operator_username",
        "team_id",
        "team_name",
        "vehicle_id",
        "vehicle_code",
        "vehicle_name",
        "vehicle_usage_session_id",
        "status",
        "started_at",
        "ended_at",
        "duration_minutes_declared",
        "duration_minutes_calculated",
        "text_note",
        "submitted_at",
        "reviewed_by_user_id",
        "reviewed_by_username",
        "reviewed_at",
        "review_outcome",
        "review_note",
        "server_received_at",
    ]
    assert evidence.payload["activity_catalog_code"] == variable["activity_catalog_code"]
    assert evidence.payload["activity_catalog_name"] == variable["activity_catalog_name"]
    assert evidence.payload["activity_category"] == variable["activity_category"]
    assert evidence.payload["operator_username"] == variable["operator_username"]
    assert evidence.payload["vehicle_id"] == str(VEHICLE_ID)
    assert evidence.payload["vehicle_code"] is None
    assert evidence.payload["vehicle_name"] is None
    assert evidence.payload["review_outcome"] == ""
    assert session.calls == [
        ("OperatorActivity", ROW_ID),
        ("ActivityCatalog", CATALOG_ID),
        ("Vehicle", VEHICLE_ID),
        ("ApplicationUser", 9),
    ]
