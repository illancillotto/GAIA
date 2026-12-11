"""Send to GATE the days of ended employments as the same person, never twice."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.modules.presenze.models import PresenzeDailyRecord
from app.modules.presenze.services.gate_mobile_record_items import build_presenze_record_items
from app.modules.presenze.services.previous_employments import previous_employments


def build_employment_record_items(
    db: Session, *, month: str, records: list[PresenzeDailyRecord]
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    previous = previous_employments(db, [record.collaborator_id for record in records])
    # INAZ keeps listing empty days after the end: they belong to the next employment.
    current = [
        record
        for record in records
        if record.collaborator_id not in previous
        or record.work_date <= previous[record.collaborator_id].ended_on
    ]
    items, analyses = build_presenze_record_items(db, month=month, records=current)
    by_collaborator = {str(key): link for key, link in previous.items()}
    for item in items:
        link = by_collaborator.get(item["collaborator_id"])
        if link is not None:
            item["gaia_user_id"] = str(link.application_user_id)
            item["employment_ended_on"] = link.ended_on.isoformat()
    return items, analyses
