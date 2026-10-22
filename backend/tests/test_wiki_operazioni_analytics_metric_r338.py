"""Characterize the metric selection of explain_operazioni_analytics_metric (R338)."""

from types import SimpleNamespace

import pytest

from app.modules.operazioni.routes import analytics as analytics_routes
from app.modules.wiki.services.logic_catalog import CATALOG_OPERAZIONI_ANALYTICS_METRICS
from app.modules.wiki.services.system_logic_operazioni_analytics import (
    explain_operazioni_analytics_anomaly,
    explain_operazioni_analytics_metric,
)

KM_TERMS = ("km", "chilometri", "kilometri")
KM_OPERATOR_TERMS = ("operatori", "operatori km", "top operatori", "top operator")
LITER_TERMS = ("litri", "carburante", "fuel", "riforn")
HOUR_TERMS = ("ore", "work hours", "lavoro", "attivita", "attività")
HOUR_TEAM_TERMS = ("team", "squadra", "by team")
SESSION_TERMS = ("sessioni attive", "sessioni aperte", "active sessions")
ANOMALY_TERMS = ("anomalie", "anomaly", "alert")

CASES = [
    *[(f"spiega {term}", "total_km") for term in KM_TERMS],
    *[(f"spiega km {term}", "top_operators_km") for term in KM_OPERATOR_TERMS],
    *[(f"spiega {term}", "total_liters") for term in LITER_TERMS],
    *[(f"spiega {term}", "total_work_hours") for term in HOUR_TERMS],
    *[(f"spiega ore {term}", "work_hours_by_team") for term in HOUR_TEAM_TERMS],
    *[(f"spiega {term}", "active_sessions") for term in SESSION_TERMS],
    *[(f"spiega {term}", "anomaly_count") for term in ANOMALY_TERMS],
    # Default and refinements that never apply without their base family.
    ("spiega la metrica", "total_km"),
    ("", "total_km"),
    ("spiega top operator", "total_km"),
    ("spiega squadra", "total_km"),
    # Case-insensitive matching.
    ("Spiega i CHILOMETRI dei TOP OPERATOR", "top_operators_km"),
    ("Spiega le ATTIVITÀ per SQUADRA", "work_hours_by_team"),
    # Family precedence follows the original elif order.
    ("km e litri", "total_km"),
    ("km anomalie squadra", "total_km"),
    ("litri ore team", "total_liters"),
    ("lavoro sessioni attive", "total_work_hours"),
    ("sessioni aperte anomaly", "active_sessions"),
    # The km refinement does not leak into other families and vice versa.
    ("litri operatori", "total_liters"),
    ("km team", "total_km"),
    ("fuel top operator squadra", "total_liters"),
    ("sessioni attive team operatori", "active_sessions"),
    ("alert team", "anomaly_count"),
]


@pytest.mark.parametrize(("question", "metric_key"), CASES)
def test_explain_operazioni_analytics_metric_selects_catalog_entry(
    question: str, metric_key: str
) -> None:
    response = explain_operazioni_analytics_metric(question)

    explanation = CATALOG_OPERAZIONI_ANALYTICS_METRICS[metric_key]
    assert response.answer == explanation.answer_template
    assert response.mode == "logic"
    assert response.found is True
    assert response.sources == []
    [evidence] = response.evidences
    assert evidence.type == "logic"
    assert evidence.label == explanation.label
    assert evidence.source_key == explanation.source_key
    assert evidence.excerpt == explanation.excerpt
    assert evidence.payload == {"metric_key": metric_key}
    [tool_call] = response.tool_calls
    assert tool_call.tool_name == "explain_operazioni_analytics_metric"
    assert tool_call.success is True
    assert tool_call.redacted is False


def test_explain_operazioni_analytics_metric_cases_cover_every_catalog_metric() -> None:
    assert {metric_key for _, metric_key in CASES} == set(CATALOG_OPERAZIONI_ANALYTICS_METRICS)


def test_explain_operazioni_analytics_anomaly_reports_missing_identifier(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[dict[str, object]] = []

    def fake_anomalies_analytics(**kwargs: object) -> SimpleNamespace:
        calls.append(kwargs)
        return SimpleNamespace(items=[])

    monkeypatch.setattr(analytics_routes, "anomalies_analytics", fake_anomalies_analytics)
    db = object()
    user = object()

    response = explain_operazioni_analytics_anomaly(db, user, "missing-id")

    assert calls == [
        {"current_user": user, "db": db, "from_date": None, "to_date": None, "anomaly_type": None}
    ]
    assert response.answer == (
        "Non ho trovato nessuna anomalia analytics Operazioni con questo identificativo."
    )
    [evidence] = response.evidences
    assert evidence.label == "Anomalia analytics non trovata"
    assert evidence.source_key == "operazioni.analytics.anomalies.missing-id"
    assert evidence.excerpt == (
        "Anomaly identifier missing-id non trovato nel set analytics corrente."
    )
    assert evidence.payload == {"anomaly_identifier": "missing-id"}
    assert response.tool_calls[0].tool_name == "explain_operazioni_analytics_anomaly"
