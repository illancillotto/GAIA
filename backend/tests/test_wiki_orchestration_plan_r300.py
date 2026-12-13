"""Characterization of ``_build_orchestration_plan`` (slice R300).

Every collaborator is a fake or a mock: no LLM, no network, no API key.
The tests pin the full plan, the order of the collaborator calls and the
laziness of the preflight chain.
"""

from __future__ import annotations

import logging
from types import SimpleNamespace
from unittest.mock import MagicMock, call, patch
from uuid import uuid4

import pytest

from app.modules.wiki.schemas import WikiChatResponse
from app.modules.wiki.services.orchestrator import (
    WikiOrchestrationPlan,
    _build_orchestration_plan,
    _execute_tool_plan,
    _is_usable_docs_enrichment,
)

_MODULE = "app.modules.wiki.services.orchestrator"
_COLLABORATORS = (
    "get_or_create_wiki_conversation",
    "route_wiki_question_fast",
    "route_wiki_question",
    "classify_intent",
    "select_capability",
    "find_matching_tool",
    "find_tool_by_name",
    "preflight_capability_guardrail",
    "build_operational_preflight_response",
    "build_contextual_preflight_response",
    "build_widget_preflight_response",
)
_REPLY_ONLY = (
    "unsupported_external_live",
    "unsupported_access_request",
    "unsupported_action_request",
    "out_of_scope",
)
_SEMANTIC_REFINED = (
    "navigation_help",
    "page_intro",
    "module_overview",
    "platform_overview",
    "clarification_needed",
)


@pytest.fixture(autouse=True)
def _no_llm_credentials(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("CODEX_LB_API_KEY", raising=False)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)


@pytest.fixture
def fakes():
    parent = MagicMock(name="collaborators")
    conversation = SimpleNamespace(id=uuid4())
    parent.get_or_create_wiki_conversation.return_value = conversation
    parent.route_wiki_question_fast.return_value = None
    parent.route_wiki_question.return_value = None
    parent.classify_intent.return_value = "docs_only"
    parent.select_capability.return_value = None
    parent.find_matching_tool.return_value = None
    parent.find_tool_by_name.return_value = None
    parent.preflight_capability_guardrail.return_value = None
    parent.build_operational_preflight_response.return_value = None
    parent.build_contextual_preflight_response.return_value = None
    parent.build_widget_preflight_response.return_value = None
    patchers = [patch(f"{_MODULE}.{name}", new=getattr(parent, name)) for name in _COLLABORATORS]
    for patcher in patchers:
        patcher.start()
    parent.conversation = conversation
    yield parent
    for patcher in reversed(patchers):
        patcher.stop()


def _route(
    capability: str,
    *,
    intent: str = "docs_only",
    normalized_query: str = "domanda normalizzata",
    module_hint: str | None = "catasto",
    task_type: str = "docs_lookup",
    extracted_slots: dict[str, str | None] | None = None,
    user_reply: str | None = None,
    should_preflight_reply: bool = False,
) -> SimpleNamespace:
    return SimpleNamespace(
        capability=capability,
        intent=intent,
        normalized_query=normalized_query,
        module_hint=module_hint,
        task_type=task_type,
        extracted_slots=extracted_slots if extracted_slots is not None else {"comune": "Oristano"},
        user_reply=user_reply,
        should_preflight_reply=should_preflight_reply,
    )


def _capability(
    *,
    name: str = "lookup_capability",
    tool_name: str | None = None,
    missing: tuple[str, ...] = (),
    clarification_prompt: str | None = None,
) -> SimpleNamespace:
    return SimpleNamespace(
        name=name,
        tool_name=tool_name,
        missing_slots=MagicMock(name="missing_slots", return_value=missing),
        clarification_prompt=clarification_prompt,
    )


def _decision(answer: str, reason: str, tool_name: str, *, found: bool) -> SimpleNamespace:
    return SimpleNamespace(answer=answer, fallback_reason=reason, tool_name=tool_name, found=found)


