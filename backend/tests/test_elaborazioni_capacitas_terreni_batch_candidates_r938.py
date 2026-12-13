"""Characterization of ``_sync_batch_item_with_candidates`` (R938).

No network and no Capacitas credential is used: the client is a synthetic fake,
``sync_terreni_for_request`` is either recorded by a stub or run for real on an
in-memory SQLite database. Every case fixes the order of client calls, sync calls
and rollbacks, their arguments, and the returned value or raised error.
"""

from __future__ import annotations

import asyncio
from collections.abc import Generator
from dataclasses import dataclass, field
from typing import Any

import pytest
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.catasto_phase1 import CatConsorzioUnit
from app.modules.elaborazioni.capacitas.models import (
    CapacitasTerreniBatchItem,
    CapacitasTerreniBatchRequest,
    CapacitasTerreniSearchRequest,
    CapacitasTerreniSearchResult,
    CapacitasTerreniSyncResponse,
    CapacitasTerrenoRow,
)
from app.services import elaborazioni_capacitas_terreni as terreni

RESPONSE = CapacitasTerreniSyncResponse(
    total_rows=1,
    imported_rows=1,
    imported_certificati=0,
    imported_details=0,
    linked_units=0,
    linked_occupancies=0,
    search_key="stub",
)


class ProbeClient:
    """Fake client: ``search_terreni`` answers per frazione_id (rows count or an error)."""

    def __init__(self, events: list[tuple[Any, ...]], probe: dict[str, int | Exception]) -> None:
        self._events = events
        self._probe = probe

    async def search_terreni(
        self, request: CapacitasTerreniSearchRequest
    ) -> CapacitasTerreniSearchResult:
        self._events.append(
            ("search", request.frazione_id, request.foglio, request.particella, request.sub)
        )
        outcome = self._probe.get(request.frazione_id, 0)
        if isinstance(outcome, Exception):
            raise outcome
        rows = [
            CapacitasTerrenoRow(cco=f"C{request.frazione_id}", row_visual_state="ok")
            for _ in range(outcome)
        ]
        return CapacitasTerreniSearchResult(total=len(rows), rows=rows)


class RecordingDb:
    def __init__(self, events: list[tuple[Any, ...]]) -> None:
        self._events = events

    def rollback(self) -> None:
        self._events.append(("rollback",))


@dataclass
class Case:
    candidates: list[str]
    item: dict[str, Any] = field(default_factory=dict)
    batch: dict[str, Any] = field(default_factory=dict)
    probe: dict[str, int | Exception] = field(default_factory=dict)
    sync: dict[str, Exception] = field(default_factory=dict)
    expected_events: list[tuple[Any, ...]] = field(default_factory=list)
    expected_error: type[BaseException] | None = None
    expected_message: str | None = None
    expected_hits: list[dict[str, Any]] | None = None


def _sync(
    frazione_id: str,
    credential_id: int | None = None,
    certificati: bool = False,
    details: bool = False,
):
    return ("sync", frazione_id, "1", "2", "", credential_id, certificati, details, 25)


def _search(frazione_id: str, sub: str = "") -> tuple[Any, ...]:
    return ("search", frazione_id, "1", "2", sub)


