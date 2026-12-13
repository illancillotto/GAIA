"""Characterization of the COMUNE_FOGLIO_PARTICELLA row branch of execute_bulk_search_payload.

Pins results and their order, candidate queries and their order, commit/rollback
timing, progress counters and error rows across the four row outcomes
(invalid, no candidates, multiple candidates, single candidate).
"""

from __future__ import annotations

import asyncio
from types import SimpleNamespace
from typing import Any
from uuid import uuid4

import pytest

from app.modules.catasto.routes.anagrafica import execution
from app.schemas.catasto_phase1 import (
    CatAnagraficaBulkSearchRequest,
    CatAnagraficaBulkSearchRow,
    CatAnagraficaBulkSearchRowResult,
    CatAnagraficaMatch,
)


class _DB:
    def __init__(self, events: list[str], *, commit_errors: list[Exception] | None = None) -> None:
        self.events = events
        self.commit_errors = list(commit_errors or [])
        self.particelle: dict[object, object] = {}

    def get(self, model: object, key: object) -> object:
        self.events.append("get")
        return self.particelle.get(key)

    def commit(self) -> None:
        self.events.append("commit")
        if self.commit_errors:
            raise self.commit_errors.pop(0)

    def rollback(self) -> None:
        self.events.append("rollback")


def _particella(label: str) -> SimpleNamespace:
    return SimpleNamespace(id=uuid4(), foglio="12", particella=label)


def _match(particella: Any, note: str | None = None) -> CatAnagraficaMatch:
    return CatAnagraficaMatch(
        particella_id=particella.id,
        foglio=particella.foglio,
        particella=particella.particella,
        note=note,
    )


def _row(index: int, **fields: str | None) -> CatAnagraficaBulkSearchRow:
    return CatAnagraficaBulkSearchRow(row_index=index, **fields)


def _payload(*rows: CatAnagraficaBulkSearchRow) -> CatAnagraficaBulkSearchRequest:
    return CatAnagraficaBulkSearchRequest(
        kind="COMUNE_FOGLIO_PARTICELLA_INTESTATARI", include_capacitas_live=False, rows=list(rows)
    )


