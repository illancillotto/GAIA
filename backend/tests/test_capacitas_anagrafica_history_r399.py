"""R399: characterization of the Capacitas anagrafica history service (no network, no real Capacitas)."""

from __future__ import annotations

import asyncio
from datetime import UTC, date, datetime, timedelta, timezone
from io import BytesIO
from types import SimpleNamespace
from uuid import UUID

import pandas as pd
import pytest

from app.models.capacitas import CapacitasAnagraficaHistoryImportJob
from app.modules.elaborazioni.capacitas.models import (
    CapacitasAnagrafica,
    CapacitasAnagraficaDetail,
    CapacitasAnagraficaHistoryImportItem,
    CapacitasAnagraficaHistoryImportItemResult,
    CapacitasAnagraficaHistoryImportJobCreateRequest,
    CapacitasAnagraficaHistoryImportRequest,
    CapacitasAnagraficaHistoryImportResponse,
    CapacitasSearchResult,
    CapacitasStoricoAnagraficaRow,
)
from app.modules.utenze.models import AnagraficaPerson, AnagraficaSubject
from app.services import elaborazioni_capacitas_anagrafica_history as svc

CF = "PRCLSN82R27B354B"
SUBJECT_A = UUID("11111111-1111-1111-1111-111111111111")
SUBJECT_B = UUID("22222222-2222-2222-2222-222222222222")


class FakeSession:
    def __init__(self, *, objects=None, scalar_results=None, scalars_results=None) -> None:
        self.objects = dict(objects or {})
        self.scalar_results = list(scalar_results or [])
        self.scalars_results = list(scalars_results or [])
        self.events: list[tuple] = []

    def get(self, model, key):
        self.events.append(("get", model.__name__, key))
        return self.objects.get((model, key))

    def scalar(self, statement):
        self.events.append(("scalar",))
        return self.scalar_results.pop(0)

    def scalars(self, statement):
        self.events.append(("scalars",))
        rows = self.scalars_results.pop(0)
        return SimpleNamespace(all=lambda: rows)

    def add(self, obj) -> None:
        self.events.append(("add", type(obj).__name__))

    def flush(self) -> None:
        self.events.append(("flush",))

    def commit(self) -> None:
        self.events.append(("commit",))

    def refresh(self, obj) -> None:
        self.events.append(("refresh", type(obj).__name__))

    def rollback(self) -> None:
        self.events.append(("rollback",))

    def delete(self, obj) -> None:
        self.events.append(("delete", type(obj).__name__))


class FakeClient:
    def __init__(self, *, history=None, details=None, search_rows=None) -> None:
        self.history = history or {}
        self.details = details or {}
        self.search_rows = search_rows or []
        self.calls: list[tuple] = []

    async def fetch_anagrafica_history(self, *, idxana: str):
        self.calls.append(("history", idxana))
        return list(self.history[idxana])

    async def fetch_anagrafica_detail(self, *, history_id: str):
        self.calls.append(("detail", history_id))
        return self.details[history_id]

    async def search_by_cf(self, codice_fiscale: str):
        self.calls.append(("search", codice_fiscale))
        return CapacitasSearchResult(total=len(self.search_rows), rows=self.search_rows)


def _load(filename: str, content: bytes, credential_id: int | None = None):
    return svc.load_anagrafica_history_import_request(
        filename=filename, content=content, credential_id=credential_id
    )


def _error_message(filename: str, content: bytes) -> str:
    with pytest.raises(svc.CapacitasAnagraficaHistoryImportError) as excinfo:
        _load(filename, content)
    return str(excinfo.value)


def _xlsx_bytes(frame: pd.DataFrame) -> bytes:
    buffer = BytesIO()
    frame.to_excel(buffer, index=False)
    return buffer.getvalue()


def _row(history_id: str, data_agg: str | None, **extra) -> CapacitasStoricoAnagraficaRow:
    return CapacitasStoricoAnagraficaRow(ID=history_id, DataAgg=data_agg, **extra)


def _detail(history_id: str, **extra) -> CapacitasAnagraficaDetail:
    return CapacitasAnagraficaDetail(history_id=history_id, **extra)


# --- load_anagrafica_history_import_request -------------------------------------------------


def test_load_csv_normalizes_headers_skips_blank_rows_and_keeps_defaults() -> None:
    content = (
        f" Subject_ID ,IDXANA,other\n{SUBJECT_A}, ,x\n, IDX-1 ,y\n , ,z\n{SUBJECT_B},IDX-2,w\n"
    ).encode()

    request = _load("Batch.CSV", content, credential_id=9)

    assert isinstance(request, CapacitasAnagraficaHistoryImportRequest)
    assert [(item.subject_id, item.idxana) for item in request.items] == [
        (SUBJECT_A, None),
        (None, "IDX-1"),
        (SUBJECT_B, "IDX-2"),
    ]
    assert request.credential_id == 9
    assert request.continue_on_error is True
    assert request.auto_resume is True


