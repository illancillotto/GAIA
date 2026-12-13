"""Characterization of the batch frazione candidate resolution (synthetic, no Capacitas)."""

from __future__ import annotations

import asyncio

import pytest

from app.modules.elaborazioni.capacitas.models import CapacitasLookupOption
from app.services import elaborazioni_capacitas_terreni as terreni


class _FrazioniClient:
    def __init__(self, options: list[tuple[str, str]]) -> None:
        self._options = [
            CapacitasLookupOption(id=option_id, display=display) for option_id, display in options
        ]
        self.calls: list[str] = []

    async def search_frazioni(self, query: str) -> list[CapacitasLookupOption]:
        self.calls.append(query)
        return list(self._options)


def _resolve(
    client: _FrazioniClient, comune: str | None, sezione: str | None, cache: dict[str, list[str]]
) -> list[str]:
    return asyncio.run(terreni._resolve_batch_frazione_candidates(client, comune, sezione, cache))


ORISTANO_OPTIONS = [
    ("10", "10 SANTA GIUSTA*ORISTANO"),
    ("11", "11 ORISTANO*ORISTANO"),
    ("03", "03 CABRAS"),
]


@pytest.mark.parametrize(
    ("options", "comune", "sezione", "expected", "expected_call", "expected_key"),
    [
        # Single option: returned whatever its label, id stripped.
        ([(" 07 ", "07 PIPPO")], "Uras", None, ["07"], "Uras", "uras|"),
        # Exact display match keeps the Capacitas order and wins over the other stages.
        (
            [("05", "Uras"), ("02", "02 URAS"), ("01", " URAS ")],
            "uras",
            None,
            ["05", "01"],
            "uras",
            "uras|",
        ),
        (
            [("01", "Oristano"), ("11", "11 ORISTANO*ORISTANO")],
            " ORISTANO ",
            "a",
            ["01"],
            "ORISTANO",
            "oristano|a",
        ),
        # Comune part (right of * or label minus prefix) wins over the frazione part.
        (ORISTANO_OPTIONS, "Oristano", None, ["10", "11"], "Oristano", "oristano|"),
        (ORISTANO_OPTIONS, "Oristano", " A ", ["11", "10"], "Oristano", "oristano|a"),
        (ORISTANO_OPTIONS, "cabras", "B", ["03"], "cabras", "cabras|b"),
        (
            [("03", "03 CABRAS"), ("20", "20 CABRAS*CABRAS")],
            "Cabras",
            "b",
            ["20", "03"],
            "Cabras",
            "cabras|b",
        ),
        # Frazione part (left of *) as reverse lookup, Capacitas order preserved.
        (
            [("13", "13 DONIGALA*CABRAS"), ("12", "12 X*Y"), ("11", "11 DONIGALA*ORISTANO")],
            "Donigala",
            None,
            ["13", "11"],
            "Donigala",
            "donigala|",
        ),
        (ORISTANO_OPTIONS, "  Santa   Giusta ", "c", ["10"], "Santa   Giusta", "santa giusta|c"),
        # Section override: lookup on another comune, cache key and hints on the original one.
        (
            [("40", "40 ARBOREA"), ("31", "31 ARBOREA")],
            "Terralba",
            "B",
            ["31", "40"],
            "Arborea",
            "terralba|b",
        ),
        ([("40", "40 ARBOREA")], " terralba ", "b ", ["40"], "Arborea", "terralba|b"),
        (
            [("31", "Arborea"), ("40", "40 ARBOREA*ARBOREA")],
            "TERRALBA",
            "B",
            ["31"],
            "Arborea",
            "terralba|b",
        ),
    ],
)
def test_resolve_batch_frazione_candidates_matching_stages(
    options: list[tuple[str, str]],
    comune: str,
    sezione: str | None,
    expected: list[str],
    expected_call: str,
    expected_key: str,
) -> None:
    client = _FrazioniClient(options)
    cache: dict[str, list[str]] = {}

    result = _resolve(client, comune, sezione, cache)

    assert result == expected
    assert client.calls == [expected_call]
    assert cache == {expected_key: expected}
    assert result is cache[expected_key]


@pytest.mark.parametrize(
    ("options", "comune", "sezione", "message"),
    [
        ([], "Terralba", "B", "Nessuna frazione Capacitas trovata per comune 'Arborea'."),
        ([], None, None, None),
        (
            [("40", "40 X*Y"), ("41", "41 Z")],
            "Terralba",
            "b",
            "Comune 'Arborea' ambiguo in Capacitas: trovate 2 frazioni. "
            "Usa un nome piu specifico oppure risolvi prima il lookup manuale.",
        ),
        (
            [("40", "40 ARBOREA"), ("31", "31 ARBOREA")],
            "Terralba",
            "a",
            "Comune 'Terralba' ambiguo in Capacitas: trovate 2 frazioni. "
            "Usa un nome piu specifico oppure risolvi prima il lookup manuale.",
        ),
        (
            ORISTANO_OPTIONS,
            "Uras",
            None,
            "Comune 'Uras' ambiguo in Capacitas: trovate 3 frazioni. "
            "Usa un nome piu specifico oppure risolvi prima il lookup manuale.",
        ),
    ],
)
def test_resolve_batch_frazione_candidates_errors_leave_cache_untouched(
    options: list[tuple[str, str]],
    comune: str | None,
    sezione: str | None,
    message: str | None,
) -> None:
    client = _FrazioniClient(options)
    cache: dict[str, list[str]] = {}

    with pytest.raises(RuntimeError) as exc_info:
        _resolve(client, comune, sezione, cache)

    if message is None:
        assert str(exc_info.value) == "Riga batch non valida: serve 'comune' oppure 'frazione_id'."
        assert client.calls == []
    else:
        assert str(exc_info.value) == message
        assert len(client.calls) == 1
    assert cache == {}


def test_resolve_batch_frazione_candidates_cache_hit_uses_original_comune_key() -> None:
    client = _FrazioniClient([("31", "31 ARBOREA")])
    cached = ["99"]
    cache = {"terralba|b": cached}

    assert _resolve(client, " Terralba ", "B", cache) is cached
    assert client.calls == []
