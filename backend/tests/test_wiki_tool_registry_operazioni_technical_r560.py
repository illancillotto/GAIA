from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from uuid import UUID

import pytest

from app.models.wc_sync_job import WCSyncJob
from app.modules.operazioni.services import autodoc_sync
from app.modules.wiki.schemas import WikiChatResponse
from app.modules.wiki.services import tool_registry_operazioni_technical as technical

JOB_ID = UUID("123e4567-e89b-12d3-a456-426614174000")
STARTED_AT = datetime(2026, 10, 1, 8, 30, tzinfo=UTC)


class _FakeSession:
    def __init__(self, job: WCSyncJob | None) -> None:
        self.job = job
        self.calls: list[tuple[type, UUID]] = []

    def get(self, model: type, ident: UUID) -> WCSyncJob | None:
        self.calls.append((model, ident))
        return self.job


def _job(
    *,
    entity: str = "autodoc_vehicle_details",
    synced: int | None = None,
    skipped: int | None = None,
    errors: int | None = None,
) -> WCSyncJob:
    return WCSyncJob(
        id=JOB_ID,
        entity=entity,
        status="completed",
        started_at=STARTED_AT,
        records_synced=synced,
        records_skipped=skipped,
        records_errors=errors,
        params_json={"selected_total": 2},
    )


def _expected_payload(
    synced: int | None, skipped: int | None, errors: int | None
) -> dict[str, Any]:
    return {
        "job_id": str(JOB_ID),
        "entity": "autodoc_vehicle_details",
        "status": "completed",
        "started_at": "2026-10-01T08:30:00Z",
        "finished_at": None,
        "records_synced": synced,
        "records_skipped": skipped,
        "records_errors": errors,
        "error_detail": None,
        "params_json": {"selected_total": 2},
    }


def _assert_live(
    response: WikiChatResponse,
    *,
    answer: str,
    tool_name: str,
    label: str,
    source_key: str,
    excerpt: str,
    payload: dict[str, Any] | None,
) -> None:
    assert response.answer == answer
    assert response.mode == "live_data"
    assert response.found is True
    assert [call.tool_name for call in response.tool_calls] == [tool_name]
    assert len(response.evidences) == 1
    evidence = response.evidences[0]
    assert evidence.label == label
    assert evidence.source_key == source_key
    assert evidence.excerpt == excerpt
    assert evidence.payload == payload


def test_logic_matchers_require_an_explanation_keyword() -> None:
    assert technical._match_operazioni_storage_logic("alert storage operazioni") == 0
    assert technical._match_operazioni_mobile_sync_logic("stato mobile sync") == 0
    assert technical._match_operazioni_autodoc_sync_logic(f"job autodoc {JOB_ID}") == 0


def test_lookup_without_uuid_skips_the_query() -> None:
    db = _FakeSession(_job())

    response = technical._find_operazioni_autodoc_sync_job_by_id(db, None, "job autodoc")  # type: ignore[arg-type]

    assert db.calls == []
    _assert_live(
        response,
        answer="Per cercare un job AUTODOC Operazioni devo ricevere un UUID valido.",
        tool_name="find_operazioni_autodoc_sync_job_by_id",
        label="Lookup job AUTODOC non eseguito",
        source_key="operazioni.autodoc-sync.lookup",
        excerpt="UUID job AUTODOC non presente nella domanda.",
        payload=None,
    )


@pytest.mark.parametrize("job", [None, _job(entity="other_entity")])
def test_lookup_reports_missing_or_foreign_job(job: WCSyncJob | None) -> None:
    db = _FakeSession(job)

    response = technical._find_operazioni_autodoc_sync_job_by_id(db, None, f"job autodoc {JOB_ID}")  # type: ignore[arg-type]

    assert db.calls == [(WCSyncJob, JOB_ID)]
    _assert_live(
        response,
        answer="Non ho trovato nessun job AUTODOC Operazioni con questo identificativo.",
        tool_name="find_operazioni_autodoc_sync_job_by_id",
        label="Job AUTODOC non trovato",
        source_key=f"operazioni.autodoc-sync.{JOB_ID}",
        excerpt=f"AUTODOC sync job {JOB_ID} non presente nel dominio Operazioni.",
        payload=None,
    )


