from collections.abc import Sequence

import pytest
from sqlalchemy.orm import Session

from app.models.application_user import ApplicationUser
from app.modules.wiki.schemas import WikiChatResponse
from app.modules.wiki.services import tool_registry
from app.modules.wiki.services.policy import WikiToolMeta
from app.modules.wiki.services.tool_registry import find_matching_tool, find_tool_by_name
from app.modules.wiki.services.tool_registry_common import WikiToolDefinition


def test_find_matching_tool_prefers_share_lookup_over_accessi_summary() -> None:
    tool = find_matching_tool("Mostrami la share contabilita", "live_data")

    assert tool is not None
    assert tool.meta.name == "find_share_by_name"


def test_find_matching_tool_prefers_module_hint_when_available() -> None:
    tool = find_matching_tool(
        "Mostrami il riepilogo review e share",
        "live_data",
        preferred_module_key="accessi",
    )

    assert tool is not None
    assert tool.meta.module_key == "accessi"


def test_find_matching_tool_supports_network_alias_module_hint() -> None:
    tool = find_matching_tool(
        "Show me the network dashboard summary",
        "live_data",
        preferred_module_key="network",
    )

    assert tool is not None
    assert tool.meta.module_key == "rete"
    assert tool.meta.name == "get_network_dashboard_summary"


def test_find_matching_tool_matches_network_firewall_summary() -> None:
    tool = find_matching_tool("Mostrami il riepilogo firewall Sophos della rete", "live_data")

    assert tool is not None
    assert tool.meta.name == "get_network_firewall_summary"


def test_find_matching_tool_matches_network_device_lookup_by_ip() -> None:
    tool = find_matching_tool("Mostrami il dispositivo 192.168.1.13 in rete", "live_data")

    assert tool is not None
    assert tool.meta.name == "find_network_device"


def test_find_matching_tool_matches_ruolo_subject_lookup() -> None:
    tool = find_matching_tool("Trova soggetto ruolo con codice fiscale RSSMRA80A01H501U", "live_data")

    assert tool is not None
    assert tool.meta.name == "find_ruolo_subject"


def test_find_matching_tool_matches_ruolo_logic() -> None:
    tool = find_matching_tool("Spiega perché ci sono avvisi non collegati nel ruolo", "logic")

    assert tool is not None
    assert tool.meta.name == "explain_ruolo_metric"


def test_find_matching_tool_matches_riordino_practice_lookup() -> None:
    tool = find_matching_tool("Mostrami la pratica riordino 123e4567-e89b-12d3-a456-426614174000", "live_data")

    assert tool is not None
    assert tool.meta.name == "find_riordino_practice_by_id"


def test_find_matching_tool_matches_operazioni_case_lookup() -> None:
    tool = find_matching_tool("Mostrami il case operazioni 123e4567-e89b-12d3-a456-426614174000", "live_data")

    assert tool is not None
    assert tool.meta.name == "find_operazioni_case_by_id"


def test_find_matching_tool_matches_operazioni_assignment_lookup() -> None:
    tool = find_matching_tool("Mostrami l'assegnazione mezzo 123e4567-e89b-12d3-a456-426614174000", "live_data")

    assert tool is not None
    assert tool.meta.name == "find_operazioni_assignment_by_id"


def test_find_matching_tool_matches_operazioni_assignment_logic() -> None:
    tool = find_matching_tool("Spiega lo stato assegnazione mezzo 123e4567-e89b-12d3-a456-426614174000", "logic")

    assert tool is not None
    assert tool.meta.name == "explain_operazioni_assignment_status"


def test_find_matching_tool_matches_operazioni_maintenance_lookup() -> None:
    tool = find_matching_tool("Mostrami la manutenzione 123e4567-e89b-12d3-a456-426614174000", "live_data")

    assert tool is not None
    assert tool.meta.name == "find_operazioni_maintenance_by_id"


def test_find_matching_tool_matches_operazioni_maintenance_logic() -> None:
    tool = find_matching_tool("Spiega lo stato manutenzione 123e4567-e89b-12d3-a456-426614174000", "logic")

    assert tool is not None
    assert tool.meta.name == "explain_operazioni_maintenance_status"


def test_find_matching_tool_matches_operazioni_usage_session_lookup() -> None:
    tool = find_matching_tool("Mostrami la sessione uso mezzo 123e4567-e89b-12d3-a456-426614174000", "live_data")

    assert tool is not None
    assert tool.meta.name == "find_operazioni_usage_session_by_id"


def test_find_matching_tool_matches_operazioni_activity_lookup() -> None:
    tool = find_matching_tool("Mostrami l'attivita operazioni 123e4567-e89b-12d3-a456-426614174000", "live_data")

    assert tool is not None
    assert tool.meta.name == "find_operazioni_activity_by_id"


