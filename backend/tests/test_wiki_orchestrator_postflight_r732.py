"""R732: characterize the docs retrieval chain and the postflight + persist tail of the orchestrator.

``_execute_docs_plan`` and the provider path of ``stream_with_orchestration`` share the postflight
guardrail + persistence tail; their retrieval fallback chains call different services
(``answer_question`` with module/page vs ``prepare_docs_answer`` without them). These tests pin, for
both entry points, the exact call arguments and order, the response handed to persistence, the
fallback reason and the emitted stream events. No LLM/OpenAI call is made: every service is stubbed.
"""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import MagicMock, call, patch
from uuid import UUID, uuid4

import pytest

from app.models.application_user import ApplicationUser
from app.modules.wiki.schemas import WikiChatResponse, WikiChunkSource
from app.modules.wiki.services.orchestrator import (
    WikiOrchestrationPlan,
    _execute_docs_plan,
    _execute_guardrail_plan,
    stream_with_orchestration,
)

_MODULE = "app.modules.wiki.services.orchestrator"
_SOURCE = WikiChunkSource(source_file="docs/wiki.md", section_title="Intro", excerpt="...")
_PERSISTED_ID = UUID("55555555-5555-5555-5555-555555555555")


def _user() -> ApplicationUser:
    user = ApplicationUser()
    user.username = "tester"
    user.role = "admin"
    return user


def _plan() -> WikiOrchestrationPlan:
    return WikiOrchestrationPlan(
        conversation=SimpleNamespace(id=uuid4()),
        intent="docs_only",
        normalized_question="domanda normalizzata",
        matched_tool=None,
        selected_capability=None,
        preflight_response=None,
        preflight_reason=None,
        preflight_tool_name=None,
    )


def _docs_response(answer: str, *, found: bool = True) -> WikiChatResponse:
    return WikiChatResponse(answer=answer, sources=[_SOURCE], found=found, mode="hybrid")


class _Recorder:
    """Records postflight and persistence calls, with the response mode seen by postflight."""

    def __init__(self, decision: object | None) -> None:
        self.decision = decision
        self.events: list[tuple[str, dict[str, object]]] = []

    def postflight(self, **kwargs: object) -> object | None:
        response = kwargs["response"]
        assert isinstance(response, WikiChatResponse)
        self.events.append(("postflight", {**kwargs, "mode_seen": response.mode}))
        return self.decision

    def persist(self, *args: object, **kwargs: object) -> WikiChatResponse:
        response = kwargs["response"]
        assert isinstance(response, WikiChatResponse)
        self.events.append(("persist", dict(kwargs)))
        response.conversation_id = _PERSISTED_ID
        return response


_DECISIONS = [
    pytest.param(None, "Risposta docs", "docs_only", True, id="no_postflight"),
    pytest.param(
        SimpleNamespace(answer="Fuori perimetro.", fallback_reason="postflight_block"),
        "Fuori perimetro.",
        "postflight_block",
        False,
        id="postflight_block",
    ),
]


def _assert_tail(
    recorder: _Recorder,
    *,
    plan: WikiOrchestrationPlan,
    user: ApplicationUser,
    response_in: WikiChatResponse,
    answer: str,
    fallback_reason: str,
    found: bool,
) -> WikiChatResponse:
    assert [name for name, _ in recorder.events] == ["postflight", "persist"]
    postflight_kwargs = recorder.events[0][1]
    assert postflight_kwargs == {
        "question": "domanda",
        "response": response_in,
        "context_article": "ctx.md",
        "module_key": "catasto",
        "page_path": "/catasto",
        "mode_seen": "docs_only",
    }
    persist_kwargs = recorder.events[1][1]
    persisted = persist_kwargs.pop("response")
    assert isinstance(persisted, WikiChatResponse)
    assert persist_kwargs == {
        "current_user": user,
        "conversation": plan.conversation,
        "question": "domanda",
        "intent": "docs_only",
        "tool_name": "docs_answer",
        "module_key": None,
        "started_at": 1.5,
        "context_article": "ctx.md",
        "fallback_reason": fallback_reason,
    }
    assert persisted.answer == answer
    assert persisted.found is found
    assert persisted.mode == "docs_only"
    if found:
        assert persisted is response_in
    else:
        assert persisted.sources == []
    return persisted


