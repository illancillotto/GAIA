"""Characterization tests for catasto import routes and background runners.

They pin the current behavior of ``app.modules.catasto.routes.import_routes``
with in-memory fakes only: no database server, no real shapefile, no network.
"""

from __future__ import annotations

import io
import uuid
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi import BackgroundTasks, HTTPException

from app.models.catasto_phase1 import CatImportBatch
from app.modules.catasto.routes import import_routes as routes

BATCH_ID = uuid.UUID("00000000-0000-0000-0000-000000000644")


class FakeSession:
    """Minimal SQLAlchemy session double recording the calls made by the routes."""

    def __init__(self, batch: Any = None, *, commit_error: Exception | None = None) -> None:
        self.batch = batch
        self.commit_error = commit_error
        self.calls: list[str] = []
        self.added: list[Any] = []
        self.executed: list[Any] = []

    def get(self, model: Any, key: Any) -> Any:
        self.calls.append("get")
        return self.batch

    def add(self, obj: Any) -> None:
        self.calls.append("add")
        self.added.append(obj)

    def commit(self) -> None:
        self.calls.append("commit")
        if self.commit_error is not None:
            raise self.commit_error

    def rollback(self) -> None:
        self.calls.append("rollback")

    def close(self) -> None:
        self.calls.append("close")


class SessionFactory:
    def __init__(self, *sessions: FakeSession) -> None:
        self.sessions = list(sessions)
        self.created: list[FakeSession] = []

    def __call__(self) -> FakeSession:
        session = self.sessions.pop(0) if self.sessions else FakeSession()
        self.created.append(session)
        return session


def _batch(tipo: str = "distretti_excel", filename: str = "zona.xlsx") -> CatImportBatch:
    return CatImportBatch(
        id=BATCH_ID, filename=filename, tipo=tipo, status="processing", report_json=None
    )


def _upload(filename: str | None, content: bytes = b"payload") -> SimpleNamespace:
    return SimpleNamespace(filename=filename, file=io.BytesIO(content))


def _boom(*args: Any, **kwargs: Any) -> None:
    raise RuntimeError("boom")


def _item(
    esito: str, row_number: int = 1, particella_ids: list[str] | None = None
) -> SimpleNamespace:
    return SimpleNamespace(
        row_number=row_number,
        comune_input="Arborea",
        sezione_input=None,
        foglio_input="12",
        particella_input="34",
        sub_input=None,
        comune_resolved="ARBOREA",
        sezione_resolved="A",
        num_distretto="08",
        nome_distretto="Distretto 8",
        esito=esito,
        message="ok",
        particella_ids=particella_ids or [],
        current_num_distretti=[],
        current_nome_distretti=[],
    )


# --- _run_import / _run_distretti_excel_import -------------------------------------------------


@pytest.mark.parametrize(
    ("batch", "expected_calls", "expected_status"),
    [
        (None, ["rollback", "get", "rollback", "close"], None),
        ("batch", ["rollback", "get", "commit", "close"], "failed"),
    ],
)
def test_run_import_failure_marks_batch(
    monkeypatch: pytest.MonkeyPatch,
    batch: Any,
    expected_calls: list[str],
    expected_status: str | None,
) -> None:
    target = _batch("capacitas_ruolo") if batch else None
    session = FakeSession(target)
    monkeypatch.setattr(routes, "SessionLocal", SessionFactory(session))
    monkeypatch.setattr(routes, "import_capacitas_excel", _boom)

    routes._run_import(BATCH_ID, b"x", "file.xlsx", 7, True)

    assert session.calls == expected_calls
    if target is not None:
        assert (target.status, target.errore) == (expected_status, "boom")


