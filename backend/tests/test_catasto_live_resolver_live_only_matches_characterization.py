"""Characterization of ``_CapacitasLiveResolver.find_live_only_matches``.

This is the live path that serves Capacitas-only matches (callers:
``execution.execute_bulk_search_payload`` and the authoritative resolver).
Every Capacitas interaction is a synthetic fake: no login, no credential,
no network. The tests pin the lookup order and arguments, the order and
deduplication of the returned matches and the untouched ``num_distretto``.
"""

from __future__ import annotations

import asyncio
from types import SimpleNamespace
from uuid import uuid4

import pytest

from app.modules.catasto.routes.anagrafica import resolvers
from app.schemas.catasto_phase1 import CatAnagraficaMatch


def _live_match(row: SimpleNamespace, lookup_comune: str) -> CatAnagraficaMatch:
    return CatAnagraficaMatch(
        particella_id=uuid4(),
        comune=lookup_comune,
        foglio=row.foglio,
        particella=row.particella,
        subalterno=row.sub,
        num_distretto=row.num_distretto,
        presente_in_catasto_consorzio=False,
        cert_com=row.com,
        cert_pvc=row.pvc,
        cert_fra=row.fra,
        anomalie_count=0,
        anomalie_top=[],
    )


def _row(
    name: str, *, com: str = "165", sub: str | None = None, distretto: str = "8"
) -> SimpleNamespace:
    return SimpleNamespace(
        name=name,
        com=com,
        pvc="080",
        fra="38",
        foglio="1",
        particella="2",
        sub=sub,
        num_distretto=distretto,
    )


A = _row("A")
A_DUP = _row("A-dup")
A_SUB = _row("A-sub", sub="3")
B = _row("B", com="280", distretto="08")

CASES = [
    pytest.param(
        "Uras",
        None,
        {"Uras": ("FOUND", [A, A_DUP, A_SUB])},
        ["Uras"],
        [("A", "Uras", "8"), ("A-sub", "Uras", "8")],
        id="dedup-keeps-first-and-order",
    ),
    pytest.param(
        "Arborea",
        "Terralba",
        {"Arborea": ("FOUND", [A]), "Terralba": ("FOUND", [B, A_DUP])},
        ["Arborea", "Terralba"],
        [("A", "Arborea", "8"), ("B", "Terralba", "08")],
        id="alternate-comune-appended-distretto-untouched",
    ),
    pytest.param(
        "Arborea",
        "arborea",
        {"Arborea": ("NOT_FOUND", [A])},
        ["Arborea"],
        [],
        id="alternate-equal-casefold-skipped-and-not-found-ignored",
    ),
    pytest.param(
        "Arborea",
        "Terralba",
        {"Arborea": ("NOT_FOUND", [A]), "Terralba": ("AMBIGUOUS", [B])},
        ["Arborea", "Terralba"],
        [("B", "Terralba", "08")],
        id="not-found-then-alternate-hit",
    ),
]


@pytest.mark.parametrize(("comune", "alternate", "results", "expected_lookups", "expected"), CASES)
def test_find_live_only_matches_order_dedup_and_lookups(
    monkeypatch: pytest.MonkeyPatch,
    comune: str,
    alternate: str | None,
    results: dict[str, tuple[str, list[SimpleNamespace]]],
    expected_lookups: list[str],
    expected: list[tuple[str, str, str]],
) -> None:
    client = object()
    resolver = resolvers._CapacitasLiveResolver(SimpleNamespace())
    collect_calls: list[tuple[object, dict[str, object]]] = []
    built: list[tuple[str, str, str]] = []
    hydrated: list[str] = []
    sources: dict[int, str] = {}

    async def ensure_client() -> object:
        return client

    async def collect(live_client: object, **kwargs: object) -> list:
        collect_calls.append((live_client, kwargs))
        return [SimpleNamespace(row=row) for row in results[str(kwargs["comune"])][1]]

    def classify(hits: list) -> tuple[str, None, list]:
        status = results[collect_calls[-1][1]["comune"]][0]
        return status, None, hits

    def build(row: SimpleNamespace, *, input_comune: str, lookup_comune: str) -> CatAnagraficaMatch:
        built.append((row.name, input_comune, lookup_comune))
        match = _live_match(row, lookup_comune)
        sources[id(match)] = row.name
        return match

    async def hydrate(match: CatAnagraficaMatch, row: SimpleNamespace) -> CatAnagraficaMatch:
        hydrated.append(row.name)
        return match

    monkeypatch.setattr(resolver, "_ensure_client", ensure_client)
    monkeypatch.setattr(resolvers, "_alternate_live_lookup_comune", lambda value: alternate)
    monkeypatch.setattr(resolvers, "_collect_live_search_hits", collect)
    monkeypatch.setattr(resolvers, "_classify_live_search_hits", classify)
    monkeypatch.setattr(resolver, "_build_live_only_match_from_row", build)
    monkeypatch.setattr(resolver, "_hydrate_live_match_from_row", hydrate)

    matches = asyncio.run(
        resolver.find_live_only_matches(comune=comune, foglio="1", particella="2", sub="9")
    )

    assert [kwargs["comune"] for _, kwargs in collect_calls] == expected_lookups
    for live_client, kwargs in collect_calls:
        assert live_client is client
        assert kwargs == {
            "comune": kwargs["comune"],
            "sezione": None,
            "foglio": "1",
            "particella": "2",
            "sub": "9",
            "frazione_cache": resolver._frazione_cache,
        }
    assert [(sources[id(m)], m.comune, m.num_distretto) for m in matches] == expected
    assert hydrated == [name for name, _, _ in built]
    assert all(input_comune == comune for _, input_comune, _ in built)
    assert resolver.dirty is False
