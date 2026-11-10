"""Characterization of the rebuild + log steps of ``enrich_match`` (W1263).

Pins, for both live terreni sync paths, the exact log record (template, args,
level, logger, function name) and its position right after ``_build_match``.
Fake collaborators only: no Capacitas client, no database.
"""

from __future__ import annotations

import asyncio
import logging
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest

from app.modules.catasto.routes.anagrafica import resolvers
from app.schemas.catasto_phase1 import CatAnagraficaMatch, CatAnagraficaUtenzaSummary

PID = UUID("00000000-0000-0000-0000-000000000123")
FIRST = (
    "Capacitas live terreni sync riuscita: "
    "particella_id=%s comune=%s sezione=%s foglio=%s particella=%s"
)
MISSING = (
    "Capacitas live contesto certificato mancante: "
    "particella_id=%s comune=%s sezione=%s foglio=%s particella=%s cco=%s"
)
SECOND = (
    "Capacitas live terreni sync riuscita dopo contesto mancante: "
    "particella_id=%s comune=%s sezione=%s foglio=%s particella=%s"
)
CONTEXT = (PID, "Uras", "B", "12", "34")


class _EventHandler(logging.Handler):
    def __init__(self, events: list[tuple]) -> None:
        super().__init__(level=logging.INFO)
        self.events = events

    def emit(self, record: logging.LogRecord) -> None:
        self.events.append(
            ("log", record.name, record.levelname, record.funcName, record.msg, record.args)
        )


def _match(note: str, *, utenza: bool) -> CatAnagraficaMatch:
    match = CatAnagraficaMatch(
        particella_id=uuid4(),
        foglio="12",
        particella="34",
        utenza_latest=CatAnagraficaUtenzaSummary(id=uuid4(), cco="CCO9") if utenza else None,
    )
    match.note = note
    return match


CASES = [
    pytest.param(
        False,
        [True, False],
        [None],
        [
            ("sync",),
            ("presence", (PID,)),
            ("build", PID, True),
            ("log", FIRST, CONTEXT),
            ("cert_params", "rebuilt-0"),
            ("log", MISSING, (*CONTEXT, "CCO9")),
            ("sync",),
        ],
        "rebuilt-0",
        id="first-sync-rebuild-then-missing-context",
    ),
    pytest.param(
        True,
        [True],
        [None, None],
        [
            ("cert_params", "orig"),
            ("log", MISSING, (*CONTEXT, "CCO9")),
            ("sync",),
            ("presence", (PID,)),
            ("build", PID, True),
            ("log", SECOND, CONTEXT),
            ("cert_params", "rebuilt-0"),
        ],
        "rebuilt-0",
        id="second-sync-rebuild-after-missing-context",
    ),
    pytest.param(
        True,
        [False],
        [None],
        [("cert_params", "orig"), ("log", MISSING, (*CONTEXT, "CCO9")), ("sync",)],
        "orig",
        id="second-sync-fails-no-rebuild-no-log",
    ),
]


@pytest.mark.parametrize(("utenza", "syncs", "params", "expected", "result_note"), CASES)
def test_enrich_match_rebuild_log_records(
    monkeypatch: pytest.MonkeyPatch,
    utenza: bool,
    syncs: list[bool],
    params: list[object],
    expected: list[tuple],
    result_note: str,
) -> None:
    events: list[tuple] = []
    sync_answers = iter(syncs)
    param_answers = iter(params)
    resolver = resolvers._CapacitasLiveResolver(SimpleNamespace())

    async def sync(p: object) -> bool:
        events.append(("sync",))
        return next(sync_answers)

    def presence(db: object, ids: set) -> set:
        events.append(("presence", tuple(ids)))
        return set(ids)

    def build_match(db: object, p: object, *, presente_in_catasto_consorzio: bool) -> object:
        events.append(("build", p.id, presente_in_catasto_consorzio))
        return _match("rebuilt-0", utenza=True)

    def resolve_cert_params(p: object, match: CatAnagraficaMatch) -> None:
        events.append(("cert_params", match.note))
        return next(param_answers)

    monkeypatch.setattr(resolver, "_sync_particella_from_live_terreni", sync)
    monkeypatch.setattr(resolver, "_resolve_cert_params", resolve_cert_params)
    monkeypatch.setattr(resolvers, "_build_match", build_match)
    monkeypatch.setattr(resolvers, "_load_consorzio_presence_by_particella_ids", presence)
    particella = SimpleNamespace(
        id=PID, nome_comune="Uras", sezione_catastale="B", foglio="12", particella="34"
    )
    handler = _EventHandler(events)
    previous_level = resolvers.logger.level
    resolvers.logger.addHandler(handler)
    resolvers.logger.setLevel(logging.INFO)
    try:
        result = asyncio.run(resolver.enrich_match(particella, _match("orig", utenza=utenza)))
    finally:
        resolvers.logger.removeHandler(handler)
        resolvers.logger.setLevel(previous_level)

    logs = [event for event in events if event[0] == "log"]
    assert all(event[1:4] == (resolvers.logger.name, "INFO", "enrich_match") for event in logs)
    assert [
        (event[0], event[4], event[5]) if event[0] == "log" else event for event in events
    ] == expected
    assert result.note == result_note
