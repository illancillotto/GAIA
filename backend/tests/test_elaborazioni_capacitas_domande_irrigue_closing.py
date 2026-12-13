from __future__ import annotations

import asyncio
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import pytest

from app.models.capacitas import CapacitasDomandeIrrigueSyncJob
from app.modules.elaborazioni.capacitas.apps.involture.domande_irrigue import (
    CapacitasDomandeIrrigueBatchResult,
    CapacitasDomandeIrrigueResult,
)
from app.modules.elaborazioni.capacitas.models import (
    CapacitasAnagrafica,
    CapacitasDomandeIrrigueAnagraficaSearch,
    CapacitasDomandeIrrigueSyncJobCreateRequest,
)
from app.services import elaborazioni_capacitas_domande_irrigue as service

FIXED_NOW = datetime(2026, 11, 10, 12, 0, tzinfo=UTC)


class _FixedDatetime(datetime):
    @classmethod
    def now(cls, tz: Any = None) -> datetime:
        return FIXED_NOW


class _FakeSession:
    def __init__(self, jobs: list[CapacitasDomandeIrrigueSyncJob] | None = None) -> None:
        self.jobs = jobs or []
        self.events: list[str] = []
        self.reloaded: CapacitasDomandeIrrigueSyncJob | None = None

    def scalars(self, _query: object) -> SimpleNamespace:
        return SimpleNamespace(all=lambda: self.jobs)

    def commit(self) -> None:
        self.events.append("commit")

    def rollback(self) -> None:
        self.events.append("rollback")

    def refresh(self, _job: object) -> None:
        self.events.append("refresh")

    def get(self, _model: object, _job_id: int) -> CapacitasDomandeIrrigueSyncJob | None:
        self.events.append("get")
        return self.reloaded


def _job(**values: Any) -> CapacitasDomandeIrrigueSyncJob:
    return CapacitasDomandeIrrigueSyncJob(status="processing", mode="anagrafica_search", **values)


STALE_DETAIL = "Job marcato come failed: worker Capacitas domande irrigue senza avanzamento oltre la soglia di 30 minuti."


@pytest.mark.parametrize(
    ("result_json", "error_detail", "expected_json", "expected_detail"),
    [
        (
            None,
            None,
            {"current_label": None, "completed_at": FIXED_NOW.isoformat()},
            STALE_DETAIL,
        ),
        (
            {"processed_rows": 3, "current_label": "bloccato"},
            "Errore precedente",
            {"processed_rows": 3, "current_label": None, "completed_at": FIXED_NOW.isoformat()},
            f"Errore precedente\n{STALE_DETAIL}",
        ),
    ],
)
def test_expire_stale_job_closes_result_json(
    monkeypatch: pytest.MonkeyPatch,
    result_json: dict[str, Any] | None,
    error_detail: str | None,
    expected_json: dict[str, Any],
    expected_detail: str,
) -> None:
    monkeypatch.setattr(service, "datetime", _FixedDatetime)
    stale = _job(
        result_json=result_json, error_detail=error_detail, updated_at=datetime(2026, 1, 1)
    )
    fresh = _job(result_json={"current_label": "in corso"}, updated_at=FIXED_NOW)
    db = _FakeSession([stale, fresh])

    service.expire_stale_domande_irrigue_sync_jobs(db)  # type: ignore[arg-type]

    assert list(stale.result_json.items()) == list(expected_json.items())
    assert stale.status == "failed"
    assert stale.completed_at == FIXED_NOW
    assert stale.error_detail == expected_detail
    assert fresh.result_json == {"current_label": "in corso"}
    assert fresh.status == "processing"
    assert db.events == ["commit"]


class _FailingClient:
    async def search_anagrafica(self, *, q: str, tipo: int, solo_con_beni: bool) -> object:
        raise RuntimeError(f"Errore ricerca {q}")