@pytest.mark.parametrize(
    ("batch", "expected_calls"),
    [(None, ["get", "rollback", "close"]), ("batch", ["get", "commit", "close"])],
)
def test_run_distretti_excel_import_failure(
    monkeypatch: pytest.MonkeyPatch, batch: Any, expected_calls: list[str]
) -> None:
    target = _batch() if batch else None
    session = FakeSession(target)
    steps: list[str] = []
    monkeypatch.setattr(routes, "SessionLocal", SessionFactory(session))
    monkeypatch.setattr(routes, "_append_step", lambda batch_id, msg, **kw: steps.append(msg))
    monkeypatch.setattr(routes, "import_distretti_excel", _boom)

    routes._run_distretti_excel_import(BATCH_ID, b"x", "zona.xlsx", 3)

    assert steps == ["Lettura Excel distretti in corso…"]
    assert session.calls == expected_calls
    if target is not None:
        assert (target.status, target.errore) == ("failed", "boom")


# --- _append_step ------------------------------------------------------------------------------


def test_append_step_missing_batch_closes_without_commit(monkeypatch: pytest.MonkeyPatch) -> None:
    session = FakeSession(None)
    monkeypatch.setattr(routes, "SessionLocal", SessionFactory(session))

    routes._append_step(BATCH_ID, "msg")

    assert session.calls == ["get", "close"]


@pytest.mark.parametrize(
    ("report_json", "elaborate", "totali", "expected_rows"),
    [
        (None, None, None, (0, 0)),
        ({"steps": [{"ts": "00:00:00", "msg": "prima"}], "source_file_path": "x"}, 5, 10, (5, 10)),
    ],
)
def test_append_step_appends_and_updates_counters(
    monkeypatch: pytest.MonkeyPatch,
    report_json: dict | None,
    elaborate: int | None,
    totali: int | None,
    expected_rows: tuple[int, int],
) -> None:
    batch = _batch()
    batch.report_json = report_json
    batch.righe_importate, batch.righe_totali = 0, 0
    session = FakeSession(batch)
    monkeypatch.setattr(routes, "SessionLocal", SessionFactory(session))

    routes._append_step(BATCH_ID, "nuovo", righe_elaborate=elaborate, righe_totali=totali)

    previous = list((report_json or {}).get("steps", []))
    assert [step["msg"] for step in batch.report_json["steps"]] == [
        step["msg"] for step in previous
    ] + ["nuovo"]
    assert len(batch.report_json["steps"][-1]["ts"]) == 8
    assert (batch.righe_importate, batch.righe_totali) == expected_rows
    assert session.calls == ["get", "commit", "close"]
    if report_json is not None:
        assert batch.report_json["source_file_path"] == "x"
        assert report_json["steps"] == previous


def test_append_step_swallows_errors_with_rollback(monkeypatch: pytest.MonkeyPatch) -> None:
    session = FakeSession(_batch(), commit_error=RuntimeError("db down"))
    monkeypatch.setattr(routes, "SessionLocal", SessionFactory(session))

    routes._append_step(BATCH_ID, "msg")

    assert session.calls == ["get", "commit", "rollback", "close"]


# --- shapefile background runners (particelle + distretti) ------------------------------------

SHAPEFILE_RUNNERS = [
    pytest.param(
        "_run_shapefile_import",
        "finalize_shapefile_import",
        "cat_particelle_staging",
        "",
        "Estrazione archivio ZIP in corso…",
        id="particelle",
    ),
    pytest.param(
        "_run_distretti_shapefile_import",
        "finalize_distretti_shapefile_import",
        "cat_distretti_staging",
        " distretti",
        "Estrazione archivio ZIP distretti in corso…",
        id="distretti",
    ),
]


def _install_runner_fakes(
    monkeypatch: pytest.MonkeyPatch, *sessions: FakeSession
) -> tuple[SessionFactory, list[tuple], list[str]]:
    factory = SessionFactory(*sessions)
    steps: list[tuple] = []
    dropped: list[str] = []
    monkeypatch.setattr(routes, "SessionLocal", factory)
    monkeypatch.setattr(routes, "_append_step", lambda batch_id, msg, **kw: steps.append((msg, kw)))
    monkeypatch.setattr(routes, "drop_staging_table", lambda db, table: dropped.append(table))
    return factory, steps, dropped