CASES: dict[str, Case] = {
    "single_candidate_skips_probe_and_uses_batch_defaults": Case(
        candidates=["08"],
        batch={"credential_id": 5, "fetch_certificati": True, "fetch_details": False},
        expected_events=[_sync("08", 5, True, False)],
    ),
    "item_overrides_win_over_batch_even_when_false": Case(
        candidates=["08"],
        item={"credential_id": 7, "fetch_certificati": False, "fetch_details": True},
        batch={"credential_id": 5, "fetch_certificati": True, "fetch_details": False},
        expected_events=[_sync("08", 7, False, True)],
    ),
    "probe_single_hit_restricts_to_8_not_08": Case(
        candidates=["08", "8"],
        probe={"8": 2},
        expected_events=[_search("08"), _search("8"), _sync("8")],
    ),
    "probe_errors_are_ignored_and_all_candidates_tried": Case(
        candidates=["08", "8"],
        probe={"08": RuntimeError("rete"), "8": 0},
        sync={"08": RuntimeError("Particella non trovata")},
        expected_events=[_search("08"), _search("8"), _sync("08"), ("rollback",), _sync("8")],
    ),
    "ambiguous_without_comune": Case(
        candidates=["04", "11"],
        probe={"04": 1, "11": 2},
        expected_events=[_search("04"), _search("11")],
        expected_error=terreni.CapacitasFrazioneAmbiguaError,
        expected_message=(
            "Particella 1/2 trovata in 2 frazioni distinte per comune 'n/d': richiede risoluzione manuale."
        ),
        expected_hits=[
            {"frazione_id": "04", "n_rows": 1, "ccos": ["C04"], "stati": ["ok"]},
            {"frazione_id": "11", "n_rows": 2, "ccos": ["C11"], "stati": ["ok"]},
        ],
    ),
    "ambiguous_with_blank_comune": Case(
        candidates=["04", "11"],
        item={"comune": "   "},
        probe={"04": 1, "11": 1},
        expected_events=[_search("04"), _search("11")],
        expected_error=terreni.CapacitasFrazioneAmbiguaError,
        expected_message=(
            "Particella 1/2 trovata in 2 frazioni distinte per comune 'n/d': richiede risoluzione manuale."
        ),
    ),
    "ambiguous_with_padded_comune": Case(
        candidates=["04", "11", "12"],
        item={"comune": " Oristano "},
        probe={"04": 1, "11": 1, "12": 1},
        expected_events=[_search("04"), _search("11"), _search("12")],
        expected_error=terreni.CapacitasFrazioneAmbiguaError,
        expected_message=(
            "Particella 1/2 trovata in 3 frazioni distinte per comune 'Oristano': richiede risoluzione manuale."
        ),
    ),
    "retryable_error_then_success": Case(
        candidates=["10", "11"],
        sync={"10": RuntimeError("Nessun risultato")},
        expected_events=[_search("10"), _search("11"), _sync("10"), ("rollback",), _sync("11")],
    ),
    "all_retryable_errors_with_comune_and_sub": Case(
        candidates=["10", "11"],
        item={"comune": " Uras ", "sub": "3"},
        sync={"10": RuntimeError("No result A"), "11": RuntimeError("No result B")},
        expected_events=[
            _search("10", "3"),
            _search("11", "3"),
            ("sync", "10", "1", "2", "3", None, False, False, 25),
            ("rollback",),
            ("sync", "11", "1", "2", "3", None, False, False, 25),
            ("rollback",),
        ],
        expected_error=RuntimeError,
        expected_message=(
            "Particella 1/2/3 non trovata in nessuna delle 2 frazioni candidate per comune 'Uras'. "
            "Ultimo esito: No result B"
        ),
    ),
    "all_retryable_errors_without_comune_or_sub": Case(
        candidates=["10", "11"],
        item={"comune": ""},
        sync={"10": RuntimeError("non trovata"), "11": RuntimeError("Nessun dato")},
        expected_events=[
            _search("10"),
            _search("11"),
            _sync("10"),
            ("rollback",),
            _sync("11"),
            ("rollback",),
        ],
        expected_error=RuntimeError,
        expected_message=(
            "Particella 1/2 non trovata in nessuna delle 2 frazioni candidate per comune 'n/d'. "
            "Ultimo esito: Nessun dato"
        ),
    ),
    "single_candidate_retryable_error_is_reraised": Case(
        candidates=["10"],
        sync={"10": RuntimeError("Particella non trovata")},
        expected_events=[_sync("10"), ("rollback",)],
        expected_error=RuntimeError,
        expected_message="Particella non trovata",
    ),
    "non_retryable_runtime_error_stops_the_loop": Case(
        candidates=["10", "11"],
        sync={"10": RuntimeError("errore server")},
        expected_events=[_search("10"), _search("11"), _sync("10"), ("rollback",)],
        expected_error=RuntimeError,
        expected_message="errore server",
    ),
    "unexpected_error_rolls_back_and_reraises": Case(
        candidates=["10", "11"],
        sync={"10": ValueError("payload rotto")},
        expected_events=[_search("10"), _search("11"), _sync("10"), ("rollback",)],
        expected_error=ValueError,
        expected_message="payload rotto",
    ),
    "no_candidates_reports_nd_outcome": Case(
        candidates=[],
        item={"comune": "Cabras"},
        expected_events=[],
        expected_error=RuntimeError,
        expected_message=(
            "Particella 1/2 non trovata in nessuna delle 0 frazioni candidate per comune 'Cabras'. "
            "Ultimo esito: n/d"
        ),
    ),
}


