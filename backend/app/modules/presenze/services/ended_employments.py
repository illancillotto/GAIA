"""Stop treating as employed the people whose INAZ employment has ended.

INAZ keeps producing empty days with missing hours after the last day of an
employment, so the end date of the HR roster decides which days still count.
``is_active`` is left alone: every INAZ import sets it again, and the days
before the end must stay readable until their month is closed.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import and_, select
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.modules.presenze.ended_employment_models import PresenzeEndedEmployment
from app.modules.presenze.models import PresenzeCollaborator

from .inaz_hr_values import parse_day, text

LOOKBACK = timedelta(days=366)


def employed_on(day):
    """SQL condition: active collaborator whose employment had not ended before ``day``."""
    ended = (
        select(PresenzeEndedEmployment.collaborator_id)
        .where(
            PresenzeEndedEmployment.collaborator_id == PresenzeCollaborator.id,
            PresenzeEndedEmployment.ended_on < day,
        )
        .correlate_except(PresenzeEndedEmployment)
        .exists()
    )
    return and_(PresenzeCollaborator.is_active.is_(True), ~ended)


def still_employed_codes(db: Session, codes: list[str], *, on: date) -> list[str]:
    """Codes still worth reading from INAZ for a period starting on ``on``."""
    # INAZ is read by code alone: a code stays while anyone is employed with it.
    rows = db.scalars(select(PresenzeCollaborator.employee_code).where(employed_on(on)))
    employed = {text(code) for code in rows}
    return [code for code in codes if code in employed]


def ended_employments(db: Session, collaborator_ids) -> dict[UUID, date]:
    rows = db.execute(
        select(PresenzeEndedEmployment.collaborator_id, PresenzeEndedEmployment.ended_on).where(
            PresenzeEndedEmployment.collaborator_id.in_(set(collaborator_ids))
        )
    )
    return {collaborator_id: ended_on for collaborator_id, ended_on in rows}


def rome_today() -> date:
    return datetime.now(ZoneInfo("Europe/Rome")).date()


def employment_bounds(today: date) -> dict[str, str]:
    """Employments already started that are open or ended within the last year."""
    return {
        "inizio": (today - LOOKBACK).strftime("%Y%m%d"),
        "fine": (today + timedelta(days=1)).strftime("%Y%m%d"),
    }


def last_days(rows: list[dict[str, Any]]) -> dict[tuple[str, str], date | None]:
    """Last day by company and employee code; None while one employment is open."""
    ends: dict[tuple[str, str], date | None] = {}
    for row in rows:
        key = (text(row["azienda"]), text(row["matricola"]))
        end = _end_date(row["fine_rapporto"])
        known = ends.get(key, date.min)
        ends[key] = None if end is None or known is None else max(known, end)
    return ends


def _end_date(value: Any) -> date | None:
    if not text(value):
        return None
    day = parse_day(value)
    if day is None:
        # Reading it as "still employed" would hide the problem this module solves.
        raise ValueError("Data di fine rapporto INAZ non valida")
    return date.fromisoformat(day)


def store_ended_employments(rows: list[dict[str, Any]], today: date) -> None:
    """Align the ended employments with INAZ; a renewed contract removes the end."""
    ends = last_days(rows)
    with SessionLocal() as db:
        stored = {row.collaborator_id: row for row in db.scalars(select(PresenzeEndedEmployment))}
        added = removed = 0
        for person in db.scalars(select(PresenzeCollaborator)):
            key = (text(person.company_code), text(person.employee_code))
            if key not in ends:
                continue
            end, row = ends[key], stored.get(person.id)
            if end is None or end >= today:
                if row is not None:
                    db.delete(row)
                    removed += 1
            elif row is None:
                db.add(PresenzeEndedEmployment(collaborator_id=person.id, ended_on=end))
                added += 1
            else:
                row.ended_on = end
        db.commit()
    print("rapporti cessati nuovi", added, "riaperti", removed)