@pytest.mark.parametrize(("runner", "finalizer", "table", "label", "first_msg"), SHAPEFILE_RUNNERS)
def test_shapefile_runner_success_reports_progress(
    monkeypatch: pytest.MonkeyPatch,
    runner: str,
    finalizer: str,
    table: str,
    label: str,
    first_msg: str,
) -> None:
    main = FakeSession()
    factory, steps, dropped = _install_runner_fakes(monkeypatch, main)
    finalize_kwargs: dict[str, Any] = {}

    def fake_load(db: Any, **kwargs: Any) -> str:
        assert (db, kwargs["zip_bytes"], kwargs["source_srid"], kwargs["staging_table"]) == (
            main,
            b"zip",
            3003,
            table,
        )
        for done, total in [
            (0, 1000),
            (50, 1000),
            (100, 1000),
            (150, 1000),
            (250, 1000),
            (1000, 1000),
            (3, 0),
        ]:
            kwargs["progress_callback"](done, total)
        return "layer.shp"

    def fake_finalize(db: Any, **kwargs: Any) -> None:
        finalize_kwargs.update(kwargs)
        kwargs["log_callback"]("finalize step")

    monkeypatch.setattr(routes, "load_zip_to_staging", fake_load)
    monkeypatch.setattr(routes, finalizer, fake_finalize)

    getattr(routes, runner)(BATCH_ID, b"zip", "orig.zip", 9, 3003)

    assert steps == [
        (first_msg, {}),
        (f"Avvio caricamento{label}: 1,000 righe nel file", {"righe_totali": 1000}),
        (
            f"Staging{label}: 100 / 1,000 righe (10%)",
            {"righe_elaborate": 100, "righe_totali": 1000},
        ),
        (
            f"Staging{label}: 250 / 1,000 righe (25%)",
            {"righe_elaborate": 250, "righe_totali": 1000},
        ),
        (
            f"Staging{label}: 1,000 / 1,000 righe (100%)",
            {"righe_elaborate": 1000, "righe_totali": 1000},
        ),
        (f"Staging{label} completato — layer.shp", {}),
        ("finalize step", {}),
    ]
    assert {k: v for k, v in finalize_kwargs.items() if k != "log_callback"} == {
        "created_by": 9,
        "source_srid": 4326,
        "batch_id": BATCH_ID,
        "filename": "layer.shp",
        "cleanup_staging": False,
    }
    assert dropped == [table]
    assert main.calls == ["close"]
    assert len(factory.created) == 1


@pytest.mark.parametrize(("runner", "finalizer", "table", "label", "first_msg"), SHAPEFILE_RUNNERS)
@pytest.mark.parametrize(
    ("batch", "commit_error", "expected_db2_calls"),
    [
        ("batch", None, ["get", "commit", "close"]),
        (None, None, ["get", "close"]),
        ("batch", RuntimeError("commit failed"), ["get", "commit", "rollback", "close"]),
    ],
)
def test_shapefile_runner_failure_marks_batch_failed(
    monkeypatch: pytest.MonkeyPatch,
    runner: str,
    finalizer: str,
    table: str,
    label: str,
    first_msg: str,
    batch: Any,
    commit_error: Exception | None,
    expected_db2_calls: list[str],
) -> None:
    target = _batch("shapefile") if batch else None
    main, db2 = FakeSession(), FakeSession(target, commit_error=commit_error)
    _, steps, dropped = _install_runner_fakes(monkeypatch, main, db2)
    monkeypatch.setattr(routes, "load_zip_to_staging", _boom)

    getattr(routes, runner)(BATCH_ID, b"zip", "orig.zip", 9, 3003)

    assert steps == [(first_msg, {}), ("Errore: boom", {})]
    assert db2.calls == expected_db2_calls
    assert dropped == [table]
    assert main.calls == ["close"]
    if target is not None:
        assert (target.status, target.errore) == ("failed", "boom")


@pytest.mark.parametrize(("runner", "finalizer", "table", "label", "first_msg"), SHAPEFILE_RUNNERS)
def test_shapefile_runner_drop_failure_rolls_back(
    monkeypatch: pytest.MonkeyPatch,
    runner: str,
    finalizer: str,
    table: str,
    label: str,
    first_msg: str,
) -> None:
    main = FakeSession()
    _install_runner_fakes(monkeypatch, main)
    monkeypatch.setattr(routes, "load_zip_to_staging", lambda db, **kw: "layer.shp")
    monkeypatch.setattr(routes, finalizer, lambda db, **kw: None)
    monkeypatch.setattr(routes, "drop_staging_table", _boom)

    getattr(routes, runner)(BATCH_ID, b"zip", "orig.zip", 9, 3003)

    assert main.calls == ["rollback", "close"]


