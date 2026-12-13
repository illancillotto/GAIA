"""Caratterizzazione R944: insight del support analytics Wiki (``_build_support_insights``).

Fissa per ogni insight soglia di attivazione, severita, valore metrico (arrotondamento
compreso), chiave correlata, testi e ordine di emissione, oltre al taglio a 6 elementi.
"""

from __future__ import annotations

from datetime import datetime

import pytest

from app.modules.wiki.routes.support_analytics import _build_support_insights
from app.modules.wiki.schemas import (
    WikiSupportAnalyticsCountRead,
    WikiSupportClusterRead,
    WikiSupportInsightRead,
)

_TOP_MODULES = [
    WikiSupportAnalyticsCountRead(key="catasto", count=9),
    WikiSupportAnalyticsCountRead(key="ruolo", count=2),
]
_TOP_PAGES = [WikiSupportAnalyticsCountRead(key="/catasto/visure", count=7)]


def _cluster(total_requests: int, affected_users: int = 2) -> WikiSupportClusterRead:
    return WikiSupportClusterRead(
        cluster_key="catasto|help_request|visure",
        title="catasto · help_request · visure",
        request_type="help_request",
        total_requests=total_requests,
        open_requests=total_requests,
        duplicate_requests=0,
        affected_users=affected_users,
        latest_created_at=datetime(2026, 3, 10, 12, 0),
    )


def _build(**overrides: object) -> list[WikiSupportInsightRead]:
    values: dict[str, object] = {
        "total_requests": 100,
        "clusters": [],
        "top_modules": _TOP_MODULES,
        "top_pages": _TOP_PAGES,
        "duplicate_requests": 0,
        "reopened_requests": 0,
        "no_match_origin_requests": 0,
        "guardrail_origin_requests": 0,
        "docs_only_origin_requests": 0,
        "feature_requests": 0,
        "bug_reports": 0,
        "linked_ticket_requests": 0,
        "delivery_started_requests": 0,
    }
    values.update(overrides)
    return _build_support_insights(**values)


def _insights(**overrides: object) -> list[tuple[str, str, object, str | None]]:
    return [
        (item.insight_type, item.severity, item.metric_value, item.related_key)
        for item in _build(**overrides)
    ]


