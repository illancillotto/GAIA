"""Characterization of the wiki request dedupe key (R573).

The dedupe key is persisted on ``WikiRequest.dedupe_key`` and compared for
duplicate detection, so its byte layout must stay stable.
"""

from __future__ import annotations

import pytest

from app.modules.wiki.services.request_workflow import build_request_dedupe_key

_BLANK_QUESTIONS = [None, "", "   ", "\t\n", "!!!", "--- ???", "àèì"]


@pytest.mark.parametrize("user_question", _BLANK_QUESTIONS)
def test_dedupe_key_is_none_without_a_meaningful_question(user_question: str | None) -> None:
    key = build_request_dedupe_key(
        request_type="bug_report",
        module_key="catasto",
        page_path="/catasto/particelle",
        context_entity_key="particella:1",
        user_question=user_question,
    )
    assert key is None


@pytest.mark.parametrize(
    ("fields", "expected"),
    [
        (
            {
                "request_type": None,
                "module_key": None,
                "page_path": None,
                "context_entity_key": None,
            },
            "unknown|unknown|unknown|unknown|errore stampa",
        ),
        (
            {"request_type": "", "module_key": "", "page_path": "", "context_entity_key": ""},
            "unknown|unknown|unknown|unknown|errore stampa",
        ),
        (
            {
                "request_type": "   ",
                "module_key": "\t",
                "page_path": "  / ",
                "context_entity_key": " # ",
            },
            "unknown|unknown|unknown|unknown|errore stampa",
        ),
        (
            {
                "request_type": " Bug_Report ",
                "module_key": " CATASTO ",
                "page_path": "/Catasto/Particelle/42",
                "context_entity_key": "Particella:ABC-1",
            },
            "bug_report|catasto|catasto particelle 42|particella abc 1|errore stampa",
        ),
        (
            {
                "request_type": "Richièsta Ünica",
                "module_key": "Módulo Ø",
                "page_path": "/pàgina/ünicode",
                "context_entity_key": "Entità:Ç",
            },
            "richièsta ünica|módulo ø|p gina nicode|entit|errore stampa",
        ),
        (
            {
                "request_type": "a|b",
                "module_key": "m|n",
                "page_path": "/x|y",
                "context_entity_key": "k|z",
            },
            "a|b|m|n|x y|k z|errore stampa",
        ),
        (
            {
                "request_type": "help",
                "module_key": "wiki",
                "page_path": "/wiki/requests/123",
                "context_entity_key": None,
            },
            "help|wiki|unknown|unknown|errore stampa",
        ),
        (
            {
                "request_type": "help",
                "module_key": "wiki",
                "page_path": "/wiki/requests",
                "context_entity_key": None,
            },
            "help|wiki|wiki requests|unknown|errore stampa",
        ),
        (
            {
                "request_type": "help",
                "module_key": "wiki",
                "page_path": "/WIKI/Requests/abc",
                "context_entity_key": "x",
            },
            "help|wiki|unknown|x|errore stampa",
        ),
    ],
)
def test_dedupe_key_layout(fields: dict[str, str | None], expected: str) -> None:
    key = build_request_dedupe_key(user_question="  Errore, STAMPA!  ", **fields)
    assert key == expected
