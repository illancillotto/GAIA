from __future__ import annotations

from collections.abc import Callable, Generator
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.models.application_user import ApplicationUser
from app.modules.operazioni.models.vehicles import FleetUnresolvedTransaction
from app.modules.operazioni.routes import dashboard
from app.modules.wiki.schemas import WikiChatResponse
from app.modules.wiki.services import tool_registry_operazioni_workflow as workflow

UUID_TEXT = "123e4567-e89b-12d3-a456-426614174000"
LOOKUP_ID = UUID(UUID_TEXT)
ROW_ID = UUID("00000000-0000-4000-8000-000000000597")
VEHICLE_ID = UUID("00000000-0000-4000-8000-000000000598")
CREATED_AT = datetime(2026, 10, 1, 8, 30, tzinfo=UTC)
RESOLVED_AT = datetime(2026, 10, 2, 9, 45, tzinfo=UTC)
USER = ApplicationUser(id=1, username="r597", email="r597@example.test", password_hash="x")

Handler = Callable[[Any, ApplicationUser, str], WikiChatResponse]


class _NoneSession:
    def __init__(self) -> None:
        self.calls: list[tuple[type, UUID]] = []

    def get(self, model: type, ident: UUID) -> None:
        self.calls.append((model, ident))
        return None


@pytest.fixture
def sqlite_session() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    FleetUnresolvedTransaction.__table__.create(engine)
    session = sessionmaker(bind=engine)()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def _assert_live(
    response: WikiChatResponse,
    *,
    answer: str,
    tool_name: str,
    label: str,
    source_key: str,
    excerpt: str,
    payload: dict[str, Any] | None = None,
) -> None:
    assert response.answer == answer
    assert response.mode == "live_data"
    assert response.found is True
    assert response.sources == []
    assert [call.tool_name for call in response.tool_calls] == [tool_name]
    assert len(response.evidences) == 1
    evidence = response.evidences[0]
    assert evidence.label == label
    assert evidence.source_key == source_key
    assert evidence.excerpt == excerpt
    assert evidence.payload == payload


MATCHER_CASES = [
    ("case", "pratica operazioni", "operazioni", 12),
    ("case_logic", "spiega stato case operazioni", "operazioni", 11),
    ("assignment", "assegnazione mezzo", "assegnazione", 13),
    ("assignment_logic", "spiega stato assegnazione", "assegnazione", 11),
    ("maintenance", "manutenzione tagliando", "manutenzione", 13),
    ("maintenance_logic", "spiega stato manutenzione", "manutenzione", 11),
    ("usage_session", "sessione guida", "sessione", 13),
    ("usage_session_logic", "spiega sessione aperta", "sessione", 11),
    ("activity", "attivita operazioni", "attivita", 13),
    ("activity_logic", "spiega stato attivita", "attivita", 11),
    ("activity_approval", "approvazione attivita", "approvazione", 13),
    ("activity_approval_logic", "spiega decisione approvazione", "approvazione", 11),
    ("fuel_log", "fuel log rifornimento", "rifornimento", 14),
    ("fuel_log_logic", "spiega fuel log incompleto", "rifornimento", 12),
    ("unresolved_transaction", "transazione non risolta", "transazione non risolta", 12),
    (
        "unresolved_transaction_logic",
        "spiega motivo transazione non risolta",
        "transazione non risolta",
        12,
    ),
]


@pytest.mark.parametrize(("suffix", "positive", "domain_only", "score"), MATCHER_CASES)
def test_workflow_matchers_score_and_guards(
    suffix: str, positive: str, domain_only: str, score: int
) -> None:
    matcher = getattr(workflow, f"_match_operazioni_{suffix}")

    assert matcher(f"{positive} {UUID_TEXT}") == score
    assert matcher(positive) == 0
    assert matcher(f"dettaglio {UUID_TEXT}") == 0
    if suffix.endswith("_logic"):
        assert matcher(f"{domain_only} {UUID_TEXT}") == 0