def _build(
    conversation_id=None, module_key: str | None = "catasto", page_path: str | None = "/catasto"
):
    db = MagicMock(name="db")
    user = MagicMock(name="user")
    plan = _build_orchestration_plan(
        db, user, "Domanda originale", "ctx.md", conversation_id, module_key, page_path
    )
    return db, user, plan


def _called_names(fakes: MagicMock) -> list[str]:
    return [
        entry[0] for entry in fakes.mock_calls if "." not in entry[0] and entry[0] != "conversation"
    ]


def _assert_preflight(
    plan: WikiOrchestrationPlan, answer: str, *, found: bool, reason: str, tool_name: str
) -> None:
    assert plan.preflight_response is not None
    assert plan.preflight_response.answer == answer
    assert plan.preflight_response.found is found
    assert plan.preflight_response.sources == []
    assert plan.preflight_response.mode == "docs_only"
    assert plan.preflight_reason == reason
    assert plan.preflight_tool_name == tool_name


def test_no_route_runs_full_lazy_preflight_chain_in_order(fakes, caplog) -> None:
    caplog.set_level(logging.DEBUG, logger=_MODULE)

    db, user, plan = _build()

    assert plan == WikiOrchestrationPlan(
        conversation=fakes.conversation,
        intent="docs_only",
        normalized_question="Domanda originale",
        matched_tool=None,
        selected_capability=None,
        preflight_response=None,
        preflight_reason=None,
        preflight_tool_name=None,
    )
    assert fakes.mock_calls == [
        call.get_or_create_wiki_conversation(
            db,
            current_user=user,
            question="Domanda originale",
            context_article="ctx.md",
            conversation_id=None,
        ),
        call.route_wiki_question_fast("Domanda originale"),
        call.route_wiki_question("Domanda originale", module_key="catasto", page_path="/catasto"),
        call.classify_intent("Domanda originale"),
        call.preflight_capability_guardrail("Domanda originale"),
        call.build_operational_preflight_response(
            "Domanda originale", module_key="catasto", page_path="/catasto"
        ),
        call.build_contextual_preflight_response(
            "Domanda originale", module_key="catasto", page_path="/catasto"
        ),
        call.build_widget_preflight_response(
            "Domanda originale",
            module_key="catasto",
            page_path="/catasto",
            has_active_conversation=False,
        ),
    ]
    assert [record for record in caplog.records if record.name == _MODULE] == []


@pytest.mark.parametrize("intent", ["live_data", "logic"])
def test_fast_route_outside_refined_set_skips_semantic_and_uses_matched_tool(
    fakes, intent: str
) -> None:
    route = _route("record_lookup", intent=intent)
    capability = _capability(tool_name="should_not_be_used")
    tool = object()
    fakes.route_wiki_question_fast.return_value = route
    fakes.select_capability.return_value = capability
    fakes.find_matching_tool.return_value = tool

    _, _, plan = _build()

    assert plan.intent == intent
    assert plan.normalized_question == "domanda normalizzata"
    assert plan.matched_tool is tool
    assert plan.selected_capability is capability
    assert plan.preflight_response is None
    assert plan.preflight_reason is None
    assert plan.preflight_tool_name is None
    fakes.route_wiki_question.assert_not_called()
    fakes.classify_intent.assert_not_called()
    fakes.select_capability.assert_called_once_with(
        task_type="docs_lookup",
        module_hint="catasto",
        extracted_slots={"comune": "Oristano"},
    )
    fakes.find_matching_tool.assert_called_once_with(
        "domanda normalizzata", intent, preferred_module_key="catasto"
    )
    fakes.find_tool_by_name.assert_not_called()
    fakes.preflight_capability_guardrail.assert_not_called()
    fakes.build_operational_preflight_response.assert_not_called()


