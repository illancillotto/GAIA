"""Avventizi are paid by the hour: past three hours, missing minutes are only a notice.

Same rule as GATE (presenze-avventizio-evidence/worked). Minutes, status and export
values stay untouched; the response only gains a label and the INAZ notice.
"""

import re
from types import SimpleNamespace

from sqlalchemy import select
from sqlalchemy.orm import object_session

from app.modules.presenze.models import PresenzeDailyPunch
from app.modules.presenze.services import parser
from app.modules.presenze.services.daily_details import (
    is_missing_hours_anomaly,
    normalized_daily_absence_cause,
)
from app.modules.presenze.services.employment_periods import employment_period_values
from app.modules.presenze.services.ordinary_permits import permit_approved, permit_clock

MIN_WORKED_MINUTES = 180
MAX_UNRECOGNIZED_MINUTES = 60
INAZ_REGULAR_STATES = ("ok", "regolare", "giornata regolare")
INAZ_ANOMALY_STATES = ("giornata anomala", "anomala", "anomalo")
HOURLY_LEAVE_CODES = {"PERMBO": "permesso", "EXFEST_HH": "ferie"}


def hourly_leave_cause(value):
    description = str(value or "").strip()
    if re.search(r"^p\.\s*ord\s*-|permesso ordinario", description, re.IGNORECASE):
        return "permesso"
    return HOURLY_LEAVE_CODES.get(re.split(r"\s*-\s*", description, maxsplit=1)[0].upper())


def hourly_leave_row(row):
    if not hourly_leave_cause(row.get("KEvento") or row.get("Descrizione")):
        return False
    if str(row.get("richiestacanc") or "NO").upper() != "NO":
        return False
    if not permit_approved(row.get("Stato"), row.get("Author") or row.get("Autorizzato da")):
        return False
    start, end = permit_clock(row.get("Dalle")), permit_clock(row.get("Alle"))
    return None not in (start, end) and end > start


def approved_hourly_leave(day):
    cause = (day.resolved_absence_cause or "").strip().lower()
    eligible = cause == "permesso" or (
        cause == "ferie" and hourly_leave_cause(day.request_description) == "ferie"
    )
    rows = day.detail_requests
    return (
        eligible
        and bool(rows)
        and all(hourly_leave_row(row) for row in rows)
        and permit_approved(day.request_status, day.request_authorized_by)
    )


def other_evidence(day):
    if day.special_day:
        return True
    if approved_hourly_leave(day):
        return False
    has_request = day.detail_requests or day.request_type or day.request_description
    return bool(has_request or day.request_status or day.resolved_absence_cause) or (
        (day.justified_minutes or 0) > 0
    )


def inaz_has_diagnostics(day):
    states = (day.detail_status, day.stato)
    if any((value or "").strip().lower() in INAZ_ANOMALY_STATES for value in states):
        return True
    return bool(day.detail_anomalies or day.detail_error)


def inaz_regular(day):
    states = (day.detail_status, day.stato)
    return not inaz_has_diagnostics(day) and any(
        (value or "").strip().lower() in INAZ_REGULAR_STATES for value in states
    )


def only_missing_hours(day):
    anomalies = day.detail_anomalies
    if not day.detail_error and anomalies and all(map(is_missing_hours_anomaly, anomalies)):
        return True
    return day.operational_status == "blocking" and inaz_regular(day)


def punched_minutes(punches):
    if not punches or any(p.entry_time is None or p.exit_time is None for p in punches):
        return None
    total = 0
    for punch in punches:
        start = punch.entry_time.hour * 60 + punch.entry_time.minute
        end = punch.exit_time.hour * 60 + punch.exit_time.minute
        if end <= start:
            return None
        total += end - start
    return total


def time_accepted(day, worked, expected):
    recognized = day.operational_worked_minutes or 0
    if worked <= MIN_WORKED_MINUTES or not expected or expected <= 0:
        return False
    if (
        recognized <= MIN_WORKED_MINUTES
        or min(worked, expected) - recognized > MAX_UNRECOGNIZED_MINUTES
    ):
        return False
    return day.operational_status == "ok" or (
        day.operational_status == "blocking" and day.operational_missing_minutes > 0
    )


def hhmm(minutes):
    return f"{minutes // 60}:{minutes % 60:02d}"


def avventizio_hours_notice(day):
    """Return (label, inaz_anomaly) for an accepted avventizio day, else (None, False)."""
    if day.employment_relationship != "avventizio" or other_evidence(day):
        return None, False
    if not only_missing_hours(day):
        return None, False
    worked = punched_minutes(day.punches)
    expected = day.operational_expected_minutes
    if worked is None or not time_accepted(day, worked, expected):
        return None, False
    label = f"Personale avventizio · ore lavorate {hhmm(worked)} su {hhmm(expected)}"
    return label, inaz_has_diagnostics(day)


def record_hours_notice(record, quality, classification, detail):
    """Same notice for the dashboard, which works on records and quality instead of responses."""
    if employment_period_values(record).get("employment_relationship") != "avventizio":
        return None, False
    punches = (
        object_session(record)
        .scalars(select(PresenzeDailyPunch).where(PresenzeDailyPunch.daily_record_id == record.id))
        .all()
    )
    payload = record.raw_payload_json if isinstance(record.raw_payload_json, dict) else {}
    requests = {
        field: getattr(record, field, None) or getattr(parser, f"resolve_{field}")(payload)
        for field in (
            "request_type",
            "request_description",
            "request_status",
            "request_authorized_by",
        )
    }
    day = SimpleNamespace(
        **requests,
        employment_relationship="avventizio",
        special_day=getattr(classification, "special_day", None),
        resolved_absence_cause=normalized_daily_absence_cause(record),
        justified_minutes=record.justified_minutes,
        detail_requests=detail.get("requests") or [],
        detail_anomalies=detail.get("anomalies") or [],
        detail_error=detail.get("error"),
        detail_status=detail.get("status"),
        stato=record.stato,
        operational_status=quality.status,
        operational_expected_minutes=quality.expected_minutes,
        operational_worked_minutes=quality.worked_minutes,
        operational_missing_minutes=quality.missing_minutes,
        punches=punches,
    )
    return avventizio_hours_notice(day)


def accepted_review_kind(kind, record, quality, classification, detail):
    """The dashboard drops an anomaly that is only missing minutes of an avventizio."""
    if kind == "anomaly" and record_hours_notice(record, quality, classification, detail)[0]:
        return None
    return kind
