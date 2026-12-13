"""Characterization of geo matching and section/frazione hints in Capacitas terreni.

Synthetic inputs only: candidates are plain namespaces served by a fake session,
no database, network or Capacitas credential is used.
"""

from __future__ import annotations

from types import SimpleNamespace

import pytest

from app.modules.elaborazioni.capacitas.models import CapacitasTerrenoRow
from app.services import elaborazioni_capacitas_terreni as terreni


class _FakeScalars:
    def __init__(self, items: list[SimpleNamespace]) -> None:
        self._items = items

    def all(self) -> list[SimpleNamespace]:
        return list(self._items)


class _FakeSession:
    def __init__(self, items: list[SimpleNamespace]) -> None:
        self._items = items
        self.queries = 0

    def scalars(self, _statement: object) -> _FakeScalars:
        self.queries += 1
        return _FakeScalars(self._items)


def _candidate(
    com: int | None = 289,
    fra: int | None = 38,
    foglio: str | None = "1",
    particella: str | None = "680",
    subalterno: str | None = None,
) -> SimpleNamespace:
    return SimpleNamespace(
        cod_comune_capacitas=com,
        cod_frazione=fra,
        foglio=foglio,
        particella=particella,
        subalterno=subalterno,
    )


def _row(**fields: str | None) -> CapacitasTerrenoRow:
    values: dict[str, str | None] = {"cco": "0A1", "com": "289", "fra": "38", "anno": "2025"}
    values.update(fields)
    return CapacitasTerrenoRow(**values)


@pytest.mark.parametrize(
    ("row_fields", "candidate", "expected"),
    [
        ({}, _candidate(), True),
        ({"com": "0289"}, _candidate(), True),
        ({"com": " 289 "}, _candidate(), True),
        ({}, _candidate(com=290), False),
        ({}, _candidate(com=None), False),
        ({"fra": None}, _candidate(fra=None), True),
        ({"fra": ""}, _candidate(fra=12), True),
        ({"fra": "x"}, _candidate(fra=12), True),
        ({"fra": "038"}, _candidate(), True),
        ({}, _candidate(fra=12), False),
        ({}, _candidate(fra=None), False),
        ({"foglio": "1"}, _candidate(), True),
        ({"foglio": " 1 "}, _candidate(foglio="1"), True),
        ({"foglio": "01"}, _candidate(foglio="1"), False),
        ({"foglio": "1"}, _candidate(foglio=None), False),
        ({"foglio": ""}, _candidate(foglio="9"), True),
        ({"foglio": None}, _candidate(foglio="9"), True),
        ({"foglio": "   "}, _candidate(foglio=None), True),
        ({"foglio": "   "}, _candidate(foglio="9"), False),
        ({"particella": "680"}, _candidate(), True),
        ({"particella": "0680"}, _candidate(), False),
        ({"particella": "680"}, _candidate(particella=None), False),
        ({"particella": ""}, _candidate(particella="999"), True),
        ({"particella": None}, _candidate(particella="999"), True),
        ({"particella": " "}, _candidate(particella=""), True),
        ({"sub": None}, _candidate(subalterno="7"), True),
        ({"sub": ""}, _candidate(subalterno=None), True),
        ({"sub": ""}, _candidate(subalterno="7"), False),
        ({"sub": " "}, _candidate(subalterno=""), True),
        ({"sub": "7"}, _candidate(subalterno=" 7 "), True),
        ({"sub": "07"}, _candidate(subalterno="7"), False),
    ],
)
def test_find_utenza_for_terreno_row_geo_matching(
    row_fields: dict[str, str | None], candidate: SimpleNamespace, expected: bool
) -> None:
    session = _FakeSession([candidate])

    result = terreni._find_utenza_for_terreno_row(session, _row(**row_fields))

    assert (result is candidate) is expected
    assert session.queries == (1 if expected else 2)