@pytest.mark.parametrize("capability_name", _SEMANTIC_REFINED)
def test_refined_fast_route_prefers_semantic_route(fakes, capability_name: str) -> None:
    fast = _route(capability_name, normalized_query="fast")
    semantic = _route(
        "record_lookup", normalized_query="semantic", module_hint="ruolo", intent="logic"
    )
    fakes.route_wiki_question_fast.return_value = fast
    fakes.route_wiki_question.return_value = semantic
    fakes.find_matching_tool.return_value = "tool"

    _, _, plan = _build(module_key="ruolo", page_path="/ruolo")

    assert plan.normalized_question == "semantic"
    assert plan.intent == "logic"
    assert plan.matched_tool == "tool"
    fakes.route_wiki_question.assert_called_once_with(
        "Domanda originale", module_key="ruolo", page_path="/ruolo"
    )
    fakes.find_matching_tool.assert_called_once_with(
        "semantic", "logic", preferred_module_key="ruolo"
    )


def test_refined_fast_route_is_kept_when_semantic_route_is_missing(fakes) -> None:
    fast = _route("page_intro", normalized_query="fast", module_hint=None)
    fakes.route_wiki_question_fast.return_value = fast

    _, _, plan = _build()

    assert plan.normalized_question == "fast"
    assert plan.intent == "docs_only"
    fakes.route_wiki_question.assert_called_once()
    fakes.classify_intent.assert_not_called()
    fakes.find_matching_tool.assert_not_called()
    fakes.select_capability.assert_called_once_with(
        task_type="docs_lookup",
        module_hint=None,
        extracted_slots={"comune": "Oristano"},
    )


def test_capability_tool_name_resolves_tool_when_no_match(fakes) -> None:
    route = _route("record_lookup", intent="live_data")
    capability = _capability(tool_name="find_particella_by_id")
    tool = object()
    fakes.route_wiki_question_fast.return_value = route
    fakes.select_capability.return_value = capability
    fakes.find_tool_by_name.return_value = tool

    _, _, plan = _build()

    assert plan.matched_tool is tool
    assert plan.preflight_response is None
    fakes.find_matching_tool.assert_called_once()
    fakes.find_tool_by_name.assert_called_once_with("find_particella_by_id")
    fakes.preflight_capability_guardrail.assert_not_called()
    capability.missing_slots.assert_not_called()


def test_capability_without_tool_name_does_not_lookup_by_name(fakes) -> None:
    route = _route("record_lookup", intent="docs_only")
    capability = _capability(tool_name="")
    fakes.route_wiki_question_fast.return_value = route
    fakes.select_capability.return_value = capability

    _, _, plan = _build()

    assert plan.matched_tool is None
    fakes.find_matching_tool.assert_not_called()
    fakes.find_tool_by_name.assert_not_called()
    capability.missing_slots.assert_called_once_with({"comune": "Oristano"})
    fakes.build_widget_preflight_response.assert_called_once()


@pytest.mark.parametrize("capability_name", _REPLY_ONLY)
def test_reply_only_semantic_capability_short_circuits_with_found_false(
    fakes, capability_name: str
) -> None:
    route = _route(capability_name, user_reply="Non posso aiutarti.", should_preflight_reply=True)
    fakes.route_wiki_question_fast.return_value = route
    fakes.find_matching_tool.return_value = None

    _, _, plan = _build()

    _assert_preflight(
        plan, "Non posso aiutarti.", found=False, reason=capability_name, tool_name=capability_name
    )
    fakes.preflight_capability_guardrail.assert_not_called()
    fakes.build_operational_preflight_response.assert_not_called()


def test_reply_only_semantic_capability_wins_even_with_matched_tool(fakes) -> None:
    route = _route(
        "out_of_scope", intent="logic", user_reply="Fuori scope.", should_preflight_reply=True
    )
    fakes.route_wiki_question_fast.return_value = route
    fakes.find_matching_tool.return_value = "tool"

    _, _, plan = _build()

    assert plan.matched_tool == "tool"
    _assert_preflight(
        plan, "Fuori scope.", found=False, reason="out_of_scope", tool_name="out_of_scope"
    )