def test_load_xlsx_reads_only_idxana_column_as_text() -> None:
    content = _xlsx_bytes(pd.DataFrame({"idxana": ["00123", " IDX-9 "], "note": ["a", "b"]}))

    request = _load("storico.xlsx", content)

    assert [(item.subject_id, item.idxana) for item in request.items] == [
        (None, "00123"),
        (None, "IDX-9"),
    ]
    assert request.credential_id is None


def test_load_xlsx_reads_only_subject_id_column() -> None:
    content = _xlsx_bytes(pd.DataFrame({"SUBJECT_ID": [str(SUBJECT_B)]}))

    request = _load("storico.xlsx", content)

    assert [(item.subject_id, item.idxana) for item in request.items] == [(SUBJECT_B, None)]


@pytest.mark.parametrize(
    ("suffix", "reader_name"),
    [(".csv", "read_csv"), (".xlsx", "read_excel")],
)
def test_load_dispatches_reader_with_identical_arguments(
    monkeypatch: pytest.MonkeyPatch, suffix: str, reader_name: str
) -> None:
    calls: list[tuple] = []

    def fake_reader(source, **kwargs):
        calls.append((reader_name, source.getvalue(), kwargs))
        return pd.DataFrame({"idxana": ["IDX-R"]})

    def forbidden_reader(*args, **kwargs):  # pragma: no cover - must never run
        raise AssertionError("unexpected reader")

    other_name = "read_excel" if reader_name == "read_csv" else "read_csv"
    monkeypatch.setattr(svc.pd, reader_name, fake_reader)
    monkeypatch.setattr(svc.pd, other_name, forbidden_reader)

    request = _load(f"file{suffix}", b"raw-bytes")

    assert calls == [(reader_name, b"raw-bytes", {"dtype": str, "keep_default_na": False})]
    assert request.items[0].idxana == "IDX-R"


@pytest.mark.parametrize("filename", ["storico.txt", "storico.xls", "storico", "csv"])
def test_load_rejects_unsupported_format_without_reading(
    monkeypatch: pytest.MonkeyPatch, filename: str
) -> None:
    def forbidden_reader(*args, **kwargs):  # pragma: no cover - must never run
        raise AssertionError("unexpected reader")

    monkeypatch.setattr(svc.pd, "read_csv", forbidden_reader)
    monkeypatch.setattr(svc.pd, "read_excel", forbidden_reader)

    with pytest.raises(svc.CapacitasAnagraficaHistoryImportError) as excinfo:
        _load(filename, b"idxana\nIDX\n")

    assert str(excinfo.value) == "Formato file non supportato. Usare CSV o XLSX."
    assert excinfo.value.__cause__ is None
    assert excinfo.value.__context__ is None


def test_load_maps_reader_errors_to_import_errors() -> None:
    with pytest.raises(svc.CapacitasAnagraficaHistoryImportError) as empty_info:
        _load("vuoto.csv", b"")
    assert str(empty_info.value) == "Il file batch non contiene righe."
    assert isinstance(empty_info.value.__cause__, pd.errors.EmptyDataError)

    with pytest.raises(svc.CapacitasAnagraficaHistoryImportError) as csv_info:
        _load("rotto.csv", b'a,b\n1,2,3,4\n"x')
    assert str(csv_info.value) == "Il file batch non puo essere letto."
    assert isinstance(csv_info.value.__cause__, ValueError)

    assert _error_message("rotto.xlsx", b"not excel") == "Il file batch non puo essere letto."


def test_load_does_not_wrap_non_value_errors() -> None:
    import zipfile

    with pytest.raises(zipfile.BadZipFile):
        _load("rotto.xlsx", b"PK\x03\x04garbage")


def test_load_validation_messages() -> None:
    assert _error_message("solo-header.csv", b"idxana\n") == "Il file batch non contiene righe."
    assert _error_message("colonne.csv", b"foo,bar\n1,2\n") == (
        "Il file batch deve contenere almeno una colonna tra subject_id e idxana."
    )
    assert (
        _error_message("vuote.csv", b"idxana,subject_id,x\n , ,1\n")
        == "Il file batch non contiene righe valide."
    )


def test_load_propagates_invalid_subject_uuid() -> None:
    with pytest.raises(ValueError, match="badly formed hexadecimal UUID string"):
        _load("uuid.csv", b"subject_id\nnot-a-uuid\n")


# --- job helpers ---------------------------------------------------------------------------