@pytest.mark.parametrize(
    ("row_fields", "expected_queries"),
    [
        ({"cco": None}, 0),
        ({"cco": ""}, 0),
        ({"com": None}, 0),
        ({"com": ""}, 0),
        ({"com": "x"}, 0),
        ({"anno": None}, 1),
        ({"anno": "x"}, 1),
    ],
)
def test_find_utenza_for_terreno_row_guards(
    row_fields: dict[str, str | None], expected_queries: int
) -> None:
    candidate = _candidate()
    session = _FakeSession([candidate])

    result = terreni._find_utenza_for_terreno_row(session, _row(**row_fields))

    assert result is (candidate if expected_queries else None)
    assert session.queries == expected_queries


def test_find_utenza_for_terreno_row_returns_first_geo_match_in_order() -> None:
    wrong = _candidate(foglio="9")
    first = _candidate()
    second = _candidate()
    session = _FakeSession([wrong, first, second])

    assert terreni._find_utenza_for_terreno_row(session, _row(foglio="1")) is first
    assert session.queries == 1


@pytest.mark.parametrize(
    ("comune", "sezione", "candidate_ids", "override", "expected"),
    [
        ("Oristano", "a", ["04", "11"], None, ["11", "04"]),
        ("  ORISTANO  ", " A ", [" 04 ", "11 "], None, ["11", "04"]),
        ("Oristano", "A", ["11"], None, ["11"]),
        ("Oristano", "a", ["04", "05"], None, ["04", "05"]),
        ("Oristano", "a", ["04", "04", "05"], None, ["04", "04", "05"]),
        ("Oristano", "a", ["04", "11", "11", "05"], None, ["11", "04", "05"]),
        ("Oristano", "z", ["04", "11"], None, ["04", "11"]),
        ("Simaxis", "a", ["15", "10", "19"], None, ["19", "10", "15"]),
        ("Simaxis", "a", ["15", "10"], None, ["10", "15"]),
        ("Simaxis", "a", ["10", "19"], None, ["19", "10"]),
        ("Cabras", "b", ["03", "20"], None, ["20", "03"]),
        ("Oristano", "a", ["", "  ", "04", "11"], None, ["11", "04"]),
        ("Oristano", "a", ["", "  "], None, []),
        ("Oristano", "a", [], None, []),
        (None, "a", [" 04 ", "11"], None, ["04", "11"]),
        ("", "a", ["04", "11"], None, ["04", "11"]),
        ("   ", "a", ["04", "11"], None, ["04", "11"]),
        ("Oristano", None, ["04", "11"], None, ["04", "11"]),
        ("Oristano", "", ["04", "11"], None, ["04", "11"]),
        ("Oristano", "  ", ["04", "11"], None, ["04", "11"]),
        ("Terralba", "b", ["30", "31"], ["31"], ["31", "30"]),
        ("Terralba", "b", ["30", "32"], ["31"], ["30", "32"]),
        ("Terralba", "b", [], ["31"], []),
        ("Oristano", "a", ["04", "11", "05"], ["05"], ["05", "04", "11"]),
        ("Oristano", "a", ["04", "11"], [], ["11", "04"]),
        (None, "b", ["30", "31"], ["31"], ["30", "31"]),
        ("Terralba", None, ["30", "31"], ["31"], ["30", "31"]),
        ("Terralba", "b", ["30", "31"], None, ["30", "31"]),
    ],
)
def test_apply_section_frazione_hints_table(
    comune: str | None,
    sezione: str | None,
    candidate_ids: list[str],
    override: list[str] | None,
    expected: list[str],
) -> None:
    result = terreni._apply_section_frazione_hints(
        comune, sezione, candidate_ids, preferred_ids_override=override
    )

    assert result == expected
    assert result is not candidate_ids


@pytest.mark.parametrize(
    ("label", "expected"),
    [
        ("11 ORISTANO*ORISTANO", "ORISTANO"),
        ("38 SILI*ORISTANO", "SILI"),
        ("03 CABRAS", "CABRAS"),
    ],
)
def test_extract_lookup_frazione(label: str, expected: str) -> None:
    assert terreni._extract_lookup_frazione(label) == expected
