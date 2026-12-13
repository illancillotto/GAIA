"""R728: characterize the stream event payloads emitted by the wiki orchestrator.

Every path through ``stream_with_orchestration`` (and ``_yield_synthetic_stream``) must keep the exact
event sequence and the exact ``done`` payload: the answer text plus the conversation id serialized as a
string, or ``None`` when the response carries no conversation id. No LLM/OpenAI call is made: retrieval,
streaming and persistence are stubbed.
"""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from uuid import UUID, uuid4

import pytest

from app.models.application_user import ApplicationUser
from app.modules.wiki.schemas import WikiChatResponse, WikiChunkSource
from app.modules.wiki.services.orchestrator import (
    WikiOrchestrationPlan,
    _yield_synthetic_stream,
    stream_with_orchestration,
)

_MODULE = "app.modules.wiki.services.orchestrator"
_SOURCE = WikiChunkSource(source_file="docs/wiki.md", section_title="Intro", excerpt="...")


def _user() -> ApplicationUser:
    user = ApplicationUser()
    user.username = "tester"
    user.role = "admin"
    return user


def _response(answer: str, conversation_id: UUID | None) -> WikiChatResponse:
    response = WikiChatResponse(answer=answer, sources=[_SOURCE], found=True)
    response.conversation_id = conversation_id
    return response


def _plan(*, preflight: bool = False, tool: bool = False) -> WikiOrchestrationPlan:
    return WikiOrchestrationPlan(
        conversation=SimpleNamespace(id=uuid4()),
        intent="docs_only",
        normalized_question="domanda normalizzata",
        matched_tool=object() if tool else None,
        selected_capability=None,
        preflight_response=WikiChatResponse(answer="Intro", sources=[], found=True)
        if preflight
        else None,
        preflight_reason="page_intro" if preflight else None,
        preflight_tool_name="page_intro" if preflight else None,
    )


@pytest.mark.parametrize("conversation_id", [UUID("11111111-1111-1111-1111-111111111111"), None])
def test_synthetic_stream_done_payload_serializes_conversation_id(
    conversation_id: UUID | None,
) -> None:
    chunks = list(_yield_synthetic_stream(_response("uno due", conversation_id)))

    expected_id = None if conversation_id is None else "11111111-1111-1111-1111-111111111111"
    assert [chunk.event for chunk in chunks] == ["meta", "delta", "done"]
    assert chunks[0].data["conversation_id"] == expected_id
    assert chunks[1].data == {"text": "uno due"}
    assert chunks[2].data == {"answer": "uno due", "conversation_id": expected_id}


@pytest.mark.parametrize(
    ("preflight", "tool"),
    [(True, False), (False, True), (True, True)],
    ids=["preflight", "tool", "preflight_and_tool"],
)
@pytest.mark.parametrize("final_id", [UUID("22222222-2222-2222-2222-222222222222"), None])
def test_shortcut_paths_replay_sync_answer_as_synthetic_stream(
    preflight: bool, tool: bool, final_id: UUID | None
) -> None:
    plan = _plan(preflight=preflight, tool=tool)
    final_response = _response("Risposta sincrona", final_id)
    db = MagicMock()
    user = _user()

    with (
        patch(f"{_MODULE}._build_orchestration_plan", return_value=plan),
        patch(f"{_MODULE}.answer_with_orchestration", return_value=final_response) as mocked_answer,
        patch(f"{_MODULE}.is_wiki_available") as mocked_available,
        patch(f"{_MODULE}.prepare_docs_answer") as mocked_prepare,
    ):
        chunks = list(
            stream_with_orchestration(db, user, "domanda", "ctx.md", None, "catasto", "/catasto")
        )

    expected_id = None if final_id is None else "22222222-2222-2222-2222-222222222222"
    mocked_answer.assert_called_once_with(
        db, user, "domanda", "ctx.md", plan.conversation.id, "catasto", "/catasto"
    )
    mocked_available.assert_not_called()
    mocked_prepare.assert_not_called()
    assert [chunk.event for chunk in chunks] == ["meta", "delta", "done"]
    assert chunks[0].data["mode"] == "docs_only"
    assert "stream_mode" not in chunks[0].data
    assert chunks[1].data == {"text": "Risposta sincrona"}
    assert chunks[2].data == {"answer": "Risposta sincrona", "conversation_id": expected_id}


@pytest.mark.parametrize("final_id", [UUID("33333333-3333-3333-3333-333333333333"), None])
def test_no_docs_found_emits_meta_and_done_from_sync_answer(final_id: UUID | None) -> None:
    plan = _plan()
    final_response = _response("Nessun documento", final_id)

    with (
        patch(f"{_MODULE}._build_orchestration_plan", return_value=plan),
        patch(f"{_MODULE}.is_wiki_available", return_value=True),
        patch(f"{_MODULE}.has_platform_scope", return_value=False),
        patch(
            f"{_MODULE}.prepare_docs_answer", return_value=SimpleNamespace(found=False, sources=[])
        ),
        patch(f"{_MODULE}.answer_with_orchestration", return_value=final_response) as mocked_answer,
    ):
        chunks = list(stream_with_orchestration(MagicMock(), _user(), "domanda", page_path="/wiki"))

    expected_id = None if final_id is None else "33333333-3333-3333-3333-333333333333"
    assert mocked_answer.call_args.args[4] == plan.conversation.id
    assert [chunk.event for chunk in chunks] == ["meta", "done"]
    assert chunks[0].data["conversation_id"] == expected_id
    assert chunks[1].data == {"answer": "Nessun documento", "conversation_id": expected_id}


@pytest.mark.parametrize("persisted_id", [UUID("44444444-4444-4444-4444-444444444444"), None])
def test_provider_stream_done_payload_uses_persisted_response(persisted_id: UUID | None) -> None:
    plan = _plan()
    prepared = SimpleNamespace(found=True, sources=[_SOURCE])

    def _persist(*args: object, **kwargs: object) -> WikiChatResponse:
        response = kwargs["response"]
        assert isinstance(response, WikiChatResponse)
        response.conversation_id = persisted_id
        return response

    with (
        patch(f"{_MODULE}._build_orchestration_plan", return_value=plan),
        patch(f"{_MODULE}.is_wiki_available", return_value=True),
        patch(f"{_MODULE}.prepare_docs_answer", return_value=prepared),
        patch(f"{_MODULE}.stream_answer_from_prepared", return_value=iter(["uno", " due"])),
        patch(
            f"{_MODULE}.build_docs_response_from_prepared", return_value=_response("uno due", None)
        ),
        patch(f"{_MODULE}.postflight_docs_guardrail", return_value=None),
        patch(f"{_MODULE}._persist_response_and_audit", side_effect=_persist),
    ):
        chunks = list(stream_with_orchestration(MagicMock(), _user(), "domanda", page_path="/wiki"))

    expected_id = None if persisted_id is None else "44444444-4444-4444-4444-444444444444"
    assert [chunk.event for chunk in chunks] == ["meta", "delta", "delta", "done"]
    assert chunks[0].data["conversation_id"] == str(plan.conversation.id)
    assert chunks[0].data["stream_mode"] == "provider"
    assert [chunk.data for chunk in chunks[1:3]] == [{"text": "uno"}, {"text": " due"}]
    assert chunks[3].data == {"answer": "uno due", "conversation_id": expected_id}
