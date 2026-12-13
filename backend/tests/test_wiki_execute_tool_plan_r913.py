"""Characterization of ``_execute_tool_plan`` (slice R913).

Every collaborator is a fake or a mock: no LLM, no MCP, no network, no API key.
The tests pin the audit/log payloads of the denied path, the call order of
the allowed path, the docs-enrichment gating and the arguments passed on.
"""

from __future__ import annotations

import logging
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from uuid import uuid4

import pytest

from app.modules.wiki.schemas import WikiChatResponse
from app.modules.wiki.services.orchestrator import WikiOrchestrationPlan, _execute_tool_plan

_MODULE = "app.modules.wiki.services.orchestrator"
_DEFAULT_DENIED_MESSAGE = "Non posso accedere a questi dati live con i permessi del tuo account."


@pytest.fixture(autouse=True)
def _no_llm_credentials(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("CODEX_LB_API_KEY", raising=False)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)


def _plan(tool: object, *, docs_pages: tuple[str, ...] | None = None) -> WikiOrchestrationPlan:
    capability = None if docs_pages is None else SimpleNamespace(docs_pages=docs_pages)
    return WikiOrchestrationPlan(
        conversation=SimpleNamespace(id=uuid4()),
        intent="live_data",
        normalized_question="domanda normalizzata",
        matched_tool=tool,
        selected_capability=capability,
        preflight_response=None,
        preflight_reason=None,
        preflight_tool_name=None,
    )


def _tool(name: str, module_key: str | None, response: WikiChatResponse | None = None):
    handler = MagicMock(return_value=response)
    return SimpleNamespace(meta=SimpleNamespace(name=name, module_key=module_key), handler=handler)


def _user() -> SimpleNamespace:
    return SimpleNamespace(username="tester", role="operator")


@pytest.mark.parametrize(
    (
        "reason_code",
        "reason_message",
        "module_key",
        "expected_code",
        "expected_message",
        "expected_module",
    ),
    [
        (
            "section_denied",
            "Sezione negata",
            "catasto",
            "section_denied",
            "Sezione negata",
            "catasto",
        ),
        (None, None, None, "tool_denied", _DEFAULT_DENIED_MESSAGE, "-"),
        ("", "", "", "tool_denied", _DEFAULT_DENIED_MESSAGE, "-"),
        ("role_denied", None, "ruolo", "role_denied", _DEFAULT_DENIED_MESSAGE, "ruolo"),
    ],
)
def test_denied_path_pins_audit_log_and_conversation_turn(
    caplog: pytest.LogCaptureFixture,
    reason_code: str | None,
    reason_message: str | None,
    module_key: str | None,
    expected_code: str,
    expected_message: str,
    expected_module: str,
) -> None:
    tool = _tool("find_particella_by_id", module_key)
    plan = _plan(tool)
    db = MagicMock()
    user = _user()
    access = SimpleNamespace(allowed=False, reason_code=reason_code, reason_message=reason_message)
    manager = MagicMock()

    with (
        patch(f"{_MODULE}.evaluate_tool_access", new=manager.access) as access_mock,
        patch(f"{_MODULE}.persist_tool_audit_log", new=manager.audit) as audit,
        patch(f"{_MODULE}.persist_wiki_conversation_turn", new=manager.turn) as turn,
        patch(f"{_MODULE}.monotonic", return_value=12.0),
        patch(f"{_MODULE}._persist_response_and_audit") as persist_ok,
        caplog.at_level(logging.INFO, logger=_MODULE),
    ):
        access_mock.return_value = access
        response = _execute_tool_plan(
            db,
            current_user=user,
            plan=plan,
            question="mostra particella",
            context_article="docs/ctx.md",
            started_at=10.0,
            module_key="catasto",
            page_path="/catasto",
        )

    assert [entry[0] for entry in manager.mock_calls] == ["access", "audit", "turn"]
    access_mock.assert_called_once_with(db, user, tool.meta)
    audit.assert_called_once_with(
        db,
        current_user=user,
        question="mostra particella",
        intent="live_data",
        mode="live_data",
        tool_name="find_particella_by_id",
        module_key=module_key,
        conversation_id=plan.conversation.id,
        success=False,
        found=False,
        latency_ms=2000.0,
        context_article="docs/ctx.md",
        fallback_reason=expected_code,
    )
    turn.assert_called_once_with(
        db, conversation=plan.conversation, question="mostra particella", response=response
    )
    tool.handler.assert_not_called()
    persist_ok.assert_not_called()
    assert response.answer == expected_message
    assert response.found is False
    assert response.mode == "live_data"
    assert response.conversation_id == plan.conversation.id
    assert [(item.tool_name, item.success, item.redacted) for item in response.tool_calls] == [
        ("find_particella_by_id", False, True)
    ]
    assert [record.getMessage() for record in caplog.records] == [
        "wiki_tool_call_denied user=tester role=operator intent=live_data "
        f"tool=find_particella_by_id module={expected_module} reason={expected_code} latency_ms=2000.0"
    ]


