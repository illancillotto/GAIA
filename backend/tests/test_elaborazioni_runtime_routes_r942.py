"""Route-level characterization of the elaborazioni runtime router (slice R942).

Handlers are called directly with the service layer replaced by stubs, so each
row fixes how a service outcome is mapped to an HTTP status, detail or message.
"""

from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from uuid import UUID

import pytest
from fastapi import HTTPException
from fastapi.responses import FileResponse, StreamingResponse

from app.modules.elaborazioni import runtime_routes
from app.services.elaborazioni_batches import (
    BatchConflictError,
    BatchNotFoundError,
    BatchValidationError,
    RequestNotFoundError,
)
from app.services.elaborazioni_captcha import (
    ElaborazioneCaptchaConflictError,
    ElaborazioneCaptchaRequestNotFoundError,
)
from app.services.elaborazioni_credentials import (
    ElaborazioneConnectionTestNotFoundError,
    ElaborazioneCredentialConfigurationError,
    ElaborazioneCredentialNotFoundError,
)

ITEM_ID = UUID("00000000-0000-0000-0000-000000000042")
USER = SimpleNamespace(id=7)
DB = object()


def raiser(exc: Exception):
    def call(*_args: object, **_kwargs: object) -> object:
        raise exc

    return call


def returning(value: object):
    return lambda *_args, **_kwargs: value


def validated(value: object) -> tuple[str, object]:
    return ("validated", value)


@pytest.fixture(autouse=True)
def stub_response_models(monkeypatch: pytest.MonkeyPatch) -> None:
    validator = SimpleNamespace(model_validate=validated)
    for name in (
        "ElaborazioneCredentialResponse",
        "ElaborazioneBatchResponse",
        "ElaborazioneRichiestaResponse",
    ):
        monkeypatch.setattr(runtime_routes, name, validator)
    monkeypatch.setattr(runtime_routes, "ElaborazioneRuoloAutoSyncConfigResponse", validator)


CAPTCHA_PAYLOAD = SimpleNamespace(text="abc")
HANDLER_ARGS: dict[str, dict[str, object]] = {
    "update_auto_job_control": {"control_key": "k", "payload": SimpleNamespace(enabled=True)},
    "save_credentials": {"payload": None},
    "test_credentials": {"payload": None},
    "get_credential": {"credential_id": ITEM_ID},
    "patch_credential": {"credential_id": ITEM_ID, "payload": None},
    "remove_credential": {"credential_id": ITEM_ID},
    "get_test_credentials_status": {"test_id": ITEM_ID},
    "update_ruolo_autosync_config_route": {"payload": None},
    "run_ruolo_autosync_now_route": {},
    "create_single_visura": {"payload": None},
    "solve_captcha": {"request_id": ITEM_ID, "payload": CAPTCHA_PAYLOAD},
}
for _batch_handler in (
    "get_batch",
    "download_batch_documents",
    "download_batch_report_json",
    "download_batch_report_markdown",
    "start_batch_route",
    "cancel_batch_route",
    "retry_failed_batch_route",
):
    HANDLER_ARGS[_batch_handler] = {"batch_id": ITEM_ID}
for _request_handler in (
    "get_single_visura",
    "download_request_artifacts",
    "get_request_artifact_preview",
    "captcha_image",
    "skip_captcha",
):
    HANDLER_ARGS[_request_handler] = {"request_id": ITEM_ID}

ConfigError = ElaborazioneCredentialConfigurationError
CaptchaMissing = ElaborazioneCaptchaRequestNotFoundError
CaptchaConflict = ElaborazioneCaptchaConflictError

