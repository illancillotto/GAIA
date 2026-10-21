"""Visibilita degli id di tracking rete nelle risposte non dedicate al tracking.

Il tracking rete e riservato ad admin e super_admin (route ``/network/tracking``,
``/network/detection-watchlist`` e ``/network/vpn-bypass/*``). Le viste condivise
con gli altri ruoli (statistiche, eventi firewall, dettaglio dispositivo) non
devono rivelare quali target sono tracciati: per quei ruoli i campi
``tracked_*_id`` vengono azzerati.
"""

from typing import Any, TypeVar

from pydantic import BaseModel

from app.models.application_user import ApplicationUser, ApplicationUserRole

NETWORK_TRACKING_ROLES = frozenset(
    {ApplicationUserRole.ADMIN.value, ApplicationUserRole.SUPER_ADMIN.value}
)

PayloadT = TypeVar("PayloadT")


def _is_tracking_id_field(name: str) -> bool:
    return name.startswith("tracked_") and name.endswith("_id")


def _strip_tracking_ids(value: Any) -> Any:
    if isinstance(value, list):
        return [_strip_tracking_ids(item) for item in value]
    if not isinstance(value, BaseModel):
        return value
    updates: dict[str, Any] = {}
    for name in type(value).model_fields:
        if _is_tracking_id_field(name):
            updates[name] = None
        else:
            nested = getattr(value, name)
            if isinstance(nested, BaseModel | list):
                updates[name] = _strip_tracking_ids(nested)
    return value.model_copy(update=updates)


def _hide_tracking_ids_for_non_admin(payload: PayloadT, current_user: ApplicationUser) -> PayloadT:
    if current_user.role in NETWORK_TRACKING_ROLES:
        return payload
    return _strip_tracking_ids(payload)
