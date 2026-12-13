"""Characterization of explain_operazioni_autodoc_sync_status (R664)."""

from datetime import datetime
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest

from app.models.wc_sync_job import WCSyncJob
from app.modules.wiki.services.logic_catalog import (
    CATALOG_OPERAZIONI_AUTODOC_SYNC_STATUS,
    CATALOG_OPERAZIONI_MOBILE_SYNC,
    CATALOG_OPERAZIONI_STORAGE_ALERTS,
)
from app.modules.wiki.services.system_logic_operazioni_technical import (
    explain_operazioni_autodoc_sync_status,
    explain_operazioni_mobile_sync_flow,
    explain_operazioni_storage_alert_level,
)

FALLBACK_RULE = (
    "Lo stato del job AUTODOC deriva dal ciclo di vita del worker asincrono di sincronizzazione."
)
FALLBACK_LABEL = "Spiegazione job AUTODOC Operazioni"
TOOL_NAME = "explain_operazioni_autodoc_sync_status"
STARTED = datetime(2026, 10, 1, 8, 30, 0)
FINISHED = datetime(2026, 10, 1, 9, 45, 12)


class FakeDb:
    def __init__(self, job: object | None) -> None:
        self.job = job
        self.calls: list[tuple[object, UUID]] = []

    def get(self, model: object, ident: UUID) -> object | None:
        self.calls.append((model, ident))
        return self.job


def make_job(
    *,
    status: str,
    entity: str = "autodoc_vehicle_details",
    finished_at: datetime | None = None,
    records: tuple[int | None, int | None, int | None] = (None, None, None),
) -> SimpleNamespace:
    synced, skipped, errors = records
    return SimpleNamespace(
        id=uuid4(),
        entity=entity,
        status=status,
        started_at=STARTED,
        finished_at=finished_at,
        records_synced=synced,
        records_skipped=skipped,
        records_errors=errors,
        error_detail="Timeout browser worker",
        triggered_by=7,
        params_json={"selected_total": 6},
    )


@pytest.mark.parametrize("job", [None, make_job(status="completed", entity="vehicles")])
def test_not_found_or_foreign_entity(job: SimpleNamespace | None) -> None:
    job_id = uuid4()
    db = FakeDb(job)

    response = explain_operazioni_autodoc_sync_status(db, object(), job_id)

    assert db.calls == [(WCSyncJob, job_id)]
    assert (
        response.answer == "Non ho trovato nessun job AUTODOC Operazioni con questo identificativo."
    )
    assert response.mode == "logic"
    assert response.found is True
    evidence = response.evidences[0]
    assert evidence.label == "Job AUTODOC non trovato"
    assert evidence.source_key == f"operazioni.autodoc-sync.{job_id}"
    assert evidence.excerpt == f"AUTODOC sync job {job_id} non presente nel dominio Operazioni."
    assert evidence.payload == {"job_id": str(job_id)}
    assert [call.tool_name for call in response.tool_calls] == [TOOL_NAME]


CASES = [
    (status, finished_at, records)
    for status in ("queued", "running", "completed", "failed", "unknown_state")
    for finished_at in (None, FINISHED)
    for records in ((None, None, None), (3, 1, 2), (0, 0, 0))
]


@pytest.mark.parametrize(("status", "finished_at", "records"), CASES)
def test_found_job(
    status: str,
    finished_at: datetime | None,
    records: tuple[int | None, int | None, int | None],
) -> None:
    job = make_job(status=status, finished_at=finished_at, records=records)
    db = FakeDb(job)

    response = explain_operazioni_autodoc_sync_status(db, object(), job.id)

    assert db.calls == [(WCSyncJob, job.id)]
    synced, skipped, errors = (value or 0 for value in records)
    explanation = CATALOG_OPERAZIONI_AUTODOC_SYNC_STATUS.get(status)
    rule = explanation.answer_template if explanation is not None else FALLBACK_RULE
    assert response.answer == (
        f"Il job AUTODOC {job.id} è nello stato {status}. {rule} "
        f"Record synced {synced}, skip {skipped}, errori {errors}."
    )
    evidence = response.evidences[0]
    assert evidence.source_key == f"operazioni.autodoc-sync.logic.{job.id}"
    if explanation is not None:
        assert evidence.label == explanation.label
        assert evidence.excerpt == explanation.excerpt
    else:
        assert evidence.label == FALLBACK_LABEL
        assert evidence.excerpt == (
            f"AUTODOC job {job.id}, status {status}, synced {synced}, "
            f"skipped {skipped}, errors {errors}."
        )
    assert evidence.payload == {
        "job_id": str(job.id),
        "entity": "autodoc_vehicle_details",
        "status": status,
        "started_at": STARTED.isoformat(),
        "finished_at": FINISHED.isoformat() if finished_at is not None else None,
        "records_synced": records[0],
        "records_skipped": records[1],
        "records_errors": records[2],
        "error_detail": "Timeout browser worker",
        "triggered_by": 7,
        "params_json": {"selected_total": 6},
    }
    assert [call.tool_name for call in response.tool_calls] == [TOOL_NAME]


def test_known_statuses_are_in_catalog() -> None:
    assert sorted(CATALOG_OPERAZIONI_AUTODOC_SYNC_STATUS) == [
        "completed",
        "failed",
        "queued",
        "running",
    ]


@pytest.mark.parametrize(
    ("question", "expected_key"),
    [
        ("Quanto spazio usa lo storage?", "quota_usage"),
        ("Soglia CRITICA dello storage", "critical"),
        ("livello critico", "critical"),
        ("critical e warning insieme", "critical"),
        ("Stato di Allerta storage", "warning"),
        ("soglia attenzione", "warning"),
    ],
)
def test_storage_alert_level(question: str, expected_key: str) -> None:
    response = explain_operazioni_storage_alert_level(question)

    explanation = CATALOG_OPERAZIONI_STORAGE_ALERTS[expected_key]
    assert response.answer == explanation.answer_template
    evidence = response.evidences[0]
    assert evidence.label == explanation.label
    assert evidence.source_key == explanation.source_key
    assert evidence.excerpt == explanation.excerpt
    assert evidence.payload == {"explanation_key": expected_key}
    assert [call.tool_name for call in response.tool_calls] == [
        "explain_operazioni_storage_alert_level"
    ]


@pytest.mark.parametrize(
    ("question", "expected_key"),
    [
        ("Come parte la sync mobile?", "handshake"),
        ("Sync dei CATALOGHI", "catalogs"),
        ("catalog e workset", "catalogs"),
        ("Cosa contiene il workset?", "worksets"),
        ("veicoli disponibili sul mobile", "worksets"),
        ("operatori mobile e field report", "worksets"),
        ("Come funziona il writeback?", "writeback"),
        ("activity stop dal telefono", "writeback"),
        ("gestione fault", "writeback"),
    ],
)
def test_mobile_sync_flow(question: str, expected_key: str) -> None:
    response = explain_operazioni_mobile_sync_flow(question)

    explanation = CATALOG_OPERAZIONI_MOBILE_SYNC[expected_key]
    assert response.answer == explanation.answer_template
    evidence = response.evidences[0]
    assert evidence.label == explanation.label
    assert evidence.source_key == explanation.source_key
    assert evidence.excerpt == explanation.excerpt
    assert evidence.payload == {"explanation_key": expected_key}
    assert [call.tool_name for call in response.tool_calls] == [
        "explain_operazioni_mobile_sync_flow"
    ]