@pytest.mark.parametrize(
    ("capability_name", "user_reply", "should_preflight_reply"),
    [
        ("out_of_scope", "Fuori scope.", False),
        ("out_of_scope", None, True),
        ("out_of_scope", "", True),
        ("greeting", "Ciao!", True),
    ],
)
def test_semantic_reply_not_used_unless_all_conditions_hold(
    fakes, capability_name: str, user_reply: str | None, should_preflight_reply: bool
) -> None:
    route = _route(
        capability_name, user_reply=user_reply, should_preflight_reply=should_preflight_reply
    )
    fakes.route_wiki_question_fast.return_value = route

    _, _, plan = _build()

    assert plan.preflight_response is None
    fakes.preflight_capability_guardrail.assert_called_once_with("Domanda originale")
    fakes.build_widget_preflight_response.assert_called_once()


def test_reply_condition_ignored_when_tool_matched_and_no_reply(fakes) -> None:
    route = _route("record_lookup", intent="live_data")
    fakes.route_wiki_question_fast.return_value = route
    fakes.find_matching_tool.return_value = "tool"

    _, _, plan = _build()

    assert plan.preflight_response is None
    fakes.preflight_capability_guardrail.assert_not_called()


def test_capability_guardrail_decision_stops_chain(fakes) -> None:
    capability = _capability(missing=("comune",), clarification_prompt="Quale comune?")
    fakes.route_wiki_question_fast.return_value = _route("record_lookup")
    fakes.select_capability.return_value = capability
    fakes.preflight_capability_guardrail.return_value = SimpleNamespace(
        answer="Azione non consentita", fallback_reason="unsupported_action_request"
    )

    _, _, plan = _build()

    _assert_preflight(
        plan,
        "Azione non consentita",
        found=False,
        reason="unsupported_action_request",
        tool_name="unsupported_action_request",
    )
    capability.missing_slots.assert_not_called()
    fakes.build_operational_preflight_response.assert_not_called()
    fakes.build_contextual_preflight_response.assert_not_called()
    fakes.build_widget_preflight_response.assert_not_called()


def test_missing_slots_with_prompt_returns_clarification_without_chain(fakes) -> None:
    route = _route("record_lookup", extracted_slots={"comune": None})
    capability = _capability(
        name="particella_lookup", missing=("comune",), clarification_prompt="Quale comune?"
    )
    fakes.route_wiki_question_fast.return_value = route
    fakes.select_capability.return_value = capability

    _, _, plan = _build()

    assert plan.selected_capability is capability
    assert plan.matched_tool is None
    _assert_preflight(
        plan,
        "Quale comune?",
        found=True,
        reason="missing_parameters",
        tool_name="particella_lookup",
    )
    capability.missing_slots.assert_called_once_with({"comune": None})
    assert _called_names(fakes)[-1] == "preflight_capability_guardrail"
    fakes.build_operational_preflight_response.assert_not_called()
    fakes.build_contextual_preflight_response.assert_not_called()
    fakes.build_widget_preflight_response.assert_not_called()


@pytest.mark.parametrize(
    ("missing", "prompt"),
    [(("comune",), None), (("comune",), ""), ((), "Quale comune?")],
)
def test_missing_slots_without_prompt_or_slots_falls_through(fakes, missing, prompt) -> None:
    capability = _capability(missing=missing, clarification_prompt=prompt)
    fakes.route_wiki_question_fast.return_value = _route("record_lookup")
    fakes.select_capability.return_value = capability

    _, _, plan = _build()

    assert plan.preflight_response is None
    capability.missing_slots.assert_called_once_with({"comune": "Oristano"})
    fakes.build_operational_preflight_response.assert_called_once()
    fakes.build_contextual_preflight_response.assert_called_once()
    fakes.build_widget_preflight_response.assert_called_once()


@pytest.mark.parametrize("found", [True, False])
def test_operational_preflight_stops_chain(fakes, found: bool) -> None:
    fakes.build_operational_preflight_response.return_value = _decision(
        "Servono comune e foglio", "owner_lookup_clarification", "owner_lookup", found=found
    )

    _, _, plan = _build()

    _assert_preflight(
        plan,
        "Servono comune e foglio",
        found=found,
        reason="owner_lookup_clarification",
        tool_name="owner_lookup",
    )
    fakes.build_contextual_preflight_response.assert_not_called()
    fakes.build_widget_preflight_response.assert_not_called()