def test_job_crud_helpers() -> None:
    job = CapacitasAnagraficaHistoryImportJob(
        id=5, status="pending", mode="history_import", payload_json={}
    )
    db = FakeSession(
        objects={(CapacitasAnagraficaHistoryImportJob, 5): job}, scalars_results=[[job]]
    )
    payload = CapacitasAnagraficaHistoryImportJobCreateRequest(
        items=[CapacitasAnagraficaHistoryImportItem(idxana="IDX")]
    )

    created = svc.create_anagrafica_history_job(
        db, requested_by_user_id=3, credential_id=4, payload=payload
    )

    assert created.requested_by_user_id == 3
    assert created.credential_id == 4
    assert created.status == "pending"
    assert created.mode == "history_import"
    assert created.payload_json == {
        "items": [{"idxana": "IDX"}],
        "continue_on_error": True,
        "auto_resume": True,
    }
    assert svc.list_anagrafica_history_jobs(db) == [job]
    assert svc.get_anagrafica_history_job(db, 5) is job
    svc.delete_anagrafica_history_job(db, job)
    assert db.events == [
        ("add", "CapacitasAnagraficaHistoryImportJob"),
        ("commit",),
        ("refresh", "CapacitasAnagraficaHistoryImportJob"),
        ("scalars",),
        ("get", "CapacitasAnagraficaHistoryImportJob", 5),
        ("delete", "CapacitasAnagraficaHistoryImportJob"),
        ("commit",),
    ]


def test_serialize_job_uses_out_model() -> None:
    now = datetime(2026, 1, 1, tzinfo=UTC)
    job = SimpleNamespace(
        id=1,
        requested_by_user_id=None,
        credential_id=None,
        status="pending",
        mode="history_import",
        payload_json={},
        result_json=None,
        error_detail=None,
        started_at=None,
        completed_at=None,
        created_at=now,
        updated_at=now,
    )

    out = svc.serialize_anagrafica_history_job(job)

    assert out.id == 1
    assert out.status == "pending"


def test_small_helpers() -> None:
    assert svc._normalize_job_datetime(None) is None
    naive = datetime(2026, 1, 1, 10, 0)
    assert svc._normalize_job_datetime(naive) == naive.replace(tzinfo=UTC)
    aware = datetime(2026, 1, 1, 12, 0, tzinfo=timezone(timedelta(hours=2)))
    assert svc._normalize_job_datetime(aware) == datetime(2026, 1, 1, 10, 0, tzinfo=UTC)

    assert svc._compute_history_progress(5, 0) == 100
    assert svc._compute_history_progress(1, 3) == 33
    assert svc._compute_history_progress(7, 3) == 100

    result_json: dict[str, object] = {"recent_items": "broken"}
    for index in range(svc.RECENT_HISTORY_ITEM_LIMIT + 2):
        svc._append_recent_history_item(
            result_json,
            CapacitasAnagraficaHistoryImportItemResult(idxana=f"IDX-{index}", status="imported"),
        )
    recent = result_json["recent_items"]
    assert len(recent) == svc.RECENT_HISTORY_ITEM_LIMIT
    assert recent[0]["idxana"] == "IDX-2"
    assert recent[-1] == {
        "idxana": f"IDX-{svc.RECENT_HISTORY_ITEM_LIMIT + 1}",
        "status": "imported",
        "history_records_total": 0,
        "imported_records": 0,
        "skipped_records": 0,
    }

    assert svc._build_initial_history_job_result(4)["total_items"] == 4


def test_expire_stale_jobs() -> None:
    assert svc.expire_stale_anagrafica_history_jobs(FakeSession(scalars_results=[[]])) is None

    old = datetime.now(UTC) - timedelta(minutes=svc.HISTORY_STALE_JOB_MINUTES + 5)
    stale_with_detail = SimpleNamespace(
        status="processing",
        started_at=None,
        updated_at=old.replace(tzinfo=None),
        error_detail="prima",
        result_json={"current_label": "IDX", "processed": 1},
        completed_at=None,
    )
    stale_plain = SimpleNamespace(
        status="processing",
        started_at=old,
        updated_at=None,
        error_detail=None,
        result_json=None,
        completed_at=None,
    )
    fresh = SimpleNamespace(
        status="processing",
        started_at=old,
        updated_at=datetime.now(UTC),
        error_detail=None,
        result_json=None,
        completed_at=None,
    )
    undated = SimpleNamespace(
        status="processing",
        started_at=None,
        updated_at=None,
        error_detail=None,
        result_json=None,
        completed_at=None,
    )
    db = FakeSession(scalars_results=[[stale_with_detail, stale_plain, fresh, undated]])

    svc.expire_stale_anagrafica_history_jobs(db)

    detail = (
        "Job marcato come failed: worker Capacitas senza avanzamento oltre la soglia di 30 minuti."
    )
    assert stale_with_detail.status == "failed"
    assert stale_with_detail.error_detail == f"prima\n{detail}"
    assert stale_with_detail.result_json["current_label"] is None
    assert (
        stale_with_detail.result_json["completed_at"] == stale_with_detail.completed_at.isoformat()
    )
    assert stale_plain.status == "failed"
    assert stale_plain.error_detail == detail
    assert stale_plain.result_json is None
    assert fresh.status == "processing"
    assert undated.status == "processing"
    assert db.events == [("scalars",), ("commit",)]

    untouched = FakeSession(scalars_results=[[fresh]])
    svc.expire_stale_anagrafica_history_jobs(untouched)
    assert untouched.events == [("scalars",)]


