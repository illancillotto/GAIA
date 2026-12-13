"""Characterization of `_sync_particella_item` on a synthetic SQLite database.

No Capacitas login or network call: `sync_terreni_batch` is replaced by a scripted fake
and the client only records `relogin` calls.
"""

from __future__ import annotations

from collections.abc import Iterator
from datetime import datetime
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models.catasto_phase1 import CatComune, CatParticella
from app.modules.elaborazioni.capacitas.apps.involture.client import (
    CapacitasSessionExpiredError,
)
from app.modules.elaborazioni.capacitas.models import (
    CapacitasParticelleSyncJobCreateRequest,
    CapacitasTerreniBatchItemResult,
    CapacitasTerreniBatchResponse,
)
from app.services import elaborazioni_capacitas_particelle_sync as service
from app.services import elaborazioni_capacitas_terreni as terreni

JOB_ID = 41
CANDIDATES = [{"frazione_id": "8"}, {"frazione_id": "08"}]


def _response(*items: CapacitasTerreniBatchItemResult) -> CapacitasTerreniBatchResponse:
    return CapacitasTerreniBatchResponse(
        items=list(items),
        processed_items=len(items),
        failed_items=0,
        total_rows=0,
        imported_rows=0,
        imported_certificati=0,
        imported_details=0,
        linked_units=0,
        linked_occupancies=0,
    )


def _item_result(*, ok: bool, total_rows: int = 0, error: str | None = None):
    return CapacitasTerreniBatchItemResult(
        label="Uras 1/2",
        search_key="k",
        ok=ok,
        total_rows=total_rows,
        imported_certificati=1,
        imported_details=2,
        error=error,
    )


@pytest.fixture
def session_and_log() -> Iterator[tuple[Session, list[str]]]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine, tables=[CatComune.__table__, CatParticella.__table__])
    log: list[str] = []

    @event.listens_for(engine, "before_cursor_execute")
    def _record_sql(conn, cursor, statement, parameters, context, executemany):
        log.append(statement.split()[0])

    db = sessionmaker(bind=engine, autoflush=False)()
    event.listen(db, "after_commit", lambda _session: log.append("commit"))
    event.listen(db, "after_rollback", lambda _session: log.append("rollback"))
    try:
        yield db, log
    finally:
        db.close()
        engine.dispose()


def _seed(db: Session, log: list[str]) -> UUID:
    particella = CatParticella(
        cod_comune_capacitas=1, nome_comune="Uras", foglio="1", particella="2", num_distretto="08"
    )
    db.add(particella)
    db.commit()
    particella_id = particella.id
    log.clear()
    return particella_id


def _sync_item(particella_id: UUID, *, comune: str | None = "Uras", foglio: str = "1"):
    return service.ParticellaSyncItem(
        index=1,
        particella_id=particella_id,
        label="Uras 1/2",
        comune_label=comune,
        sezione="",
        foglio=foglio,
        particella="2",
        sub="",
    )


SYNCED = ("synced", "3 righe, 1 certificati, 2 dettagli", None)
OK_EMPTY = ("skipped", "Nessun risultato Capacitas per la particella.", None)
EXPIRED = CapacitasSessionExpiredError("sessione scaduta")
AMBIGUA = service.CapacitasFrazioneAmbiguaError("frazione ambigua", candidates=CANDIDATES)
WRITE = ["SELECT", "UPDATE", "commit"]
NO_COMUNE = "Comune non disponibile sulla particella."
RECOVER = ["SELECT", "rollback", "SELECT", "UPDATE", "commit"]

CASES = [
    # id, sync outcomes, item kwargs, (status, message, stored error), calls, sql/tx log
    ("synced", [_response(_item_result(ok=True, total_rows=3))], {}, SYNCED, ["sync"], WRITE),
    ("no_rows", [_response(_item_result(ok=True, total_rows=0))], {}, OK_EMPTY, ["sync"], WRITE),
    (
        "error_text",
        [_response(_item_result(ok=False, error="boom"))],
        {},
        ("failed", "boom", "boom"),
        ["sync"],
        WRITE,
    ),
    (
        "error_empty",
        [_response(_item_result(ok=False, error=""))],
        {},
        ("failed", "Errore sync particella.", ""),
        ["sync"],
        WRITE,
    ),
    (
        "error_none",
        [_response(_item_result(ok=False))],
        {},
        ("failed", "Errore sync particella.", None),
        ["sync"],
        WRITE,
    ),
    (
        "relogin_retry",
        [EXPIRED, _response(_item_result(ok=True, total_rows=3))],
        {},
        SYNCED,
        ["sync", "relogin", "sync"],
        WRITE,
    ),
    (
        "relogin_fails",
        [EXPIRED, EXPIRED],
        {},
        ("failed", "sessione scaduta", "sessione scaduta"),
        ["sync", "relogin", "sync"],
        RECOVER,
    ),
    (
        "anomalia",
        [AMBIGUA],
        {},
        ("anomalia", "frazione ambigua", "frazione ambigua"),
        ["sync"],
        RECOVER,
    ),
    (
        "runtime",
        [RuntimeError("rete")],
        {},
        ("failed", "rete", "rete"),
        ["sync"],
        RECOVER,
    ),
    (
        "missing_comune",
        [],
        {"comune": None},
        ("skipped", NO_COMUNE, NO_COMUNE),
        [],
        WRITE,
    ),
]