@pytest.mark.parametrize("found", [True, False])
def test_contextual_preflight_stops_chain(fakes, found: bool) -> None:
    fakes.build_contextual_preflight_response.return_value = _decision(
        "Overview", "module_overview", "module_overview_tool", found=found
    )

    _, _, plan = _build()

    _assert_preflight(
        plan, "Overview", found=found, reason="module_overview", tool_name="module_overview_tool"
    )
    fakes.build_operational_preflight_response.assert_called_once()
    fakes.build_widget_preflight_response.assert_not_called()


@pytest.mark.parametrize("found", [True, False])
def test_widget_preflight_used_last_with_active_conversation(fakes, found: bool) -> None:
    conversation_id = uuid4()
    fakes.build_widget_preflight_response.return_value = _decision(
        "Intro pagina", "page_intro", "page_intro_tool", found=found
    )

    _, _, plan = _build(conversation_id=conversation_id, module_key=None, page_path=None)

    _assert_preflight(
        plan, "Intro pagina", found=found, reason="page_intro", tool_name="page_intro_tool"
    )
    fakes.get_or_create_wiki_conversation.assert_called_once()
    assert (
        fakes.get_or_create_wiki_conversation.call_args.kwargs["conversation_id"] == conversation_id
    )
    fakes.build_widget_preflight_response.assert_called_once_with(
        "Domanda originale",
        module_key=None,
        page_path=None,
        has_active_conversation=True,
    )
    assert _called_names(fakes)[-3:] == [
        "build_operational_preflight_response",
        "build_contextual_preflight_response",
        "build_widget_preflight_response",
    ]


# Full-file coverage of orchestrator.py: two pre-existing gaps outside the target callable.


@pytest.mark.parametrize(
    ("answer", "found", "expected"),
    [
        ("Spiegazione valida", True, True),
        ("  Il Wiki non e operativo al momento  ", True, False),
        ("Ho trovato fonti ma non riesce a sintetizzarli", True, False),
        ("Spiegazione valida", False, False),
    ],
)
def test_is_usable_docs_enrichment(answer: str, found: bool, expected: bool) -> None:
    response = WikiChatResponse(answer=answer, sources=[], found=found)

    assert _is_usable_docs_enrichment(response) is expected


def test_execute_tool_plan_keeps_tool_response_when_docs_enrichment_not_found() -> None:
    tool_response = WikiChatResponse(answer="Dato live", sources=[], found=True)
    meta = SimpleNamespace(name="find_particella_by_id", module_key="catasto")
    tool = SimpleNamespace(meta=meta, handler=MagicMock(return_value=tool_response))
    plan = WikiOrchestrationPlan(
        conversation=SimpleNamespace(id=uuid4()),
        intent="live_data",
        normalized_question="spiega particella",
        matched_tool=tool,
        selected_capability=None,
        preflight_response=None,
        preflight_reason=None,
        preflight_tool_name=None,
    )
    persist = MagicMock(side_effect=lambda *args, **kwargs: kwargs["response"])

    with (
        patch(f"{_MODULE}.evaluate_tool_access", return_value=SimpleNamespace(allowed=True)),
        patch(f"{_MODULE}.sanitize_wiki_response", return_value=tool_response),
        patch(f"{_MODULE}.is_wiki_available", return_value=True),
        patch(
            f"{_MODULE}.answer_question",
            return_value=WikiChatResponse(answer="niente", sources=[], found=False),
        ),
        patch(f"{_MODULE}.build_hybrid_response") as hybrid,
        patch(f"{_MODULE}._persist_response_and_audit", new=persist),
    ):
        response = _execute_tool_plan(
            MagicMock(),
            current_user=MagicMock(),
            plan=plan,
            question="spiega come funziona la particella",
            context_article="docs/wiki.md",
            started_at=0.0,
            module_key="catasto",
            page_path="/catasto/particelle",
        )

    assert response is tool_response
    hybrid.assert_not_called()
    assert persist.call_args.kwargs["fallback_reason"] is None
