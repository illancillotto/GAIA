"""Contratto delle route GIS: argomenti passati ai servizi ed errori HTTP."""

from __future__ import annotations

from collections.abc import Callable
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from fastapi import HTTPException

from app.modules.catasto.routes import gis
from app.modules.catasto.services.dui_overlay import DuiDependencyUnavailableError

DB: Any = object()
USER: Any = SimpleNamespace(id=7)
BBOX = SimpleNamespace(
    min_lon=8.5,
    min_lat=39.8,
    max_lon=8.6,
    max_lat=39.9,
    max_tile_km2=1.0,
    max_tiles=2,
    count=100,
    max_pages_per_tile=3,
)
PLAN = SimpleNamespace(
    categories=["nuove_in_ade"],
    geometry_threshold_m=1.0,
    confirm=True,
    allow_suppress_missing=False,
)


class Recorder:
    def __init__(self, outcome: Any) -> None:
        self.outcome = outcome
        self.calls: list[tuple[tuple[Any, ...], dict[str, Any]]] = []

    def __call__(self, *args: Any, **kwargs: Any) -> Any:
        self.calls.append((args, kwargs))
        if isinstance(self.outcome, Exception):
            raise self.outcome
        return self.outcome


def _bypass_response_model(monkeypatch: pytest.MonkeyPatch, name: str) -> None:
    monkeypatch.setattr(gis, name, lambda **values: values)


ADE_ROUTES: list[tuple[str, str, Callable[[], Any], int]] = [
    (
        "sync_ade_parcels_bbox",
        "AdeWfsSyncBboxResponse",
        lambda: gis.sync_ade_wfs_bbox(BBOX, DB, USER),
        400,
    ),
    (
        "get_latest_ade_sync_run_status",
        "AdeWfsRunStatusResponse",
        lambda: gis.get_latest_ade_wfs_run_status(DB, USER),
        404,
    ),
    (
        "get_ade_sync_run_status",
        "AdeWfsRunStatusResponse",
        lambda: gis.get_ade_wfs_run_status("run", DB, USER),
        400,
    ),
    (
        "mark_ade_sync_run_failed",
        "AdeWfsRunStatusResponse",
        lambda: gis.mark_ade_wfs_run_failed("run", DB, USER),
        400,
    ),
    (
        "get_ade_alignment_report",
        "AdeAlignmentReportResponse",
        lambda: gis.get_ade_wfs_alignment_report("run", 1.0, DB, USER),
        400,
    ),
    (
        "preview_ade_alignment_apply",
        "AdeAlignmentApplyPreviewResponse",
        lambda: gis.preview_ade_wfs_alignment_apply("run", PLAN, DB, USER),
        400,
    ),
    (
        "apply_ade_alignment",
        "AdeAlignmentApplyResponse",
        lambda: gis.apply_ade_wfs_alignment("run", PLAN, DB, USER),
        400,
    ),
    (
        "get_ade_alignment_audit_run_detail",
        "AdeAlignmentHistoryRunDetail",
        lambda: gis.get_ade_wfs_alignment_history_detail("run", DB, USER),
        400,
    ),
]


@pytest.mark.parametrize(("service", "model", "call", "status_code"), ADE_ROUTES)
def test_ade_routes_return_the_service_result_or_a_client_error(
    monkeypatch: pytest.MonkeyPatch,
    service: str,
    model: str,
    call: Callable[[], Any],
    status_code: int,
) -> None:
    _bypass_response_model(monkeypatch, model)
    recorder = Recorder({"run_id": "run"})
    monkeypatch.setattr(gis, service, recorder)
    assert call() == {"run_id": "run"}
    assert recorder.calls[0][0][0] is DB

    recorder.outcome = ValueError("richiesta non valida")
    with pytest.raises(HTTPException) as error:
        call()
    assert (error.value.status_code, error.value.detail) == (status_code, "richiesta non valida")


