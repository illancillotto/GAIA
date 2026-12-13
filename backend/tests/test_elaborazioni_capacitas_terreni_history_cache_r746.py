"""Characterization of the cached anagrafica-history fetch in Capacitas terreni.

Covers the storico cache shared by ``_persist_capacitas_intestatari`` and
``_persist_utenza_intestatari_from_history``. Synthetic in-memory SQLite and a
fake client only: no Capacitas credential and no network are ever used.
"""

from __future__ import annotations

import asyncio
import uuid
from collections.abc import Generator
from datetime import UTC, datetime
from types import SimpleNamespace

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.catasto_phase1 import CatUtenzaIntestatario, CatUtenzaIrrigua
from app.modules.elaborazioni.capacitas.models import (
    CapacitasIntestatario,
    CapacitasStoricoAnagraficaRow,
    CapacitasTerrenoCertificato,
)
from app.services import elaborazioni_capacitas_terreni as terreni

COLLECTED_AT = datetime(2026, 5, 4, 8, 30, tzinfo=UTC)
# Year that never matches the utenza campaign: the fallback link branch is used,
# so no anagrafica detail is ever requested.
UNMATCHED_ROW = CapacitasStoricoAnagraficaRow(history_id="H1", idxana="IDX1", anno="2019")


@pytest.fixture()
def db() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


class HistoryClient:
    def __init__(self, outcome: list[CapacitasStoricoAnagraficaRow] | Exception) -> None:
        self._outcome = outcome
        self.history_calls: list[str] = []

    async def fetch_anagrafica_history(self, *, idxana: str) -> list[CapacitasStoricoAnagraficaRow]:
        self.history_calls.append(idxana)
        if isinstance(self._outcome, Exception):
            raise self._outcome
        return list(self._outcome)

    async def fetch_anagrafica_detail(self, *, history_id: str) -> object:
        raise AssertionError("fetch_anagrafica_detail must not be called")


def _utenza(db: Session) -> CatUtenzaIrrigua:
    utenza = CatUtenzaIrrigua(
        import_batch_id=uuid.uuid4(), anno_campagna=2025, cco="0A1", cod_comune_capacitas=289
    )
    db.add(utenza)
    db.flush()
    return utenza


def _persist(
    db: Session,
    client: HistoryClient,
    idxana: str | None,
    cache: dict[str, list[CapacitasStoricoAnagraficaRow]],
    target_utenze: list[CatUtenzaIrrigua],
) -> None:
    certificato = CapacitasTerrenoCertificato(
        intestatari=[CapacitasIntestatario(idxana=idxana, denominazione="Rossi Mario")]
    )
    asyncio.run(
        terreni._persist_capacitas_intestatari(
            db,
            client,
            SimpleNamespace(id=uuid.uuid4()),
            certificato,
            COLLECTED_AT,
            target_utenze=target_utenze,
            persist_snapshot_intestatari=False,
            storico_cache=cache,
            anagrafica_detail_cache={},
        )
    )
    db.flush()


FAILURE = RuntimeError("history down")


