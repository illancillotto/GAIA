"""Daily meal vouchers from recognized overtime, dated profiles and audited grants."""

from __future__ import annotations

from datetime import date
from typing import Any

from sqlalchemy.orm import Session

from app.modules.presenze.models import PresenzeDailyRecord
from app.modules.presenze.services.afternoon_shift_voucher import afternoon_avventizio_shift
from app.modules.presenze.services.employee_meal_voucher import meal_voucher_extra_minutes
from app.modules.presenze.services.manual_presence import lock_for_manual_benefit
from app.modules.presenze.services.meal_voucher_audit import record_manual_meal_voucher_change
from app.modules.presenze.services.morning_shift_voucher import shift_voucher_entitled
from app.modules.presenze.services.shift_voucher_payload import shift_voucher_record_values
from app.modules.presenze.services.shift_voucher_policy import shift_voucher_profile
from app.modules.presenze.services.shift_worker_rules import shift_voucher_hours

AUTOMATIC_MEAL_VOUCHER_START = date(2026, 8, 26)


def meal_voucher_values(record: PresenzeDailyRecord, classification: Any) -> dict[str, Any]:
    automatic_source = automatic_meal_voucher_source(record, classification)
    manual = bool(getattr(record, "meal_voucher_manual", False))
    sources = ((automatic_source, bool(automatic_source)), ("manual", manual))
    return {
        **shift_voucher_record_values(record),
        "meal_voucher_shift": automatic_source == "shift",
        "meal_voucher_manual": manual,
        "meal_voucher_automatic": automatic_source is not None,
        "meal_voucher_count": int(automatic_source is not None or manual),
        "meal_voucher_sources": [source for source, enabled in sources if enabled],
    }


def automatic_meal_voucher_source(record: PresenzeDailyRecord, classification: Any) -> str | None:
    """Shift entitlement needs seven hours; mornings also need the two extra hours."""
    extra_hours = two_extra_hours(record, classification)
    if shift_voucher_profile(record):
        return "shift" if shift_voucher_entitled(record, extra_hours) else None
    if afternoon_avventizio_shift(record) and shift_voucher_hours(record):
        return "shift"
    return "automatic" if extra_hours else None


def two_extra_hours(record: PresenzeDailyRecord, classification: Any) -> bool:
    return all((
        record.work_date >= AUTOMATIC_MEAL_VOUCHER_START,
        (getattr(classification, "ordinary_minutes", None) or 0) > 0,
        meal_voucher_extra_minutes(record, classification) >= 120,
    ))


def apply_manual_meal_voucher(
    db: Session, record: PresenzeDailyRecord, enabled: bool | None, actor_id: int
) -> None:
    """Preserve the GAIA web API while sharing the locked operation with GATE."""
    apply_audited_manual_meal_voucher(db, record, enabled, actor_id, "gaia_web")


def apply_audited_manual_meal_voucher(
    db: Session, record: PresenzeDailyRecord, enabled: bool | None, actor_id: int, source: str
) -> None:
    if enabled is None:
        return
    locked = lock_for_manual_benefit(db, record, require_punch=enabled)
    record_manual_meal_voucher_change(locked, enabled, actor_id, source)
