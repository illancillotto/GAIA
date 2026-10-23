"""Characterization of the scope export filename (R533).

Pins the exact basename for every branch of ``_build_scope_export_basename``:
single distretto (with/without label), single comune (label or value fallback),
2..4 values joined in order, more than 4 values counted, unknown/None scope kind,
empty ``scope_values`` falling back to ``num_distretto`` (Q3: shape untouched).
"""

from __future__ import annotations

from types import SimpleNamespace

import pytest

from app.modules.catasto.routes.anagrafica import distretto_routes


def _job(
    *,
    scope_values: list[str] | None,
    scope_kind: str | None = "distretti",
    num_distretto: str = "08",
    nome_distretto: str | None = None,
) -> SimpleNamespace:
    return SimpleNamespace(
        scope_values=scope_values,
        scope_kind=scope_kind,
        num_distretto=num_distretto,
        nome_distretto=nome_distretto,
    )


CASES: list[tuple[dict[str, object], str]] = [
    ({"scope_values": None}, "catasto-intestatari-distretto-08"),
    ({"scope_values": []}, "catasto-intestatari-distretto-08"),
    (
        {"scope_values": None, "num_distretto": "08, 11", "nome_distretto": "Àrea Nord!"},
        "catasto-intestatari-distretto-08-11-rea-nord",
    ),
    (
        {"scope_values": ["291"], "nome_distretto": "X" * 60},
        "catasto-intestatari-distretto-291-" + "x" * 40,
    ),
    ({"scope_values": ["  "], "scope_kind": None}, "catasto-intestatari-distretto-nd"),
    ({"scope_values": ["8"], "scope_kind": "altro"}, "catasto-intestatari-distretto-8"),
    (
        {
            "scope_values": ["A357"],
            "scope_kind": "comuni",
            "nome_distretto": "San Nicolò d'Arcidano",
        },
        "catasto-intestatari-comune-san-nicol-d-arcidano",
    ),
    (
        {"scope_values": ["A357"], "scope_kind": "comuni", "nome_distretto": None},
        "catasto-intestatari-comune-a357",
    ),
    (
        {"scope_values": ["A357"], "scope_kind": "comuni", "nome_distretto": ""},
        "catasto-intestatari-comune-a357",
    ),
    (
        {"scope_values": ["A357"], "scope_kind": "comuni", "nome_distretto": "Y" * 80},
        "catasto-intestatari-comune-" + "y" * 60,
    ),
    (
        {"scope_values": None, "scope_kind": "comuni", "num_distretto": "G113"},
        "catasto-intestatari-comune-g113",
    ),
    (
        {"scope_values": ["11", "08"], "nome_distretto": "ignored"},
        "catasto-intestatari-distretti-11-08",
    ),
    (
        {"scope_values": ["A", "B b", "C/c", "Z" * 30], "scope_kind": None},
        "catasto-intestatari-distretti-a-b-b-c-c-" + "z" * 20,
    ),
    (
        {"scope_values": ["Uras", "--"], "scope_kind": "comuni"},
        "catasto-intestatari-comuni-uras-nd",
    ),
    ({"scope_values": ["1", "2", "3", "4", "5"]}, "catasto-intestatari-5-distretti"),
    (
        {"scope_values": ["a", "b", "c", "d", "e", "f"], "scope_kind": "comuni"},
        "catasto-intestatari-6-comuni",
    ),
]


@pytest.mark.parametrize(("fields", "expected"), CASES)
def test_scope_export_basename_is_pinned(fields: dict[str, object], expected: str) -> None:
    assert distretto_routes._build_scope_export_basename(_job(**fields)) == expected  # type: ignore[arg-type]