_CASES: list[tuple[str, dict[str, object], list[tuple[str, str, object, str | None]]]] = [
    ("nessun segnale", {}, []),
    (
        "nessuna richiesta",
        {"total_requests": 0, "duplicate_requests": 5, "clusters": [_cluster(9)]},
        [],
    ),
    ("duplicati sotto soglia", {"duplicate_requests": 24}, []),
    (
        "duplicati warning",
        {"duplicate_requests": 25},
        [("duplicate_pressure", "warning", "25%", None)],
    ),
    (
        "duplicati critical",
        {"duplicate_requests": 40},
        [("duplicate_pressure", "critical", "40%", None)],
    ),
    ("no-match sotto soglia", {"no_match_origin_requests": 19}, []),
    (
        "no-match warning",
        {"no_match_origin_requests": 20},
        [("wiki_coverage_gap", "warning", "20%", None)],
    ),
    (
        "no-match critical",
        {"no_match_origin_requests": 35},
        [("wiki_coverage_gap", "critical", "35%", None)],
    ),
    ("docs-only sotto soglia", {"docs_only_origin_requests": 29}, []),
    (
        "docs-only",
        {"docs_only_origin_requests": 30},
        [("docs_only_pressure", "warning", "30%", None)],
    ),
    ("guardrail sotto soglia", {"guardrail_origin_requests": 11}, []),
    (
        "guardrail",
        {"guardrail_origin_requests": 12},
        [("guardrail_pressure", "warning", "12%", None)],
    ),
    (
        "guardrail arrotondato pari",
        {"total_requests": 200, "guardrail_origin_requests": 25},
        [("guardrail_pressure", "warning", "12%", None)],
    ),
    ("riaperture sotto minimo", {"total_requests": 10, "reopened_requests": 2}, []),
    (
        "riaperture minimo warning",
        {"total_requests": 10, "reopened_requests": 3},
        [("negative_feedback_loop", "warning", 3, None)],
    ),
    (
        "riaperture minimo critical",
        {"total_requests": 10, "reopened_requests": 5},
        [("negative_feedback_loop", "critical", 5, None)],
    ),
    ("riaperture sotto ottavo", {"reopened_requests": 11}, []),
    (
        "riaperture ottavo",
        {"reopened_requests": 12},
        [("negative_feedback_loop", "warning", 12, None)],
    ),
    (
        "riaperture quinto",
        {"reopened_requests": 20},
        [("negative_feedback_loop", "critical", 20, None)],
    ),
    ("feature sotto soglia", {"feature_requests": 34, "linked_ticket_requests": 34}, []),
    (
        "feature con modulo",
        {"feature_requests": 35, "linked_ticket_requests": 35},
        [("feature_demand", "info", "35%", "catasto")],
    ),
    (
        "feature senza moduli",
        {"feature_requests": 35, "linked_ticket_requests": 35, "top_modules": []},
        [("feature_demand", "info", "35%", None)],
    ),
    ("bug sotto soglia", {"bug_reports": 29}, []),
    ("bug con pagina", {"bug_reports": 30}, [("bug_hotspot", "warning", "30%", "/catasto/visure")]),
    (
        "bug senza pagine",
        {"bug_reports": 30, "top_pages": []},
        [("bug_hotspot", "warning", "30%", None)],
    ),
    ("bridge senza feature", {"feature_requests": 0, "linked_ticket_requests": 0}, []),
    ("bridge sotto minimo feature", {"feature_requests": 2, "linked_ticket_requests": 0}, []),
    (
        "bridge nessun ticket",
        {"feature_requests": 3},
        [("delivery_bridge_gap", "warning", "0%", None)],
    ),
    (
        "bridge un terzo",
        {"feature_requests": 3, "linked_ticket_requests": 1},
        [("delivery_bridge_gap", "warning", "33%", None)],
    ),
    ("bridge due terzi", {"feature_requests": 3, "linked_ticket_requests": 2}, []),
    ("bridge meta esatta", {"feature_requests": 4, "linked_ticket_requests": 2}, []),
    (
        "bridge quasi meta",
        {"feature_requests": 7, "linked_ticket_requests": 3},
        [("delivery_bridge_gap", "warning", "43%", None)],
    ),
    ("bridge ticket oltre le feature", {"feature_requests": 3, "linked_ticket_requests": 6}, []),
    (
        "visibilita ticket sotto soglia",
        {"linked_ticket_requests": 34, "delivery_started_requests": 10},
        [],
    ),
    (
        "visibilita delivery sotto soglia",
        {"linked_ticket_requests": 35, "delivery_started_requests": 9},
        [],
    ),
    (
        "visibilita attiva",
        {"linked_ticket_requests": 35, "delivery_started_requests": 10},
        [("delivery_visibility", "info", "35%", None)],
    ),
    (
        "visibilita minimo tre",
        {"total_requests": 20, "linked_ticket_requests": 7, "delivery_started_requests": 3},
        [("delivery_visibility", "info", "35%", None)],
    ),
    (
        "visibilita sotto minimo tre",
        {"total_requests": 20, "linked_ticket_requests": 7, "delivery_started_requests": 2},
        [],
    ),
    (
        "cluster info",
        {"clusters": [_cluster(3), _cluster(8)]},
        [("top_cluster", "info", 3, "catasto · help_request · visure")],
    ),
    (
        "cluster warning",
        {"clusters": [_cluster(4)]},
        [("top_cluster", "warning", 4, "catasto · help_request · visure")],
    ),
    (
        "ordine di emissione",
        {
            "duplicate_requests": 25,
            "no_match_origin_requests": 20,
            "docs_only_origin_requests": 30,
            "reopened_requests": 12,
            "bug_reports": 30,
        },
        [
            ("duplicate_pressure", "warning", "25%", None),
            ("wiki_coverage_gap", "warning", "20%", None),
            ("docs_only_pressure", "warning", "30%", None),
            ("negative_feedback_loop", "warning", 12, None),
            ("bug_hotspot", "warning", "30%", "/catasto/visure"),
        ],
    ),
    (
        "taglio a sei",
        {
            "duplicate_requests": 50,
            "no_match_origin_requests": 50,
            "docs_only_origin_requests": 50,
            "guardrail_origin_requests": 50,
            "reopened_requests": 50,
            "feature_requests": 50,
            "bug_reports": 50,
            "linked_ticket_requests": 50,
            "delivery_started_requests": 50,
            "clusters": [_cluster(9)],
        },
        [
            ("duplicate_pressure", "critical", "50%", None),
            ("wiki_coverage_gap", "critical", "50%", None),
            ("docs_only_pressure", "warning", "50%", None),
            ("guardrail_pressure", "warning", "50%", None),
            ("negative_feedback_loop", "critical", 50, None),
            ("feature_demand", "info", "50%", "catasto"),
        ],
    ),
    (
        "coda dopo il taglio",
        {
            "feature_requests": 50,
            "bug_reports": 50,
            "linked_ticket_requests": 20,
            "delivery_started_requests": 50,
            "clusters": [_cluster(9)],
        },
        [
            ("feature_demand", "info", "50%", "catasto"),
            ("bug_hotspot", "warning", "50%", "/catasto/visure"),
            ("delivery_bridge_gap", "warning", "40%", None),
            ("top_cluster", "warning", 9, "catasto · help_request · visure"),
        ],
    ),
]