_HYBRID = "find_particella_by_id"


@pytest.mark.parametrize(
    (
        "tool_name",
        "tool_found",
        "question",
        "context_article",
        "wiki_available",
        "docs_found",
        "page_path",
        "expect_docs_call",
        "expected_operational_only",
        "expect_hybrid",
    ),
    [
        (_HYBRID, True, "spiega la particella", None, True, True, "/catasto", True, True, True),
        (
            _HYBRID,
            True,
            "mostra particella",
            "docs/ctx.md",
            True,
            True,
            "/wiki/x",
            True,
            False,
            True,
        ),
        (_HYBRID, True, "spiega la particella", None, True, False, None, True, False, False),
        (_HYBRID, False, "spiega la particella", None, True, True, "/catasto", False, None, False),
        (
            "other_tool",
            True,
            "spiega la particella",
            None,
            True,
            True,
            "/catasto",
            False,
            None,
            False,
        ),
        (_HYBRID, True, "mostra particella", None, True, True, "/catasto", False, None, False),
        (_HYBRID, True, "spiega la particella", None, False, True, "/catasto", False, None, False),
    ],
)
def test_allowed_path_pins_docs_enrichment_gating_and_persistence(
    caplog: pytest.LogCaptureFixture,
    tool_name: str,
    tool_found: bool,
    question: str,
    context_article: str | None,
    wiki_available: bool,
    docs_found: bool,
    page_path: str | None,
    expect_docs_call: bool,
    expected_operational_only: bool | None,
    expect_hybrid: bool,
) -> None:
    raw = WikiChatResponse(answer="Grezzo", sources=[], found=tool_found)
    sanitized = WikiChatResponse(answer="Dato live", sources=[], found=tool_found)
    docs = WikiChatResponse(answer="Docs", sources=[], found=docs_found)
    hybrid = WikiChatResponse(answer="Ibrida", sources=[], found=True)
    tool = _tool(tool_name, "catasto", raw)
    plan = _plan(tool)
    db = MagicMock()
    user = _user()
    manager = MagicMock()
    manager.access.return_value = SimpleNamespace(allowed=True)
    manager.sanitize.return_value = sanitized
    manager.available.return_value = wiki_available
    manager.answer.return_value = docs
    manager.hybrid.return_value = hybrid
    manager.persist.side_effect = lambda *args, **kwargs: kwargs["response"]

    with (
        patch(f"{_MODULE}.evaluate_tool_access", new=manager.access),
        patch(f"{_MODULE}.sanitize_wiki_response", new=manager.sanitize),
        patch(f"{_MODULE}.is_wiki_available", new=manager.available),
        patch(f"{_MODULE}.answer_question", new=manager.answer),
        patch(f"{_MODULE}.build_hybrid_response", new=manager.hybrid),
        patch(f"{_MODULE}._persist_response_and_audit", new=manager.persist),
        patch(f"{_MODULE}.persist_tool_audit_log") as denied_audit,
        patch(f"{_MODULE}.monotonic", return_value=11.5),
        caplog.at_level(logging.INFO, logger=_MODULE),
    ):
        response = _execute_tool_plan(
            db,
            current_user=user,
            plan=plan,
            question=question,
            context_article=context_article,
            started_at=10.0,
            module_key="catasto",
            page_path=page_path,
        )

    tool.handler.assert_called_once_with(db, user, "domanda normalizzata")
    manager.sanitize.assert_called_once_with(tool.meta, raw)
    denied_audit.assert_not_called()
    if expect_docs_call:
        manager.answer.assert_called_once_with(
            db,
            question,
            context_article,
            retrieval_query="domanda normalizzata",
            module_key="catasto",
            page_path=page_path,
            operational_only=expected_operational_only,
        )
    else:
        manager.answer.assert_not_called()
    if expect_hybrid:
        manager.hybrid.assert_called_once_with(tool_response=sanitized, docs_response=docs)
        assert response is hybrid
    else:
        manager.hybrid.assert_not_called()
        assert response is sanitized
    names = [entry[0] for entry in manager.mock_calls if not entry[0].startswith("persist.")]
    assert names[:2] == ["access", "sanitize"]
    assert names[-1] == "persist"
    manager.persist.assert_called_once_with(
        db,
        current_user=user,
        conversation=plan.conversation,
        question=question,
        response=response,
        intent="live_data",
        tool_name=tool_name,
        module_key="catasto",
        started_at=10.0,
        context_article=context_article,
        fallback_reason="docs_enrichment" if expect_hybrid else None,
    )
    assert [record.getMessage() for record in caplog.records] == [
        "wiki_tool_call user=tester role=operator intent=live_data "
        f"tool={tool_name} module=catasto found={response.found} latency_ms=1500.0"
    ]


