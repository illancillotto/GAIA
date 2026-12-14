"""Classified day with what the employee meal-voucher rule reads, as GATE receives it."""

from __future__ import annotations

from dataclasses import replace
from datetime import time
from typing import Any

from app.modules.presenze.models import PresenzeDailyPunch, PresenzeDailyRecord
from app.modules.presenze.services.day_classification import DayClassification
from app.modules.presenze.services.schedule_engine import classify_daily_record


def classify_voucher_day(
    collaborator: Any,
    record: PresenzeDailyRecord,
    punches: list[PresenzeDailyPunch],
    context: Any,
) -> DayClassification:
    """Add the contract and the punches in time order (stable on sequence) to the classification."""
    ordered = sorted(punches, key=lambda punch: punch.entry_time or punch.exit_time or time.max)
    spans = tuple((punch.entry_time, punch.exit_time) for punch in ordered)
    day = classify_daily_record(collaborator, record, punches, context)
    return replace(
        day, contract_kind=getattr(collaborator, "contract_kind", None), punch_spans=spans
    )