# (handler, patched service, raised error, expected status); the detail is str(error).
ERROR_CASES = [
    ("update_auto_job_control", "update_elaborazione_auto_job_control", ValueError("k?"), 404),
    ("save_credentials", "create_credential", ConfigError("no key"), 503),
    ("test_credentials", "queue_credentials_connection_test", ConfigError("no key"), 409),
    (
        "test_credentials",
        "queue_credentials_connection_test",
        ElaborazioneCredentialNotFoundError("none"),
        409,
    ),
    ("patch_credential", "update_credential", ConfigError("no key"), 503),
    ("patch_credential", "update_credential", ElaborazioneCredentialNotFoundError("gone"), 404),
    (
        "get_test_credentials_status",
        "get_connection_test_for_user",
        ElaborazioneConnectionTestNotFoundError("no test"),
        404,
    ),
    ("update_ruolo_autosync_config_route", "update_ruolo_autosync_config", ValueError("lock"), 409),
    ("run_ruolo_autosync_now_route", "maintain_ruolo_autosync", ValueError("busy"), 409),
    ("get_batch", "get_batch_for_user", BatchNotFoundError("nb"), 404),
    ("download_batch_documents", "get_batch_for_user", BatchNotFoundError("nb"), 404),
    ("download_batch_report_json", "get_batch_for_user", BatchNotFoundError("nb"), 404),
    ("download_batch_report_markdown", "get_batch_for_user", BatchNotFoundError("nb"), 404),
    ("start_batch_route", "start_batch", BatchNotFoundError("nb"), 404),
    ("start_batch_route", "start_batch", BatchConflictError("running"), 409),
    ("start_batch_route", "start_batch", ConfigError("cfg"), 409),
    ("cancel_batch_route", "cancel_batch", BatchNotFoundError("nb"), 404),
    ("cancel_batch_route", "cancel_batch", BatchConflictError("done"), 409),
    ("retry_failed_batch_route", "retry_failed_batch", BatchNotFoundError("nb"), 404),
    ("retry_failed_batch_route", "retry_failed_batch", BatchConflictError("none"), 409),
    ("create_single_visura", "create_single_visura_batch", BatchConflictError("dup"), 409),
    ("create_single_visura", "create_single_visura_batch", ConfigError("cfg"), 409),
    ("get_single_visura", "get_request_for_user", RequestNotFoundError("nr"), 404),
    ("download_request_artifacts", "get_request_for_user", RequestNotFoundError("nr"), 404),
    ("get_request_artifact_preview", "get_request_for_user", RequestNotFoundError("nr"), 404),
    ("captcha_image", "get_captcha_request_for_user", CaptchaMissing("nc"), 404),
    ("solve_captcha", "submit_manual_captcha_solution", CaptchaMissing("nc"), 404),
    ("solve_captcha", "submit_manual_captcha_solution", CaptchaConflict("late"), 409),
    ("skip_captcha", "skip_captcha_request", CaptchaMissing("nc"), 404),
    ("skip_captcha", "skip_captcha_request", CaptchaConflict("late"), 409),
]


def call_handler(handler: str) -> object:
    return getattr(runtime_routes, handler)(current_user=USER, db=DB, **HANDLER_ARGS[handler])


@pytest.mark.parametrize(("handler", "service", "error", "status_code"), ERROR_CASES)
def test_service_errors_map_to_http_errors(
    monkeypatch: pytest.MonkeyPatch,
    handler: str,
    service: str,
    error: Exception,
    status_code: int,
) -> None:
    monkeypatch.setattr(runtime_routes, service, raiser(error))

    with pytest.raises(HTTPException) as excinfo:
        call_handler(handler)

    assert (excinfo.value.status_code, excinfo.value.detail) == (status_code, str(error))
    assert excinfo.value.__cause__ is error


