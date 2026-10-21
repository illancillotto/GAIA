"""Characterization of the wiki response builders (slice R171).

Pins the observable output of ``build_live_data_response`` and
``build_logic_response`` exactly as every production caller uses them (no
explicit ``payload_kind``: the kind is always inferred from ``source_key``),
plus the remaining helpers of ``response_composer`` for full-file coverage.
"""

from __future__ import annotations

import pytest

from app.modules.wiki.schemas import WikiChatResponse, WikiChunkSource
from app.modules.wiki.services.response_composer import (
    build_docs_evidences,
    build_hybrid_response,
    build_live_data_response,
    build_logic_response,
    build_tool_denied_response,
)

INFERRED_KINDS = [
    ("accessi.dashboard.summary", "accessi_dashboard_summary"),
    ("accessi.nas-users.42", "accessi_nas_user_detail"),
    ("accessi.shares.7", "accessi_share_detail"),
    ("catasto.dashboard.summary", "catasto_dashboard_summary"),
    ("catasto.particelle.abc", "catasto_particella_detail"),
    ("ruolo.stats", "ruolo_dashboard_summary"),
    ("ruolo.subjects.1", "ruolo_subject_detail"),
    ("utenze.stats", "utenze_stats"),
    ("utenze.subjects.1", "utenze_subject_detail"),
    ("riordino.practices.9", "riordino_practice_detail"),
    ("operazioni.analytics.summary", "operazioni_analytics_summary"),
    ("operazioni.dashboard.summary", "operazioni_dashboard_summary"),
    ("operazioni.dashboard.pending-approvals", "operazioni_pending_approvals"),
    ("operazioni.analytics.fuel.top-vehicles", "operazioni_analytics_top_fuel_vehicles"),
    ("operazioni.analytics.km.top-operators", "operazioni_analytics_top_km_operators"),
    ("operazioni.analytics.work-hours.by-team", "operazioni_analytics_work_hours_by_team"),
    ("operazioni.storage.summary", "operazioni_storage_status"),
    ("operazioni.mobile-sync.summary", "operazioni_mobile_sync_status"),
    ("operazioni.cases.1", "operazioni_case_detail"),
    ("operazioni.assignments.1", "operazioni_assignment_detail"),
    ("operazioni.maintenances.1", "operazioni_maintenance_detail"),
    ("operazioni.usage-sessions.1", "operazioni_usage_session_detail"),
    ("operazioni.activities.1", "operazioni_activity_detail"),
    ("operazioni.activity-approvals.1", "operazioni_activity_approval_detail"),
    ("operazioni.fuel-logs.1", "operazioni_fuel_log_detail"),
    ("operazioni.unresolved-transactions.1", "operazioni_unresolved_transaction_detail"),
    ("operazioni.autodoc-sync.latest", "operazioni_autodoc_sync_status"),
    ("rete.dashboard.summary", "rete_dashboard_summary"),
    ("rete.firewalls.summary", "rete_firewall_summary"),
    ("rete.devices.10", "rete_device_detail"),
    ("unknown.source", None),
    ("accessi.dashboard.summary.extra", None),
]

BUILDERS = [
    (build_live_data_response, "live_data"),
    (build_logic_response, "logic"),
]


@pytest.mark.parametrize(("builder", "mode"), BUILDERS)
@pytest.mark.parametrize(("source_key", "expected_kind"), INFERRED_KINDS)
def test_builder_infers_payload_kind_from_source_key(
    builder, mode, source_key, expected_kind
) -> None:
    response = builder(
        answer="Risposta",
        tool_name="tool.x",
        evidence_label="Etichetta",
        source_key=source_key,
        excerpt="estratto",
    )

    assert response.model_dump() == {
        "answer": "Risposta",
        "sources": [],
        "found": True,
        "conversation_id": None,
        "mode": mode,
        "evidences": [
            {
                "type": mode,
                "label": "Etichetta",
                "source_key": source_key,
                "excerpt": "estratto",
                "payload_kind": expected_kind,
                "payload": None,
            }
        ],
        "tool_calls": [{"tool_name": "tool.x", "success": True, "redacted": False}],
    }


@pytest.mark.parametrize(("builder", "mode"), BUILDERS)
def test_builder_forwards_payload_unchanged(builder, mode) -> None:
    payload = {"count": 3, "items": [{"id": 1}]}

    response = builder(
        answer="A",
        tool_name="t",
        evidence_label="L",
        source_key="ruolo.stats",
        excerpt="E",
        payload=payload,
    )

    assert response.mode == mode
    assert response.found is True
    assert response.sources == []
    [evidence] = response.evidences
    assert evidence.type == mode
    assert evidence.payload == payload
    assert evidence.payload_kind == "ruolo_dashboard_summary"


def test_build_docs_evidences_uses_section_title_or_file_basename() -> None:
    sources = [
        WikiChunkSource(source_file="docs/a/RUOLO.md", section_title="Sezione", excerpt="x"),
        WikiChunkSource(source_file="docs/b/CATASTO.md", section_title=None, excerpt="y"),
    ]

    evidences = build_docs_evidences(sources)

    assert [(e.type, e.label, e.source_key, e.excerpt, e.payload_kind) for e in evidences] == [
        ("docs", "Sezione", "docs/a/RUOLO.md", "x", "docs_chunk"),
        ("docs", "CATASTO.md", "docs/b/CATASTO.md", "y", "docs_chunk"),
    ]


def test_build_hybrid_response_without_docs_answer_keeps_tool_answer_only() -> None:
    tool_response = build_live_data_response(
        answer="  Live  ",
        tool_name="tool.y",
        evidence_label="L",
        source_key="utenze.stats",
        excerpt="E",
    )
    docs_response = WikiChatResponse(answer="   ", sources=[], found=False)

    response = build_hybrid_response(tool_response=tool_response, docs_response=docs_response)

    assert response.answer == "Live"
    assert response.found is True
    assert response.mode == "hybrid"
    assert response.evidences == tool_response.evidences
    assert response.tool_calls == tool_response.tool_calls


def test_build_tool_denied_response() -> None:
    response = build_tool_denied_response(tool_name="tool.z", reason="Accesso negato")

    assert response.answer == "Accesso negato"
    assert response.found is False
    assert response.mode == "live_data"
    assert response.sources == []
    assert [c.model_dump() for c in response.tool_calls] == [
        {"tool_name": "tool.z", "success": False, "redacted": True}
    ]