@pytest.mark.parametrize(
    ("idxana", "initial_cache", "outcome", "with_utenza", "expected_calls", "expected_cache"),
    [
        (None, {}, [UNMATCHED_ROW], True, [], {}),
        ("", {}, [UNMATCHED_ROW], True, [], {}),
        ("IDX1", {"IDX1": [UNMATCHED_ROW]}, FAILURE, True, [], {"IDX1": [UNMATCHED_ROW]}),
        ("IDX1", {}, [UNMATCHED_ROW], True, ["IDX1"], {"IDX1": [UNMATCHED_ROW]}),
        # An empty or failed fetch is cached as [] and fetched again for the utenze.
        ("IDX1", {}, [], True, ["IDX1", "IDX1"], {"IDX1": []}),
        ("IDX1", {}, FAILURE, True, ["IDX1", "IDX1"], {"IDX1": []}),
        ("IDX1", {"IDX1": []}, [], True, ["IDX1", "IDX1"], {"IDX1": []}),
        # Without utenze the history step returns before any second fetch.
        ("IDX1", {}, [], False, ["IDX1"], {"IDX1": []}),
        ("IDX1", {}, FAILURE, False, ["IDX1"], {"IDX1": []}),
    ],
)
def test_persist_capacitas_intestatari_history_fetch_and_cache(
    db: Session,
    idxana: str | None,
    initial_cache: dict[str, list[CapacitasStoricoAnagraficaRow]],
    outcome: list[CapacitasStoricoAnagraficaRow] | Exception,
    with_utenza: bool,
    expected_calls: list[str],
    expected_cache: dict[str, list[CapacitasStoricoAnagraficaRow]],
) -> None:
    client = HistoryClient(outcome)
    cache = dict(initial_cache)
    target_utenze = [_utenza(db)] if with_utenza else []

    _persist(db, client, idxana, cache, target_utenze)

    assert client.history_calls == expected_calls
    assert cache == expected_cache
    links = list(db.scalars(select(CatUtenzaIntestatario)).all())
    assert len(links) == (1 if with_utenza else 0)
    for link in links:
        assert (link.history_id, link.anno_riferimento) == (None, 2025)


@pytest.mark.parametrize(
    ("idxana", "prefetched", "initial_cache", "outcome", "expected_calls", "expected_cache"),
    [
        ("IDX1", [UNMATCHED_ROW], {}, FAILURE, [], {}),
        (None, [], {}, FAILURE, [], {}),
        (None, None, {}, FAILURE, [], {}),
        ("IDX1", None, {"IDX1": [UNMATCHED_ROW]}, FAILURE, [], {"IDX1": [UNMATCHED_ROW]}),
        ("IDX1", None, {}, [UNMATCHED_ROW], ["IDX1"], {"IDX1": [UNMATCHED_ROW]}),
        ("IDX1", [], {}, FAILURE, ["IDX1"], {"IDX1": []}),
    ],
)
def test_persist_utenza_intestatari_history_fetch_and_cache(
    db: Session,
    idxana: str | None,
    prefetched: list[CapacitasStoricoAnagraficaRow] | None,
    initial_cache: dict[str, list[CapacitasStoricoAnagraficaRow]],
    outcome: list[CapacitasStoricoAnagraficaRow] | Exception,
    expected_calls: list[str],
    expected_cache: dict[str, list[CapacitasStoricoAnagraficaRow]],
) -> None:
    client = HistoryClient(outcome)
    cache = dict(initial_cache)
    utenza = _utenza(db)
    fallback = SimpleNamespace(id=None)

    resolved = asyncio.run(
        terreni._persist_utenza_intestatari_from_history(
            db,
            client,
            [utenza],
            CapacitasIntestatario(idxana=idxana, denominazione="Rossi Mario"),
            COLLECTED_AT,
            storico_cache=cache,
            anagrafica_detail_cache={},
            fallback_subject=fallback,
            prefetched_history_rows=prefetched,
        )
    )
    db.flush()

    assert resolved is fallback
    assert client.history_calls == expected_calls
    assert cache == expected_cache
    link = db.scalar(select(CatUtenzaIntestatario))
    assert link is not None
    assert (link.history_id, link.anno_riferimento, link.subject_id) == (None, 2025, None)


def test_persist_utenza_intestatari_without_utenze_never_fetches(db: Session) -> None:
    client = HistoryClient(FAILURE)
    cache: dict[str, list[CapacitasStoricoAnagraficaRow]] = {}
    fallback = SimpleNamespace(id=None)

    resolved = asyncio.run(
        terreni._persist_utenza_intestatari_from_history(
            db,
            client,
            [],
            CapacitasIntestatario(idxana="IDX1"),
            COLLECTED_AT,
            storico_cache=cache,
            anagrafica_detail_cache={},
            fallback_subject=fallback,
        )
    )

    assert resolved is fallback
    assert client.history_calls == []
    assert cache == {}