def test_single_visura_validation_error_keeps_structured_detail(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    error = BatchValidationError("bad", [{"row": 1}])
    monkeypatch.setattr(runtime_routes, "create_single_visura_batch", raiser(error))

    with pytest.raises(HTTPException) as excinfo:
        call_handler("create_single_visura")

    assert excinfo.value.status_code == 422
    assert excinfo.value.detail == {"message": "bad", "errors": [{"row": 1}]}
    assert excinfo.value.__cause__ is error


def batch_with(**values: object) -> SimpleNamespace:
    defaults = {"id": ITEM_ID, "name": "Batch", "report_json_path": None, "report_md_path": None}
    return SimpleNamespace(**{**defaults, **values})


def request_with(**values: object) -> SimpleNamespace:
    defaults = {"id": ITEM_ID, "artifact_dir": None, "captcha_image_path": None}
    return SimpleNamespace(**{**defaults, **values})


MISSING_CREDENTIAL = f"SISTER credential {ITEM_ID} not found"
NO_JSON = "Batch JSON report not available"
NO_MARKDOWN = "Batch Markdown report not available"
NO_ARTIFACT_DIR = "No artifact directory stored for request"

# (handler, patched service, service result, expected 404 detail)
NOT_FOUND_CASES = [
    ("get_credential", "get_credential_for_user", None, MISSING_CREDENTIAL),
    ("remove_credential", "delete_credential", False, MISSING_CREDENTIAL),
    ("download_batch_report_json", "get_batch_for_user", batch_with(), NO_JSON),
    (
        "download_batch_report_json",
        "get_batch_for_user",
        batch_with(report_json_path="/synthetic/missing.json"),
        NO_JSON,
    ),
    ("download_batch_report_markdown", "get_batch_for_user", batch_with(), NO_MARKDOWN),
    (
        "download_batch_report_markdown",
        "get_batch_for_user",
        batch_with(report_md_path="/synthetic/missing.md"),
        NO_MARKDOWN,
    ),
    ("download_request_artifacts", "get_request_for_user", request_with(), NO_ARTIFACT_DIR),
    ("get_request_artifact_preview", "get_request_for_user", request_with(), NO_ARTIFACT_DIR),
    (
        "get_request_artifact_preview",
        "get_request_for_user",
        request_with(artifact_dir="/synthetic/missing-dir"),
        "Stored request artifacts are missing",
    ),
    (
        "captcha_image",
        "get_captcha_request_for_user",
        request_with(),
        "No CAPTCHA image stored for request",
    ),
    (
        "captcha_image",
        "get_captcha_request_for_user",
        request_with(captcha_image_path="/synthetic/missing.png"),
        "Stored CAPTCHA image is missing",
    ),
]


@pytest.mark.parametrize(("handler", "service", "result", "detail"), NOT_FOUND_CASES)
def test_missing_resources_answer_not_found(
    monkeypatch: pytest.MonkeyPatch,
    handler: str,
    service: str,
    result: object,
    detail: str,
) -> None:
    monkeypatch.setattr(runtime_routes, service, returning(result))

    with pytest.raises(HTTPException) as excinfo:
        call_handler(handler)

    assert (excinfo.value.status_code, excinfo.value.detail) == (404, detail)


def test_batch_download_without_documents_is_not_found(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[tuple[object, ...]] = []
    monkeypatch.setattr(runtime_routes, "get_batch_for_user", returning(batch_with()))
    monkeypatch.setattr(
        runtime_routes, "list_documents_for_batch", lambda *args: calls.append(args) or []
    )

    with pytest.raises(HTTPException) as excinfo:
        runtime_routes.download_batch_documents(batch_id=ITEM_ID, current_user=USER, db=DB)

    assert (excinfo.value.status_code, excinfo.value.detail) == (
        404,
        "No PDF documents available for this batch",
    )
    assert calls == [(DB, USER.id, ITEM_ID)]


@pytest.mark.parametrize(
    ("handler", "attribute", "media_type"),
    [
        ("download_batch_report_json", "report_json_path", "application/json"),
        ("download_batch_report_markdown", "report_md_path", "text/markdown"),
    ],
)
def test_existing_batch_reports_are_served(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, handler: str, attribute: str, media_type: str
) -> None:
    report = tmp_path / "report.out"
    report.write_text("report")
    batch = batch_with()
    setattr(batch, attribute, str(report))
    monkeypatch.setattr(runtime_routes, "get_batch_for_user", returning(batch))

    response = getattr(runtime_routes, handler)(batch_id=ITEM_ID, current_user=USER, db=DB)

    assert isinstance(response, FileResponse)
    assert (response.path, response.media_type) == (str(report), media_type)


def test_successful_lookups_validate_the_service_result(monkeypatch: pytest.MonkeyPatch) -> None:
    credential = object()
    batches = [SimpleNamespace(name="a"), SimpleNamespace(name="b")]
    synced: list[object] = []
    monkeypatch.setattr(runtime_routes, "get_credential_for_user", returning(credential))
    monkeypatch.setattr(
        runtime_routes, "list_batches_for_user", lambda db, user_id, status: batches
    )
    monkeypatch.setattr(
        runtime_routes, "sync_batch_counters", lambda db, batch: synced.append(batch)
    )
    monkeypatch.setattr(runtime_routes, "get_ruolo_autosync_config", returning("config"))
    monkeypatch.setattr(runtime_routes, "retry_failed_batch", returning("retried"))
    monkeypatch.setattr(runtime_routes, "list_pending_captcha_requests", returning(["r1", "r2"]))
    monkeypatch.setattr(
        runtime_routes, "get_manual_captcha_summary_for_user", returning({"pending": 3})
    )
    monkeypatch.setattr(
        runtime_routes, "ElaborazioneCaptchaSummaryResponse", lambda **values: values
    )

    assert runtime_routes.get_credential(credential_id=ITEM_ID, current_user=USER, db=DB) == (
        "validated",
        credential,
    )
    assert runtime_routes.list_batches(current_user=USER, db=DB, status_filter="processing") == [
        ("validated", batches[0]),
        ("validated", batches[1]),
    ]
    assert synced == batches
    assert runtime_routes.get_ruolo_autosync_config_route(current_user=USER, db=DB) == (
        "validated",
        "config",
    )
    assert runtime_routes.pending_captcha_requests(current_user=USER, db=DB) == [
        ("validated", "r1"),
        ("validated", "r2"),
    ]
    assert runtime_routes.captcha_summary(current_user=USER, db=DB) == {"pending": 3}
    assert runtime_routes.retry_failed_batch_route(batch_id=ITEM_ID, current_user=USER, db=DB) == (
        "validated",
        "retried",
    )


@pytest.mark.parametrize(
    ("default_credential", "deleted", "message"),
    [
        (None, None, "No credentials stored"),
        (SimpleNamespace(id=ITEM_ID), True, "Credentials deleted"),
    ],
)
def test_remove_default_credentials_messages(
    monkeypatch: pytest.MonkeyPatch, default_credential: object, deleted: object, message: str
) -> None:
    deletions: list[object] = []
    monkeypatch.setattr(
        runtime_routes, "get_default_credential_for_user", returning(default_credential)
    )
    monkeypatch.setattr(
        runtime_routes,
        "delete_credential",
        lambda db, user_id, cid: deletions.append(cid) or deleted,
    )

    response = runtime_routes.remove_credentials(current_user=USER, db=DB)

    assert response.message == message
    assert deletions == ([] if default_credential is None else [ITEM_ID])


def test_operation_messages_for_idle_runtime(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(runtime_routes, "release_processing_batches_for_user", returning((0, [])))
    monkeypatch.setattr(runtime_routes, "maintain_ruolo_autosync", returning(None))

    released = runtime_routes.release_sister_credentials(current_user=USER, db=DB)
    autosync = runtime_routes.run_ruolo_autosync_now_route(current_user=USER, db=DB)

    assert (released.success, released.message) == (
        True,
        "Nessun batch visure in esecuzione da fermare",
    )
    assert autosync.message == "Autosync verificato: nessun nuovo batch da avviare."


def test_artifact_download_skips_directories(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    (tmp_path / "nested").mkdir()
    (tmp_path / "nested" / "page.html").write_text("<html/>")
    monkeypatch.setattr(
        runtime_routes, "get_request_for_user", returning(request_with(artifact_dir=str(tmp_path)))
    )

    response = runtime_routes.download_request_artifacts(
        request_id=ITEM_ID, current_user=USER, db=DB
    )

    assert isinstance(response, StreamingResponse)
    assert (
        response.headers["content-disposition"]
        == f'attachment; filename="request-{ITEM_ID}-artifacts.zip"'
    )


def test_artifact_preview_without_images_is_not_found(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    (tmp_path / "notes.txt").write_text("no image")
    monkeypatch.setattr(
        runtime_routes, "get_request_for_user", returning(request_with(artifact_dir=str(tmp_path)))
    )

    with pytest.raises(HTTPException) as excinfo:
        runtime_routes.get_request_artifact_preview(request_id=ITEM_ID, current_user=USER, db=DB)

    assert (excinfo.value.status_code, excinfo.value.detail) == (
        404,
        "No artifact preview available for request",
    )


@pytest.mark.parametrize(
    ("entries", "expected"),
    [
        ({"preview-not-found.png/": None, "final-failed.png": "x"}, "final-failed.png"),
        ({"a.png/": None, "b.jpg": "x"}, "b.jpg"),
        ({"z.webp": "x", "y.jpeg": "x"}, "y.jpeg"),
        ({"a.png/": None, "notes.txt": "x"}, None),
    ],
)
def test_preview_path_resolution_order(
    tmp_path: Path, entries: dict[str, str | None], expected: str | None
) -> None:
    for name, content in entries.items():
        if content is None:
            (tmp_path / name.rstrip("/")).mkdir()
        else:
            (tmp_path / name).write_text(content)

    resolved = runtime_routes._resolve_request_artifact_preview_path(tmp_path)

    assert resolved == (None if expected is None else tmp_path / expected)


class FakeResult:
    def __init__(self, rows: list[tuple[object, ...]]) -> None:
        self.rows = rows

    def all(self) -> list[tuple[object, ...]]:
        return self.rows


def test_anpr_run_records_aggregate_calls_per_subject() -> None:
    started = datetime(2026, 10, 1, 8, tzinfo=UTC)
    run = SimpleNamespace(
        id="run-1",
        started_at=started,
        completed_at=started - timedelta(hours=1),
        triggered_by="cron",
    )
    rows = [
        ("s1", " Rossi ", "Mario", "RSSMRA", None, "C001", "ok", None, started),
        ("s1", "Rossi", "Mario", "RSSMRA", None, "C001", "error", "boom", started),
        ("s1", "Rossi", "Mario", "RSSMRA", None, "C015", "ok", None, started),
        ("s2", None, None, "VRDLGU", None, "C001", "deceased", None, started),
    ]
    statements: list[object] = []

    def execute(statement: object) -> FakeResult:
        statements.append(statement)
        return FakeResult(rows)

    records = runtime_routes._build_anpr_run_records(SimpleNamespace(execute=execute), run)

    assert [(r.id, r.display_name, r.final_esito, r.calls_made, r.call_types) for r in records] == [
        ("run-1:s1", "Rossi Mario", "ok", 3, ["C001", "C015"]),
        ("run-1:s2", "VRDLGU", "deceased", 1, ["C001"]),
    ]
    assert len(statements) == 1


def test_latest_materialized_ruolo_year_reads_scalar() -> None:
    db = SimpleNamespace(execute=lambda statement: SimpleNamespace(scalar_one_or_none=lambda: 2025))

    assert runtime_routes._resolve_latest_materialized_ruolo_year(db) == 2025