INVALID_UUID_CASES = [
    (
        "_explain_operazioni_case_status",
        "Per spiegare lo stato di un case Operazioni devo ricevere un UUID valido.",
        "explain_operazioni_case_status",
        "Spiegazione case Operazioni non eseguita",
        "operazioni.case.logic.lookup",
        "UUID case non presente nella domanda.",
    ),
    (
        "_explain_operazioni_assignment_status",
        "Per spiegare lo stato di un'assegnazione mezzo Operazioni devo ricevere un UUID valido.",
        "explain_operazioni_assignment_status",
        "Spiegazione assegnazione mezzo non eseguita",
        "operazioni.assignment.logic.lookup",
        "UUID assegnazione non presente nella domanda.",
    ),
    (
        "_explain_operazioni_maintenance_status",
        "Per spiegare lo stato di una manutenzione Operazioni devo ricevere un UUID valido.",
        "explain_operazioni_maintenance_status",
        "Spiegazione manutenzione non eseguita",
        "operazioni.maintenance.logic.lookup",
        "UUID manutenzione non presente nella domanda.",
    ),
    (
        "_explain_operazioni_usage_session_status",
        "Per spiegare lo stato di una sessione d'uso Operazioni devo ricevere un UUID valido.",
        "explain_operazioni_usage_session_status",
        "Spiegazione sessione d'uso non eseguita",
        "operazioni.usage-session.logic.lookup",
        "UUID sessione non presente nella domanda.",
    ),
    (
        "_explain_operazioni_activity_status",
        "Per spiegare lo stato di un'attività Operazioni devo ricevere un UUID valido.",
        "explain_operazioni_activity_status",
        "Spiegazione attività non eseguita",
        "operazioni.activity.logic.lookup",
        "UUID attività non presente nella domanda.",
    ),
    (
        "_explain_operazioni_activity_approval_decision",
        "Per spiegare un'approvazione attività Operazioni devo ricevere un UUID valido.",
        "explain_operazioni_activity_approval_decision",
        "Spiegazione approvazione attività non eseguita",
        "operazioni.activity-approval.logic.lookup",
        "UUID approvazione attività non presente nella domanda.",
    ),
    (
        "_explain_operazioni_fuel_log_status",
        "Per spiegare lo stato di un fuel log Operazioni devo ricevere un UUID valido.",
        "explain_operazioni_fuel_log_status",
        "Spiegazione fuel log non eseguita",
        "operazioni.fuel-log.logic.lookup",
        "UUID fuel log non presente nella domanda.",
    ),
    (
        "_explain_operazioni_unresolved_transaction_reason",
        "Per spiegare una transazione non risolta Operazioni devo ricevere un UUID valido.",
        "explain_operazioni_unresolved_transaction_reason",
        "Spiegazione transazione non risolta non eseguita",
        "operazioni.unresolved-transaction.logic.lookup",
        "UUID transazione non risolta non presente nella domanda.",
    ),
    (
        "_find_operazioni_case_by_id",
        "Per cercare un case Operazioni devo ricevere un UUID valido.",
        "find_operazioni_case_by_id",
        "Lookup case Operazioni non eseguito",
        "operazioni.cases.lookup",
        "UUID case non presente nella domanda.",
    ),
    (
        "_find_operazioni_assignment_by_id",
        "Per cercare un'assegnazione mezzo Operazioni devo ricevere un UUID valido.",
        "find_operazioni_assignment_by_id",
        "Lookup assegnazione mezzo non eseguito",
        "operazioni.assignments.lookup",
        "UUID assegnazione non presente nella domanda.",
    ),
    (
        "_find_operazioni_maintenance_by_id",
        "Per cercare una manutenzione Operazioni devo ricevere un UUID valido.",
        "find_operazioni_maintenance_by_id",
        "Lookup manutenzione non eseguito",
        "operazioni.maintenances.lookup",
        "UUID manutenzione non presente nella domanda.",
    ),
    (
        "_find_operazioni_usage_session_by_id",
        "Per cercare una sessione d'uso Operazioni devo ricevere un UUID valido.",
        "find_operazioni_usage_session_by_id",
        "Lookup sessione d'uso non eseguito",
        "operazioni.usage-sessions.lookup",
        "UUID sessione non presente nella domanda.",
    ),
    (
        "_find_operazioni_activity_by_id",
        "Per cercare un'attività Operazioni devo ricevere un UUID valido.",
        "find_operazioni_activity_by_id",
        "Lookup attività Operazioni non eseguito",
        "operazioni.activities.lookup",
        "UUID attività non presente nella domanda.",
    ),
    (
        "_find_operazioni_activity_approval_by_id",
        "Per cercare un'approvazione attività Operazioni devo ricevere un UUID valido.",
        "find_operazioni_activity_approval_by_id",
        "Lookup approvazione attività non eseguito",
        "operazioni.activity-approvals.lookup",
        "UUID approvazione attività non presente nella domanda.",
    ),
    (
        "_find_operazioni_fuel_log_by_id",
        "Per cercare un fuel log Operazioni devo ricevere un UUID valido.",
        "find_operazioni_fuel_log_by_id",
        "Lookup fuel log non eseguito",
        "operazioni.fuel-logs.lookup",
        "UUID fuel log non presente nella domanda.",
    ),
    (
        "_find_operazioni_unresolved_transaction_by_id",
        "Per cercare una transazione non risolta Operazioni devo ricevere un UUID valido.",
        "find_operazioni_unresolved_transaction_by_id",
        "Lookup transazione non risolta non eseguito",
        "operazioni.unresolved-transactions.lookup",
        "UUID transazione non risolta non presente nella domanda.",
    ),
]


