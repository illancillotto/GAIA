"""Mappe visibili a una persona: elenco unico e salvataggio in un solo passo."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.models.application_user import ApplicationUser
from app.modules.gis import services
from app.modules.gis.models import GisLayer, GisLayerPermission
from app.modules.gis.qgis_desktop_access import PERSONAL_DATA_TABLES
from app.modules.gis.schemas import GisAccessLevel
from app.modules.gis.user_maps_schemas import (
    GisPeopleMapsResponse,
    GisPersonMaps,
    GisUserMapItem,
    GisUserMapsResponse,
    GisUserMapsUpdate,
)

TERRITORY_WORKSPACE = "territorio"
# Registri collegati alle pratiche: nel catalogo ci sono, ma non sono mappe da guardare.
REGISTRY_SOURCE_TYPE = "domain_registry"
_MAP_FILTER = (GisLayer.is_active.is_(True), GisLayer.source_type != REGISTRY_SOURCE_TYPE)


def _require_admin(current_user: ApplicationUser) -> None:
    if not services.is_gis_admin(current_user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "GIS admin role required")


def _target_user(db: Session, user_id: int, current_user: ApplicationUser) -> ApplicationUser:
    _require_admin(current_user)
    user = db.get(ApplicationUser, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Utente non trovato.")
    return user


def _permission_rows(
    db: Session, user: ApplicationUser
) -> tuple[dict[UUID, GisLayerPermission], set[UUID]]:
    """Permessi personali per mappa e mappe già aperte a tutto il ruolo."""
    rows = db.scalars(
        select(GisLayerPermission).where(
            or_(
                and_(
                    GisLayerPermission.principal_type == "user",
                    GisLayerPermission.principal_key == str(user.id),
                ),
                and_(
                    GisLayerPermission.principal_type == "role",
                    GisLayerPermission.principal_key == user.role,
                ),
            )
        )
    ).all()
    personal = {row.layer_id: row for row in rows if row.principal_type == "user"}
    by_role = {row.layer_id for row in rows if row.principal_type == "role" and row.can_view}
    return personal, by_role


def _has_personal_data(layer: GisLayer) -> bool:
    return (layer.postgis_table or layer.name) in PERSONAL_DATA_TABLES or (
        layer.metadata_json or {}
    ).get("personal_data") is True


def _map_item(
    layer: GisLayer, permission: GisLayerPermission | None, by_role: bool, is_admin: bool
) -> GisUserMapItem:
    visible = is_admin or (by_role if permission is None else permission.can_view)
    return GisUserMapItem(
        layer_id=layer.id,
        title=layer.title,
        group="regione" if layer.workspace == TERRITORY_WORKSPACE else "consorzio",
        visible=visible,
        locked=visible and (is_admin or by_role),
        personal_data=_has_personal_data(layer),
    )


def get_user_maps(db: Session, user_id: int, current_user: ApplicationUser) -> GisUserMapsResponse:
    user = _target_user(db, user_id, current_user)
    personal, by_role = _permission_rows(db, user)
    is_admin = services.is_gis_admin(user)
    layers = db.scalars(select(GisLayer).where(*_MAP_FILTER).order_by(GisLayer.title.asc())).all()
    return GisUserMapsResponse(
        user_id=user.id,
        can_receive_maps=bool(user.is_active and user.module_gis),
        items=[
            _map_item(layer, personal.get(layer.id), layer.id in by_role, is_admin)
            for layer in layers
        ],
    )


def list_people_maps(db: Session, current_user: ApplicationUser) -> GisPeopleMapsResponse:
    """Tutte le persone attive e quante mappe vede ciascuna."""
    _require_admin(current_user)
    map_ids = set(db.scalars(select(GisLayer.id).where(*_MAP_FILTER)).all())
    by_role: dict[str, set[UUID]] = defaultdict(set)
    personal: dict[str, dict[UUID, bool]] = defaultdict(dict)
    for row in db.scalars(
        select(GisLayerPermission).where(GisLayerPermission.layer_id.in_(map_ids))
    ):
        if row.principal_type == "user":
            personal[row.principal_key][row.layer_id] = row.can_view
        elif row.can_view:
            by_role[row.principal_key].add(row.layer_id)

    def person(user: ApplicationUser) -> GisPersonMaps:
        sees_all = services.is_gis_admin(user)
        own = personal[str(user.id)]
        visible = (by_role[user.role] - own.keys()) | {key for key, value in own.items() if value}
        return GisPersonMaps(
            user_id=user.id,
            name=(user.full_name or "").strip() or user.username,
            can_receive_maps=bool(user.module_gis),
            sees_all=sees_all,
            visible_count=len(map_ids if sees_all else visible),
        )

    users = db.scalars(select(ApplicationUser).where(ApplicationUser.is_active.is_(True)))
    items = sorted((person(user) for user in users), key=lambda item: item.name.casefold())
    return GisPeopleMapsResponse(map_count=len(map_ids), items=items)


def _audit(
    db: Session, event_type: str, permission: GisLayerPermission, actor: ApplicationUser
) -> None:
    services._write_audit(
        db,
        event_type=event_type,
        actor=actor,
        layer_id=permission.layer_id,
        target_type="permission",
        target_id=permission.id,
        payload={
            "principal_type": "user",
            "principal_key": permission.principal_key,
            "access_level": services._permission_response(permission).access_level.value,
        },
    )


def _grant(
    db: Session,
    layer_id: UUID,
    permission: GisLayerPermission | None,
    user: ApplicationUser,
    actor: ApplicationUser,
) -> None:
    event_type = "permission.updated"
    if permission is None:
        event_type = "permission.granted"
        permission = GisLayerPermission(
            layer_id=layer_id,
            principal_type="user",
            principal_key=str(user.id),
            user_id=user.id,
            granted_by_user_id=actor.id,
        )
        db.add(permission)
    for flag, value in services.ACCESS_LEVEL_FLAGS[GisAccessLevel.viewer].items():
        setattr(permission, flag, value)
    db.flush()
    _audit(db, event_type, permission, actor)


def _editable_changes(
    current: GisUserMapsResponse, requested: Iterable[UUID], *, visible: bool
) -> list[UUID]:
    """Mappe da cambiare davvero; quelle già nello stato richiesto si ignorano."""
    items = {item.layer_id: item for item in current.items}
    changes = []
    for layer_id in dict.fromkeys(requested):
        item = items.get(layer_id)
        if item is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Mappa non trovata.")
        if item.visible == visible:
            continue
        if item.locked:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                f"«{item.title}» è già aperta a tutto il ruolo: non si può togliere a una persona.",
            )
        changes.append(layer_id)
    return changes


def update_user_maps(
    db: Session, user_id: int, body: GisUserMapsUpdate, current_user: ApplicationUser
) -> GisUserMapsResponse:
    user = _target_user(db, user_id, current_user)
    current = get_user_maps(db, user_id, current_user)
    grants = _editable_changes(current, body.grant, visible=True)
    revokes = _editable_changes(current, body.revoke, visible=False)
    if grants and not current.can_receive_maps:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Attiva prima l'account e il modulo GIS di questa persona."
        )
    personal, _ = _permission_rows(db, user)
    for layer_id in grants:
        _grant(db, layer_id, personal.get(layer_id), user, current_user)
    for layer_id in revokes:
        _audit(db, "permission.revoked", personal[layer_id], current_user)
        db.delete(personal[layer_id])
    if grants or revokes:
        services._sync_and_commit_gis_users(db)
    return get_user_maps(db, user_id, current_user)
