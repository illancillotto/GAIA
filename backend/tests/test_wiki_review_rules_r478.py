"""Caratterizzazione R478: regole di revisione delle conversazioni Wiki.

Fissa per ``assess_conversation_review`` l'esito, il motivo, la precedenza fra
i motivi, le soglie inclusive, il punteggio (priorita + motivo + contatori) e
l'uso della configurazione di default quando non ne viene passata una.
"""

from __future__ import annotations

import pytest

from app.core.config import settings
from app.modules.wiki.services.review_rules import (
    WikiConversationReviewAssessment,
    WikiConversationReviewConfig,
    WikiConversationReviewSignals,
    assess_conversation_review,
    default_review_config,
)

CONFIG = WikiConversationReviewConfig(
    fallback_heavy_threshold=3,
    no_match_repeated_threshold=2,
    high_latency_ms_threshold=1000,
)


def _assess(
    signals: WikiConversationReviewSignals, *, priority: str = "medium", status: str = "open"
):
    return assess_conversation_review(
        signals, priority=priority, status=status, review_config=CONFIG
    )


def test_resolved_conversation_never_needs_review() -> None:
    signals = WikiConversationReviewSignals(denied_count=4, fallback_count=9, manual_flag=True)

    assert _assess(signals, priority="high", status="resolved") == WikiConversationReviewAssessment(
        needs_review=False, review_reason=None, review_score=0
    )


def test_no_signal_above_threshold_needs_no_review() -> None:
    signals = WikiConversationReviewSignals(
        fallback_count=2, no_match_count=7, consecutive_no_match_count=1, avg_latency_ms=999
    )

    assert _assess(signals, priority="high") == WikiConversationReviewAssessment(
        needs_review=False, review_reason=None, review_score=0
    )


@pytest.mark.parametrize(
    ("signals", "reason", "score"),
    [
        (WikiConversationReviewSignals(manual_flag=True), "manual_flag", 290),
        (WikiConversationReviewSignals(denied_count=1), "denied_present", 290),
        (WikiConversationReviewSignals(fallback_count=3), "fallback_heavy", 275),
        (
            WikiConversationReviewSignals(consecutive_no_match_count=2, no_match_count=2),
            "no_match_repeated",
            256,
        ),
        (WikiConversationReviewSignals(avg_latency_ms=1000), "high_latency", 240),
    ],
)
def test_each_reason_is_detected_at_its_inclusive_threshold(
    signals: WikiConversationReviewSignals, reason: str, score: int
) -> None:
    assert _assess(signals) == WikiConversationReviewAssessment(
        needs_review=True, review_reason=reason, review_score=score
    )


@pytest.mark.parametrize(
    ("signals", "reason"),
    [
        (
            WikiConversationReviewSignals(
                manual_flag=True,
                denied_count=1,
                fallback_count=3,
                consecutive_no_match_count=2,
                avg_latency_ms=1000,
            ),
            "manual_flag",
        ),
        (
            WikiConversationReviewSignals(
                denied_count=1, fallback_count=3, consecutive_no_match_count=2, avg_latency_ms=1000
            ),
            "denied_present",
        ),
        (
            WikiConversationReviewSignals(
                fallback_count=3, consecutive_no_match_count=2, avg_latency_ms=1000
            ),
            "fallback_heavy",
        ),
        (
            WikiConversationReviewSignals(consecutive_no_match_count=2, avg_latency_ms=1000),
            "no_match_repeated",
        ),
    ],
)
def test_reasons_follow_fixed_precedence(
    signals: WikiConversationReviewSignals, reason: str
) -> None:
    assert _assess(signals).review_reason == reason


@pytest.mark.parametrize(
    ("priority", "expected"),
    [("high", 300), ("medium", 200), ("low", 100), ("urgent", 200)],
)
def test_score_adds_priority_reason_and_weighted_counters(priority: str, expected: int) -> None:
    signals = WikiConversationReviewSignals(denied_count=2, fallback_count=3, no_match_count=4)

    assessment = _assess(signals, priority=priority)

    assert assessment.review_reason == "denied_present"
    assert assessment.review_score == expected + 80 + 20 + 15 + 12


def test_default_config_comes_from_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "wiki_review_fallback_heavy_threshold", 5)
    monkeypatch.setattr(settings, "wiki_review_no_match_repeated_threshold", 4)
    monkeypatch.setattr(settings, "wiki_review_high_latency_ms_threshold", 300)

    assert default_review_config() == WikiConversationReviewConfig(
        fallback_heavy_threshold=5, no_match_repeated_threshold=4, high_latency_ms_threshold=300
    )
    below = WikiConversationReviewSignals(
        fallback_count=4, consecutive_no_match_count=3, avg_latency_ms=299
    )
    assert assess_conversation_review(below, priority="low", status="open").needs_review is False
    at_latency = WikiConversationReviewSignals(avg_latency_ms=300)
    assert assess_conversation_review(
        at_latency, priority="low", status="open"
    ) == WikiConversationReviewAssessment(
        needs_review=True, review_reason="high_latency", review_score=140
    )