@pytest.mark.parametrize(
    ("handler_name", "answer", "tool_name", "label", "source_key", "excerpt"),
    INVALID_UUID_CASES,
)
def test_workflow_handlers_require_uuid(
    handler_name: str, answer: str, tool_name: str, label: str, source_key: str, excerpt: str
) -> None:
    handler: Handler = getattr(workflow, handler_name)
    session = _NoneSession()

    response = handler(session, USER, "mostrami il dettaglio senza identificativo")

    _assert_live(
        response,
        answer=answer,
        tool_name=tool_name,
        label=label,
        source_key=source_key,
        excerpt=excerpt,
    )
    assert session.calls == []


NOT_FOUND_CASES = [
    (
        "_find_operazioni_assignment_by_id",
        "VehicleAssignment",
        "Non ho trovato nessuna assegnazione mezzo Operazioni con questo identificativo.",
        "find_operazioni_assignment_by_id",
        "Assegnazione mezzo non trovata",
        "operazioni.assignments",
        "Assignment",
    ),
    (
        "_find_operazioni_maintenance_by_id",
        "VehicleMaintenance",
        "Non ho trovato nessuna manutenzione Operazioni con questo identificativo.",
        "find_operazioni_maintenance_by_id",
        "Manutenzione non trovata",
        "operazioni.maintenances",
        "Maintenance",
    ),
    (
        "_find_operazioni_usage_session_by_id",
        "VehicleUsageSession",
        "Non ho trovato nessuna sessione d'uso Operazioni con questo identificativo.",
        "find_operazioni_usage_session_by_id",
        "Sessione d'uso non trovata",
        "operazioni.usage-sessions",
        "Usage session",
    ),
    (
        "_find_operazioni_activity_by_id",
        "OperatorActivity",
        "Non ho trovato nessuna attività Operazioni con questo identificativo.",
        "find_operazioni_activity_by_id",
        "Attività Operazioni non trovata",
        "operazioni.activities",
        "Activity",
    ),
    (
        "_find_operazioni_activity_approval_by_id",
        "ActivityApproval",
        "Non ho trovato nessuna approvazione attività Operazioni con questo identificativo.",
        "find_operazioni_activity_approval_by_id",
        "Approvazione attività non trovata",
        "operazioni.activity-approvals",
        "Activity approval",
    ),
    (
        "_find_operazioni_fuel_log_by_id",
        "VehicleFuelLog",
        "Non ho trovato nessun fuel log Operazioni con questo identificativo.",
        "find_operazioni_fuel_log_by_id",
        "Fuel log non trovato",
        "operazioni.fuel-logs",
        "Fuel log",
    ),
    (
        "_find_operazioni_unresolved_transaction_by_id",
        "FleetUnresolvedTransaction",
        "Non ho trovato nessuna transazione non risolta Operazioni con questo identificativo.",
        "find_operazioni_unresolved_transaction_by_id",
        "Transazione non risolta non trovata",
        "operazioni.unresolved-transactions",
        "Unresolved transaction",
    ),
]


