"""Visibilita degli id di tracking rete nelle risposte non dedicate al tracking.

Il tracking rete e riservato ad admin e super_admin (route ``/network/tracking``,
``/network/detection-watchlist`` e ``/network/vpn-bypass/*``). Le viste condivise
con gli altri ruoli (statistiche, eventi firewall, dettaglio dispositivo) non
devono rivelare quali target sono tracciati: per quei ruoli i campi
``tracked_*_id`` vengono azzerati.
"""

from typing import Any, TypeVar

from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.modules.network.alert_visibility import (
    can_manage_restricted_alerts,
    count_open_unrestricted_alerts,
)
from app.modules.network.schemas import NetworkStatisticsSummary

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


def _statistics_for_user(
    summary: NetworkStatisticsSummary, db: Session, current_user: ApplicationUser
) -> NetworkStatisticsSummary:
    """Statistiche rete viste da `current_user`: combina due policy di visibilita.

    Azzera i `tracked_*_id` (tracking riservato) e, per i non-admin, ricalcola `open_alerts`
    senza gli alert VPN / ARP riservati (decisione B2, vedi `alert_visibility`).
    """
    visible = _hide_tracking_ids_for_non_admin(summary, current_user)
    if can_manage_restricted_alerts(current_user):
        return visible
    return visible.model_copy(update={"open_alerts": count_open_unrestricted_alerts(db)})
