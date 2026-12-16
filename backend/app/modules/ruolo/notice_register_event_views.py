"""Timeline rows: a cancelled shipment stays visible, with who cancelled it and why."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.application_user import ApplicationUser
from app.modules.ruolo.notice_register_api_schemas import AttemptView, EvidenceView
from app.modules.ruolo.notice_register_models import NoticeAttempt


def attempt_views(db: Session, attempts: list[NoticeAttempt]) -> list[AttemptView]:
    actor_ids = {item.cancelled_by for item in attempts if item.cancelled_by is not None}
    names = {
        user_id: full_name or username
        for user_id, full_name, username in db.execute(
            select(ApplicationUser.id, ApplicationUser.full_name, ApplicationUser.username).where(
                ApplicationUser.id.in_(actor_ids)
            )
        )
    }
    return [
        AttemptView.model_validate(item).model_copy(
            update={"cancelled_by_name": names.get(item.cancelled_by)}
        )
        for item in attempts
    ]


def audit_views(_db: Session, audits: list) -> list:
    return audits


def evidence_views(db: Session, evidence: list) -> list[EvidenceView]:
    attempt_ids = {item.attempt_id for item in evidence if item.attempt_id is not None}
    cancelled = set(
        db.scalars(
            select(NoticeAttempt.id).where(
                NoticeAttempt.id.in_(attempt_ids), NoticeAttempt.cancelled_at.is_not(None)
            )
        )
    )
    return [
        EvidenceView.model_validate(item).model_copy(
            update={"attempt_cancelled": item.attempt_id in cancelled}
        )
        for item in evidence
    ]