@pytest.mark.parametrize(
    ("handler_name", "model_name", "answer", "tool_name", "label", "key_prefix", "subject"),
    NOT_FOUND_CASES,
)
def test_workflow_finders_report_missing_rows(
    handler_name: str,
    model_name: str,
    answer: str,
    tool_name: str,
    label: str,
    key_prefix: str,
    subject: str,
) -> None:
    handler: Handler = getattr(workflow, handler_name)
    session = _NoneSession()

    response = handler(session, USER, f"dettaglio {UUID_TEXT}")

    _assert_live(
        response,
        answer=answer,
        tool_name=tool_name,
        label=label,
        source_key=f"{key_prefix}.{UUID_TEXT}",
        excerpt=f"{subject} {UUID_TEXT} non presente nel dominio Operazioni.",
    )
    assert [(model.__name__, ident) for model, ident in session.calls] == [(model_name, LOOKUP_ID)]


def test_operazioni_summary_formats_dashboard_payload(monkeypatch: pytest.MonkeyPatch) -> None:
    payload = {
        "vehicles": {"total": 7, "available": 4},
        "activities": {"in_progress": 2, "today_total": 5},
        "cases": {"open": 3},
        "storage": {"percentage_used": 41.26, "alert_level": "ok"},
    }
    calls: list[tuple[ApplicationUser, object]] = []

    def fake_summary(*, current_user: ApplicationUser, db: object) -> dict[str, Any]:
        calls.append((current_user, db))
        return payload

    monkeypatch.setattr(dashboard, "dashboard_summary", fake_summary)
    db = object()

    response = workflow._operazioni_summary(db, USER, "riepilogo operazioni")

    _assert_live(
        response,
        answer=(
            "Dati live Operazioni: 7 mezzi attivi, 4 disponibili, 5 attivita oggi, "
            "2 in corso, 3 pratiche aperte. Storage al 41.3% (livello ok)."
        ),
        tool_name="get_operazioni_dashboard_summary",
        label="Dashboard Operazioni",
        source_key="operazioni.dashboard.summary",
        excerpt="Mezzi totali 7, disponibili 4, attivita in corso 2, pratiche aperte 3.",
        payload=payload,
    )
    assert calls == [(USER, db)]


def _unresolved_row(*, complete: bool) -> FleetUnresolvedTransaction:
    optional = {
        "targa": "AB123CD",
        "identificativo": "ID-9",
        "fueled_at_iso": "2026-09-30T07:15:00",
        "liters": "41.5",
        "total_cost": "73.20",
        "odometer_km": "120345",
        "operator_name": "Mario Rossi",
        "wc_operator_id": "op-17",
        "card_code": "CARD-42",
        "station_name": "Q8 Oristano",
        "notes_extra": "nota",
        "resolved_vehicle_id": VEHICLE_ID,
        "resolved_by_user_id": 5,
        "resolved_at": RESOLVED_AT,
    }
    if not complete:
        optional = dict.fromkeys(optional)
    return FleetUnresolvedTransaction(
        id=ROW_ID,
        import_ref="imp-597",
        status="pending" if not complete else "resolved",
        row_index=3,
        reason_type="vehicle_not_found",
        reason_detail="Targa assente",
        created_at=CREATED_AT,
        **optional,
    )