def test_prepare_jobs_for_recovery() -> None:
    assert svc.prepare_anagrafica_history_jobs_for_recovery(FakeSession(scalars_results=[[]])) == []

    disabled = SimpleNamespace(
        id=1, payload_json={"auto_resume": False}, result_json=None, status="pending"
    )
    only_disabled = FakeSession(scalars_results=[[disabled]])
    assert svc.prepare_anagrafica_history_jobs_for_recovery(only_disabled) == []
    assert only_disabled.events == [("scalars",)]

    resumable = SimpleNamespace(
        id=2,
        payload_json=None,
        result_json={"resume_count": 2, "current_label": "X"},
        status="processing",
        error_detail="boom",
        completed_at=None,
    )
    db = FakeSession(scalars_results=[[disabled, resumable]])
    assert svc.prepare_anagrafica_history_jobs_for_recovery(db) == [2]
    assert resumable.status == "queued_resume"
    assert resumable.error_detail is None
    assert resumable.result_json["resume_count"] == 3
    assert resumable.result_json["resume_reason"] == "backend_restart"
    assert resumable.result_json["current_label"] is None
    assert disabled.status == "pending"
    assert db.events == [("scalars",), ("commit",)]


# --- batch and job runner ------------------------------------------------------------------


def _request(*items: CapacitasAnagraficaHistoryImportItem, continue_on_error: bool = True):
    return CapacitasAnagraficaHistoryImportRequest(
        items=list(items), continue_on_error=continue_on_error
    )


def test_import_batch_counts_statuses_and_reports_progress(monkeypatch: pytest.MonkeyPatch) -> None:
    outcomes = {
        "A": CapacitasAnagraficaHistoryImportItemResult(
            idxana="A", status="imported", imported_records=2
        ),
        "B": CapacitasAnagraficaHistoryImportItemResult(idxana="B", status="skipped"),
        "C": CapacitasAnagraficaHistoryImportItemResult(idxana="C", status="failed"),
        "D": CapacitasAnagraficaHistoryImportItemResult(idxana="D", status="other"),
    }

    async def fake_single(db, client, item, *, storico_cache, detail_cache):
        if item.idxana == "E":
            raise RuntimeError("esploso")
        return outcomes[item.idxana]

    monkeypatch.setattr(svc, "_import_single_item", fake_single)
    progress: list[tuple] = []

    async def callback(result, totals):
        progress.append((result.idxana, result.status, totals))

    db = FakeSession()
    items = [CapacitasAnagraficaHistoryImportItem(idxana=key) for key in "ABCDE"]
    items.append(CapacitasAnagraficaHistoryImportItem(subject_id=SUBJECT_A, idxana="E"))
    response = asyncio.run(
        svc.import_anagrafica_history_batch(
            db, FakeClient(), _request(*items), progress_callback=callback
        )
    )

    assert response.processed == 6
    assert response.imported == 1
    assert response.snapshot_records_imported == 2
    assert response.skipped == 1
    assert response.failed == 3
    assert [item.error for item in response.items[-2:]] == ["esploso", "esploso"]
    assert response.items[-1].subject_id == str(SUBJECT_A)
    assert response.items[-2].subject_id is None
    assert [entry[:2] for entry in progress] == [
        ("A", "imported"),
        ("B", "skipped"),
        ("C", "failed"),
        ("D", "other"),
        ("E", "failed"),
        ("E", "failed"),
    ]
    assert db.events == [("rollback",), ("rollback",)]

    silent = asyncio.run(
        svc.import_anagrafica_history_batch(FakeSession(), FakeClient(), _request(*items[:2]))
    )
    assert (silent.processed, silent.imported, silent.skipped) == (2, 1, 1)


def test_import_batch_stops_on_error_when_requested(monkeypatch: pytest.MonkeyPatch) -> None:
    async def failing_single(db, client, item, *, storico_cache, detail_cache):
        raise RuntimeError("stop")

    monkeypatch.setattr(svc, "_import_single_item", failing_single)
    items = [
        CapacitasAnagraficaHistoryImportItem(idxana="A"),
        CapacitasAnagraficaHistoryImportItem(idxana="B"),
    ]
    progress: list[dict] = []

    async def callback(result, totals):
        progress.append(totals)

    with_callback = asyncio.run(
        svc.import_anagrafica_history_batch(
            FakeSession(),
            FakeClient(),
            _request(*items, continue_on_error=False),
            progress_callback=callback,
        )
    )
    without_callback = asyncio.run(
        svc.import_anagrafica_history_batch(
            FakeSession(), FakeClient(), _request(*items, continue_on_error=False)
        )
    )

    assert with_callback.processed == 1
    assert with_callback.failed == 1
    assert progress == [
        {"processed": 1, "imported": 0, "skipped": 0, "failed": 1, "snapshot_records_imported": 0}
    ]
    assert without_callback.processed == 1


