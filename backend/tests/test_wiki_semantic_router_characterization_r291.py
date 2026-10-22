"""Characterization of the wiki semantic router (slice R291).

Fixes the routing decision, payload normalization, fallbacks and logging of
``route_wiki_question`` plus the helpers of ``semantic_router.py``. The OpenAI
client is always a fake: no network, no API key.
"""

from __future__ import annotations

import json
import logging
from unittest.mock import MagicMock, patch

import pytest

from app.modules.wiki.services import semantic_router
from app.modules.wiki.services.semantic_router import (
    _UUID_RE,
    CHAT_MODEL,
    _build_navigation_catalog,
    _build_routing_prompt,
    _extract_comune,
    _extract_match,
    _extract_named_owner,
    _extract_piva,
    _normalize_page_path,
    _page_module_key,
    extract_task_slots,
    infer_task_type,
    route_wiki_question,
)

_LOGGER_NAME = "app.modules.wiki.services.semantic_router"


def _fake_client(content: str | None) -> MagicMock:
    completion = MagicMock()
    completion.choices[0].message.content = content
    client = MagicMock()
    client.chat.completions.create.return_value = completion
    return client


def _route(content: str | None, question: str = "domanda", **kwargs):
    client = _fake_client(content)
    with (
        patch.object(semantic_router, "is_wiki_available", return_value=True),
        patch.object(semantic_router, "get_openai_client", return_value=client),
    ):
        return route_wiki_question(question, **kwargs), client


# --- infer_task_type -------------------------------------------------------


@pytest.mark.parametrize(
    ("question", "capability", "intent", "module_hint", "expected"),
    [
        ("x", "unsupported_external_live", "docs_only", None, "blocked_request"),
        ("x", "unsupported_access_request", "docs_only", None, "blocked_request"),
        ("x", "unsupported_action_request", "docs_only", None, "blocked_request"),
        ("x", "out_of_scope", "logic", None, "blocked_request"),
        ("x", "greeting", "docs_only", None, "greeting"),
        ("x", "page_intro", "docs_only", None, "page_intro"),
        ("x", "module_overview", "docs_only", None, "module_overview"),
        ("x", "platform_overview", "docs_only", None, "platform_overview"),
        ("x", "navigation_help", "docs_only", None, "navigation_help"),
        ("x", "clarification_needed", "docs_only", None, "clarification"),
        (
            "Chi e il proprietario della particella?",
            "internal_live_data",
            "logic",
            None,
            "owner_lookup",
        ),
        ("Chi e il titolare?", "internal_live_data", "live_data", "catasto", "owner_lookup"),
        ("Chi e il titolare?", "internal_live_data", "live_data", "ruolo", "entity_lookup"),
        ("  Spiega il WORKFLOW  ", "internal_explanation", "logic", None, "workflow_explanation"),
        ("Quali permessi servono", "internal_explanation", "logic", None, "workflow_explanation"),
        ("Come si calcola il totale", "internal_explanation", "logic", None, "metric_explanation"),
        ("Quanti avvisi", "internal_live_data", "live_data", None, "entity_lookup"),
        ("Come funziona", "docs_supported", "docs_only", None, "docs_lookup"),
        ("Come funziona", "internal_explanation", "docs_only", None, "feature_gap"),
    ],
)
def test_infer_task_type_decision_table(
    question, capability, intent, module_hint, expected
) -> None:
    assert (
        infer_task_type(
            question=question, capability=capability, intent=intent, module_hint=module_hint
        )
        == expected
    )


# --- slot extraction ---------------------------------------------------------


def test_extract_task_slots_owner_lookup() -> None:
    question = "Proprietario Mario Rossi comune Oristano foglio 24 particella 191 RSSMRA80A01H501U 01234567890"
    assert extract_task_slots(question, "owner_lookup") == {
        "comune": "Oristano",
        "foglio": "24",
        "particella": "191",
        "nominativo": "Mario Rossi",
        "codice_fiscale": "RSSMRA80A01H501U",
        "partita_iva": "01234567890",
    }