def test_ade_sync_reports_an_unreachable_wfs(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(gis, "sync_ade_parcels_bbox", Recorder(httpx.ConnectError("offline")))
    with pytest.raises(HTTPException) as error:
        gis.sync_ade_wfs_bbox(BBOX, DB, USER)
    assert error.value.status_code == 502


def test_async_ade_sync_queues_a_run_for_the_current_user(monkeypatch: pytest.MonkeyPatch) -> None:
    _bypass_response_model(monkeypatch, "AdeWfsSyncBboxResponse")
    run = SimpleNamespace(
        id="run",
        status="queued",
        progress_phase="queued",
        progress_message=None,
        request_bbox_json={},
        tiles=None,
        tiles_completed=None,
    )
    recorder = Recorder(run)
    monkeypatch.setattr(gis, "create_ade_sync_run", recorder)
    response: Any = gis.sync_ade_wfs_bbox_async(BBOX, DB, USER)
    assert (response["run_id"], response["status"], response["tiles"]) == ("run", "queued", 0)
    assert recorder.calls[0][1]["created_by"] == USER.id

    recorder.outcome = ValueError("bbox troppo grande")
    with pytest.raises(HTTPException) as error:
        gis.sync_ade_wfs_bbox_async(BBOX, DB, USER)
    assert error.value.status_code == 400


def test_alignment_history_wraps_every_run(monkeypatch: pytest.MonkeyPatch) -> None:
    _bypass_response_model(monkeypatch, "AdeAlignmentHistoryRunSummary")
    monkeypatch.setattr(gis, "list_ade_alignment_audit_runs", Recorder([{"id": 1}, {"id": 2}]))
    assert gis.list_ade_wfs_alignment_history(50, DB, USER) == [{"id": 1}, {"id": 2}]


@pytest.mark.parametrize(
    ("service", "call"),
    [
        ("get_dui_latest_layer", lambda: gis.read_dui_2026_latest_layer(DB, USER)),
        ("get_dui_domanda_detail", lambda: gis.read_dui_2026_domanda_detail("D-1", DB, USER)),
    ],
)
def test_dui_routes_translate_source_errors(
    monkeypatch: pytest.MonkeyPatch, service: str, call: Callable[[], Any]
) -> None:
    recorder = Recorder("layer")
    monkeypatch.setattr(gis, service, recorder)
    assert call() == "layer"
    for failure, status_code in (
        (DuiDependencyUnavailableError("libreria assente"), 503),
        (FileNotFoundError("file assente"), 404),
        (ValueError("file non valido"), 400),
    ):
        recorder.outcome = failure
        with pytest.raises(HTTPException) as error:
            call()
        assert error.value.status_code == status_code


def test_selection_routes_delegate_to_the_gis_services(monkeypatch: pytest.MonkeyPatch) -> None:
    body: Any = SimpleNamespace(geometry={"type": "Polygon"}, filters=None)
    cases: list[tuple[str, Callable[[], Any], tuple[Any, ...]]] = [
        (
            "get_delivery_point_popup_data",
            lambda: gis.get_delivery_point_popup("dp", DB, USER),
            (DB, "dp"),
        ),
        (
            "get_whitecompany_reports_layer",
            lambda: gis.read_whitecompany_reports_layer(None, None, None, None, 10, DB, USER),
            (DB,),
        ),
        ("search_particelle", lambda: gis.search_particelle(body, DB, USER), (DB, body)),
        (
            "select_by_geometry",
            lambda: gis.select_by_geometry(body, DB, USER),
            (DB, body.geometry, None),
        ),
        (
            "resolve_particelle_refs",
            lambda: gis.resolve_particelle_refs(body, DB, USER),
            (DB, body),
        ),
        ("list_saved_selections", lambda: gis.list_saved_selections(DB, USER), (DB, 7)),
        (
            "create_saved_selection",
            lambda: gis.create_saved_selection(body, DB, USER),
            (DB, body, 7),
        ),
        ("get_saved_selection", lambda: gis.get_saved_selection("s", DB, USER), (DB, "s", 7)),
        (
            "update_saved_selection",
            lambda: gis.update_saved_selection("s", body, DB, USER),
            (DB, "s", body, 7),
        ),
    ]
    for service, call, expected in cases:
        recorder = Recorder(service)
        monkeypatch.setattr(gis.gis_service, service, recorder)
        assert call() == service
        assert recorder.calls[0][0] == expected

    removal = Recorder(None)
    monkeypatch.setattr(gis.gis_service, "delete_saved_selection", removal)
    assert gis.delete_saved_selection("s", DB, USER).status_code == 204
    assert removal.calls[0][0] == (DB, "s", 7)

    export = Recorder("file")
    monkeypatch.setattr(gis.gis_export_service, "export_particelle", export)
    assert gis.export_selection(" a, ,b", gis.GisExportFormat.csv, DB, USER) == "file"
    assert export.calls[0][0] == (DB, ["a", "b"], gis.GisExportFormat.csv)