def _job(job_id: int = 7) -> CapacitasAnagraficaHistoryImportJob:
    return CapacitasAnagraficaHistoryImportJob(
        id=job_id,
        status="pending",
        mode="history_import",
        payload_json={"items": [{"idxana": "A"}, {"idxana": "B"}]},
    )


def test_record_history_job_progress_sets_label_until_last_item() -> None:
    job = _job()
    job.result_json = None
    db = FakeSession(objects={(CapacitasAnagraficaHistoryImportJob, 7): job})
    totals = {
        "processed": 1,
        "imported": 1,
        "skipped": 0,
        "failed": 0,
        "snapshot_records_imported": 3,
    }

    svc._record_history_job_progress(
        db,
        job_id=7,
        total_items=2,
        item_result=CapacitasAnagraficaHistoryImportItemResult(subject_id="S", status="imported"),
        totals=totals,
    )
    assert job.result_json["current_label"] == "S"
    assert job.result_json["progress_percent"] == 50
    assert job.result_json["snapshot_records_imported"] == 3
    assert job.result_json["total_items"] == 2

    svc._record_history_job_progress(
        db,
        job_id=7,
        total_items=2,
        item_result=CapacitasAnagraficaHistoryImportItemResult(
            idxana="B", subject_id="S2", status="skipped"
        ),
        totals={**totals, "processed": 2, "skipped": 1},
    )
    assert job.result_json["current_label"] is None
    assert job.result_json["progress_percent"] == 100
    assert [item["status"] for item in job.result_json["recent_items"]] == ["imported", "skipped"]
    assert db.events.count(("commit",)) == 2


def test_run_history_job_success(monkeypatch: pytest.MonkeyPatch) -> None:
    job = _job()
    db = FakeSession(objects={(CapacitasAnagraficaHistoryImportJob, 7): job})

    async def fake_single(db, client, item, *, storico_cache, detail_cache):
        status = "imported" if item.idxana == "A" else "failed"
        return CapacitasAnagraficaHistoryImportItemResult(idxana=item.idxana, status=status)

    monkeypatch.setattr(svc, "_import_single_item", fake_single)

    result = asyncio.run(svc.run_anagrafica_history_job(db, FakeClient(), job))

    assert result is job
    assert job.status == "completed_with_errors"
    assert job.error_detail is None
    assert job.started_at is not None
    assert job.completed_at is not None
    assert job.result_json["progress_percent"] == 100
    assert job.result_json["current_label"] is None
    assert job.result_json["resume_count"] == 0
    assert [item["idxana"] for item in job.result_json["recent_items"]] == ["A", "B"]
    assert job.result_json["processed"] == 2


def test_run_history_job_success_without_dict_result(monkeypatch: pytest.MonkeyPatch) -> None:
    job = _job()
    db = FakeSession()

    async def fake_batch(db, client, payload, *, progress_callback):
        job.result_json = None
        return CapacitasAnagraficaHistoryImportResponse(
            items=[], processed=2, imported=2, skipped=0, failed=0
        )

    monkeypatch.setattr(svc, "import_anagrafica_history_batch", fake_batch)

    asyncio.run(svc.run_anagrafica_history_job(db, FakeClient(), job))

    assert job.status == "succeeded"
    assert job.result_json["resume_count"] == 0
    assert job.result_json["recent_items"] == []


def test_run_history_job_failure_marks_job_and_reraises(monkeypatch: pytest.MonkeyPatch) -> None:
    job = _job()
    db = FakeSession(objects={(CapacitasAnagraficaHistoryImportJob, 7): job})

    async def exploding_batch(db, client, payload, *, progress_callback):
        raise RuntimeError("batch rotto")

    monkeypatch.setattr(svc, "import_anagrafica_history_batch", exploding_batch)

    with pytest.raises(RuntimeError, match="batch rotto"):
        asyncio.run(svc.run_anagrafica_history_job(db, FakeClient(), job))

    assert job.status == "failed"
    assert job.error_detail == "batch rotto"
    assert job.completed_at is not None
    assert ("rollback",) in db.events


# --- single item import --------------------------------------------------------------------


def _resolved(subject=None, person=None, idxana="IDX-1"):
    return svc._ResolvedTarget(subject=subject, person=person, idxana=idxana)


