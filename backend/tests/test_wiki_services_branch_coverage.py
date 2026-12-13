"""Rami residui di guardrails, openai_client e rag non esercitati dagli altri test wiki."""

from types import SimpleNamespace

import pytest

from app.modules.wiki.services import guardrails, rag
from app.modules.wiki.services.openai_client import is_wiki_provider_degraded_error


def test_page_module_key_without_segments_is_none() -> None:
    assert guardrails._page_module_key("/") is None


def test_navigation_page_keeps_the_best_unscoped_candidate(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        guardrails,
        "PAGE_HINTS",
        {
            "/zeta": {"label": "Zeta"},
            "/zeta-omega": {"label": "Zeta Omega"},
        },
    )

    resolved = guardrails._resolve_navigation_page("zeta")

    assert resolved == ("/zeta", {"label": "Zeta"})


def test_page_scope_with_blank_leaf_falls_back_to_generic_page() -> None:
    assert guardrails.describe_page_scope(page_path="/pagina-sconosciuta/-") == "In questa pagina"


def test_degraded_error_reads_status_code_from_the_exception() -> None:
    error = RuntimeError("no available accounts")
    error.status_code = 503  # type: ignore[attr-defined]

    assert is_wiki_provider_degraded_error(error) is True


def test_stream_skips_chunks_without_text(monkeypatch: pytest.MonkeyPatch) -> None:
    def chunk(content: str | None) -> SimpleNamespace:
        return SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content=content))])

    completions = SimpleNamespace(create=lambda **_: iter([chunk(None), chunk("ok")]))
    client = SimpleNamespace(chat=SimpleNamespace(completions=completions))
    monkeypatch.setattr(rag, "_build_completion_request", lambda prepared, question: {})
    monkeypatch.setattr(rag, "get_openai_client", lambda: client)

    streamed = list(rag.stream_answer_from_prepared(SimpleNamespace(found=True), "domanda"))

    assert streamed == ["ok"]