def test_find_matching_tool_matches_operazioni_activity_approval_lookup() -> None:
    tool = find_matching_tool("Mostrami l'approvazione attivita 123e4567-e89b-12d3-a456-426614174000", "live_data")

    assert tool is not None
    assert tool.meta.name == "find_operazioni_activity_approval_by_id"


def test_find_matching_tool_matches_operazioni_autodoc_sync_lookup() -> None:
    tool = find_matching_tool("Mostrami il job autodoc 123e4567-e89b-12d3-a456-426614174000", "live_data")

    assert tool is not None
    assert tool.meta.name == "find_operazioni_autodoc_sync_job_by_id"


def test_find_matching_tool_matches_operazioni_fuel_log_lookup() -> None:
    tool = find_matching_tool("Mostrami il fuel log 123e4567-e89b-12d3-a456-426614174000", "live_data")

    assert tool is not None
    assert tool.meta.name == "find_operazioni_fuel_log_by_id"


def test_find_matching_tool_matches_operazioni_usage_session_logic() -> None:
    tool = find_matching_tool("Spiega lo stato sessione uso 123e4567-e89b-12d3-a456-426614174000", "logic")

    assert tool is not None
    assert tool.meta.name == "explain_operazioni_usage_session_status"


def test_find_matching_tool_matches_operazioni_activity_logic() -> None:
    tool = find_matching_tool("Spiega lo stato attivita operazioni 123e4567-e89b-12d3-a456-426614174000", "logic")

    assert tool is not None
    assert tool.meta.name == "explain_operazioni_activity_status"


def test_find_matching_tool_matches_operazioni_activity_approval_logic() -> None:
    tool = find_matching_tool("Spiega il motivo approvazione attivita 123e4567-e89b-12d3-a456-426614174000", "logic")

    assert tool is not None
    assert tool.meta.name == "explain_operazioni_activity_approval_decision"


def test_find_matching_tool_matches_operazioni_autodoc_sync_logic() -> None:
    tool = find_matching_tool("Spiega lo stato job autodoc 123e4567-e89b-12d3-a456-426614174000", "logic")

    assert tool is not None
    assert tool.meta.name == "explain_operazioni_autodoc_sync_status"


def test_find_matching_tool_matches_operazioni_fuel_log_logic() -> None:
    tool = find_matching_tool("Spiega lo stato fuel log 123e4567-e89b-12d3-a456-426614174000", "logic")

    assert tool is not None
    assert tool.meta.name == "explain_operazioni_fuel_log_status"


def test_find_matching_tool_keeps_vehicle_lookup_distinct_from_maintenance() -> None:
    tool = find_matching_tool("Mostrami la manutenzione mezzo 123e4567-e89b-12d3-a456-426614174000", "live_data")

    assert tool is not None
    assert tool.meta.name == "find_operazioni_maintenance_by_id"


def test_find_matching_tool_matches_operazioni_unresolved_transaction_lookup() -> None:
    tool = find_matching_tool("Mostrami la transazione non risolta 123e4567-e89b-12d3-a456-426614174000", "live_data")

    assert tool is not None
    assert tool.meta.name == "find_operazioni_unresolved_transaction_by_id"


def test_find_matching_tool_matches_operazioni_unresolved_transaction_logic() -> None:
    tool = find_matching_tool("Spiega il motivo della transazione non risolta 123e4567-e89b-12d3-a456-426614174000", "logic")

    assert tool is not None
    assert tool.meta.name == "explain_operazioni_unresolved_transaction_reason"


def test_find_matching_tool_matches_operazioni_analytics_anomaly_lookup() -> None:
    tool = find_matching_tool("Mostrami l'anomalia analytics 123e4567-e89b-12d3-a456-426614174000", "live_data")

    assert tool is not None
    assert tool.meta.name == "find_operazioni_analytics_anomaly_by_id"


def test_find_matching_tool_matches_operazioni_analytics_summary() -> None:
    tool = find_matching_tool("Mostrami la summary analytics operazioni", "live_data")

    assert tool is not None
    assert tool.meta.name == "get_operazioni_analytics_summary"


def test_find_matching_tool_matches_operazioni_analytics_top_fuel() -> None:
    tool = find_matching_tool("Mostrami i top mezzi carburante analytics operazioni", "live_data")

    assert tool is not None
    assert tool.meta.name == "get_operazioni_analytics_top_fuel_vehicles"


def test_find_matching_tool_matches_operazioni_analytics_top_km_operators() -> None:
    tool = find_matching_tool("Mostrami i top operatori km analytics operazioni", "live_data")

    assert tool is not None
    assert tool.meta.name == "get_operazioni_analytics_top_km_operators"


def test_find_matching_tool_matches_operazioni_analytics_work_hours_by_team() -> None:
    tool = find_matching_tool("Mostrami le ore per team analytics operazioni", "live_data")

    assert tool is not None
    assert tool.meta.name == "get_operazioni_analytics_work_hours_by_team"