@pytest.mark.parametrize(("decision", "answer", "fallback_reason", "found"), _DECISIONS)
def test_execute_docs_plan_postflight_and_persist_tail(
    decision: object | None, answer: str, fallback_reason: str, found: bool
) -> None:
    plan = _plan()
    user = _user()
    db = MagicMock()
    recorder = _Recorder(decision)
    docs_response = _docs_response("Risposta docs")

    with (
        patch(f"{_MODULE}.answer_question", return_value=docs_response),
        patch(f"{_MODULE}.postflight_docs_guardrail", side_effect=recorder.postflight),
        patch(f"{_MODULE}._persist_response_and_audit", side_effect=recorder.persist),
        patch(f"{_MODULE}.logger") as mocked_logger,
    ):
        result = _execute_docs_plan(
            db,
            current_user=user,
            plan=plan,
            question="domanda",
            context_article="ctx.md",
            started_at=1.5,
            module_key="catasto",
            page_path="/catasto",
        )

    persisted = _assert_tail(
        recorder,
        plan=plan,
        user=user,
        response_in=docs_response,
        answer=answer,
        fallback_reason=fallback_reason,
        found=found,
    )
    assert result is persisted
    log_args = mocked_logger.info.call_args.args
    assert log_args[0].startswith("wiki_docs_answer ")
    assert log_args[4] is found
    assert log_args[6:] == ("ctx.md", fallback_reason)


@pytest.mark.parametrize(("decision", "answer", "fallback_reason", "found"), _DECISIONS)
@pytest.mark.parametrize("streamed", [["uno", " due"], ["  "]], ids=["streamed", "empty_stream"])
def test_stream_provider_postflight_and_persist_tail(
    decision: object | None,
    answer: str,
    fallback_reason: str,
    found: bool,
    streamed: list[str],
) -> None:
    plan = _plan()
    user = _user()
    db = MagicMock()
    recorder = _Recorder(decision)
    prepared = SimpleNamespace(found=True, sources=[_SOURCE])
    docs_response = _docs_response("Risposta docs")

    with (
        patch(f"{_MODULE}._build_orchestration_plan", return_value=plan),
        patch(f"{_MODULE}.is_wiki_available", return_value=True),
        patch(f"{_MODULE}.monotonic", return_value=1.5),
        patch(f"{_MODULE}.is_widget_context", return_value=False),
        patch(f"{_MODULE}.prepare_docs_answer", return_value=prepared),
        patch(f"{_MODULE}.stream_answer_from_prepared", return_value=iter(streamed)),
        patch(
            f"{_MODULE}.build_docs_response_from_prepared", return_value=docs_response
        ) as mocked_build,
        patch(f"{_MODULE}.answer_question", return_value=docs_response) as mocked_answer,
        patch(f"{_MODULE}.postflight_docs_guardrail", side_effect=recorder.postflight),
        patch(f"{_MODULE}._persist_response_and_audit", side_effect=recorder.persist),
    ):
        chunks = list(
            stream_with_orchestration(db, user, "domanda", "ctx.md", None, "catasto", "/catasto")
        )

    _assert_tail(
        recorder,
        plan=plan,
        user=user,
        response_in=docs_response,
        answer=answer,
        fallback_reason=fallback_reason,
        found=found,
    )
    if streamed == ["uno", " due"]:
        mocked_build.assert_called_once_with(
            prepared, "uno due", module_key="catasto", page_path="/catasto"
        )
        mocked_answer.assert_not_called()
    else:
        mocked_build.assert_not_called()
        mocked_answer.assert_called_once_with(
            db,
            "domanda",
            "ctx.md",
            retrieval_query="domanda normalizzata",
            module_key="catasto",
            page_path="/catasto",
            operational_only=False,
        )
    assert [chunk.event for chunk in chunks] == ["meta", *["delta"] * len(streamed), "done"]
    assert chunks[0].data["stream_mode"] == "provider"
    assert [chunk.data for chunk in chunks[1:-1]] == [{"text": text} for text in streamed]
    assert chunks[-1].data == {"answer": answer, "conversation_id": str(_PERSISTED_ID)}


_FALLBACKS = [
    pytest.param("ctx.md", [True], False, 1, id="explicit_context_found"),
    pytest.param("ctx.md", [False], False, 1, id="explicit_context_no_retry"),
    pytest.param(None, [False, True], False, 2, id="capability_context_retry_found"),
    pytest.param(None, [False, False], False, 2, id="capability_context_no_platform"),
    pytest.param(None, [False, False, True], True, 3, id="platform_recent_fallback"),
]


def _expected_calls(
    context_article: str | None, n_calls: int, extra: dict[str, object]
) -> list[object]:
    first = "ctx.md" if context_article else "domain-docs/wiki/operational/cap.md"
    articles = [first, None, None][:n_calls]
    calls = []
    for index, article in enumerate(articles):
        recent = {"allow_recent_fallback": True} if index == 2 else {}
        calls.append(
            call(
                "DB",
                "domanda",
                article,
                **recent,
                retrieval_query="domanda normalizzata",
                **extra,
                operational_only=True,
            )
        )
    return calls