def _patch_resolve(monkeypatch: pytest.MonkeyPatch, resolved) -> None:
    async def fake_resolve(db, client, item):
        return resolved

    monkeypatch.setattr(svc, "_resolve_target", fake_resolve)


def _single(db, client, item=None, *, storico_cache=None, detail_cache=None):
    return asyncio.run(
        svc._import_single_item(
            db,
            client,
            item or CapacitasAnagraficaHistoryImportItem(idxana="IDX-1"),
            storico_cache={} if storico_cache is None else storico_cache,
            detail_cache={} if detail_cache is None else detail_cache,
        )
    )


def test_single_item_rejects_non_person_and_missing_idxana(monkeypatch: pytest.MonkeyPatch) -> None:
    _patch_resolve(
        monkeypatch, _resolved(subject=SimpleNamespace(subject_type="company"), idxana="IDX")
    )
    with pytest.raises(
        svc.CapacitasAnagraficaHistoryImportError, match="solo per soggetti persona"
    ):
        _single(FakeSession(), FakeClient())

    _patch_resolve(
        monkeypatch, _resolved(subject=SimpleNamespace(subject_type="person"), idxana="")
    )
    with pytest.raises(
        svc.CapacitasAnagraficaHistoryImportError, match="Impossibile determinare IDXANA"
    ):
        _single(FakeSession(), FakeClient())


def test_single_item_skips_empty_history_and_uses_cache(monkeypatch: pytest.MonkeyPatch) -> None:
    subject = SimpleNamespace(id=SUBJECT_A, subject_type="person")
    _patch_resolve(monkeypatch, _resolved(subject=subject))
    client = FakeClient(history={"IDX-1": []})
    cache: dict[str, list] = {}

    first = _single(
        FakeSession(),
        client,
        CapacitasAnagraficaHistoryImportItem(subject_id=SUBJECT_B),
        storico_cache=cache,
    )
    _patch_resolve(monkeypatch, _resolved())
    second = _single(FakeSession(), client, storico_cache=cache)

    assert first.status == "skipped"
    assert first.message == "Nessuno storico presente."
    assert first.subject_id == str(SUBJECT_B)
    assert first.resolved_subject_id == str(SUBJECT_A)
    assert second.resolved_subject_id is None
    assert second.subject_id is None
    assert client.calls == [("history", "IDX-1")]


def test_single_item_rejects_company_history(monkeypatch: pytest.MonkeyPatch) -> None:
    _patch_resolve(monkeypatch, _resolved())
    client = FakeClient(
        history={"IDX-1": [_row("H1", "01/01/2020 10:00:00")]},
        details={"H1": _detail("H1", is_persona_fisica=False)},
    )

    with pytest.raises(
        svc.CapacitasAnagraficaHistoryImportError, match="soggetti azienda come persona"
    ):
        _single(FakeSession(), client)


def test_single_item_imports_sorted_history(monkeypatch: pytest.MonkeyPatch) -> None:
    subject = SimpleNamespace(
        id=SUBJECT_A, subject_type="person", source_external_id="OLD", source_system="gaia"
    )
    person = SimpleNamespace(subject_id=SUBJECT_A)
    _patch_resolve(monkeypatch, _resolved(subject=subject, person=person))
    rows = [
        _row("H3", "01/01/2022 10:00"),
        _row("H1", None),
        _row("H2", "01/01/2021 10:00:00", CodFisc=CF, Denominazione="Rossi Mario"),
    ]
    details = {key: _detail(key, codice_fiscale=CF) for key in ("H1", "H2", "H3")}
    client = FakeClient(history={"IDX-1": rows}, details=details)
    persisted: list[tuple] = []

    def fake_persist(db, target, payload, **kwargs):
        persisted.append(
            (kwargs["source_ref"], kwargs["valid_from"], kwargs["collected_at"] is not None)
        )
        return kwargs["source_ref"] != "H2"

    monkeypatch.setattr(svc, "persist_person_source_snapshot", fake_persist)
    db = FakeSession()

    result = _single(db, client)

    assert [entry[0] for entry in persisted] == ["H1", "H2", "H3"]
    assert persisted[0][1] is None
    assert persisted[1][1] == datetime(2021, 1, 1, 10, 0, tzinfo=UTC)
    assert all(entry[2] for entry in persisted)
    assert result.status == "imported"
    assert result.imported_records == 2
    assert result.skipped_records == 1
    assert result.history_records_total == 3
    assert result.message == "Importati 2 record storici."
    assert subject.source_external_id == "IDX-1"
    assert subject.source_system == "capacitas"
    assert db.events == [("commit",), ("refresh", "SimpleNamespace")]


