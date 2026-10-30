from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

import pytest
from sqlalchemy import create_engine, delete, select
from sqlalchemy.engine import Engine
from sqlalchemy.exc import PendingRollbackError
from sqlalchemy.orm import Session, sessionmaker

from app.models.catasto import CatastoDistrettoExportJob
from app.modules.catasto.routes.anagrafica import job_routes

PROCESSING = job_routes.CatastoElaborazioniMassiveJobStatus.PROCESSING.value
COMPLETED = job_routes.CatastoElaborazioniMassiveJobStatus.COMPLETED.value
FAILED = job_routes.CatastoElaborazioniMassiveJobStatus.FAILED.value
DISTRETTO_LOADING = "Caricamento particelle del distretto..."
COMUNI_LOADING = "Caricamento particelle dei comuni..."


class _RecordingSession(Session):
    """Session that records which object every ``get`` returned."""

    returned: list[object | None] = []

    def get(self, *args: Any, **kwargs: Any) -> Any:  # type: ignore[override]
        value = super().get(*args, **kwargs)
        _RecordingSession.returned.append(value)
        return value


@dataclass
class _Case:
    scope_kind: str
    scope_values: list[str] | None
    num_distretto: str
    nome_distretto: str | None
    result_count: int
    label: str | None
    write_error: Exception | None
    expected_build: tuple[str, list[str]]
    expected_status: str
    expected_nome: str | None
    expected_error: str | None
    expected_rows: int


CASES = {
    "single-8-sets-label": _Case(
        "distretti",
        ["8"],
        "8",
        None,
        2,
        "Distretto Otto",
        None,
        ("distretti", ["8"]),
        COMPLETED,
        "Distretto Otto",
        None,
        2,
    ),
    "legacy-08-keeps-zero": _Case(
        "distretti",
        None,
        "08",
        None,
        1,
        None,
        None,
        ("distretti", ["08"]),
        COMPLETED,
        None,
        None,
        1,
    ),
    "multi-8-08-keeps-name": _Case(
        "distretti",
        ["8", "08"],
        "8, 08",
        "Gia",
        3,
        "Altro",
        None,
        ("distretti", ["8", "08"]),
        COMPLETED,
        "Gia",
        None,
        3,
    ),
    "comuni-completed": _Case(
        "comuni",
        ["A357", "G113"],
        "A357, G113",
        None,
        1,
        None,
        None,
        ("comuni", ["A357", "G113"]),
        COMPLETED,
        None,
        None,
        1,
    ),
    "distretto-empty": _Case(
        "distretti",
        ["291"],
        "291",
        None,
        0,
        "Vuoto",
        None,
        ("distretti", ["291"]),
        FAILED,
        None,
        "Nessuna particella corrente per il distretto",
        0,
    ),
    "comuni-empty": _Case(
        "comuni",
        ["A357"],
        "A357",
        None,
        0,
        None,
        None,
        ("comuni", ["A357"]),
        FAILED,
        None,
        "Nessuna particella corrente per i comuni selezionati",
        0,
    ),
    "write-fails-after-progress": _Case(
        "distretti",
        ["8"],
        "8",
        None,
        2,
        "Distretto Otto",
        OSError("disco pieno"),
        ("distretti", ["8"]),
        FAILED,
        "Distretto Otto",
        "disco pieno",
        2,
    ),
}


@pytest.fixture()
def engine(tmp_path: Path) -> Iterator[Engine]:
    engine = create_engine(f"sqlite:///{tmp_path / 'distretto_jobs.db'}")
    CatastoDistrettoExportJob.__table__.create(engine)
    _RecordingSession.returned = []
    yield engine
    engine.dispose()


def _insert_job(engine: Engine, case: _Case) -> UUID:
    job_id = uuid4()
    with Session(engine) as db:
        db.add(
            CatastoDistrettoExportJob(
                id=job_id,
                user_id=1,
                num_distretto=case.num_distretto,
                nome_distretto=case.nome_distretto,
                scope_kind=case.scope_kind,
                scope_values=case.scope_values,
                format="csv",
                status="pending",
                current_label="Export in coda.",
            )
        )
        db.commit()
    return job_id


def _committed(engine: Engine, job_id: UUID) -> CatastoDistrettoExportJob | None:
    with Session(engine) as db:
        return db.get(CatastoDistrettoExportJob, job_id)