@pytest.mark.parametrize(
    ("overrides", "expected"), [case[1:] for case in _CASES], ids=[case[0] for case in _CASES]
)
def test_support_insights_thresholds_values_and_order(
    overrides: dict[str, object], expected: list[tuple[str, str, object, str | None]]
) -> None:
    assert _insights(**overrides) == expected


# Testi UI esistenti: l'apostrofo tipografico del no-match e voluto e non va alterato.
_TEXTS: dict[str, tuple[str, str, str]] = {
    "duplicate_pressure": (
        "Pressione duplicati elevata",
        "Molte richieste supporto vengono accorpate a casi già esistenti: il bisogno si ripete e il triage rischia di saturarsi.",
        "Verifica i cluster principali e valuta documentazione, fix prodotto o messaggi in-app per ridurre i casi ripetuti.",
    ),
    "wiki_coverage_gap": (
        "Gap di copertura documentale del Wiki",
        "Una quota rilevante delle richieste nasce dopo un no-match del Wiki, segnale che l’assistente non trova contesto utile.",  # noqa: RUF001
        "Rivedi le aree top per modulo e pagina; priorità a documentazione o tool live mancanti.",
    ),
    "docs_only_pressure": (
        "Pressione elevata su risposte solo documentali",
        "Molti casi arrivano da conversazioni in cui il Wiki ha risposto solo con documentazione, senza risolvere il problema operativo.",
        "Valuta nuovi tool live o guide più operative nei moduli più colpiti.",
    ),
    "guardrail_pressure": (
        "Molte richieste bloccate dai guardrail",
        "Gli utenti stanno tentando azioni o accessi che il Wiki non può eseguire: serve chiarire il perimetro o migliorare i percorsi di supporto.",
        "Controlla se i casi riguardano accessi, azioni o richieste live esterne e definisci un flusso più chiaro.",
    ),
    "negative_feedback_loop": (
        "Molti casi vengono riaperti dagli utenti",
        "Le richieste chiuse non stanno sempre portando a una soluzione percepita come valida.",
        "Analizza le richieste riaperte e il feedback non helpful per capire dove il workflow di chiusura è debole.",
    ),
    "feature_demand": (
        "Domanda di prodotto alta",
        "Le feature request rappresentano una quota importante del backlog supporto.",
        "Usa i cluster e il modulo dominante per trasformare il backlog utenti in roadmap di prodotto.",
    ),
    "bug_hotspot": (
        "Hotspot di anomalie ricorrenti",
        "Le segnalazioni di problemi e anomalie hanno un peso rilevante sul supporto nel periodo osservato.",
        "Parti dalla pagina o dal modulo più segnalato per isolare i problemi con maggiore impatto operativo.",
    ),
    "delivery_bridge_gap": (
        "Bridge delivery ancora poco tracciato",
        "Una parte rilevante delle feature request non è ancora collegata a ticket esterni o a uno stato di delivery esplicito.",
        "Collega le richieste prodotto a ticket esterni e aggiorna il delivery status per rendere il backlog governabile fino al rilascio.",
    ),
    "delivery_visibility": (
        "Tracciamento delivery già attivo",
        "Una quota consistente del backlog supporto è già collegata a ticket o a uno stato di delivery operativo.",
        "Usa questo tracciamento per distinguere meglio discovery, sviluppo e rilasci nei cluster principali.",
    ),
    "top_cluster": (
        "Cluster dominante da monitorare",
        "Il cluster più denso raccoglie 7 richieste e 3 utenti diversi.",
        "Usalo come candidato principale per un fix strutturale o una comunicazione dedicata.",
    ),
}

_TEXT_TRIGGERS: dict[str, dict[str, object]] = {
    "duplicate_pressure": {"duplicate_requests": 30},
    "wiki_coverage_gap": {"no_match_origin_requests": 30},
    "docs_only_pressure": {"docs_only_origin_requests": 30},
    "guardrail_pressure": {"guardrail_origin_requests": 30},
    "negative_feedback_loop": {"reopened_requests": 15},
    "feature_demand": {"feature_requests": 40, "linked_ticket_requests": 40},
    "bug_hotspot": {"bug_reports": 30},
    "delivery_bridge_gap": {"feature_requests": 5, "linked_ticket_requests": 1},
    "delivery_visibility": {"linked_ticket_requests": 40, "delivery_started_requests": 10},
    "top_cluster": {"clusters": [_cluster(7, affected_users=3)]},
}


@pytest.mark.parametrize("insight_type", list(_TEXTS))
def test_support_insights_texts(insight_type: str) -> None:
    items = [
        item for item in _build(**_TEXT_TRIGGERS[insight_type]) if item.insight_type == insight_type
    ]
    assert [(item.title, item.description, item.action_hint) for item in items] == [
        _TEXTS[insight_type]
    ]