def test_extract_task_slots_entity_lookup_and_other() -> None:
    question = "dettaglio 123e4567-e89b-12d3-a456-426614174000"
    assert extract_task_slots(question, "entity_lookup") == {
        "uuid": "123e4567-e89b-12d3-a456-426614174000",
        "codice_fiscale": None,
        "partita_iva": None,
    }
    assert extract_task_slots(question, "docs_lookup") == {}


def test_extract_helpers_edge_cases() -> None:
    assert _extract_match(_UUID_RE, "nessun uuid") is None
    assert (
        _extract_match(_UUID_RE, "id 123e4567-e89b-12d3-a456-426614174000")
        == "123e4567-e89b-12d3-a456-426614174000"
    )
    assert _extract_piva("senza numeri") is None
    assert _extract_piva("piva 12345678901") == "12345678901"
    assert _extract_comune("niente") is None
    assert _extract_comune("comune ---") is None
    assert _extract_comune("comune Santa Giusta, foglio 3") == "Santa Giusta"
    assert _extract_named_owner("niente") is None
    assert _extract_named_owner("proprietario del terreno") is None
    assert _extract_named_owner("proprietario Rossi") is None
    assert _extract_named_owner("intestataria Anna Bianchi della particella") == "Anna Bianchi"


# --- page path helpers -------------------------------------------------------


def test_normalize_page_path_and_module_key() -> None:
    assert _normalize_page_path(None) is None
    assert _normalize_page_path(42) is None  # type: ignore[arg-type]
    assert _normalize_page_path("   ") is None
    assert _normalize_page_path("catasto/gis/") == "/catasto/gis"
    assert _normalize_page_path("///") == "/"
    assert _page_module_key("") is None
    assert _page_module_key("/") is None
    assert _page_module_key("network/devices") == "rete"
    assert _page_module_key("/Ruolo/avvisi") == "ruolo"
    assert _page_module_key("/ /x") is None


def test_build_navigation_catalog_order_with_module_and_foreign_current_page() -> None:
    catalog = _build_navigation_catalog("catasto", "/wiki/support/")
    paths = [line.split('"')[1] for line in catalog.splitlines()]
    assert paths[:4] == [
        "/catasto/gis",
        "/catasto/particelle",
        "/catasto/letture-contatori",
        "/wiki/support",
    ]
    assert paths[4:] == [
        path
        for path in sorted(semantic_router.PAGE_HINTS)
        if path
        not in {
            "/catasto/gis",
            "/catasto/particelle",
            "/catasto/letture-contatori",
            "/wiki/support",
        }
    ]
    assert catalog.splitlines()[0].startswith(
        '- path: "/catasto/gis" | module: "catasto" | label: "'
    )


def test_build_navigation_catalog_skips_pages_without_hints_and_derives_module_from_path() -> None:
    catalog = _build_navigation_catalog(None, "/operazioni/pratiche")
    paths = [line.split('"')[1] for line in catalog.splitlines()]
    assert "/operazioni/mezzi" not in paths
    assert paths[:3] == ["/operazioni/pratiche", "/operazioni/attivita", "/operazioni/analisi"]


def test_build_navigation_catalog_deduplicates_canonical_pages() -> None:
    with patch.object(
        semantic_router,
        "_CANONICAL_NAVIGATION_PAGES",
        ("/ruolo/avvisi", "/ruolo/avvisi/", "/wiki/support"),
    ):
        catalog = _build_navigation_catalog("ruolo", None)
    paths = [line.split('"')[1] for line in catalog.splitlines()]
    assert paths.count("/ruolo/avvisi") == 1
    assert paths[0] == "/ruolo/avvisi"
    assert len(paths) == len(semantic_router.PAGE_HINTS)


def test_build_routing_prompt_null_context() -> None:
    prompt = _build_routing_prompt("ciao")
    assert "- current_module: null" in prompt
    assert "- current_page_path: null" in prompt
    assert prompt.endswith("Question:\nciao")


# --- route_wiki_question: call contract and fallbacks ------------------------


