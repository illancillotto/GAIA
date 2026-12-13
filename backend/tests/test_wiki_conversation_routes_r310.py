"""Characterization tests for the wiki conversation routes (slice R310).

The route callables are invoked directly with the read models and services
replaced by recorders, so no database, network or API key is involved.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi import HTTPException

from app.modules.wiki.routes import conversations as routes
from app.modules.wiki.schemas import (
    WikiConversationFlagUpdate,
    WikiConversationMetricsBackfillRequest,
    WikiConversationUpdate,
)

DB = object()
ADMIN = SimpleNamespace(role="admin")
VIEWER = SimpleNamespace(role="viewer")


@pytest.fixture(autouse=True)
def _no_api_keys(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("CODEX_LB_API_KEY", raising=False)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)


class _ReadModelStub:
    def __init__(self) -> None:
        self.calls: list[tuple[str, Any, Any, str]] = []
        self.results: dict[str, Any] = {}

    def recorder(self, name: str):
        def _read_model(db: Any, current_user: Any, term: str) -> Any:
            self.calls.append((name, db, current_user, term))
            return self.results.get(name)

        return _read_model


@pytest.fixture
def stub(monkeypatch: pytest.MonkeyPatch) -> _ReadModelStub:
    read_models = _ReadModelStub()
    monkeypatch.setattr(routes, "get_nas_user_read_model", read_models.recorder("nas"))
    monkeypatch.setattr(routes, "get_share_read_model", read_models.recorder("share"))
    monkeypatch.setattr(
        routes, "get_ruolo_subject_by_reference_read_model", read_models.recorder("ruolo")
    )
    return read_models


def _resolve(entity_key: str | None, module_key: str | None = None) -> dict[str, Any]:
    result = routes.resolve_conversation_context_link(
        entity_key=entity_key,
        module_key=module_key,
        db=DB,
        current_user=ADMIN,
    )
    return result.model_dump()


def _link(href: str | None, resolved: bool, kind: str) -> dict[str, Any]:
    return {"href": href, "resolved": resolved, "resolution_kind": kind}


def test_nas_user_resolved_uses_payload_id(stub: _ReadModelStub) -> None:
    stub.results["nas"] = {"id": 42}
    assert _resolve("accessi.nas-users.mrossi", "ruolo") == _link(
        "/nas-control/users/42", True, "nas_user"
    )
    assert stub.calls == [("nas", DB, ADMIN, "mrossi")]


def test_nas_user_missing_falls_back_to_quoted_search(stub: _ReadModelStub) -> None:
    assert _resolve("accessi.nas-users.m rossi/è&x") == _link(
        "/nas-control/users?q=m%20rossi/%C3%A8%26x", False, "nas_user_search"
    )
    assert stub.calls == [("nas", DB, ADMIN, "m rossi/è&x")]


def test_nas_user_prefix_is_removed_everywhere(stub: _ReadModelStub) -> None:
    _resolve("accessi.nas-users.a.accessi.nas-users.b")
    assert stub.calls == [("nas", DB, ADMIN, "a.b")]


def test_nas_user_lookup_skips_read_model_and_uses_module(stub: _ReadModelStub) -> None:
    assert _resolve("accessi.nas-users.lookup", "accessi") == _link("/nas-control", False, "module")
    assert _resolve("accessi.nas-users.lookup") == _link(None, False, "none")
    assert stub.calls == []


@pytest.mark.parametrize("prefix", ["accessi.shares.", "accessi.share."])
def test_share_resolved_uses_payload_id(stub: _ReadModelStub, prefix: str) -> None:
    stub.results["share"] = {"id": "s-1"}
    assert _resolve(f"{prefix}progetti") == _link("/nas-control/shares/s-1", True, "share")
    assert stub.calls == [("share", DB, ADMIN, "progetti")]


@pytest.mark.parametrize("prefix", ["accessi.shares.", "accessi.share."])
def test_share_missing_falls_back_to_quoted_search(stub: _ReadModelStub, prefix: str) -> None:
    assert _resolve(f"{prefix}a.b c") == _link(
        "/nas-control/shares?q=a.b%20c", False, "share_search"
    )
    assert stub.calls == [("share", DB, ADMIN, "a.b c")]


def test_share_lookup_skips_read_model_and_uses_module(stub: _ReadModelStub) -> None:
    assert _resolve("accessi.shares.lookup", "catasto") == _link("/catasto", False, "module")
    assert _resolve("accessi.share.lookup", "unknown") == _link(None, False, "none")
    assert stub.calls == []


def test_ruolo_subject_first_latest_item_wins(stub: _ReadModelStub) -> None:
    stub.results["ruolo"] = {"latest_items": [{"id": "av-1"}, {"id": "av-2"}], "subject_id": "sub"}
    assert _resolve("ruolo.subjects.ABC") == _link("/ruolo/avvisi/av-1", True, "ruolo_avviso")
    assert stub.calls == [("ruolo", DB, ADMIN, "ABC")]


@pytest.mark.parametrize(
    "latest_items",
    [None, [], "not-a-list", ["not-a-dict"], [{"id": ""}], [{"other": 1}]],
)
def test_ruolo_subject_falls_back_to_subject_id(stub: _ReadModelStub, latest_items: Any) -> None:
    stub.results["ruolo"] = {"latest_items": latest_items, "subject_id": "a b/1"}
    assert _resolve("ruolo.subjects.ABC") == _link(
        "/ruolo/avvisi?subject_id=a%20b/1", True, "ruolo_subject"
    )


def test_ruolo_subject_numeric_subject_id_is_stringified(stub: _ReadModelStub) -> None:
    stub.results["ruolo"] = {"subject_id": 7}
    assert _resolve("ruolo.subjects.ABC") == _link(
        "/ruolo/avvisi?subject_id=7", True, "ruolo_subject"
    )


class _MappingLike:
    def __init__(self, data: dict[str, Any]) -> None:
        self._data = data

    def get(self, key: str) -> Any:
        return self._data.get(key)

    def __getitem__(self, key: str) -> Any:
        return self._data[key]


def test_ruolo_non_dict_payload_ignores_latest_items(stub: _ReadModelStub) -> None:
    stub.results["ruolo"] = _MappingLike({"latest_items": [{"id": "av"}], "subject_id": "s"})
    assert _resolve("ruolo.subjects.ABC") == _link(
        "/ruolo/avvisi?subject_id=s", True, "ruolo_subject"
    )


@pytest.mark.parametrize("payload", [None, {}, {"latest_items": [], "subject_id": ""}])
def test_ruolo_subject_without_match_falls_back_to_search(
    stub: _ReadModelStub, payload: Any
) -> None:
    stub.results["ruolo"] = payload
    assert _resolve("ruolo.subjects.x y.ruolo.subjects.z") == _link(
        "/ruolo/avvisi?q=x%20y.z", False, "ruolo_search"
    )
    assert stub.calls == [("ruolo", DB, ADMIN, "x y.z")]


def test_ruolo_lookup_skips_read_model_and_uses_module(stub: _ReadModelStub) -> None:
    assert _resolve("ruolo.subjects.lookup", "ruolo") == _link("/ruolo", False, "module")
    assert stub.calls == []


@pytest.mark.parametrize(
    ("module_key", "href"),
    [
        ("accessi", "/nas-control"),
        ("catasto", "/catasto"),
        ("operazioni", "/operazioni"),
        ("riordino", "/riordino"),
        ("ruolo", "/ruolo"),
        ("utenze", "/utenze"),
    ],
)
@pytest.mark.parametrize("entity_key", [None, "", "other.entity", "accessi.nas-users"])
def test_module_links(
    stub: _ReadModelStub, entity_key: str | None, module_key: str, href: str
) -> None:
    assert _resolve(entity_key, module_key) == _link(href, False, "module")
    assert stub.calls == []


@pytest.mark.parametrize("module_key", [None, "", "wiki", "ACCESSI"])
def test_unknown_module_returns_default_link(stub: _ReadModelStub, module_key: str | None) -> None:
    assert _resolve(None, module_key) == _link(None, False, "none")


# --- Other routes in the module (full-file coverage) -------------------------


def _detail(exc_info: pytest.ExceptionInfo[HTTPException]) -> tuple[int, str]:
    return exc_info.value.status_code, exc_info.value.detail


def test_require_wiki_admin_rejects_non_admin() -> None:
    with pytest.raises(HTTPException) as exc_info:
        routes._require_wiki_admin(VIEWER)
    assert _detail(exc_info) == (403, "Accesso riservato agli amministratori.")
    routes._require_wiki_admin(SimpleNamespace(role="super_admin"))


@pytest.mark.parametrize(
    ("payload", "detail"),
    [
        ({"start_date": "bad", "end_date": "2026-01-01"}, "Date backfill non valide."),
        (
            {"start_date": "2026-02-01", "end_date": "2026-01-01"},
            "start_date deve precedere end_date.",
        ),
        (
            {"start_date": "2026-01-01", "end_date": "2026-01-02", "data_complete_from": "x"},
            "data_complete_from non valida.",
        ),
    ],
)
def test_parse_backfill_request_dates_errors(payload: dict[str, str], detail: str) -> None:
    with pytest.raises(HTTPException) as exc_info:
        routes._parse_backfill_request_dates(WikiConversationMetricsBackfillRequest(**payload))
    assert _detail(exc_info) == (422, detail)


def test_latest_backfill_job_none(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        routes, "get_latest_wiki_conversation_metrics_backfill_job", lambda db: None
    )
    assert routes.get_latest_conversation_metrics_backfill(db=DB, current_user=ADMIN) is None


def test_backfill_job_chain_not_found(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        routes, "get_wiki_conversation_metrics_backfill_job_chain", lambda db, root_job_id: None
    )
    with pytest.raises(HTTPException) as exc_info:
        routes.get_conversation_metrics_backfill_job_chain(
            root_job_id=uuid.uuid4(), db=DB, current_user=ADMIN
        )
    assert _detail(exc_info) == (404, "Chain backfill non trovata.")


def test_backfill_job_requires_admin_and_existing_job(monkeypatch: pytest.MonkeyPatch) -> None:
    job = SimpleNamespace(
        id=uuid.uuid4(),
        parent_job_id=None,
        retry_count=0,
        status="queued",
        requested_by="admin",
        start_date="2026-01-01",
        end_date="2026-01-02",
        data_complete_from="2026-01-01",
        progress_total_days=2,
        progress_completed_days=0,
        progress_percent=0,
        progress_message=None,
        error_detail=None,
        created_at=datetime(2026, 1, 1, tzinfo=UTC),
        started_at=None,
        finished_at=None,
    )
    jobs = {job.id: job}
    monkeypatch.setattr(
        routes, "get_wiki_conversation_metrics_backfill_job", lambda db, job_id: jobs.get(job_id)
    )
    with pytest.raises(HTTPException) as exc_info:
        routes.get_conversation_metrics_backfill_job(job_id=job.id, db=DB, current_user=VIEWER)
    assert _detail(exc_info) == (403, "Accesso riservato agli amministratori.")
    with pytest.raises(HTTPException) as exc_info:
        routes.get_conversation_metrics_backfill_job(job_id=uuid.uuid4(), db=DB, current_user=ADMIN)
    assert _detail(exc_info) == (404, "Job backfill non trovato.")
    read = routes.get_conversation_metrics_backfill_job(job_id=job.id, db=DB, current_user=ADMIN)
    assert read.id == job.id
    assert read.is_latest_attempt is False


def test_retry_backfill_job_not_found(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        routes,
        "retry_wiki_conversation_metrics_backfill_job",
        lambda db, current_user, job_id: None,
    )
    with pytest.raises(HTTPException) as exc_info:
        routes.retry_conversation_metrics_backfill_job(
            job_id=uuid.uuid4(), db=DB, current_user=ADMIN
        )
    assert _detail(exc_info) == (404, "Job backfill non trovato.")


def test_get_conversation_not_found(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        routes, "get_wiki_conversation", lambda db, conversation_id, current_user: None
    )
    with pytest.raises(HTTPException) as exc_info:
        routes.get_conversation(conversation_id=uuid.uuid4(), db=DB, current_user=ADMIN)
    assert _detail(exc_info) == (404, "Conversazione Wiki non trovata.")


def test_update_conversation_status_not_found(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(routes, "update_wiki_conversation", lambda db, **kwargs: None)
    with pytest.raises(HTTPException) as exc_info:
        routes.update_conversation_status(
            conversation_id=uuid.uuid4(),
            payload=WikiConversationUpdate(),
            db=DB,
            current_user=ADMIN,
        )
    assert _detail(exc_info) == (404, "Conversazione Wiki non trovata.")


def test_flag_conversation_permission_and_not_found(monkeypatch: pytest.MonkeyPatch) -> None:
    def _deny(db: Any, **kwargs: Any) -> None:
        raise PermissionError("Operazione non consentita.")

    monkeypatch.setattr(routes, "flag_wiki_conversation", _deny)
    with pytest.raises(HTTPException) as exc_info:
        routes.flag_conversation(
            conversation_id=uuid.uuid4(),
            payload=WikiConversationFlagUpdate(),
            db=DB,
            current_user=ADMIN,
        )
    assert _detail(exc_info) == (403, "Operazione non consentita.")
    monkeypatch.setattr(routes, "flag_wiki_conversation", lambda db, **kwargs: None)
    with pytest.raises(HTTPException) as exc_info:
        routes.flag_conversation(
            conversation_id=uuid.uuid4(),
            payload=WikiConversationFlagUpdate(),
            db=DB,
            current_user=ADMIN,
        )
    assert _detail(exc_info) == (404, "Conversazione Wiki non trovata.")
