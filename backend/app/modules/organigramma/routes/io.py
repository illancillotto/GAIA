from __future__ import annotations

from collections import Counter
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.application_user import ApplicationUser
from app.modules.organigramma.deps import (
    require_organigramma_manage_or_inaz,
    require_organigramma_read_or_inaz,
)
from app.modules.organigramma.models import OrgAssignment, OrgUnit, OrgVisibilityOverride
from app.modules.organigramma.schemas import (
    ImportModeLiteral,
    OrganigrammaImportResponse,
    OrganigrammaSnapshot,
    OrgAssignmentSnapshot,
    OrgUnitSnapshot,
    OrgVisibilityOverrideSnapshot,
    StructureKindLiteral,
)

router = APIRouter(prefix="/io", tags=["organigramma/io"])


@router.get("/export", response_model=OrganigrammaSnapshot, dependencies=[Depends(require_organigramma_read_or_inaz())])
def export_organigramma_json(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[ApplicationUser, Depends(require_organigramma_read_or_inaz())],
    structure_kind: StructureKindLiteral = Query(default="organigramma"),
) -> OrganigrammaSnapshot:
    units = db.execute(
        select(OrgUnit)
        .where(OrgUnit.structure_kind == structure_kind)
        .order_by(OrgUnit.sort_order, OrgUnit.nome)
    ).scalars().all()
    assignments = db.execute(
        select(OrgAssignment)
        .where(OrgAssignment.structure_kind == structure_kind)
        .order_by(OrgAssignment.created_at, OrgAssignment.id)
    ).scalars().all()
    overrides = db.execute(
        select(OrgVisibilityOverride)
        .where(OrgVisibilityOverride.structure_kind == structure_kind)
        .order_by(OrgVisibilityOverride.created_at.desc(), OrgVisibilityOverride.id)
    ).scalars().all()

    return OrganigrammaSnapshot(
        schema_version=1,
        exported_at=datetime.now(UTC),
        exported_by_user_id=current_user.id,
        exported_by_username=current_user.username,
        units=[OrgUnitSnapshot.model_validate(unit) for unit in units],
        assignments=[OrgAssignmentSnapshot.model_validate(item) for item in assignments],
        overrides=[OrgVisibilityOverrideSnapshot.model_validate(item) for item in overrides],
    )


@router.post("/import", response_model=OrganigrammaImportResponse)
def import_organigramma_json(
    snapshot: OrganigrammaSnapshot,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[ApplicationUser, Depends(require_organigramma_manage_or_inaz())],
    mode: ImportModeLiteral = Query(default="merge"),
    structure_kind: StructureKindLiteral = Query(default="organigramma"),
) -> OrganigrammaImportResponse:
    _validate_snapshot(snapshot, db, structure_kind=structure_kind)

    if mode == "replace":
        db.execute(delete(OrgVisibilityOverride).where(OrgVisibilityOverride.structure_kind == structure_kind))
        db.execute(delete(OrgAssignment).where(OrgAssignment.structure_kind == structure_kind))
        db.execute(update(OrgUnit).where(OrgUnit.structure_kind == structure_kind).values(parent_id=None))
        db.execute(delete(OrgUnit).where(OrgUnit.structure_kind == structure_kind))
        db.flush()

    units_created, units_updated = _upsert_snapshot_rows(
        db, OrgUnit, snapshot.units, structure_kind=structure_kind, user_id=current_user.id
    )
    db.flush()

    imported_unit_ids = {unit.id for unit in snapshot.units}
    all_units = {
        item.id: item
        for item in db.execute(select(OrgUnit).where(OrgUnit.id.in_(imported_unit_ids))).scalars().all()
        if item.structure_kind == structure_kind
    }
    for unit in snapshot.units:
        all_units[unit.id].parent_id = unit.parent_id
        all_units[unit.id].updated_by_user_id = current_user.id
    db.flush()

    assignments_created, assignments_updated = _upsert_snapshot_rows(
        db,
        OrgAssignment,
        snapshot.assignments,
        structure_kind=structure_kind,
        user_id=current_user.id,
    )
    db.flush()

    overrides_created, overrides_updated = _upsert_snapshot_rows(
        db,
        OrgVisibilityOverride,
        snapshot.overrides,
        structure_kind=structure_kind,
        user_id=current_user.id,
    )

    db.commit()
    return OrganigrammaImportResponse(
        mode=mode,
        units_created=units_created,
        units_updated=units_updated,
        assignments_created=assignments_created,
        assignments_updated=assignments_updated,
        overrides_created=overrides_created,
        overrides_updated=overrides_updated,
    )