def test_single_item_reports_already_imported(monkeypatch: pytest.MonkeyPatch) -> None:
    subject = SimpleNamespace(
        id=SUBJECT_A, subject_type="person", source_external_id="IDX-1", source_system="capacitas"
    )
    _patch_resolve(monkeypatch, _resolved(subject=subject, person=SimpleNamespace()))
    client = FakeClient(
        history={"IDX-1": [_row("H1", "01/01/2020 10:00:00")]},
        details={"H1": _detail("H1", codice_fiscale=CF)},
    )
    monkeypatch.setattr(svc, "persist_person_source_snapshot", lambda *args, **kwargs: False)

    result = _single(
        FakeSession(), client, CapacitasAnagraficaHistoryImportItem(subject_id=SUBJECT_A)
    )

    assert result.status == "skipped"
    assert result.message == "Storico gia importato."
    assert result.subject_id == str(SUBJECT_A)
    assert result.skipped_records == 1
    assert result.history_records_total == 1


# --- target resolution ---------------------------------------------------------------------


def _resolve(db, client, item):
    return asyncio.run(svc._resolve_target(db, client, item))


def test_resolve_target_errors_for_missing_subject_or_person() -> None:
    item = CapacitasAnagraficaHistoryImportItem(subject_id=SUBJECT_A)
    with pytest.raises(svc.CapacitasAnagraficaHistoryImportError) as missing:
        _resolve(FakeSession(), FakeClient(), item)
    assert str(missing.value) == f"Soggetto {SUBJECT_A} non trovato."

    db = FakeSession(objects={(AnagraficaSubject, SUBJECT_A): SimpleNamespace(id=SUBJECT_A)})
    with pytest.raises(svc.CapacitasAnagraficaHistoryImportError) as no_person:
        _resolve(db, FakeClient(), item)
    assert str(no_person.value) == f"Soggetto {SUBJECT_A} non associato a una persona."


def test_resolve_target_uses_capacitas_subject_idxana() -> None:
    subject = SimpleNamespace(id=SUBJECT_A, source_system="capacitas", source_external_id="IDX-S")
    person = SimpleNamespace(codice_fiscale=CF)
    db = FakeSession(
        objects={(AnagraficaSubject, SUBJECT_A): subject, (AnagraficaPerson, SUBJECT_A): person}
    )
    client = FakeClient()

    resolved = _resolve(db, client, CapacitasAnagraficaHistoryImportItem(subject_id=SUBJECT_A))

    assert (resolved.subject, resolved.person, resolved.idxana) == (subject, person, "IDX-S")
    assert client.calls == []


def test_resolve_target_searches_by_codice_fiscale() -> None:
    subject = SimpleNamespace(id=SUBJECT_A, source_system="gaia", source_external_id="X")
    person = SimpleNamespace(codice_fiscale=CF.lower())
    db = FakeSession(
        objects={(AnagraficaSubject, SUBJECT_A): subject, (AnagraficaPerson, SUBJECT_A): person}
    )
    client = FakeClient(
        search_rows=[
            CapacitasAnagrafica(IDXANA="OTHER", CodiceFiscale="RSSMRA80A01H501U"),
            CapacitasAnagrafica(IDXANA=None, CodiceFiscale=CF),
            CapacitasAnagrafica(IDXANA="IDX-CF", CodiceFiscale=CF),
        ]
    )

    resolved = _resolve(db, client, CapacitasAnagraficaHistoryImportItem(subject_id=SUBJECT_A))

    assert resolved.idxana == "IDX-CF"
    assert client.calls == [("search", CF)]


def test_resolve_target_by_idxana_lookup() -> None:
    found = SimpleNamespace(id=SUBJECT_B)
    person = SimpleNamespace()
    db = FakeSession(objects={(AnagraficaPerson, SUBJECT_B): person}, scalar_results=[found, None])

    resolved = _resolve(db, FakeClient(), CapacitasAnagraficaHistoryImportItem(idxana=" IDX-2 "))
    assert (resolved.subject, resolved.person, resolved.idxana) == (found, person, "IDX-2")

    unresolved = _resolve(db, FakeClient(), CapacitasAnagraficaHistoryImportItem(idxana="IDX-3"))
    assert (unresolved.subject, unresolved.person, unresolved.idxana) == (None, None, "IDX-3")

    empty = _resolve(FakeSession(), FakeClient(), CapacitasAnagraficaHistoryImportItem())
    assert (empty.subject, empty.person, empty.idxana) == (None, None, None)


def test_resolve_idxana_from_cf_fallbacks() -> None:
    assert asyncio.run(svc._resolve_idxana_from_cf(FakeClient(), None)) is None

    best = FakeClient(
        search_rows=[
            CapacitasAnagrafica(IDXANA=None),
            CapacitasAnagrafica(IDXANA="IDX-BEST", CodiceFiscale="X"),
        ]
    )
    assert asyncio.run(svc._resolve_idxana_from_cf(best, CF)) == "IDX-BEST"

    none_usable = FakeClient(search_rows=[CapacitasAnagrafica(IDXANA=None, CodiceFiscale=CF)])
    assert asyncio.run(svc._resolve_idxana_from_cf(none_usable, CF)) is None