def test_route_does_not_build_client_when_wiki_unavailable() -> None:
    with (
        patch.object(semantic_router, "is_wiki_available", return_value=False),
        patch.object(semantic_router, "get_openai_client") as get_client,
    ):
        assert route_wiki_question("ciao") is None
    get_client.assert_not_called()


def test_route_sends_exact_completion_request() -> None:
    route, client = _route(
        '{"capability": "greeting"}', "dove trovo?", module_key="ruolo", page_path="ruolo/avvisi"
    )
    assert route is not None
    client.chat.completions.create.assert_called_once_with(
        model=CHAT_MODEL,
        messages=[
            {"role": "system", "content": "Return only valid JSON. No markdown."},
            {
                "role": "user",
                "content": _build_routing_prompt(
                    "dove trovo?", module_key="ruolo", page_path="ruolo/avvisi"
                ),
            },
        ],
        temperature=0,
        max_tokens=350,
    )


def test_route_logs_client_failure(caplog) -> None:
    client = MagicMock()
    client.chat.completions.create.side_effect = RuntimeError("boom")
    with (
        caplog.at_level(logging.WARNING, logger=_LOGGER_NAME),
        patch.object(semantic_router, "is_wiki_available", return_value=True),
        patch.object(semantic_router, "get_openai_client", return_value=client),
    ):
        assert route_wiki_question("ciao") is None
    assert [r.getMessage() for r in caplog.records] == [
        "Semantic wiki router failed before parsing: boom"
    ]


@pytest.mark.parametrize(
    ("content", "logged"),
    [
        (None, ""),
        ("null", "null"),
        ("x" * 500, "x" * 400),
    ],
)
def test_route_logs_non_json_content(caplog, content, logged) -> None:
    with caplog.at_level(logging.WARNING, logger=_LOGGER_NAME):
        route, _ = _route(content)
    assert route is None
    assert [r.getMessage() for r in caplog.records] == [
        f"Semantic wiki router returned non-JSON content: {logged}"
    ]


@pytest.mark.parametrize(
    ("content", "error_fragment"),
    [
        ("[1, 2]", "'list' object has no attribute 'get'"),
        ('"text"', "'str' object has no attribute 'get'"),
        ('{"confidence": ' + "9" * 400 + "}", "int too large to convert to float"),
    ],
)
def test_route_logs_normalization_failure(caplog, content, error_fragment) -> None:
    with caplog.at_level(logging.WARNING, logger=_LOGGER_NAME):
        route, _ = _route(content)
    assert route is None
    messages = [r.getMessage() for r in caplog.records]
    assert len(messages) == 1
    assert messages[0].startswith("Semantic wiki router payload normalization failed: ")
    assert error_fragment in messages[0]


# --- route_wiki_question: payload normalization ------------------------------


def test_route_defaults_for_empty_object(caplog) -> None:
    with caplog.at_level(logging.WARNING, logger=_LOGGER_NAME):
        route, _ = _route("{}", "Domanda originale")
    assert caplog.records == []
    assert route == semantic_router.WikiSemanticRoute(
        language="und",
        normalized_query="Domanda originale",
        intent="docs_only",
        capability="out_of_scope",
        module_hint=None,
        user_reply=None,
        task_type="blocked_request",
        extracted_slots={},
        resolved_page_path=None,
        confidence=None,
        disambiguation_needed=False,
        disambiguation_question=None,
    )


def test_route_strips_and_lowercases_optional_text_fields() -> None:
    payload = {
        "language": "  IT ",
        "normalized_query": "  dove trovo le particelle  ",
        "intent": " live_data ",
        "capability": " internal_live_data ",
        "module_hint": "  Network  ",
        "task_type": "  ENTITY_LOOKUP ",
        "user_reply": "  Vai alla pagina  ",
        "page_path": "network/devices/",
        "confidence": 0.5,
        "disambiguation_needed": "yes",
        "disambiguation_question": "  Quale modulo?  ",
    }
    route, _ = _route(json.dumps(payload), "Mostra 123e4567-e89b-12d3-a456-426614174000")
    assert route is not None
    assert route.language == "it"
    assert route.normalized_query == "dove trovo le particelle"
    assert route.intent == "live_data"
    assert route.capability == "internal_live_data"
    assert route.module_hint == "rete"
    assert route.task_type == "entity_lookup"
    assert route.user_reply == "Vai alla pagina"
    assert route.resolved_page_path == "/network/devices"
    assert route.confidence == 0.5
    assert route.disambiguation_needed is True
    assert route.disambiguation_question == "Quale modulo?"
    assert route.extracted_slots == {
        "uuid": "123e4567-e89b-12d3-a456-426614174000",
        "codice_fiscale": None,
        "partita_iva": None,
    }