# --- upload routes ---------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("filename", "expected_name"), [(None, "capacitas.xlsx"), ("ruolo.xlsx", "ruolo.xlsx")]
)
def test_upload_capacitas_creates_placeholder_and_task(
    filename: str | None, expected_name: str
) -> None:
    db, tasks = FakeSession(), BackgroundTasks()

    response = routes.upload_capacitas(tasks, _upload(filename), True, db, SimpleNamespace(id=4))

    batch = db.added[0]
    assert (response.batch_id, response.status) == (batch.id, "processing")
    assert (batch.filename, batch.tipo, batch.status, batch.created_by) == (
        expected_name,
        "capacitas_ruolo",
        "processing",
        4,
    )
    assert db.calls == ["add", "commit"]
    assert (tasks.tasks[0].func, tasks.tasks[0].args) == (
        routes._run_import,
        (batch.id, b"payload", expected_name, 4, True),
    )


def test_upload_distretti_excel_rejects_non_excel() -> None:
    with pytest.raises(HTTPException) as exc_info:
        routes.upload_distretti_excel(
            BackgroundTasks(), _upload("zona.csv"), FakeSession(), SimpleNamespace(id=1)
        )

    assert exc_info.value.status_code == 400
    assert exc_info.value.detail.startswith("Il file deve essere un Excel (.xlsx o .xls)")


SHAPEFILE_UPLOADS = [
    pytest.param(
        "upload_shapefile", "shapefile.zip", "shapefile", "_run_shapefile_import", id="particelle"
    ),
    pytest.param(
        "upload_distretti_shapefile",
        "distretti.zip",
        "shapefile_distretti",
        "_run_distretti_shapefile_import",
        id="distretti",
    ),
]


@pytest.mark.parametrize(("route", "default_name", "tipo", "runner"), SHAPEFILE_UPLOADS)
@pytest.mark.parametrize("filename", [None, "layer.txt"])
def test_shapefile_upload_rejects_non_zip(
    route: str, default_name: str, tipo: str, runner: str, filename: str | None
) -> None:
    db = FakeSession()

    with pytest.raises(HTTPException) as exc_info:
        getattr(routes, route)(
            BackgroundTasks(), _upload(filename), 7791, db, SimpleNamespace(id=1)
        )

    assert exc_info.value.status_code == 400
    assert (
        exc_info.value.detail
        == "Il file deve essere un archivio ZIP (.zip) contenente .shp, .dbf e .shx."
    )
    assert db.calls == []


@pytest.mark.parametrize(("route", "default_name", "tipo", "runner"), SHAPEFILE_UPLOADS)
def test_shapefile_upload_queues_runner(
    route: str, default_name: str, tipo: str, runner: str
) -> None:
    db, tasks = FakeSession(), BackgroundTasks()

    response = getattr(routes, route)(tasks, _upload("Layer.ZIP"), 3003, db, SimpleNamespace(id=2))

    batch = db.added[0]
    assert (response.batch_id, response.status) == (batch.id, "processing")
    assert (batch.filename, batch.tipo, batch.righe_totali, batch.created_by) == (
        "Layer.ZIP",
        tipo,
        0,
        2,
    )
    assert db.calls == ["add", "commit"]
    assert (tasks.tasks[0].func, tasks.tasks[0].args) == (
        getattr(routes, runner),
        (batch.id, b"payload", "Layer.ZIP", 2, 3003),
    )