# --- subject/person materialization ---------------------------------------------------------


def _ensure(db, *, subject=None, person=None, row=None, detail=None):
    return svc._ensure_subject_person(
        db,
        subject=subject,
        person=person,
        idxana="IDX-E",
        latest_row=row or _row("H1", None),
        latest_detail=detail or _detail("H1"),
    )


def test_ensure_subject_person_returns_existing_pair() -> None:
    subject, person = SimpleNamespace(), SimpleNamespace()
    db = FakeSession()
    assert _ensure(db, subject=subject, person=person) == (subject, person)
    assert db.events == []


def test_ensure_subject_person_finds_person_by_codice_fiscale() -> None:
    person = SimpleNamespace(subject_id=SUBJECT_A)
    subject = SimpleNamespace(id=SUBJECT_A)
    db = FakeSession(objects={(AnagraficaSubject, SUBJECT_A): subject}, scalar_results=[person])
    assert _ensure(db, detail=_detail("H1", codice_fiscale=CF)) == (subject, person)

    given_subject = SimpleNamespace(id=SUBJECT_B)
    db_with_subject = FakeSession(scalar_results=[person])
    assert _ensure(db_with_subject, subject=given_subject, row=_row("H1", None, CodFisc=CF)) == (
        given_subject,
        person,
    )
    assert db_with_subject.events == [("scalar",)]


def test_ensure_subject_person_creates_new_person() -> None:
    db = FakeSession(scalar_results=[None])
    detail = _detail(
        "H1",
        codice_fiscale=CF,
        cognome="Porcu",
        nome="Alessandro",
        data_nascita=date(1982, 10, 27),
        note=[" uno ", "", "  ", "due"],
        cellulare="333",
    )

    subject, person = _ensure(db, detail=detail, row=_row("H1", None, LuogoNascita="CAGLIARI"))

    assert isinstance(subject, AnagraficaSubject)
    assert subject.subject_type == "person"
    assert subject.status == "active"
    assert subject.source_system == "capacitas"
    assert subject.source_external_id == "IDX-E"
    assert subject.source_name_raw == CF
    assert subject.requires_review is False
    assert isinstance(person, AnagraficaPerson)
    assert person.codice_fiscale == CF
    assert person.cognome == "Porcu"
    assert person.comune_nascita == "CAGLIARI"
    assert person.telefono == "333"
    assert person.note == "uno | due"
    assert db.events == [
        ("scalar",),
        ("add", "AnagraficaSubject"),
        ("flush",),
        ("add", "AnagraficaPerson"),
        ("flush",),
    ]


def test_ensure_subject_person_requires_codice_fiscale_and_person_record() -> None:
    with pytest.raises(
        svc.CapacitasAnagraficaHistoryImportError, match="Storico privo di codice fiscale"
    ):
        _ensure(FakeSession())

    subject = SimpleNamespace(id=SUBJECT_A)
    with pytest.raises(
        svc.CapacitasAnagraficaHistoryImportError,
        match="Soggetto risolto senza record persona associato",
    ):
        _ensure(FakeSession(), subject=subject)

    person = SimpleNamespace()
    db = FakeSession(objects={(AnagraficaPerson, SUBJECT_A): person})
    assert _ensure(db, subject=subject) == (subject, person)


def test_build_person_payload_uses_fallbacks() -> None:
    detail = _detail(
        "H1",
        denominazione="Rossi Mario",
        luogo_nascita="ROMA",
        residenza_toponimo="VIA",
        residenza_indirizzo="Roma",
        residenza_civico="1",
        residenza_sub="A",
        residenza_belfiore="G113",
        residenza_cap="09170",
        email="m@example.test",
        telefono="070",
    )

    payload = svc._build_person_payload(detail, _row("H1", None))

    assert payload == {
        "cognome": "Rossi",
        "nome": "Mario",
        "codice_fiscale": "",
        "data_nascita": None,
        "comune_nascita": "ROMA",
        "indirizzo": "VIA Roma 1/A",
        "comune_residenza": "G113",
        "cap": "09170",
        "email": "m@example.test",
        "telefono": "070",
        "note": None,
    }


def test_load_detail_uses_cache() -> None:
    cached = _detail("H1")
    client = FakeClient(details={"H2": _detail("H2")})
    cache = {"H1": cached}

    assert asyncio.run(svc._load_detail(client, "H1", cache)) is cached
    fetched = asyncio.run(svc._load_detail(client, "H2", cache))

    assert cache["H2"] is fetched
    assert client.calls == [("detail", "H2")]