@pytest.mark.anyio
@pytest.mark.parametrize(
    ("outcomes", "item_kwargs", "expected", "expected_calls", "expected_log"),
    [case[1:] for case in CASES],
    ids=[case[0] for case in CASES],
)
async def test_sync_particella_item_outcomes(
    monkeypatch: pytest.MonkeyPatch,
    session_and_log: tuple[Session, list[str]],
    outcomes: list[object],
    item_kwargs: dict[str, object],
    expected: tuple[str, str, str | None],
    expected_calls: list[str],
    expected_log: list[str],
) -> None:
    db, log = session_and_log
    particella_id = _seed(db, log)
    calls: list[str] = []
    requests: list[object] = []
    scripted = list(outcomes)

    async def fake_sync(sync_db, sync_client, request):
        assert sync_db is db
        assert sync_client is client
        calls.append("sync")
        requests.append(request)
        outcome = scripted.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome

    async def relogin() -> None:
        calls.append("relogin")

    client = SimpleNamespace(relogin=relogin)
    monkeypatch.setattr(service, "sync_terreni_batch", fake_sync)
    payload = CapacitasParticelleSyncJobCreateRequest(fetch_certificati=False, fetch_details=True)
    item = _sync_item(particella_id, **item_kwargs)

    result = await service._sync_particella_item(
        db, client, job_id=JOB_ID, credential_id=9, payload=payload, item=item
    )

    status, message, stored_error = expected
    assert result == {
        "particella_id": str(particella_id),
        "label": "Uras 1/2",
        "status": status,
        "message": message,
    }
    assert calls == expected_calls
    assert scripted == []
    assert log == expected_log
    for request in requests:
        assert request is requests[0]
        assert request.model_dump() == {
            **request.model_dump(),
            "continue_on_error": False,
            "credential_id": 9,
            "fetch_certificati": False,
            "fetch_details": True,
        }
        assert request.items[0].model_dump(include={"label", "comune", "foglio", "sub"}) == {
            "label": "Uras 1/2",
            "comune": "Uras",
            "foglio": "1",
            "sub": "",
        }
    db.expire_all()
    stored = db.get(CatParticella, particella_id)
    assert stored.capacitas_last_sync_status == status
    assert stored.capacitas_last_sync_error == stored_error
    assert stored.capacitas_last_sync_job_id == JOB_ID
    assert isinstance(stored.capacitas_last_sync_at, datetime)
    assert stored.num_distretto == "08"
    if status == "anomalia":
        assert stored.capacitas_anomaly_type == "frazione_ambigua"
        assert stored.capacitas_anomaly_data == {"candidates": CANDIDATES}
    else:
        assert stored.capacitas_anomaly_type is None
        assert stored.capacitas_anomaly_data is None


@pytest.mark.anyio
async def test_sync_particella_item_invalid_local_data_is_recorded(
    monkeypatch: pytest.MonkeyPatch, session_and_log: tuple[Session, list[str]]
) -> None:
    db, log = session_and_log
    particella_id = _seed(db, log)

    async def unexpected_sync(*_args):
        raise AssertionError("sync_terreni_batch must not be called")

    monkeypatch.setattr(service, "sync_terreni_batch", unexpected_sync)

    result = await service._sync_particella_item(
        db,
        SimpleNamespace(),
        job_id=JOB_ID,
        credential_id=None,
        payload=CapacitasParticelleSyncJobCreateRequest(),
        item=_sync_item(particella_id, foglio=""),
    )

    assert result["status"] == "failed"
    assert "foglio" in result["message"]
    assert log == RECOVER
    db.expire_all()
    stored = db.get(CatParticella, particella_id)
    assert stored.capacitas_last_sync_status == "failed"
    assert stored.capacitas_last_sync_error == result["message"]


@pytest.mark.anyio
async def test_sync_particella_item_missing_row_writes_nothing(
    session_and_log: tuple[Session, list[str]],
) -> None:
    db, log = session_and_log
    missing_id = uuid4()

    result = await service._sync_particella_item(
        db,
        SimpleNamespace(),
        job_id=JOB_ID,
        credential_id=None,
        payload=CapacitasParticelleSyncJobCreateRequest(),
        item=_sync_item(missing_id),
    )

    assert result == {
        "particella_id": str(missing_id),
        "label": "Uras 1/2",
        "status": "failed",
        "message": "Particella non trovata durante la sync.",
    }
    assert log == ["SELECT"]


@pytest.mark.anyio
@pytest.mark.parametrize("fails", [False, True], ids=["ok", "error"])
async def test_one_item_batch_always_returns_exactly_one_result(
    monkeypatch: pytest.MonkeyPatch, fails: bool
) -> None:
    """Contract relied on by `_sync_particella_item` (`sync_result.items[0]`)."""

    async def resolve_candidates(_client, _comune, _sezione, _cache):
        return ["8"]

    async def sync_with_candidates(*_args, throttle_ms):
        assert throttle_ms == 0
        if fails:
            raise RuntimeError("")
        return SimpleNamespace(
            search_key="8||1|2|",
            total_rows=3,
            imported_rows=3,
            imported_certificati=1,
            imported_details=2,
            linked_units=0,
            linked_occupancies=0,
        )

    monkeypatch.setattr(terreni, "_resolve_batch_frazione_candidates", resolve_candidates)
    monkeypatch.setattr(terreni, "_sync_batch_item_with_candidates", sync_with_candidates)
    request = terreni.CapacitasTerreniBatchRequest(
        items=[
            terreni.CapacitasTerreniBatchItem(
                label="Uras 1/2", comune="Uras", foglio="1", particella="2"
            )
        ],
        continue_on_error=False,
    )

    response = await terreni.sync_terreni_batch(
        SimpleNamespace(rollback=lambda: None), None, request
    )

    assert len(response.items) == 1
    assert response.items[0].ok is not fails
    assert response.items[0].error == ("" if fails else None)
