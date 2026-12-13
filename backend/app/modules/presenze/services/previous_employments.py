"""Keep both INAZ employee codes when a person's employment ends and starts again.

The GAIA identity follows the current employment; the ended one stays linked to the
same person, with its own days and counts. Links are proposed by name, never applied
without an explicit confirmation.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Any
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models.application_user import ApplicationUser
from app.modules.presenze.models import (
    OrganizationTeamMembership,
    PresenzeCollaborator,
    PresenzeDailyPunch,
    PresenzeDailyRecord,
)
from app.modules.presenze.previous_employment_models import PresenzePreviousEmployment
from app.modules.presenze.services.collaborator_mapping import stage_collaborator_mapping

PROFILE_FIELDS = (
    "birth_date",
    "tax_code",
    "contract_kind",
    "operai_group",
    "standard_daily_minutes",
)


class PreviousEmploymentError(ValueError):
    pass


@dataclass(frozen=True)
class EmploymentLink:
    previous_id: UUID
    successor_id: UUID
    ended_on: date
    successor_started_on: date


def previous_employments(db: Session, collaborator_ids) -> dict[UUID, PresenzePreviousEmployment]:
    rows = db.scalars(
        select(PresenzePreviousEmployment).where(
            PresenzePreviousEmployment.collaborator_id.in_(set(collaborator_ids))
        )
    )
    return {row.collaborator_id: row for row in rows}


def link_previous_employment(
    db: Session, link: EmploymentLink, *, actor: ApplicationUser, reason: str
) -> dict[str, int]:
    """Stage one link. The caller commits, or rolls back for a dry run."""
    previous, successor = _validated_pair(db, link)
    user_id = previous.application_user_id
    for field in PROFILE_FIELDS:
        if getattr(successor, field) is None:
            setattr(successor, field, getattr(previous, field))
    for collaborator, target in ((previous, None), (successor, user_id)):
        stage_collaborator_mapping(
            db,
            collaborator=collaborator,
            application_user_id=target,
            changed_by=actor,
            reason=reason,
            source="previous_employment",
        )
        # The identity is unique: release it before assigning it again.
        db.flush()
    previous.is_active = False
    db.add(
        PresenzePreviousEmployment(
            collaborator_id=previous.id,
            successor_collaborator_id=successor.id,
            application_user_id=user_id,
            ended_on=link.ended_on,
            successor_started_on=link.successor_started_on,
            reason=reason.strip(),
            changed_by_user_id=actor.id,
        )
    )
    moved = _continue_memberships(db, link, user_id, actor)
    db.flush()
    days = select(func.count(PresenzeDailyRecord.id))
    return {
        "squadre": moved,
        "giornate_precedenti": db.scalar(
            days.where(
                PresenzeDailyRecord.collaborator_id == previous.id,
                PresenzeDailyRecord.work_date <= link.ended_on,
            )
        ),
        "giornate_dopo_la_fine": db.scalar(
            days.where(
                PresenzeDailyRecord.collaborator_id == previous.id,
                PresenzeDailyRecord.work_date > link.ended_on,
            )
        ),
    }


def _validated_pair(db: Session, link: EmploymentLink):
    previous = db.get(PresenzeCollaborator, link.previous_id)
    successor = db.get(PresenzeCollaborator, link.successor_id)
    if previous is None or successor is None:
        raise PreviousEmploymentError("Matricola non trovata")
    if link.ended_on >= link.successor_started_on:
        raise PreviousEmploymentError("Il nuovo rapporto deve iniziare dopo la fine del precedente")
    if previous.application_user_id is None:
        raise PreviousEmploymentError("La matricola precedente non è collegata a un utente GAIA")
    # A linked (ended) employment has no GAIA user either, so it must be excluded explicitly.
    if successor.application_user_id is not None or previous_employments(db, [successor.id]):
        raise PreviousEmploymentError("La nuova matricola è già collegata a una persona")
    return previous, successor


def _continue_memberships(
    db: Session, link: EmploymentLink, user_id: int, actor: ApplicationUser
) -> int:
    open_memberships = db.scalars(
        select(OrganizationTeamMembership).where(
            or_(
                OrganizationTeamMembership.collaborator_id == link.previous_id,
                OrganizationTeamMembership.application_user_id == user_id,
            ),
            or_(
                OrganizationTeamMembership.valid_to.is_(None),
                OrganizationTeamMembership.valid_to >= link.successor_started_on,
            ),
        )
    ).all()
    for membership in open_memberships:
        membership.application_user_id = user_id
        if membership.valid_from is not None and membership.valid_from > link.ended_on:
            membership.collaborator_id = link.successor_id
            continue
        valid_to = membership.valid_to
        membership.valid_to = link.ended_on
        db.add(
            OrganizationTeamMembership(
                team_id=membership.team_id,
                application_user_id=user_id,
                collaborator_id=link.successor_id,
                valid_from=link.successor_started_on,
                valid_to=valid_to,
                role=membership.role,
                source_channel="gaia_web",
                created_by_user_id=actor.id,
            )
        )
    return len(open_memberships)


def propose_previous_employments(db: Session) -> list[dict[str, Any]]:
    """Unlinked employees with the same name as someone already identified, for review."""
    linked = select(PresenzePreviousEmployment.collaborator_id)
    people = db.scalars(
        select(PresenzeCollaborator)
        .where(PresenzeCollaborator.id.not_in(linked))
        .order_by(PresenzeCollaborator.name, PresenzeCollaborator.employee_code)
    ).all()
    identified: dict[tuple[str, ...], list[PresenzeCollaborator]] = {}
    for person in people:
        if person.application_user_id is not None:
            identified.setdefault(_name_key(person), []).append(person)
    return [
        {
            "successor": _summary(person),
            "successor_first_punch": _first_punch(db, person.id),
            "candidates": [_summary(candidate) for candidate in candidates],
        }
        for person in people
        if person.application_user_id is None
        and (
            candidates := [
                candidate
                for candidate in identified.get(_name_key(person), [])
                if _same_birth_date(person, candidate)
            ]
        )
    ]


def _name_key(person: PresenzeCollaborator) -> tuple[str, ...]:
    return tuple(sorted(person.name.casefold().split()))


def _same_birth_date(left: PresenzeCollaborator, right: PresenzeCollaborator) -> bool:
    return None in (left.birth_date, right.birth_date) or left.birth_date == right.birth_date


def _summary(person: PresenzeCollaborator) -> dict[str, Any]:
    return {
        "id": person.id,
        "name": person.name,
        "employee_code": person.employee_code,
        "company_code": person.company_code,
        "birth_date": person.birth_date,
    }


def _first_punch(db: Session, collaborator_id: UUID) -> date | None:
    return db.scalar(
        select(func.min(PresenzeDailyRecord.work_date))
        .join(PresenzeDailyPunch, PresenzeDailyPunch.daily_record_id == PresenzeDailyRecord.id)
        .where(PresenzeDailyRecord.collaborator_id == collaborator_id)
    )
