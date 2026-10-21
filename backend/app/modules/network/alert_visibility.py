"""Visibilita degli alert VPN / proxy bypass e ARP (decisione utente B2).

Gli alert generati dalla detection VPN / proxy / ARP e il loro flusso di gestione
sono riservati ad admin e super_admin: per gli altri ruoli del modulo rete vengono
esclusi da elenchi e conteggi, e l'accesso diretto risponde come un alert inesistente.
"""

from collections.abc import Iterable
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.modules.network.models import NetworkAlert

ADMIN_ONLY_ALERT_TYPES = frozenset(
    {
        "VPN_BYPASS_SUSPECTED",
        "VPN_BYPASS_TRANSIENT_DEVICE",
        "ARP_EPHEMERAL_DEVICE",
        "ARP_MAC_CHANGE_SUSPECTED",
        "ARP_IP_ROTATION_SUSPECTED",
    }
)
_RESTRICTED_ALERT_ROLES = frozenset(
    {ApplicationUserRole.ADMIN.value, ApplicationUserRole.SUPER_ADMIN.value}
)


def can_manage_restricted_alerts(current_user: ApplicationUser) -> bool:
    return current_user.role in _RESTRICTED_ALERT_ROLES


def visible_alerts_for_user(
    alerts: Iterable[NetworkAlert], current_user: ApplicationUser
) -> list[NetworkAlert]:
    if can_manage_restricted_alerts(current_user):
        return list(alerts)
    return [alert for alert in alerts if alert.alert_type not in ADMIN_ONLY_ALERT_TYPES]


def ensure_alert_update_allowed(
    db: Session, alert_id: int, assigned_to_user_id: int | None, current_user: ApplicationUser
) -> None:
    """Valida un aggiornamento di alert prima di qualsiasi mutazione.

    L'assegnatario deve esistere (404). Un alert riservato e invisibile ai non-admin (404, come
    un alert inesistente) e puo essere assegnato solo ad admin o super_admin (422).
    """
    assigned_user = None
    if assigned_to_user_id is not None:
        assigned_user = db.get(ApplicationUser, assigned_to_user_id)
        if assigned_user is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Assigned user not found"
            )
    alert = db.get(NetworkAlert, alert_id)
    if alert is None or alert.alert_type not in ADMIN_ONLY_ALERT_TYPES:
        return
    if not can_manage_restricted_alerts(current_user):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert not found")
    if assigned_user is not None and not can_manage_restricted_alerts(assigned_user):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Restricted network alerts can only be assigned to admin or super_admin users",
        )


def alerts_created_visible_to_user(
    db: Session, scan_id: int, alerts_created: int, current_user: ApplicationUser
) -> int:
    """Conteggio `alerts_created` di una scansione senza gli alert riservati, per i non-admin."""
    if can_manage_restricted_alerts(current_user):
        return alerts_created
    restricted_created = db.scalar(
        select(func.count(NetworkAlert.id)).where(
            NetworkAlert.scan_id == scan_id,
            NetworkAlert.alert_type.in_(sorted(ADMIN_ONLY_ALERT_TYPES)),
        )
    )
    return max(alerts_created - (restricted_created or 0), 0)


def count_open_unrestricted_alerts(db: Session) -> int:
    query = select(func.count(NetworkAlert.id)).where(
        NetworkAlert.status == "open",
        NetworkAlert.alert_type.not_in(sorted(ADMIN_ONLY_ALERT_TYPES)),
    )
    return db.scalar(query) or 0


def dashboard_summary_for_user(
    payload: dict[str, Any], db: Session, current_user: ApplicationUser
) -> dict[str, Any]:
    if can_manage_restricted_alerts(current_user):
        return payload
    return {**payload, "open_alerts": count_open_unrestricted_alerts(db)}