@pytest.mark.parametrize("blank", ["", "   ", None, 7, ["wiki"], {"x": 1}, True])
def test_route_blank_or_non_string_optional_text_fields(blank) -> None:
    payload = {
        "capability": "docs_supported",
        "intent": "docs_only",
        "module_hint": blank,
        "task_type": blank,
        "user_reply": blank,
        "disambiguation_question": blank,
        "page_path": blank,
    }
    route, _ = _route(json.dumps(payload))
    assert route is not None
    assert route.module_hint is None
    assert route.task_type == "docs_lookup"
    assert route.user_reply is None
    assert route.disambiguation_question is None
    assert route.resolved_page_path is None


def test_route_unknown_values_fall_back_and_infer_task_type_from_normalized_fields() -> None:
    payload = {
        "intent": "LOGIC",
        "capability": "Greeting",
        "module_hint": "inventory",
        "task_type": "unknown",
    }
    route, _ = _route(json.dumps(payload), "ciao")
    assert route is not None
    assert route.intent == "docs_only"
    assert route.capability == "out_of_scope"
    assert route.module_hint is None
    assert route.task_type == "blocked_request"


def test_route_infers_owner_lookup_using_normalized_module_hint() -> None:
    payload = {
        "intent": "live_data",
        "capability": "internal_live_data",
        "module_hint": " CATASTO ",
    }
    route, _ = _route(json.dumps(payload), "Chi e il titolare? comune Bosa")
    assert route is not None
    assert route.module_hint == "catasto"
    assert route.task_type == "owner_lookup"
    assert route.extracted_slots["comune"] == "Bosa"


@pytest.mark.parametrize(
    ("raw", "expected"),
    [(1.7, 1.0), (-2, 0.0), (1, 1.0), (0, 0.0), (True, 1.0), ("0.5", None), (None, None)],
)
def test_route_confidence_clamping(raw, expected) -> None:
    route, _ = _route(json.dumps({"confidence": raw}))
    assert route is not None
    assert route.confidence == expected


def test_route_merges_model_slots_over_extracted_slots() -> None:
    payload = {
        "intent": "live_data",
        "capability": "internal_live_data",
        "task_type": "owner_lookup",
        "extracted_slots": {
            "comune": "  Cabras ",
            "foglio": None,
            "particella": 191,
            "ratio": 1.5,
            "flag": False,
            "blank": "   ",
            "list": [1],
            "nested": {"a": 1},
        },
    }
    route, _ = _route(json.dumps(payload), "proprietario Mario Rossi comune Oristano foglio 24")
    assert route is not None
    assert route.extracted_slots == {
        "comune": "Cabras",
        "foglio": None,
        "particella": "191",
        "nominativo": "Mario Rossi",
        "codice_fiscale": None,
        "partita_iva": None,
        "ratio": "1.5",
        "flag": "False",
        "blank": None,
    }


@pytest.mark.parametrize("raw_slots", [["comune"], "comune", 3, None])
def test_route_ignores_non_object_model_slots(raw_slots) -> None:
    payload = {
        "intent": "live_data",
        "capability": "internal_live_data",
        "extracted_slots": raw_slots,
    }
    route, _ = _route(json.dumps(payload), "mostra 123e4567-e89b-12d3-a456-426614174000")
    assert route is not None
    assert route.task_type == "entity_lookup"
    assert route.extracted_slots == {
        "uuid": "123e4567-e89b-12d3-a456-426614174000",
        "codice_fiscale": None,
        "partita_iva": None,
    }
