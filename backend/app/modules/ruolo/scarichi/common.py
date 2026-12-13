"""Shared guards, audit trail and value serialization."""

from datetime import datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.ruolo.scarichi.engine import number
from app.modules.ruolo.scarichi.models import ScarichiAudit, ScarichiYear
from app.modules.ruolo.services.poste_dispatch_state import DispatchConflict, DispatchNotFound

# The module answers 404/409 through the command helper already used by Ruolo.
NotFound, Conflict = DispatchNotFound, DispatchConflict


def plain(value):
    """Decimals travel as text so that no client ever sees a binary float."""
    if isinstance(value, Decimal):
        return number(value)
    if isinstance(value, datetime | UUID):
        return str(value)
    return value


def fields(record, *names) -> dict:
    return {name: plain(getattr(record, name)) for name in names}


def require(db: Session, model, key, label: str):
    record = db.get(model, key)
    if record is None:
        raise NotFound(f"{label} non trovato")
    return record


def lock_year(db: Session, year: int, *, editable: bool = True) -> ScarichiYear:
    """Serializes every command on a year; closed years accept only their reopening."""
    record = db.scalar(
        select(ScarichiYear)
        .where(ScarichiYear.year == year)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if record is None:
        raise NotFound(f"Annualità {year} non trovata")
    if editable and record.closed:
        raise Conflict(f"Annualità {year} chiusa")
    return record


def audit(db: Session, actor_id: int, action: str, entity: str, **values) -> None:
    db.add(ScarichiAudit(actor_id=actor_id, action=action, entity=entity, **values))


def change(db: Session, record, values: dict, actor_id: int, entity: str, reason: str):
    """Apply edits and keep old and new values of what really changed."""
    changed = {name: value for name, value in values.items() if getattr(record, name) != value}
    before = fields(record, *changed)
    for name, value in changed.items():
        setattr(record, name, value)
    if changed:
        after = {name: plain(value) for name, value in changed.items()}
        audit(
            db,
            actor_id,
            "update",
            entity,
            year=record.year,
            before=before,
            after=after,
            reason=reason,
        )
    # lock_year re-reads its row: pending edits must reach the database first.
    db.flush()
    return bool(changed)
