"""Characterization of the operational search relevance score (R421)."""

from __future__ import annotations

import pytest

from app.modules.search.service import _score


@pytest.mark.parametrize(
    ("query", "values", "expected"),
    [
        ("rossi", ["ROSSI"], 100),
        ("rossi", ["  Rossi  "], 100),
        ("ros", ["Rossi"], 86),
        ("oss", ["Rossi"], 68),
        ("mario rossi", ["Rossi Mario"], 64),
        ("verdi", ["Rossi"], 40),
        ("rossi", [], 40),
        ("rossi", [None, "", "   "], 40),
        ("ros", ["Bross", "Rossi", "ros"], 100),
        ("oss", ["Rossi", "Ossola"], 86),
        ("mario rossi", ["Rossi Mario", "mario rossi bis"], 86),
        ("", ["anything"], 86),
        ("", [None, ""], 40),
        ("ÉLAN", ["élan"], 100),
        ("a b", ["xab"], 64),
    ],
)
def test_score_tiers(query: str, values: list[str | None], expected: int) -> None:
    result = _score(query, values)
    assert result == expected
    assert type(result) is int


def test_score_consumes_any_iterable() -> None:
    assert _score("ros", (value for value in [None, "xrosx", "Rossi"])) == 86


def test_score_rejects_non_string_values_like_before() -> None:
    with pytest.raises(AttributeError):
        _score("1", [1])  # type: ignore[list-item]


def test_search_skips_utenze_when_module_disabled(monkeypatch: pytest.MonkeyPatch) -> None:
    from types import SimpleNamespace

    from app.modules.search import service

    def fail_utenze(*_args: object) -> list[object]:
        raise AssertionError("utenze must not be searched")

    monkeypatch.setattr(service, "_search_utenze", fail_utenze)
    monkeypatch.setattr(service, "_search_ruolo", lambda *_args: [])
    monkeypatch.setattr(service, "_search_catasto", lambda *_args: [])
    user = SimpleNamespace(is_super_admin=False, enabled_modules=["ruolo", "catasto"])

    response = service.search_operational(None, user, " rossi ")  # type: ignore[arg-type]

    assert response.modules == ["ruolo", "catasto"]
    assert response.query == "rossi"
    assert response.items == []