# Snapshot fields copied on create and update, plus the values every imported row
# starts from (units are imported detached and re-parented in a second pass).
_IMPORTED_FIELDS: dict[
    type[OrgUnit] | type[OrgAssignment] | type[OrgVisibilityOverride],
    tuple[tuple[str, ...], dict[str, None]],
] = {
    OrgUnit: (
        (
            "nome",
            "tipo",
            "is_active",
            "sort_order",
            "canvas_x",
            "canvas_y",
            "source",
            "wc_area_id",
            "legacy_team_id",
        ),
        {"parent_id": None},
    ),
    OrgAssignment: (
        (
            "user_id",
            "org_unit_id",
            "manager_user_id",
            "title",
            "position_code",
            "is_primary",
            "active",
            "valid_from",
            "valid_to",
            "source",
            "wc_operator_id",
        ),
        {},
    ),
    OrgVisibilityOverride: (
        (
            "viewer_user_id",
            "target_type",
            "target_user_id",
            "target_org_unit_id",
            "scope",
            "motivo",
            "valid_from",
            "valid_to",
            "is_active",
        ),
        {},
    ),
}


def _upsert_snapshot_rows(
    db: Session,
    model: type[OrgUnit] | type[OrgAssignment] | type[OrgVisibilityOverride],
    items: Sequence[OrgUnitSnapshot]
    | Sequence[OrgAssignmentSnapshot]
    | Sequence[OrgVisibilityOverrideSnapshot],
    *,
    structure_kind: str,
    user_id: int,
) -> tuple[int, int]:
    """Create or update the snapshot rows of one model; return (created, updated)."""
    fields, initial_values = _IMPORTED_FIELDS[model]
    existing_rows = {
        row.id: row
        for row in db.execute(
            select(model).where(
                model.id.in_([item.id for item in items]), model.structure_kind == structure_kind
            )
        )
        .scalars()
        .all()
    }
    created = 0
    for item in items:
        values = {field: getattr(item, field) for field in fields} | initial_values
        existing = existing_rows.get(item.id)
        if existing is None:
            db.add(
                model(
                    id=item.id,
                    structure_kind=structure_kind,
                    **values,
                    created_by_user_id=user_id,
                    updated_by_user_id=user_id,
                )
            )
            created += 1
        else:
            for field, value in values.items():
                setattr(existing, field, value)
            existing.updated_by_user_id = user_id
    return created, len(items) - created

def _validate_snapshot(
    snapshot: OrganigrammaSnapshot,
    db: Session,
    *,
    structure_kind: str = "organigramma",
) -> None:
    snapshot_unit_ids = [unit.id for unit in snapshot.units]
    _raise_if_duplicates("unit", snapshot_unit_ids)
    _raise_if_duplicates("assignment", [assignment.id for assignment in snapshot.assignments])
    _raise_if_duplicates("override", [override.id for override in snapshot.overrides])

    unit_ids = set(snapshot_unit_ids)
    missing_parent_ids = sorted({unit.parent_id for unit in snapshot.units if unit.parent_id is not None and unit.parent_id not in unit_ids})
    _raise_bad_request_if_any("Snapshot contains unknown parent unit references: ", missing_parent_ids)

    referenced_user_ids: set[int] = set()
    referenced_unit_ids: set[UUID] = set(unit_ids)
    for assignment in snapshot.assignments:
        referenced_user_ids.add(assignment.user_id)
        if assignment.manager_user_id is not None:
            referenced_user_ids.add(assignment.manager_user_id)
        referenced_unit_ids.add(assignment.org_unit_id)
    for override in snapshot.overrides:
        referenced_user_ids.add(override.viewer_user_id)
        # The schema validator sets exactly one target, the one matching target_type.
        if override.target_user_id is not None:
            referenced_user_ids.add(override.target_user_id)
        else:
            referenced_unit_ids.add(override.target_org_unit_id)

    existing_user_ids = set(
        db.execute(select(ApplicationUser.id).where(ApplicationUser.id.in_(referenced_user_ids))).scalars().all()
    )
    missing_user_ids = sorted(referenced_user_ids - existing_user_ids)
    _raise_bad_request_if_any("Snapshot references unknown users: ", missing_user_ids)

    missing_assignment_unit_ids = sorted(
        {
            unit_id
            for unit_id in referenced_unit_ids
            if unit_id not in unit_ids
            and db.execute(
                select(OrgUnit.id).where(
                    OrgUnit.id == unit_id,
                    OrgUnit.structure_kind == structure_kind,
                )
            ).scalar_one_or_none() is None
        },
        key=str,
    )
    _raise_bad_request_if_any("Snapshot references unknown org units: ", missing_assignment_unit_ids)


def _raise_if_duplicates(entity_name: str, values: list[UUID]) -> None:
    duplicates = [value for value, count in Counter(values).items() if count > 1]
    _raise_bad_request_if_any(f"Snapshot contains duplicate {entity_name} ids: ", duplicates)


def _raise_bad_request_if_any(message_prefix: str, items: Sequence[object]) -> None:
    if items:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=message_prefix + ", ".join(str(item) for item in items),
        )