def _install(
    monkeypatch: pytest.MonkeyPatch,
    engine: Engine,
    case: _Case,
    job_id: UUID,
    seen: dict[str, Any],
    delete_during_write: bool = False,
) -> None:
    from app.core import database

    results = [f"result-{index}" for index in range(case.result_count)]

    def build_distretto(db: Session, values: list[str]) -> tuple[list[str], str | None]:
        seen["build"] = ("distretti", values)
        seen["loading"] = _committed(engine, job_id)
        return results, case.label

    def build_comuni(db: Session, values: list[str]) -> list[str]:
        seen["build"] = ("comuni", values)
        seen["loading"] = _committed(engine, job_id)
        return results

    def build_rows(kind: str, items: list[str]) -> list[dict[str, object]]:
        seen["rows_kind"] = kind
        seen["rows_input"] = items
        return [{"row": item} for item in items]

    def attach(db: Session, rows: list[dict[str, object]]) -> None:
        seen["attached"] = list(rows)

    def write(
        job: CatastoDistrettoExportJob, rows: list[dict[str, object]]
    ) -> tuple[str, str, str]:
        seen["write_format"] = job.format
        seen["write_job"] = job
        seen["generating"] = _committed(engine, job_id)
        if delete_during_write:
            with engine.begin() as connection:
                connection.execute(
                    delete(CatastoDistrettoExportJob).where(CatastoDistrettoExportJob.id == job_id)
                )
        if case.write_error is not None:
            raise case.write_error
        return "export.csv", "/synthetic/export.csv", "text/csv; charset=utf-8"

    monkeypatch.setattr(job_routes, "_build_distretto_export_results", build_distretto)
    monkeypatch.setattr(job_routes, "_build_comuni_export_results", build_comuni)
    monkeypatch.setattr(job_routes, "_build_bulk_export_rows", build_rows)
    monkeypatch.setattr(job_routes, "_attach_sister_data", attach)
    monkeypatch.setattr(job_routes, "_write_distretto_export_file", write)
    monkeypatch.setattr(
        database,
        "SessionLocal",
        sessionmaker(bind=engine, autoflush=False, class_=_RecordingSession),
    )


@pytest.mark.parametrize("name", list(CASES))
def test_distretto_export_job_states_on_synthetic_sqlite(
    monkeypatch: pytest.MonkeyPatch, engine: Engine, name: str
) -> None:
    case = CASES[name]
    job_id = _insert_job(engine, case)
    seen: dict[str, Any] = {}
    _install(monkeypatch, engine, case, job_id, seen)

    job_routes.run_distretto_export_job_by_id(job_id)

    assert seen["build"] == case.expected_build
    loading = seen["loading"]
    assert loading.status == PROCESSING
    assert loading.current_label == (
        COMUNI_LOADING if case.scope_kind == "comuni" else DISTRETTO_LOADING
    )
    assert (loading.processed_rows, loading.total_rows) == (0, 0)
    assert loading.started_at is not None
    assert loading.completed_at is None
    assert loading.error_message is None
    assert loading.num_distretto == case.num_distretto

    first = _RecordingSession.returned[0]
    assert first is not None
    assert all(value is first for value in _RecordingSession.returned)

    final = _committed(engine, job_id)
    assert final is not None
    assert final.status == case.expected_status
    assert final.nome_distretto == case.expected_nome
    assert final.num_distretto == case.num_distretto
    assert final.scope_values == case.scope_values
    assert final.error_message == case.expected_error
    assert (final.processed_rows, final.total_rows) == (case.expected_rows, case.expected_rows)
    assert final.started_at is not None
    assert final.completed_at is not None

    if case.result_count == 0:
        assert final.current_label == "Export fallito."
        assert "generating" not in seen
        return

    generating = seen["generating"]
    assert seen["write_job"] is first
    assert seen["write_format"] == "csv"
    assert generating.status == PROCESSING
    assert generating.current_label == "Generazione file export..."
    assert (generating.processed_rows, generating.total_rows) == (
        case.result_count,
        case.result_count,
    )
    assert generating.nome_distretto == case.expected_nome
    assert seen["rows_kind"] == "COMUNE_FOGLIO_PARTICELLA_INTESTATARI"
    assert seen["attached"] == [{"row": f"result-{index}"} for index in range(case.result_count)]

    if case.write_error is not None:
        assert final.current_label == "Export fallito."
        assert (final.output_filename, final.output_path, final.content_type) == (None, None, None)
        return

    assert final.current_label == "Export completato."
    assert final.output_filename == "export.csv"
    assert final.output_path == "/synthetic/export.csv"
    assert final.content_type == "text/csv; charset=utf-8"


def test_distretto_export_job_deleted_after_write_refresh_is_not_seen_as_missing(
    monkeypatch: pytest.MonkeyPatch, engine: Engine
) -> None:
    case = CASES["single-8-sets-label"]
    job_id = _insert_job(engine, case)
    seen: dict[str, Any] = {}
    _install(monkeypatch, engine, case, job_id, seen, delete_during_write=True)

    with pytest.raises(PendingRollbackError):
        job_routes.run_distretto_export_job_by_id(job_id)

    first = _RecordingSession.returned[0]
    assert first is not None
    assert all(value is first for value in _RecordingSession.returned)
    assert seen["write_job"] is first
    assert _committed(engine, job_id) is None
    with Session(engine) as db:
        assert db.execute(select(CatastoDistrettoExportJob)).scalars().all() == []