@pytest.fixture
def env(monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    events: list[str] = []
    state: dict[str, Any] = {
        "events": events,
        "queries": [],
        "candidates": {},
        "sub_match": {},
        "live_only": [],
        "resolvers": [],
    }

    class _Resolver:
        def __init__(self, db: object) -> None:
            self.dirty = False
            self.closed = False
            state["resolvers"].append(self)

        async def enrich_match(
            self, particella: Any, match: CatAnagraficaMatch
        ) -> CatAnagraficaMatch:
            events.append(f"enrich:{particella.particella}")
            self.dirty = True
            return match.model_copy(update={"note": "live"})

        async def find_live_only_matches(self, **kwargs: Any) -> list[CatAnagraficaMatch]:
            events.append("live_only")
            state["live_only"].append(kwargs)
            self.dirty = True
            return []

        async def close(self) -> None:
            events.append("close")
            self.closed = True

    def query_candidates(db: object, **kwargs: Any) -> list[object]:
        state["queries"].append(kwargs)
        events.append(f"query:{kwargs['particella_norm']}")
        value = state["candidates"].get(kwargs["particella_norm"], [])
        if isinstance(value, Exception):
            raise value
        return value

    def load_presence(db: object, ids: set[object]) -> set[object]:
        events.append(f"presence:{len(ids)}")
        return set(ids)

    def build_match(db: object, particella: Any, **kwargs: Any) -> CatAnagraficaMatch:
        events.append(f"build:{particella.particella}:{kwargs}")
        return _match(particella)

    def build_sub_matches(db: object, particella: Any, **kwargs: Any) -> list[CatAnagraficaMatch]:
        events.append(f"subs:{particella.particella}:{kwargs}")
        return [_match(particella, "sub-a"), _match(particella, "sub-b")]

    def find_sub_match(db: object, *args: Any, **kwargs: Any) -> CatAnagraficaMatch | None:
        events.append(f"find_sub:{args}:{kwargs}")
        return state["sub_match"].get(args[1])

    monkeypatch.setattr(execution, "_CapacitasAuthoritativeResolver", _Resolver)
    monkeypatch.setattr(execution, "_query_particelle_candidates", query_candidates)
    monkeypatch.setattr(execution, "_load_consorzio_presence_by_particella_ids", load_presence)
    monkeypatch.setattr(execution, "_build_match", build_match)
    monkeypatch.setattr(execution, "_build_consorzio_sub_matches", build_sub_matches)
    monkeypatch.setattr(execution, "_find_consorzio_sub_match", find_sub_match)
    return state


def _run(
    payload: CatAnagraficaBulkSearchRequest, db: _DB
) -> list[CatAnagraficaBulkSearchRowResult]:
    async def on_row(
        done: int,
        total: int,
        row: CatAnagraficaBulkSearchRow,
        results: list[CatAnagraficaBulkSearchRowResult],
    ) -> None:
        db.events.append(f"progress:{done}/{total}:row{row.row_index}:{results[-1].esito}")

    response = asyncio.run(
        execution.execute_bulk_search_payload(payload, db, on_row_processed=on_row)
    )
    return response.results


def test_row_outcomes_order_queries_commits_and_progress(env: dict[str, Any]) -> None:
    multi_a, multi_b = _particella("20"), _particella("20")
    single = _particella("30")
    single_sub = _particella("40")
    sub_ref = _particella("10")
    env["candidates"] = {"20": [multi_a, multi_b], "30": [single], "40": [single_sub]}
    env["sub_match"] = {"10": _match(sub_ref)}
    db = _DB(env["events"])
    db.particelle[sub_ref.id] = sub_ref

    results = _run(
        _payload(
            _row(1, comune="Oristano", foglio="12", particella=None),
            _row(2, comune="Oristano", foglio="12", particella="10", sub="A"),
            _row(3, comune=None, foglio="12", particella="11"),
            _row(4, comune="Oristano", foglio="12 sez. B", particella="20"),
            _row(5, comune="Oristano", sezione="c", foglio="12", particella="30"),
            _row(6, comune="Oristano", foglio="12", particella="40", sub="2"),
            _row(7, comune="Oristano", foglio="12", particella="50"),
        ),
        db,
    )

    assert [(r.row_index, r.esito, r.message, r.matches_count) for r in results] == [
        (1, "INVALID_ROW", "Campi obbligatori mancanti (comune/foglio/particella).", None),
        (2, "FOUND", "OK", 1),
        (3, "INVALID_ROW", "Campi obbligatori mancanti (comune/foglio/particella).", None),
        (4, "MULTIPLE_MATCHES", "Trovate 2 particelle. Specifica meglio comune/sezione/sub.", 2),
        (5, "FOUND", "OK", 2),
        (6, "FOUND", "OK", 1),
        (7, "NOT_FOUND", "Nessuna particella trovata.", None),
    ]
    assert [
        (r.comune_input, r.sezione_input, r.foglio_input, r.particella_input, r.sub_input)
        for r in results[:4]
    ] == [
        ("Oristano", None, "12", None, None),
        ("Oristano", None, "12", "10", "A"),
        (None, None, "12", "11", None),
        ("Oristano", None, "12 sez. B", "20", None),
    ]
    assert results[1].particella_id == sub_ref.id and results[1].match.note == "live"
    assert [m.note for m in results[3].matches] == ["live", "live"]
    assert results[3].particella_id is None and results[3].match is None
    assert results[4].particella_id == single.id and results[4].match.note == "live"
    assert [m.note for m in results[4].matches] == ["live", "live"]
    assert results[5].matches is None and results[5].match.particella_id == single_sub.id

    assert env["queries"] == [
        {
            "comune_norm": "Oristano",
            "sezione_norm": None,
            "foglio_norm": "12",
            "particella_norm": "10",
            "sub_norm": "A",
        },
        {
            "comune_norm": "Oristano",
            "sezione_norm": "B",
            "foglio_norm": "12",
            "particella_norm": "20",
            "sub_norm": None,
        },
        {
            "comune_norm": "Oristano",
            "sezione_norm": "c",
            "foglio_norm": "12",
            "particella_norm": "30",
            "sub_norm": None,
        },
        {
            "comune_norm": "Oristano",
            "sezione_norm": None,
            "foglio_norm": "12",
            "particella_norm": "40",
            "sub_norm": "2",
        },
        {
            "comune_norm": "Oristano",
            "sezione_norm": None,
            "foglio_norm": "12",
            "particella_norm": "50",
            "sub_norm": None,
        },
    ]
    assert env["live_only"] == [
        {"comune": "Oristano", "foglio": "12", "particella": "50", "sub": None}
    ]
    auth = "{'live_authoritative': True}"
    pres = "{'presente_in_catasto_consorzio': True, 'live_authoritative': True}"
    assert env["events"] == [
        "progress:1/7:row1:INVALID_ROW",
        "query:10",
        f"find_sub:('12', '10', 'A', 'Oristano'):{auth}",
        "get",
        "enrich:10",
        # no-candidate sub match: dirty left uncommitted
        "progress:2/7:row2:FOUND",
        # invalid row does not commit the pending live change
        "progress:3/7:row3:INVALID_ROW",
        "query:20",
        "presence:2",
        f"build:20:{pres}",
        "enrich:20",
        f"build:20:{pres}",
        "enrich:20",
        "commit",
        "progress:4/7:row4:MULTIPLE_MATCHES",
        "query:30",
        "presence:1",
        f"build:30:{pres}",
        "enrich:30",
        f"subs:30:{auth}",
        "enrich:30",
        "enrich:30",
        "commit",
        "progress:5/7:row5:FOUND",
        "query:40",
        "presence:1",
        f"build:40:{pres}",
        "enrich:40",
        "commit",
        "progress:6/7:row6:FOUND",
        "query:50",
        "live_only",
        "commit",
        "progress:7/7:row7:NOT_FOUND",
        "close",
    ]


def test_no_candidate_sub_match_left_dirty_on_last_row_is_not_committed(
    env: dict[str, Any],
) -> None:
    sub_ref = _particella("10")
    env["sub_match"] = {"10": _match(sub_ref)}
    db = _DB(env["events"])
    db.particelle[sub_ref.id] = sub_ref

    results = _run(_payload(_row(1, comune="Oristano", foglio="12", particella="10", sub="A")), db)

    assert [r.esito for r in results] == ["FOUND"]
    assert "commit" not in env["events"] and "rollback" not in env["events"]
    assert env["events"][-1] == "close"
    assert env["resolvers"][0].dirty is True and env["resolvers"][0].closed is True


@pytest.mark.parametrize(
    ("candidates", "first_esito"),
    [("multi", "MULTIPLE_MATCHES"), ("single", "FOUND")],
)
def test_commit_failure_appends_result_then_error_and_rolls_back(
    env: dict[str, Any], candidates: str, first_esito: str
) -> None:
    items = [_particella("20"), _particella("20")] if candidates == "multi" else [_particella("20")]
    env["candidates"] = {"20": items, "30": [_particella("30")]}
    db = _DB(env["events"], commit_errors=[RuntimeError("commit failed")])

    results = _run(
        _payload(
            _row(1, comune="Oristano", foglio="12", particella="20", sub="9"),
            _row(2, comune="Oristano", foglio="12", particella="30", sub="9"),
        ),
        db,
    )

    assert [(r.row_index, r.esito, r.message) for r in results] == [
        (1, first_esito, results[0].message),
        (1, "ERROR", "commit failed"),
        (2, "FOUND", "OK"),
    ]
    error = results[1]
    assert (error.comune_input, error.foglio_input, error.particella_input, error.sub_input) == (
        "Oristano",
        "12",
        "20",
        "9",
    )
    tail = [
        e for e in env["events"] if e.split(":")[0] in {"commit", "rollback", "progress", "close"}
    ]
    assert tail == [
        "commit",
        "rollback",
        "progress:2/2:row1:ERROR",
        "commit",
        "progress:3/2:row2:FOUND",
        "close",
    ]


def test_query_error_without_dirty_live_skips_rollback_and_continues(env: dict[str, Any]) -> None:
    env["candidates"] = {"20": RuntimeError("query boom"), "30": [_particella("30")]}
    db = _DB(env["events"])

    results = _run(
        _payload(
            _row(1, comune="Oristano", foglio="12", particella="20", sub="9"),
            _row(2, comune="Oristano", foglio="12", particella="30", sub="9"),
        ),
        db,
    )

    assert [(r.esito, r.message) for r in results] == [("ERROR", "query boom"), ("FOUND", "OK")]
    assert "rollback" not in env["events"]
    assert env["events"][:2] == ["query:20", "progress:1/2:row1:ERROR"]