UNRESOLVED_FOUND_CASES = [
    (
        True,
        (
            "Lookup transazione non risolta Operazioni: stato resolved, motivo vehicle_not_found, "
            "tessera CARD-42, operatore Mario Rossi, rifornimento 2026-09-30T07:15:00."
        ),
        (
            f"Unresolved {ROW_ID}, status resolved, reason_type vehicle_not_found, "
            "card CARD-42, operator Mario Rossi."
        ),
        {
            "targa": "AB123CD",
            "identificativo": "ID-9",
            "fueled_at_iso": "2026-09-30T07:15:00",
            "liters": "41.5",
            "total_cost": "73.20",
            "odometer_km": "120345",
            "operator_name": "Mario Rossi",
            "wc_operator_id": "op-17",
            "card_code": "CARD-42",
            "station_name": "Q8 Oristano",
            "notes_extra": "nota",
            "resolved_vehicle_id": str(VEHICLE_ID),
            "resolved_by_user_id": 5,
            "resolved_at": "2026-10-02T09:45:00",
        },
    ),
    (
        False,
        (
            "Lookup transazione non risolta Operazioni: stato pending, motivo vehicle_not_found, "
            "tessera n/d, operatore n/d, rifornimento n/d."
        ),
        (
            f"Unresolved {ROW_ID}, status pending, reason_type vehicle_not_found, "
            "card n/d, operator n/d."
        ),
        {
            "targa": None,
            "identificativo": None,
            "fueled_at_iso": None,
            "liters": None,
            "total_cost": None,
            "odometer_km": None,
            "operator_name": None,
            "wc_operator_id": None,
            "card_code": None,
            "station_name": None,
            "notes_extra": None,
            "resolved_vehicle_id": None,
            "resolved_by_user_id": None,
            "resolved_at": None,
        },
    ),
]


@pytest.mark.parametrize(("complete", "answer", "excerpt", "optional"), UNRESOLVED_FOUND_CASES)
def test_find_unresolved_transaction_returns_sqlite_row_detail(
    sqlite_session: Session,
    complete: bool,
    answer: str,
    excerpt: str,
    optional: dict[str, Any],
) -> None:
    sqlite_session.add(_unresolved_row(complete=complete))
    sqlite_session.commit()
    sqlite_session.expunge_all()

    response = workflow._find_operazioni_unresolved_transaction_by_id(
        sqlite_session, USER, f"transazione non risolta {ROW_ID}"
    )

    expected_payload = {
        "id": str(ROW_ID),
        "import_ref": "imp-597",
        "status": "resolved" if complete else "pending",
        "row_index": 3,
        "reason_type": "vehicle_not_found",
        "reason_detail": "Targa assente",
        **optional,
        "created_at": "2026-10-01T08:30:00",
    }
    _assert_live(
        response,
        answer=answer,
        tool_name="find_operazioni_unresolved_transaction_by_id",
        label="Dettaglio transazione non risolta Operazioni",
        source_key=f"operazioni.unresolved-transactions.{ROW_ID}",
        excerpt=excerpt,
        payload=expected_payload,
    )
    assert list(response.evidences[0].payload or {}) == list(expected_payload)
    assert response.evidences[0].payload_kind == "operazioni_unresolved_transaction_detail"


def test_find_unresolved_transaction_keeps_empty_strings_as_placeholders(
    sqlite_session: Session,
) -> None:
    row = _unresolved_row(complete=False)
    row.card_code = ""
    row.operator_name = ""
    row.fueled_at_iso = ""
    sqlite_session.add(row)
    sqlite_session.commit()
    sqlite_session.expunge_all()

    response = workflow._find_operazioni_unresolved_transaction_by_id(
        sqlite_session, USER, f"transazione non risolta {ROW_ID}"
    )

    assert response.answer == (
        "Lookup transazione non risolta Operazioni: stato pending, motivo vehicle_not_found, "
        "tessera n/d, operatore n/d, rifornimento n/d."
    )
    assert response.evidences[0].excerpt == (
        f"Unresolved {ROW_ID}, status pending, reason_type vehicle_not_found, "
        "card n/d, operator n/d."
    )
    payload = response.evidences[0].payload or {}
    assert (payload["card_code"], payload["operator_name"], payload["fueled_at_iso"]) == (
        "",
        "",
        "",
    )
