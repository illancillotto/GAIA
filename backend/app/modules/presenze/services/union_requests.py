"""Find the approved absence among all the INAZ requests of a day."""

from app.modules.presenze.services.inaz_absences import (
    UNION_LEAVE_CODES,
    VALID_LEAVE_STATUSES,
    inaz_event_code,
    normalized_absence_cause,
)


def absence_request_row(requests):
    """First request, or the approved absence following one that is not an absence.

    INAZ may list punch changes or overtime before the leave of the same day.
    """
    rows = [row for row in requests if row]
    if not rows or _is_absence(rows[0]):
        return rows[0] if rows else None
    return next((row for row in rows if _approved_absence(row)), rows[0])


def _event(row):
    return str(row.get("KEvento") or row.get("Descrizione") or "")


def _status(row):
    return str(row.get("Stato") or "").strip().upper()


def _is_absence(row):
    return normalized_absence_cause(None, _event(row), None) is not None


def _approved_absence(row):
    return (
        _is_absence(row)
        and _status(row) in VALID_LEAVE_STATUSES
        and str(row.get("richiestacanc") or "NO").upper() == "NO"
    )


def _approved_union_leave(row):
    return inaz_event_code(_event(row)) in UNION_LEAVE_CODES and _approved_absence(row)


def union_request_status(record):
    """Status of the union leave itself when another request precedes it."""
    from app.modules.presenze.services.parser import extract_detail_payload

    raw = record.raw_payload_json if isinstance(record.raw_payload_json, dict) else {}
    row = absence_request_row(extract_detail_payload(raw)["requests"]) or {}
    return (
        _status(row)
        if _approved_union_leave(row)
        else (record.request_status or "").strip().upper()
    )
