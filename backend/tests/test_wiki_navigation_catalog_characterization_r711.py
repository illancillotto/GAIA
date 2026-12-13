"""Characterization of ``_build_navigation_catalog`` (slice R711).

Fixes order, de-duplication, hint filtering and line text of the page catalog
fed to the wiki router prompt. The catalog has no role/permission inputs: it
depends only on ``module_key``, ``page_path``, ``PAGE_HINTS`` and
``_CANONICAL_NAVIGATION_PAGES``. No LLM, no network.
"""

from __future__ import annotations

from unittest.mock import patch

import pytest

from app.modules.wiki.services import semantic_router
from app.modules.wiki.services.semantic_router import _build_navigation_catalog

ALL_SORTED = sorted(semantic_router.PAGE_HINTS)


def _paths(catalog: str) -> list[str]:
    return [line.split('"')[1] for line in catalog.splitlines()]


def _rest(*head: str) -> list[str]:
    return [*head, *(path for path in ALL_SORTED if path not in head)]


@pytest.mark.parametrize(
    ("module_key", "page_path", "expected"),
    [
        (None, None, ALL_SORTED),
        ("", "", ALL_SORTED),
        ("   ", "/", ALL_SORTED),
        ("inesistente", None, ALL_SORTED),
        (None, "/inesistente/pagina", ALL_SORTED),
        (
            None,
            "/operazioni/mezzi",
            _rest("/operazioni/pratiche", "/operazioni/attivita", "/operazioni/analisi"),
        ),
        (
            " CATASTO ",
            None,
            _rest("/catasto/gis", "/catasto/particelle", "/catasto/letture-contatori"),
        ),
        (
            "ruolo",
            "/ruolo/stats/",
            _rest("/ruolo/particelle", "/ruolo/avvisi", "/ruolo/stats", "/ruolo/import"),
        ),
        (
            "presenze",
            "presenze/organigramma",
            _rest("/presenze/banca-ore", "/presenze/organigramma"),
        ),
        ("presenze", "/presenze/inesistente", _rest("/presenze/banca-ore")),
        (None, "network/devices/", _rest("/network/devices")),
        ("rete", None, ALL_SORTED),
        ("organigramma", "/wiki/support", _rest("/organigramma", "/wiki/support")),
        ("wiki", "/catasto/anomalie", _rest("/wiki/support", "/catasto/anomalie")),
        (None, "/wiki/support/analytics", _rest("/wiki/support", "/wiki/support/analytics")),
    ],
)
def test_catalog_order_per_context(
    module_key: str | None, page_path: str | None, expected: list[str]
) -> None:
    assert _paths(_build_navigation_catalog(module_key, page_path)) == expected


def test_catalog_line_text_and_common_module() -> None:
    hints = {
        "/": {"label": "", "examples": ("a", 1)},
        "/x/y": {"label": "Pagina X", "examples": ()},
        "/z": {"label": "Zeta"},
    }
    with patch.object(semantic_router, "PAGE_HINTS", hints):
        catalog = _build_navigation_catalog(None, None)
    assert catalog.splitlines() == [
        '- path: "/" | module: "common" | label: "/" | aliases: "a, 1"',
        '- path: "/x/y" | module: "x" | label: "Pagina X" | aliases: ""',
        '- path: "/z" | module: "z" | label: "Zeta" | aliases: ""',
    ]


def test_catalog_normalizes_hint_keys_and_drops_unmatched_or_empty() -> None:
    hints = {
        "": {"label": "vuota"},
        "b/": {"label": "B"},
        "/b": {"label": "B2"},
        "a/": {"label": "A"},
    }
    with (
        patch.object(semantic_router, "PAGE_HINTS", hints),
        patch.object(semantic_router, "_CANONICAL_NAVIGATION_PAGES", ("", "/", "/b/", "b", "/a")),
    ):
        assert (
            _build_navigation_catalog("b", "a")
            == '- path: "/b" | module: "b" | label: "B2" | aliases: ""'
        )
        assert (
            _build_navigation_catalog(None, "/")
            == '- path: "/b" | module: "b" | label: "B2" | aliases: ""'
        )


def test_catalog_empty_when_no_hints() -> None:
    with patch.object(semantic_router, "PAGE_HINTS", {}):
        assert _build_navigation_catalog("catasto", "/catasto/gis") == ""
