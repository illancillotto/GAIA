"""Characterization of request_similarity scoring (R699).

Expected floats are the exact values produced by the original implementation:
they are compared with ``==`` so the order of the additions is pinned too.
"""

from __future__ import annotations

from typing import Any

import pytest

from app.modules.wiki.models import WikiRequest
from app.modules.wiki.services.request_workflow import request_similarity


def _req(question: str | None = "", **overrides: Any) -> WikiRequest:
    values: dict[str, Any] = {
        "user_question": question,
        "desired_outcome": None,
        "observed_behavior": None,
        "expected_behavior": None,
        "request_type": "feature_request",
        "module_key": None,
        "page_path": None,
        "context_entity_key": None,
        "dedupe_key": None,
    }
    values.update(overrides)
    return WikiRequest(**values)


CASES = [
    (
        "same type, module and page, weak overlap",
        _req("stampa avviso", module_key="m", page_path="/p"),
        _req("stampa ruolo", module_key="m", page_path="/p"),
        (0.7999999999999999, "somiglianza debole"),
    ),
    (
        "same module with two shared tokens",
        _req("stampa avviso ruolo", module_key="m"),
        _req("stampa avviso esporta", module_key="m"),
        (0.8866666666666666, "stesso modulo con lessico sovrapponibile"),
    ),
    (
        "same module with one shared token",
        _req("stampa avviso", module_key="m", request_type="a"),
        _req("stampa ruolo", module_key="m", request_type="b"),
        (0.6, "somiglianza debole"),
    ),
    (
        "empty module keys are not a match",
        _req("stampa avviso ruolo", module_key="", request_type="a"),
        _req("stampa avviso esporta", module_key="", request_type="b"),
        (0.6666666666666666, "somiglianza debole"),
    ),
    (
        "empty entity keys are not a match",
        _req("stampa avviso", context_entity_key="", request_type="a"),
        _req("stampa ruolo", context_entity_key="", request_type="b"),
        (0.5, "somiglianza debole"),
    ),
    (
        "same entity caps the score at 0.98",
        _req("stampa avviso ruolo", module_key="m", page_path="/p", context_entity_key="e"),
        _req("stampa avviso ruolo", module_key="m", page_path="/p", context_entity_key="e"),
        (0.98, "stessa entità e sintomi simili"),
    ),
    (
        "same page only",
        _req("stampa avviso", page_path="/p", request_type="a"),
        _req("stampa ruolo", page_path="/p", request_type="b"),
        (0.58, "somiglianza debole"),
    ),
    (
        "empty dedupe keys are not a match",
        _req("stampa", dedupe_key="", request_type="a"),
        _req("ruolo", dedupe_key="", request_type="b"),
        (0.0, "somiglianza debole"),
    ),
    (
        "tokens come from every text field",
        _req(
            None,
            desired_outcome="esporta ruolo",
            observed_behavior="errore stampa",
            expected_behavior="file valido",
        ),
        _req("errore stampa file"),
        (0.9, "descrizione molto simile"),
    ),
    (
        "three shared tokens on different modules cap at 0.9",
        _req("aaa bbb ccc", module_key="m"),
        _req("aaa bbb ccc", module_key="n"),
        (0.9, "descrizione molto simile"),
    ),
    (
        "no shared tokens",
        _req("aaa", request_type="a"),
        _req("bbb", request_type="b"),
        (0.0, "somiglianza debole"),
    ),
    (
        "candidate with stopwords only",
        _req("aaa"),
        _req("di la"),
        (0.0, "testo insufficiente"),
    ),
]


@pytest.mark.parametrize(
    ("source", "candidate", "expected"),
    [case[1:] for case in CASES],
    ids=[case[0] for case in CASES],
)
def test_request_similarity_exact_scores(
    source: WikiRequest, candidate: WikiRequest, expected: tuple[float, str]
) -> None:
    assert request_similarity(source, candidate) == expected
