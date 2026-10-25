from __future__ import annotations

from app.modules.wiki.schemas import (
    WikiChatResponse,
    WikiChunkSource,
    WikiEvidence,
    WikiToolCallSummary,
)

# Exact source keys are checked before the prefixes. No exact key starts with a
# prefix and every prefix is "<domain>.<entity>." (two dot-free segments), so a
# key has at most one matching prefix: the one built from its first two segments.
_EXACT_PAYLOAD_KINDS: dict[str, str] = {
    "accessi.dashboard.summary": "accessi_dashboard_summary",
    "catasto.dashboard.summary": "catasto_dashboard_summary",
    "ruolo.stats": "ruolo_dashboard_summary",
    "utenze.stats": "utenze_stats",
    "operazioni.analytics.summary": "operazioni_analytics_summary",
    "operazioni.dashboard.summary": "operazioni_dashboard_summary",
    "operazioni.dashboard.pending-approvals": "operazioni_pending_approvals",
    "operazioni.analytics.fuel.top-vehicles": "operazioni_analytics_top_fuel_vehicles",
    "operazioni.analytics.km.top-operators": "operazioni_analytics_top_km_operators",
    "operazioni.analytics.work-hours.by-team": "operazioni_analytics_work_hours_by_team",
    "operazioni.storage.summary": "operazioni_storage_status",
    "operazioni.mobile-sync.summary": "operazioni_mobile_sync_status",
    "rete.dashboard.summary": "rete_dashboard_summary",
    "rete.firewalls.summary": "rete_firewall_summary",
}

_PREFIX_PAYLOAD_KINDS: dict[str, str] = {
    "accessi.nas-users.": "accessi_nas_user_detail",
    "accessi.shares.": "accessi_share_detail",
    "catasto.particelle.": "catasto_particella_detail",
    "ruolo.subjects.": "ruolo_subject_detail",
    "utenze.subjects.": "utenze_subject_detail",
    "riordino.practices.": "riordino_practice_detail",
    "operazioni.cases.": "operazioni_case_detail",
    "operazioni.assignments.": "operazioni_assignment_detail",
    "operazioni.maintenances.": "operazioni_maintenance_detail",
    "operazioni.usage-sessions.": "operazioni_usage_session_detail",
    "operazioni.activities.": "operazioni_activity_detail",
    "operazioni.activity-approvals.": "operazioni_activity_approval_detail",
    "operazioni.fuel-logs.": "operazioni_fuel_log_detail",
    "operazioni.unresolved-transactions.": "operazioni_unresolved_transaction_detail",
    "operazioni.autodoc-sync.": "operazioni_autodoc_sync_status",
    "rete.devices.": "rete_device_detail",
}


def _infer_payload_kind(source_key: str) -> str | None:
    exact_kind = _EXACT_PAYLOAD_KINDS.get(source_key)
    if exact_kind is not None:
        return exact_kind
    domain, _, rest = source_key.partition(".")
    entity, entity_dot, _ = rest.partition(".")
    if not entity_dot:
        return None
    return _PREFIX_PAYLOAD_KINDS.get(f"{domain}.{entity}.")


def build_live_data_response(
    *,
    answer: str,
    tool_name: str,
    evidence_label: str,
    source_key: str,
    excerpt: str,
    payload: dict[str, object] | None = None,
) -> WikiChatResponse:
    return WikiChatResponse(
        answer=answer,
        sources=[],
        found=True,
        mode="live_data",
        evidences=[
            WikiEvidence(
                type="live_data",
                label=evidence_label,
                source_key=source_key,
                excerpt=excerpt,
                payload_kind=_infer_payload_kind(source_key),
                payload=payload,
            )
        ],
        tool_calls=[WikiToolCallSummary(tool_name=tool_name, success=True, redacted=False)],
    )


def build_logic_response(
    *,
    answer: str,
    tool_name: str,
    evidence_label: str,
    source_key: str,
    excerpt: str,
    payload: dict[str, object] | None = None,
) -> WikiChatResponse:
    return WikiChatResponse(
        answer=answer,
        sources=[],
        found=True,
        mode="logic",
        evidences=[
            WikiEvidence(
                type="logic",
                label=evidence_label,
                source_key=source_key,
                excerpt=excerpt,
                payload_kind=_infer_payload_kind(source_key),
                payload=payload,
            )
        ],
        tool_calls=[WikiToolCallSummary(tool_name=tool_name, success=True, redacted=False)],
    )


def build_docs_evidences(sources: list[WikiChunkSource]) -> list[WikiEvidence]:
    evidences: list[WikiEvidence] = []
    for source in sources:
        label = source.section_title or source.source_file.split("/")[-1]
        evidences.append(
            WikiEvidence(
                type="docs",
                label=label,
                source_key=source.source_file,
                excerpt=source.excerpt,
                payload_kind="docs_chunk",
            )
        )
    return evidences


def build_hybrid_response(
    *,
    tool_response: WikiChatResponse,
    docs_response: WikiChatResponse,
) -> WikiChatResponse:
    answer_parts = [tool_response.answer.strip()]
    if docs_response.answer.strip():
        answer_parts.append(f"Contesto documentale: {docs_response.answer.strip()}")

    return WikiChatResponse(
        answer="\n\n".join(part for part in answer_parts if part),
        sources=docs_response.sources,
        found=tool_response.found or docs_response.found,
        mode="hybrid",
        evidences=[
            *tool_response.evidences,
            *build_docs_evidences(docs_response.sources),
            *docs_response.evidences,
        ],
        tool_calls=tool_response.tool_calls,
    )


def build_tool_denied_response(*, tool_name: str, reason: str) -> WikiChatResponse:
    return WikiChatResponse(
        answer=reason,
        sources=[],
        found=False,
        mode="live_data",
        tool_calls=[WikiToolCallSummary(tool_name=tool_name, success=False, redacted=True)],
    )