@pytest.mark.parametrize(
    ("counts", "shown"),
    [((None, None, None), (0, 0, 0)), ((3, 2, 1), (3, 2, 1)), ((0, 4, None), (0, 4, 0))],
)
def test_lookup_serializes_the_found_job(
    counts: tuple[int | None, int | None, int | None], shown: tuple[int, int, int]
) -> None:
    synced, skipped, errors = counts
    db = _FakeSession(_job(synced=synced, skipped=skipped, errors=errors))

    response = technical._find_operazioni_autodoc_sync_job_by_id(db, None, f"job autodoc {JOB_ID}")  # type: ignore[arg-type]

    assert db.calls == [(WCSyncJob, JOB_ID)]
    _assert_live(
        response,
        answer=(
            f"Lookup job AUTODOC Operazioni: stato completed, synced {shown[0]}, "
            f"skip {shown[1]}, errori {shown[2]}."
        ),
        tool_name="find_operazioni_autodoc_sync_job_by_id",
        label="Dettaglio job AUTODOC Operazioni",
        source_key=f"operazioni.autodoc-sync.{JOB_ID}",
        excerpt=f"AUTODOC job {JOB_ID}, status completed, errors {shown[2]}.",
        payload=_expected_payload(synced, skipped, errors),
    )


def test_status_without_jobs(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(autodoc_sync, "get_latest_autodoc_sync_job", lambda db: None)

    response = technical._operazioni_autodoc_sync_status(None, None, "stato autodoc")  # type: ignore[arg-type]

    _assert_live(
        response,
        answer="Non risultano job AUTODOC Operazioni eseguiti o in coda.",
        tool_name="get_operazioni_autodoc_sync_status",
        label="Stato sync AUTODOC non disponibile",
        source_key="operazioni.autodoc-sync.latest",
        excerpt="Nessun job AUTODOC presente.",
        payload={"job": None},
    )


@pytest.mark.parametrize(
    ("counts", "shown"),
    [((None, None, None), (0, 0, 0)), ((3, 2, 1), (3, 2, 1)), ((0, 4, None), (0, 4, 0))],
)
def test_status_serializes_the_latest_job(
    monkeypatch: pytest.MonkeyPatch,
    counts: tuple[int | None, int | None, int | None],
    shown: tuple[int, int, int],
) -> None:
    synced, skipped, errors = counts
    sentinel_db = object()
    seen: list[object] = []

    def fake_latest(db: object) -> WCSyncJob:
        seen.append(db)
        return _job(synced=synced, skipped=skipped, errors=errors)

    monkeypatch.setattr(autodoc_sync, "get_latest_autodoc_sync_job", fake_latest)

    response = technical._operazioni_autodoc_sync_status(sentinel_db, None, "stato autodoc")  # type: ignore[arg-type]

    assert seen == [sentinel_db]
    _assert_live(
        response,
        answer=(
            f"Stato sync AUTODOC Operazioni: job {JOB_ID}, stato completed, "
            f"synced {shown[0]}, skip {shown[1]}, errori {shown[2]}."
        ),
        tool_name="get_operazioni_autodoc_sync_status",
        label="Ultimo job AUTODOC Operazioni",
        source_key=f"operazioni.autodoc-sync.{JOB_ID}",
        excerpt=f"AUTODOC job {JOB_ID}, status completed, synced {shown[0]}, errors {shown[2]}.",
        payload=_expected_payload(synced, skipped, errors),
    )


def test_explain_autodoc_status_without_uuid() -> None:
    response = technical._explain_operazioni_autodoc_sync_status(None, None, "spiega job autodoc")  # type: ignore[arg-type]

    _assert_live(
        response,
        answer="Per spiegare un job AUTODOC Operazioni devo ricevere un UUID valido.",
        tool_name="explain_operazioni_autodoc_sync_status",
        label="Spiegazione job AUTODOC non eseguita",
        source_key="operazioni.autodoc-sync.logic.lookup",
        excerpt="UUID job AUTODOC non presente nella domanda.",
        payload=None,
    )