@pytest.mark.parametrize(
    ("route", "service"),
    [
        ("finalize_shapefile", "finalize_shapefile_import"),
        ("finalize_distretti_shapefile", "finalize_distretti_shapefile_import"),
    ],
)
def test_finalize_routes_map_value_error_to_400(
    monkeypatch: pytest.MonkeyPatch, route: str, service: str
) -> None:
    def fail(db: Any, **kwargs: Any) -> None:
        assert kwargs == {"created_by": 5, "cleanup_staging": False}
        raise ValueError("staging vuota")

    monkeypatch.setattr(routes, service, fail)

    with pytest.raises(HTTPException) as exc_info:
        getattr(routes, route)(False, FakeSession(), SimpleNamespace(id=5))

    assert (exc_info.value.status_code, exc_info.value.detail) == (400, "staging vuota")


# --- distretti Excel batch routes --------------------------------------------------------------

BATCH_ROUTES = [
    pytest.param(
        lambda db: routes.get_distretti_excel_analysis(BATCH_ID, None, 1, 50, db, None),
        "per ottenere l'analisi completa.",
        id="analysis",
    ),
    pytest.param(
        lambda db: routes.export_distretti_excel_batch(BATCH_ID, "all", db, None),
        "per poter esportare l'analisi.",
        id="export",
    ),
    pytest.param(
        lambda db: routes.create_distretti_excel_gis_layer(BATCH_ID, db, SimpleNamespace(id=1)),
        "per creare il layer GIS.",
        id="gis",
    ),
]


@pytest.mark.parametrize(("call", "suffix"), BATCH_ROUTES)
@pytest.mark.parametrize("batch", [None, "wrong_tipo"])
def test_distretti_excel_batch_routes_return_404(call: Any, suffix: str, batch: Any) -> None:
    db = FakeSession(_batch("shapefile") if batch else None)

    with pytest.raises(HTTPException) as exc_info:
        call(db)

    assert (exc_info.value.status_code, exc_info.value.detail) == (
        404,
        "Batch distretti Excel non trovato",
    )


@pytest.mark.parametrize(("call", "suffix"), BATCH_ROUTES)
def test_distretti_excel_batch_routes_return_409_when_source_missing(
    monkeypatch: pytest.MonkeyPatch, call: Any, suffix: str
) -> None:
    monkeypatch.setattr(
        routes,
        "load_batch_source_file_bytes",
        lambda batch: (_ for _ in ()).throw(ValueError("File sorgente assente.")),
    )

    with pytest.raises(HTTPException) as exc_info:
        call(FakeSession(_batch()))

    assert exc_info.value.status_code == 409
    assert exc_info.value.detail == f"File sorgente assente. Reimporta il file {suffix}"


