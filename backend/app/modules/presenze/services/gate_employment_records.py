"""Send to GATE the days of ended employments as the same person, never twice."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.modules.presenze.models import PresenzeDailyRecord
from app.modules.presenze.services.ended_employments import ended_employments
from app.modules.presenze.services.gate_mobile_record_items import build_presenze_record_items
from app.modules.presenze.services.previous_employments import previous_employments


def build_employment_record_items(
    db: Session, *, month: str, records: list[PresenzeDailyRecord]
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    people = [record.collaborator_id for record in records]
    previous = previous_employments(db, people)
    # The end confirmed by HR for a person with two codes wins over the INAZ roster.
    ended = ended_employments(db, people) | {key: link.ended_on for key, link in previous.items()}
    # INAZ keeps listing empty days after the end: nobody worked them in this employment.
    current = [
        record
        for record in records
        if record.collaborator_id not in ended or record.work_date <= ended[record.collaborator_id]
    ]
    items, analyses = build_presenze_record_items(db, month=month, records=current)
    users = {str(key): str(link.application_user_id) for key, link in previous.items()}
    ends = {str(key): ended_on.isoformat() for key, ended_on in ended.items()}
    for item in items:
        collaborator_id = item["collaborator_id"]
        if collaborator_id in users:
            item["gaia_user_id"] = users[collaborator_id]
        if collaborator_id in ends:
            item["employment_ended_on"] = ends[collaborator_id]
    return items, analyses