@pytest.mark.parametrize("case", CASES.values(), ids=CASES.keys())
def test_sync_batch_item_with_candidates(case: Case, monkeypatch: pytest.MonkeyPatch) -> None:
    events: list[tuple[Any, ...]] = []
    db = RecordingDb(events)
    client = ProbeClient(events, case.probe)

    async def fake_sync(
        sync_db: Any,
        sync_client: Any,
        request: CapacitasTerreniSearchRequest,
        *,
        fetch_certificati: bool,
        fetch_details: bool,
        throttle_ms: int,
    ) -> CapacitasTerreniSyncResponse:
        assert sync_db is db
        assert sync_client is client
        events.append(
            (
                "sync",
                request.frazione_id,
                request.foglio,
                request.particella,
                request.sub,
                request.credential_id,
                fetch_certificati,
                fetch_details,
                throttle_ms,
            )
        )
        error = case.sync.get(request.frazione_id)
        if error is not None:
            raise error
        return RESPONSE

    monkeypatch.setattr(terreni, "sync_terreni_for_request", fake_sync)
    item = CapacitasTerreniBatchItem(foglio="1", particella="2", **case.item)
    batch = CapacitasTerreniBatchRequest(
        items=[item], **{"fetch_certificati": False, "fetch_details": False, **case.batch}
    )
    candidates = list(case.candidates)

    coroutine = terreni._sync_batch_item_with_candidates(
        db,  # type: ignore[arg-type]
        client,  # type: ignore[arg-type]
        batch,
        item,
        candidates,
        throttle_ms=25,
    )
    if case.expected_error is None:
        assert asyncio.run(coroutine) is RESPONSE
    else:
        with pytest.raises(case.expected_error) as exc_info:
            asyncio.run(coroutine)
        assert type(exc_info.value) is case.expected_error
        assert str(exc_info.value) == case.expected_message
        if case.expected_hits is not None:
            assert exc_info.value.candidates == case.expected_hits

    assert events == case.expected_events
    assert candidates == case.candidates


# --------------------------------------------------------------------------- real sync on SQLite


@pytest.fixture()
def sqlite_db() -> Generator[tuple[Session, list[str]], None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    statements: list[str] = []
    event.listen(engine, "before_cursor_execute", lambda *args: statements.append(args[2]))
    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    try:
        yield session, statements
    finally:
        session.close()
        engine.dispose()


class RowsClient:
    def __init__(self, rows_by_frazione: dict[str, list[CapacitasTerrenoRow]]) -> None:
        self._rows = rows_by_frazione
        self.search_calls: list[str] = []

    async def search_terreni(
        self, request: CapacitasTerreniSearchRequest
    ) -> CapacitasTerreniSearchResult:
        self.search_calls.append(request.frazione_id)
        rows = self._rows.get(request.frazione_id, [])
        return CapacitasTerreniSearchResult(total=len(rows), rows=rows)


def test_real_sync_writes_the_unit_of_the_single_hit_frazione(
    sqlite_db: tuple[Session, list[str]],
) -> None:
    db, statements = sqlite_db
    row = CapacitasTerrenoRow(foglio="1", particella="2", sub="", cco="CCO1", com="Uras", fra="8")
    client = RowsClient({"8": [row]})
    item = CapacitasTerreniBatchItem(foglio="1", particella="2", comune="Uras")
    batch = CapacitasTerreniBatchRequest(items=[item], fetch_certificati=False, fetch_details=False)

    result = asyncio.run(
        terreni._sync_batch_item_with_candidates(db, client, batch, item, ["08", "8"])  # type: ignore[arg-type]
    )

    assert client.search_calls == ["08", "8", "8"]
    assert result.total_rows == 1
    assert result.imported_rows == 1
    units = db.scalars(select(CatConsorzioUnit)).all()
    assert [(unit.foglio, unit.particella, unit.subalterno) for unit in units] == [("1", "2", None)]
    assert any(statement.startswith("INSERT INTO cat_consorzio_units") for statement in statements)