def _capability_plan(context_article: str | None) -> WikiOrchestrationPlan:
    plan = _plan()
    if context_article is None:
        plan.selected_capability = SimpleNamespace(docs_pages=("cap.md",))
    return plan


@pytest.mark.parametrize(("context_article", "found_seq", "platform", "n_calls"), _FALLBACKS)
def test_docs_plan_retrieval_chain(
    context_article: str | None, found_seq: list[bool], platform: bool, n_calls: int
) -> None:
    responses = [_docs_response(f"r{i}", found=found) for i, found in enumerate(found_seq)]
    recorder = _Recorder(None)

    with (
        patch(f"{_MODULE}.answer_question", side_effect=responses) as mocked_answer,
        patch(f"{_MODULE}.has_platform_scope", return_value=platform),
        patch(f"{_MODULE}.is_widget_context", return_value=True),
        patch(f"{_MODULE}.postflight_docs_guardrail", side_effect=recorder.postflight),
        patch(f"{_MODULE}._persist_response_and_audit", side_effect=recorder.persist),
    ):
        _execute_docs_plan(
            "DB",
            current_user=_user(),
            plan=_capability_plan(context_article),
            question="domanda",
            context_article=context_article,
            started_at=0.0,
            module_key="catasto",
            page_path="/w",
        )

    extra = {"module_key": "catasto", "page_path": "/w"}
    assert mocked_answer.call_args_list == _expected_calls(context_article, n_calls, extra)
    persisted = recorder.events[1][1]
    assert persisted["response"].answer == f"r{n_calls - 1}"
    # The capability article is dropped after the retry; an explicit article is always kept.
    assert persisted["context_article"] == context_article


@pytest.mark.parametrize(("context_article", "found_seq", "platform", "n_calls"), _FALLBACKS)
def test_stream_retrieval_chain(
    context_article: str | None, found_seq: list[bool], platform: bool, n_calls: int
) -> None:
    prepared = [SimpleNamespace(found=found, sources=[]) for found in found_seq]
    final = _docs_response("sync")

    with (
        patch(
            f"{_MODULE}._build_orchestration_plan", return_value=_capability_plan(context_article)
        ),
        patch(f"{_MODULE}.is_wiki_available", return_value=True),
        patch(f"{_MODULE}.is_widget_context", return_value=True),
        patch(f"{_MODULE}.has_platform_scope", return_value=platform),
        patch(f"{_MODULE}.prepare_docs_answer", side_effect=prepared) as mocked_prepare,
        patch(f"{_MODULE}.stream_answer_from_prepared", return_value=iter(["x"])),
        patch(f"{_MODULE}.build_docs_response_from_prepared", return_value=final),
        patch(f"{_MODULE}.answer_with_orchestration", return_value=final),
        patch(f"{_MODULE}.postflight_docs_guardrail", return_value=None),
        patch(
            f"{_MODULE}._persist_response_and_audit", side_effect=lambda *a, **kw: kw["response"]
        ),
    ):
        chunks = list(
            stream_with_orchestration(
                "DB", _user(), "domanda", context_article, None, "catasto", "/w"
            )
        )

    assert mocked_prepare.call_args_list == _expected_calls(context_article, n_calls, {})
    expected_events = ["meta", "delta", "done"] if found_seq[-1] else ["meta", "done"]
    assert [chunk.event for chunk in chunks] == expected_events


def test_guardrail_plan_skips_docs_enrichment_when_preflight_not_found() -> None:
    plan = _plan()
    plan.preflight_response = WikiChatResponse(answer="Bloccato", sources=[], found=False)
    plan.preflight_reason = "out_of_scope"
    plan.preflight_tool_name = "out_of_scope"

    with (
        patch(f"{_MODULE}.answer_question") as mocked_answer,
        patch(f"{_MODULE}.is_wiki_available") as mocked_available,
        patch(
            f"{_MODULE}._persist_response_and_audit", side_effect=lambda *a, **kw: kw
        ) as mocked_persist,
    ):
        result = _execute_guardrail_plan(
            MagicMock(),
            current_user=_user(),
            plan=plan,
            question="domanda",
            context_article="ctx.md",
            started_at=0.0,
            module_key="catasto",
            page_path="/w",
        )

    mocked_answer.assert_not_called()
    mocked_available.assert_not_called()
    mocked_persist.assert_called_once()
    assert result["response"] is plan.preflight_response
    assert result["tool_name"] == "out_of_scope"
    assert result["fallback_reason"] == "out_of_scope"
    assert result["context_article"] == "ctx.md"