def test_distretti_excel_analysis_without_tipo_keeps_all_items(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    items = [_item("MATCHED", 1), _item("NOT_FOUND", 2), _item("MATCHED", 3)]
    monkeypatch.setattr(routes, "load_batch_source_file_bytes", lambda batch: b"xlsx")
    monkeypatch.setattr(
        routes, "analyze_distretti_excel_file", lambda db, data: ({"righe_univoche": 3}, items)
    )

    response = routes.get_distretti_excel_analysis(
        BATCH_ID, None, 1, 2, FakeSession(_batch()), None
    )

    assert (response.total, response.counters) == (3, {"MATCHED": 2, "NOT_FOUND": 1})
    assert [item.row_number for item in response.items] == [1, 2]
    assert response.items[0].num_distretto == "08"


GIS_SUMMARY = {
    "righe_univoche": 4,
    "righe_match_univoco": 2,
    "righe_senza_match_particella": 1,
    "righe_scartate_campi_mancanti": 1,
    "righe_scartate_comune_non_risolto": 2,
}


def test_create_gis_layer_rejects_batch_without_matches(monkeypatch: pytest.MonkeyPatch) -> None:
    items = [_item("NOT_FOUND", 1, [str(uuid.uuid4())]), _item("MATCHED", 2, [])]
    monkeypatch.setattr(routes, "load_batch_source_file_bytes", lambda batch: b"xlsx")
    monkeypatch.setattr(
        routes, "analyze_distretti_excel_file", lambda db, data: (GIS_SUMMARY, items)
    )

    with pytest.raises(HTTPException) as exc_info:
        routes.create_distretti_excel_gis_layer(
            BATCH_ID, FakeSession(_batch()), SimpleNamespace(id=1)
        )

    assert (exc_info.value.status_code, exc_info.value.detail) == (
        400,
        "Il batch non contiene particelle mappabili nel GIS",
    )


@pytest.mark.parametrize(
    ("filename", "expected_name"),
    [("zona.nord.xlsx", "zona.nord GIS"), ("zona", "zona GIS"), ("  .xlsx", "distretti GIS")],
)
def test_create_gis_layer_builds_selection_payload(
    monkeypatch: pytest.MonkeyPatch, filename: str, expected_name: str
) -> None:
    first, second, third = (str(uuid.uuid4()) for _ in range(3))
    items = [
        _item("MATCHED", 1, [first, second]),
        _item("NOT_FOUND", 2, [str(uuid.uuid4())]),
        _item("ALREADY_ALIGNED", 3, [third]),
    ]
    items[2].comune_resolved = None
    captured: dict[str, Any] = {}
    monkeypatch.setattr(routes, "load_batch_source_file_bytes", lambda batch: b"xlsx")
    monkeypatch.setattr(
        routes, "analyze_distretti_excel_file", lambda db, data: (GIS_SUMMARY, items)
    )
    monkeypatch.setattr(
        routes.gis_service,
        "create_saved_selection",
        lambda db, payload, user_id: captured.update(payload=payload, user_id=user_id) or "created",
    )

    result = routes.create_distretti_excel_gis_layer(
        BATCH_ID, FakeSession(_batch(filename=filename)), SimpleNamespace(id=11)
    )

    payload = captured["payload"]
    assert (result, captured["user_id"]) == ("created", 11)
    assert (payload.name, payload.color, payload.source_filename) == (
        expected_name,
        "#10B981",
        filename,
    )
    assert payload.import_summary == {
        "processed": 4,
        "found": 2,
        "notFound": 1,
        "multiple": 0,
        "invalid": 3,
        "batch_id": str(BATCH_ID),
        "batch_tipo": "distretti_excel",
    }
    assert [(i.particella_id, i.source_row_index) for i in payload.items] == [
        (first, 1),
        (second, 1),
        (third, 3),
    ]
    assert payload.items[2].source_ref["comune"] == "Arborea"
    assert payload.items[0].source_ref == {
        "comune": "ARBOREA",
        "sezione": "A",
        "foglio": "12",
        "particella": "34",
        "sub": None,
        "esito": "MATCHED",
    }


# --- status / report ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "call",
    [
        pytest.param(lambda db: routes.get_import_status(BATCH_ID, db, None), id="status"),
        pytest.param(
            lambda db: routes.get_import_report(BATCH_ID, None, 1, 50, db, None), id="report"
        ),
    ],
)
def test_import_batch_routes_return_404_for_unknown_batch(call: Any) -> None:
    with pytest.raises(HTTPException) as exc_info:
        call(FakeSession(None))

    assert (exc_info.value.status_code, exc_info.value.detail) == (404, "Import batch not found")


class _Result:
    def __init__(self, value: Any) -> None:
        self.value = value

    def scalar_one(self) -> Any:
        return self.value

    def scalars(self) -> _Result:
        return self

    def all(self) -> Any:
        return self.value


@pytest.mark.parametrize(("tipo", "filtered"), [(None, False), ("", False), ("SUP_ECCEDE", True)])
def test_import_report_applies_tipo_filter_only_when_given(
    tipo: str | None, filtered: bool
) -> None:
    db = FakeSession(_batch())
    results = iter([_Result(0), _Result([])])

    def execute(statement: Any) -> _Result:
        db.executed.append(statement)
        return next(results)

    db.execute = execute

    response = routes.get_import_report(BATCH_ID, tipo, 2, 10, db, None)

    assert (response.total, response.items, response.page, response.page_size) == (0, [], 2, 10)
    count_sql, page_sql = (str(statement) for statement in db.executed)
    assert ("cat_anomalie.tipo =" in count_sql, "cat_anomalie.tipo =" in page_sql) == (
        filtered,
        filtered,
    )
    assert "ORDER BY cat_anomalie.created_at DESC" in page_sql