def test_allowed_path_uses_capability_article_and_dash_for_missing_module(
    caplog: pytest.LogCaptureFixture,
) -> None:
    tool = _tool(_HYBRID, None, WikiChatResponse(answer="Grezzo", sources=[], found=True))
    plan = _plan(tool, docs_pages=("catasto.md",))
    docs = WikiChatResponse(answer="Docs", sources=[], found=True)
    hybrid = WikiChatResponse(answer="Ibrida", sources=[], found=True)
    persist = MagicMock(side_effect=lambda *args, **kwargs: kwargs["response"])

    with (
        patch(f"{_MODULE}.evaluate_tool_access", return_value=SimpleNamespace(allowed=True)),
        patch(f"{_MODULE}.sanitize_wiki_response", side_effect=lambda meta, response: response),
        patch(f"{_MODULE}.is_wiki_available", return_value=True),
        patch(f"{_MODULE}.answer_question", return_value=docs) as answer,
        patch(f"{_MODULE}.build_hybrid_response", return_value=hybrid),
        patch(f"{_MODULE}._persist_response_and_audit", new=persist),
        patch(f"{_MODULE}.monotonic", return_value=10.0),
        caplog.at_level(logging.INFO, logger=_MODULE),
    ):
        response = _execute_tool_plan(
            MagicMock(),
            current_user=_user(),
            plan=plan,
            question="mostra particella",
            context_article=None,
            started_at=10.0,
            module_key=None,
            page_path=None,
        )

    assert response is hybrid
    assert answer.call_args.args[2] == "domain-docs/wiki/operational/catasto.md"
    assert answer.call_args.kwargs["module_key"] is None
    assert answer.call_args.kwargs["operational_only"] is False
    assert persist.call_args.kwargs["context_article"] == "domain-docs/wiki/operational/catasto.md"
    assert persist.call_args.kwargs["module_key"] is None
    assert [record.getMessage() for record in caplog.records] == [
        "wiki_tool_call user=tester role=operator intent=live_data "
        f"tool={_HYBRID} module=- found=True latency_ms=0.0"
    ]


def test_handler_exception_propagates_without_persistence() -> None:
    tool = _tool("other_tool", "catasto")
    tool.handler.side_effect = ValueError("boom")

    with (
        patch(f"{_MODULE}.evaluate_tool_access", return_value=SimpleNamespace(allowed=True)),
        patch(f"{_MODULE}._persist_response_and_audit") as persist,
        patch(f"{_MODULE}.persist_tool_audit_log") as audit,
        pytest.raises(ValueError, match="boom"),
    ):
        _execute_tool_plan(
            MagicMock(),
            current_user=_user(),
            plan=_plan(tool),
            question="mostra",
            context_article=None,
            started_at=0.0,
            module_key=None,
            page_path=None,
        )

    persist.assert_not_called()
    audit.assert_not_called()