@pytest.mark.parametrize(
    ("reloaded_result_json", "expected_json"),
    [
        (None, {"current_label": None, "completed_at": FIXED_NOW.isoformat()}),
        (
            {"current_label": "Ricerca anagrafica: bad", "failed_items": 1},
            {"current_label": None, "failed_items": 1, "completed_at": FIXED_NOW.isoformat()},
        ),
    ],
)
def test_run_job_failure_closes_reloaded_result_json(
    monkeypatch: pytest.MonkeyPatch,
    reloaded_result_json: dict[str, Any] | None,
    expected_json: dict[str, Any],
) -> None:
    monkeypatch.setattr(service, "datetime", _FixedDatetime)
    job = _job(
        id=7,
        payload_json={"searches": [{"q": "bad"}], "continue_on_error": False},
    )
    reloaded = _job(id=7, result_json=reloaded_result_json)
    db = _FakeSession()
    db.reloaded = reloaded

    with pytest.raises(RuntimeError, match="Errore ricerca bad"):
        asyncio.run(service.run_domande_irrigue_sync_job(db, _FailingClient(), object(), job))  # type: ignore[arg-type]

    assert db.events[-4:] == ["rollback", "get", "commit", "refresh"]
    assert list(reloaded.result_json.items()) == list(expected_json.items())
    assert reloaded.status == "failed"
    assert reloaded.error_detail == "Errore ricerca bad"
    assert reloaded.completed_at == FIXED_NOW


class _OneBatchScraper:
    def __init__(self, batch: CapacitasDomandeIrrigueBatchResult) -> None:
        self.batch = batch

    async def fetch_for_anagrafica_rows(
        self,
        rows: list[CapacitasAnagrafica],
        *,
        include_details: bool,
        continue_on_error: bool,
    ) -> CapacitasDomandeIrrigueBatchResult:
        return self.batch


def _persist_summary() -> SimpleNamespace:
    return SimpleNamespace(
        invalid_year_rows=(),
        domande_seen=0,
        domande_inserted=0,
        domande_updated=0,
        particelle_inserted=0,
        linked_utenze=0,
        linked_occupancies=0,
        linked_particelle=0,
    )


ROW_BASE = {
    "status": "checked",
    "label": "Utente r1 [C1 / 179 / 097 / 16 / 00000]",
    "source_row_id": "r1",
    "source_search_codice_fiscali": [],
    "cco": "C1",
    "com": "179",
    "pvc": "097",
    "fra": "16",
    "ccs": "00000",
}


@pytest.mark.parametrize(
    ("items", "expected_item", "expected_counters"),
    [
        ([], {**ROW_BASE, "total_domande": 0}, (0, 0)),
        (
            [CapacitasDomandeIrrigueResult(total_domande=2)],
            {**ROW_BASE, "total_domande": 2},
            (1, 0),
        ),
        (
            [CapacitasDomandeIrrigueResult(total_domande=0, error="")],
            {**ROW_BASE, "total_domande": 0, "error": ""},
            (0, 0),
        ),
        (
            [CapacitasDomandeIrrigueResult(total_domande=3, error="Contesto non importabile")],
            {
                **ROW_BASE,
                "status": "failed",
                "total_domande": 3,
                "error": "Contesto non importabile",
            },
            (1, 1),
        ),
        (
            [CapacitasDomandeIrrigueResult(total_domande=0, error="Errore")],
            {**ROW_BASE, "status": "failed", "total_domande": 0, "error": "Errore"},
            (0, 1),
        ),
    ],
)
def test_process_rows_item_status_payload_and_counters(
    monkeypatch: pytest.MonkeyPatch,
    items: list[CapacitasDomandeIrrigueResult],
    expected_item: dict[str, Any],
    expected_counters: tuple[int, int],
) -> None:
    monkeypatch.setattr(
        service,
        "persist_capacitas_domande_irrigue_batch",
        lambda _db, _batch, *, run_anomaly_checks: _persist_summary(),
    )
    batch = CapacitasDomandeIrrigueBatchResult(
        source_total=1,
        checked_records=len(items),
        records_with_domande=0,
        items=items,
    )
    row = CapacitasAnagrafica(
        id="r1", cco="C1", com="179", pvc="097", fraz="16", sche="00000", denominazione="Utente r1"
    )
    job = _job(result_json=service._build_initial_result(total_searches=1))
    payload = CapacitasDomandeIrrigueSyncJobCreateRequest(
        searches=[CapacitasDomandeIrrigueAnagraficaSearch(q="ok")],
        throttle_ms=0,
    )

    asyncio.run(service._process_rows(_FakeSession(), _OneBatchScraper(batch), job, payload, [row]))  # type: ignore[arg-type]

    result = job.result_json
    assert result["recent_items"] == [expected_item]
    assert list(result["recent_items"][0]) == list(expected_item)
    assert (result["records_with_domande"], result["failed_items"]) == expected_counters
    assert result["processed_rows"] == 1