def test_find_matching_tool_matches_operazioni_analytics_anomaly_logic() -> None:
    tool = find_matching_tool("Spiega l'anomalia analytics 123e4567-e89b-12d3-a456-426614174000", "logic")

    assert tool is not None
    assert tool.meta.name == "explain_operazioni_analytics_anomaly"


def test_find_matching_tool_matches_operazioni_analytics_metric_logic() -> None:
    tool = find_matching_tool("Spiega come viene calcolato l'indicatore km analytics operazioni", "logic")

    assert tool is not None
    assert tool.meta.name == "explain_operazioni_analytics_metric"


def test_find_matching_tool_matches_operazioni_storage_summary() -> None:
    tool = find_matching_tool("Qual è lo stato storage operazioni?", "live_data")

    assert tool is not None
    assert tool.meta.name == "get_operazioni_storage_status"


def test_find_matching_tool_matches_operazioni_storage_logic() -> None:
    tool = find_matching_tool("Spiega la soglia warning storage operazioni", "logic")

    assert tool is not None
    assert tool.meta.name == "explain_operazioni_storage_alert_level"


def test_find_matching_tool_matches_operazioni_mobile_sync_summary() -> None:
    tool = find_matching_tool("Dammi lo stato mobile sync operazioni", "live_data")

    assert tool is not None
    assert tool.meta.name == "get_operazioni_mobile_sync_status"


def test_find_matching_tool_matches_operazioni_mobile_sync_logic() -> None:
    tool = find_matching_tool("Spiega come funziona il mobile sync operazioni", "logic")

    assert tool is not None
    assert tool.meta.name == "explain_operazioni_mobile_sync_flow"


def _fake_tool(
    name: str,
    module_key: str | None,
    priority: int,
    score: int,
    intents: tuple[str, ...] = ("live_data",),
) -> WikiToolDefinition:
    def _handler(_db: Session, _user: ApplicationUser, _question: str) -> WikiChatResponse:
        raise AssertionError("handler must not run during matching")

    return WikiToolDefinition(
        meta=WikiToolMeta(name=name, module_key=module_key),
        intents=intents,
        priority=priority,
        matcher=lambda _question: score,
        handler=_handler,
    )


def _pick(
    monkeypatch: pytest.MonkeyPatch,
    tools: Sequence[WikiToolDefinition],
    *,
    intent: str = "live_data",
    preferred_module_key: str | None = None,
) -> str | None:
    monkeypatch.setattr(tool_registry, "TOOLS", tuple(tools))
    tool = tool_registry.find_matching_tool("q", intent, preferred_module_key=preferred_module_key)
    return None if tool is None else tool.meta.name


def test_find_matching_tool_returns_none_without_positive_candidates(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    tools = [
        _fake_tool("zero", "rete", 9, 0),
        _fake_tool("other_intent", "rete", 9, 5, intents=("logic",)),
    ]

    assert _pick(monkeypatch, tools) is None
    assert find_matching_tool("Mostrami la share contabilita", "unknown_intent") is None


def test_find_matching_tool_orders_by_priority_then_score_then_catalog_order(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    assert (
        _pick(monkeypatch, [_fake_tool("low", None, 1, 99), _fake_tool("high", None, 2, 1)])
        == "high"
    )
    assert _pick(monkeypatch, [_fake_tool("a", None, 2, 1), _fake_tool("b", None, 2, 3)]) == "b"
    assert (
        _pick(monkeypatch, [_fake_tool("first", None, 2, 3), _fake_tool("second", None, 2, 3)])
        == "first"
    )


def test_find_matching_tool_module_boost_dominates_priority(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    tools = [_fake_tool("other", "accessi", 999, 50), _fake_tool("rete_tool", "rete", 1, 1)]

    assert _pick(monkeypatch, tools, preferred_module_key="rete") == "rete_tool"
    assert _pick(monkeypatch, tools, preferred_module_key="network") == "rete_tool"
    assert _pick(monkeypatch, tools, preferred_module_key="unknown") == "other"
    assert _pick(monkeypatch, tools, preferred_module_key=None) == "other"


def test_find_matching_tool_falsy_hint_never_boosts_tools_without_module(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    tools = [
        _fake_tool("ranked", "accessi", 5, 1),
        _fake_tool("empty_module", "", 1, 1),
        _fake_tool("no_module", None, 1, 1),
    ]

    assert _pick(monkeypatch, tools, preferred_module_key=None) == "ranked"
    assert _pick(monkeypatch, tools, preferred_module_key="") == "ranked"


def test_find_tool_by_name_returns_catalog_entry_or_none() -> None:
    tool = find_tool_by_name("find_share_by_name")

    assert tool is not None
    assert tool.meta.name == "find_share_by_name"
    assert find_tool_by_name("missing_tool") is None
