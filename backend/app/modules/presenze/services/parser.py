from __future__ import annotations

import json
import re
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from datetime import date, datetime, time
from typing import Any


def parse_portal_date(value: str | None) -> date | None:
    if not value:
        return None
    normalized = value.strip()
    if not normalized:
        return None
    return datetime.strptime(normalized, "%d/%m/%Y").date()


def parse_clock(value: str | None) -> time | None:
    if not value:
        return None
    normalized = value.strip()
    if not normalized:
        return None
    for fmt in ("%H:%M", "%H:%M:%S"):
        try:
            return datetime.strptime(normalized, fmt).time()
        except ValueError:
            continue
    return None


def duration_to_minutes(value: str | None) -> int | None:
    if not value:
        return None
    normalized = value.strip()
    if not normalized:
        return None
    if ":" not in normalized:
        decimal_value = normalized.replace(" ", "")
        if "," in decimal_value and "." in decimal_value:
            decimal_value = decimal_value.replace(".", "").replace(",", ".")
        elif "," in decimal_value:
            decimal_value = decimal_value.replace(",", ".")
        return int(float(decimal_value))
    sign = -1 if normalized.startswith("-") else 1
    unsigned = normalized.lstrip("+-")
    hours, minutes = unsigned.split(":", 1)
    return sign * (int(hours) * 60 + int(minutes))


def normalize_portal_text(value: object | None) -> str | None:
    if value is None:
        return None
    text = " ".join(str(value).strip().split())
    return text or None


def normalize_portal_key(value: object | None) -> str:
    normalized = normalize_portal_text(value)
    return (normalized or "").casefold()


def _normalized_text_map(value: object) -> dict[str, str]:
    if not isinstance(value, dict):
        return {}
    return {
        normalize_portal_text(key) or "": normalize_portal_text(item) or ""
        for key, item in value.items()
        if normalize_portal_text(key) and normalize_portal_text(item)
    }


def _normalized_text_row(item: dict[Any, Any]) -> dict[str, str]:
    return {str(key): normalize_portal_text(value) or "" for key, value in item.items() if normalize_portal_text(value)}


def _detail_dict_items(daily_row: dict[str, Any], key: str) -> list[dict[str, Any]]:
    return [item for item in (daily_row.get(key) or []) if isinstance(item, dict)]


# Per-batch memo of extract_detail_payload, keyed by the identity of the raw payload.
# Each entry keeps the raw dict alive, so an id cannot be reused while the batch runs.
_DETAIL_PAYLOAD_CACHE: ContextVar[dict[int, tuple[dict[str, Any], dict[str, Any]]] | None] = ContextVar(
    "presenze_detail_payload_cache", default=None
)


@contextmanager
def detail_payload_cache() -> Iterator[None]:
    """Parse each raw payload once inside a read-only batch; raw dicts must not change meanwhile."""
    if _DETAIL_PAYLOAD_CACHE.get() is not None:
        yield
        return
    token = _DETAIL_PAYLOAD_CACHE.set({})
    try:
        yield
    finally:
        _DETAIL_PAYLOAD_CACHE.reset(token)


def extract_detail_payload(daily_row: dict[str, Any]) -> dict[str, Any]:
    cache = _DETAIL_PAYLOAD_CACHE.get()
    return _build_detail_payload(daily_row) if cache is None else _cached_detail_payload(cache, daily_row)


def _cached_detail_payload(
    cache: dict[int, tuple[dict[str, Any], dict[str, Any]]], daily_row: dict[str, Any]
) -> dict[str, Any]:
    key = id(daily_row)
    _, detail = cache.get(key) or cache.setdefault(key, (daily_row, _build_detail_payload(daily_row)))
    # Callers may edit the result (e.g. filter "anomalies"): hand out a fresh container each time.
    return {name: _copy_detail_value(value) for name, value in detail.items()}


def _copy_detail_value(value: Any) -> Any:
    if isinstance(value, dict):
        return dict(value)
    if isinstance(value, list):
        return [dict(item) for item in value]
    return value


def _build_detail_payload(daily_row: dict[str, Any]) -> dict[str, Any]:
    return {
        "title": normalize_portal_text(daily_row.get("detail_title")),
        "status": normalize_portal_text(daily_row.get("detail_status")),
        "programmed_schedule": normalize_portal_text(daily_row.get("detail_programmed_schedule")),
        "effective_schedule": normalize_portal_text(daily_row.get("detail_effective_schedule")),
        "time_slots": normalize_portal_text(daily_row.get("detail_time_slots")),
        "schedule_type": normalize_portal_text(daily_row.get("detail_schedule_type")),
        "theoretical_hours": normalize_portal_text(daily_row.get("detail_theoretical_hours")),
        "absence_hours": normalize_portal_text(daily_row.get("detail_absence_hours")),
        "day_summary": _normalized_text_map(daily_row.get("detail_day_summary")),
        "day_totals": _normalized_text_map(daily_row.get("detail_day_totals")),
        "requests": [_normalized_text_row(item) for item in _detail_dict_items(daily_row, "detail_requests")],
        "anomalies": [_normalized_text_row(item) for item in _detail_dict_items(daily_row, "detail_anomalies")],
        "punch_rows": [_normalize_detail_punch_row(item) for item in _detail_dict_items(daily_row, "detail_punch_rows")],
        "text": normalize_portal_text(daily_row.get("detail_text")),
        "error": normalize_portal_text(daily_row.get("detail_error")),
    }


def _first_present_alias(normalized: dict[str, str], aliases: tuple[str, ...]) -> str | None:
    for alias in aliases:
        if alias in normalized:
            return normalized[alias]
    return None


def _normalize_detail_punch_row(item: dict[str, Any]) -> dict[str, str]:
    normalized = _normalized_text_row(item)
    # Values are non-empty, so the first present alias wins; re-setting an existing canonical key is a no-op.
    time_value = _first_present_alias(normalized, ("Ora", "ora", "Orario", "orario", "col_1"))
    direction = _first_present_alias(normalized, ("EU", "eu", "Verso", "verso", "col_2"))
    terminal_label = _first_present_alias(normalized, ("Term", "term", "kterminali", "Kterminali", "col_4"))
    if time_value:
        normalized["Ora"] = time_value
    if direction:
        normalized["EU"] = direction
    if terminal_label:
        normalized["Term"] = terminal_label
    return normalized


def parse_schedule_code_from_detail(value: str | None) -> str | None:
    normalized = normalize_portal_text(value)
    if not normalized:
        return None
    return normalized.split(" - ", 1)[0].strip() or None


def minutes_from_detail_maps(daily_row: dict[str, Any], *aliases: str) -> int | None:
    keys = {alias.casefold() for alias in aliases}
    detail = extract_detail_payload(daily_row)
    for source in (detail["day_summary"], detail["day_totals"]):
        for key, value in source.items():
            if normalize_portal_key(key) in keys:
                return duration_to_minutes(value)
    return None


def resolve_teo_minutes(daily_row: dict[str, Any]) -> int | None:
    return (
        minutes_from_detail_maps(daily_row, "Ore teoriche", "CARTELLINO Gruppo Ore Teoriche")
        or duration_to_minutes(normalize_portal_text(daily_row.get("detail_theoretical_hours")))
        or duration_to_minutes(daily_row.get("teo"))
    )


def resolve_ordinary_minutes(daily_row: dict[str, Any]) -> int | None:
    return minutes_from_detail_maps(daily_row, "Ore Ordinarie", "CARTELLINO Gruppo Ore Ordinarie") or duration_to_minutes(
        daily_row.get("ordinary")
    )


def resolve_absence_minutes(daily_row: dict[str, Any]) -> int | None:
    return (
        minutes_from_detail_maps(daily_row, "Ore Assenza", "CARTELLINO Gruppo Ore Assenza")
        or duration_to_minutes(normalize_portal_text(daily_row.get("detail_absence_hours")))
        or duration_to_minutes(daily_row.get("absence"))
    )


def resolve_justified_minutes(daily_row: dict[str, Any]) -> int | None:
    return minutes_from_detail_maps(
        daily_row,
        "Ore Assenza Giustificate",
        "CARTELLINO Gruppo Ore Assenza Giustificate",
        "Assenza Giustificata",
    ) or duration_to_minutes(daily_row.get("justified"))


def resolve_maggiorazione_minutes(daily_row: dict[str, Any]) -> int | None:
    return minutes_from_detail_maps(
        daily_row,
        "Ore Maggiorazione",
        "CARTELLINO Gruppo Ore Maggiorazione",
    ) or duration_to_minutes(daily_row.get("maggiorazione"))


def resolve_mpe_minutes(daily_row: dict[str, Any]) -> int | None:
    return minutes_from_detail_maps(
        daily_row,
        "Ore Maggior Presenza",
        "CARTELLINO Gruppo Ore Maggior Presenza",
        "Extra orario",
    ) or duration_to_minutes(daily_row.get("mpe"))


def resolve_straordinario_minutes(daily_row: dict[str, Any]) -> int | None:
    return minutes_from_detail_maps(
        daily_row,
        "Ore Straordinario",
        "CARTELLINO Gruppo Ore Straordinario",
    ) or duration_to_minutes(daily_row.get("straordinario"))


def resolve_trasferta_minutes(daily_row: dict[str, Any]) -> int | None:
    return minutes_from_detail_maps(
        daily_row,
        "Ore Trasferta",
        "N. Ore Trasferta",
        "Trasferta",
        "CARTELLINO Gruppo Ore Trasferta",
    ) or duration_to_minutes(daily_row.get("trasferta"))


def resolve_trasferta_montano(daily_row: dict[str, Any]) -> bool:
    detail = extract_detail_payload(daily_row)
    texts: list[str] = []
    texts.extend(detail["day_summary"].keys())
    texts.extend(detail["day_summary"].values())
    texts.extend(detail["day_totals"].keys())
    texts.extend(detail["day_totals"].values())
    texts.extend(
        filter(
            None,
            (
                normalize_portal_text(daily_row.get("evidenze")),
                detail["status"],
                detail["text"],
            ),
        )
    )
    for request in detail["requests"]:
        texts.extend(request.values())
    for value in texts:
        normalized = normalize_portal_key(value)
        if "comune montano" in normalized or "montano" in normalized:
            return True
    return False


def resolve_schedule_code(daily_row: dict[str, Any]) -> str | None:
    return normalize_portal_text(daily_row.get("schedule_code")) or parse_schedule_code_from_detail(
        daily_row.get("detail_programmed_schedule")
    )


def resolve_stato(daily_row: dict[str, Any]) -> str | None:
    return normalize_portal_text(daily_row.get("detail_status")) or normalize_portal_text(daily_row.get("stato"))


def resolve_evidenze(daily_row: dict[str, Any]) -> str | None:
    explicit = normalize_portal_text(daily_row.get("evidenze"))
    if explicit:
        return explicit
    detail = extract_detail_payload(daily_row)
    labels: list[str] = []
    for anomaly in detail["anomalies"]:
        value = normalize_portal_text(anomaly.get("Anomalia giornata") or anomaly.get("col_1"))
        if value:
            labels.append(value)
    for request in detail["requests"]:
        value = normalize_portal_text(request.get("Descrizione") or request.get("Tipo") or request.get("col_2"))
        if value:
            labels.append(value)
    if not labels:
        return None
    return " | ".join(dict.fromkeys(labels))


def _first_request_row(daily_row: dict[str, Any]) -> dict[str, str] | None:
    detail = extract_detail_payload(daily_row)
    for item in detail["requests"]:
        if item:
            return item
    return None


def _absence_request_row(daily_row: dict[str, Any]) -> dict[str, str] | None:
    from app.modules.presenze.services.union_requests import absence_request_row

    return absence_request_row(extract_detail_payload(daily_row)["requests"])


def _request_value(request: dict[str, str] | None, *aliases: str) -> str | None:
    if not request:
        return None
    alias_set = {alias.casefold().replace(" ", "") for alias in aliases}
    for key, value in request.items():
        normalized_key = normalize_portal_key(key).replace(" ", "")
        if normalized_key in alias_set:
            normalized_value = normalize_portal_text(value)
            if normalized_value:
                return normalized_value
    return None


def resolve_request_type(daily_row: dict[str, Any]) -> str | None:
    request = _first_request_row(daily_row)
    return _request_value(request, "Tipo", "type", "DescCausale", "col_2")


def resolve_request_description(daily_row: dict[str, Any]) -> str | None:
    request = _first_request_row(daily_row)
    return _request_value(request, "Descrizione", "Description", "KEvento", "col_3") or _request_value(
        request, "Tipo", "type", "DescCausale", "col_2"
    )


def resolve_request_status(daily_row: dict[str, Any]) -> str | None:
    request = _first_request_row(daily_row)
    return _request_value(request, "Stato", "Status", "col_8")


def resolve_request_authorized_by(daily_row: dict[str, Any]) -> str | None:
    request = _first_request_row(daily_row)
    return _request_value(request, "Autorizzato da", "Autorizzatoda", "Authorizedby", "Author", "col_9")


def resolve_request_code(daily_row: dict[str, Any]) -> str | None:
    from app.modules.presenze.services.inaz_absences import inaz_event_code

    request = _absence_request_row(daily_row)
    return inaz_event_code(_request_value(request, "KEvento", "event_code", "codicecausale", "Codice", "col_3"))


def resolve_absence_cause(daily_row: dict[str, Any]) -> str | None:
    from app.modules.presenze.services.inaz_absences import normalized_absence_cause

    return normalized_absence_cause(resolve_request_code(daily_row), _absence_description(daily_row), resolve_evidenze(daily_row))


def _absence_description(daily_row: dict[str, Any]) -> str | None:
    """The absence found after other requests names the cause, not the first request."""
    absence = _request_value(_absence_request_row(daily_row), "KEvento", "Descrizione", "Description", "col_3")
    return absence or resolve_request_description(daily_row)


def effective_cause(record: Any) -> str | None:
    """Stored cause, unless the payload proves a union leave not yet re-imported."""
    raw = getattr(record, "raw_payload_json", None)
    imported = resolve_absence_cause(raw) if isinstance(raw, dict) else None
    return imported if imported == "permesso_sindacale" else record.resolved_absence_cause


def detail_indicates_special_day(daily_row: dict[str, Any]) -> bool:
    detail = extract_detail_payload(daily_row)
    special_labels = {
        "festivita goduta",
        "festività goduta",
        "riposo goduto",
        "riposo compensativo",
    }
    for key in detail["day_summary"]:
        if normalize_portal_key(key) in special_labels:
            return True
    return False


def detail_indicates_recovery_usage(daily_row: dict[str, Any]) -> bool:
    detail = extract_detail_payload(daily_row)
    markers = (
        "riposo compensativo",
        "riposo goduto",
        "giornata di recupero",
        "recupero",
    )
    texts: list[str] = []
    texts.extend(detail["day_summary"].keys())
    texts.extend(detail["day_summary"].values())
    texts.extend(detail["day_totals"].keys())
    texts.extend(detail["day_totals"].values())
    texts.extend(
        filter(
            None,
            (
                detail["status"],
                detail["text"],
            ),
        )
    )
    for request in detail["requests"]:
        texts.extend(request.values())
    for value in texts:
        normalized = normalize_portal_key(value)
        if normalized and any(marker in normalized for marker in markers):
            return True
    return False


def detail_has_authoritative_classification(daily_row: dict[str, Any]) -> bool:
    detail = extract_detail_payload(daily_row)
    if detail["day_summary"] or detail["day_totals"]:
        return True
    return any(
        (
            detail["status"],
            detail["programmed_schedule"],
            detail["effective_schedule"],
            detail["time_slots"],
            detail["theoretical_hours"],
            detail["absence_hours"],
        )
    )


def extract_punch_terminal_labels(daily_row: dict[str, Any]) -> list[dict[str, str]]:
    detail = extract_detail_payload(daily_row)
    # _normalize_detail_punch_row already fills Ora/EU/Term from every alias with normalized, non-empty values.
    extracted = [
        {"time": row["Ora"], "direction": row["EU"], "terminal_label": row["Term"]}
        for row in detail["punch_rows"]
        if "Ora" in row and "EU" in row and "Term" in row
    ]
    if extracted:
        return extracted

    detail_text = detail["text"]
    if not detail_text:
        return []
    match = re.search(r"Timbrature\s+.+?(?=(?:Anomalie|Riepilogo Giornata|Totali Giornata|Richieste)\b)", detail_text, re.IGNORECASE)
    if not match:
        return []
    pattern = re.compile(
        r"(?P<time>\d{2}:\d{2})\s+(?P<direction>[EU])\s+\S+\s+(?P<terminal>.+?)\s+\d{2}:\d{2}(?=\s+\d{2}:\d{2}\s+[EU]\s+\S+|\s*$)",
        re.IGNORECASE,
    )
    # detail_text is normalized (single spaces, no edge whitespace), so every terminal group is non-empty and normalized.
    return [
        {
            "time": item.group("time"),
            "direction": item.group("direction").upper(),
            "terminal_label": item.group("terminal"),
        }
        for item in pattern.finditer(match.group(0))
    ]


@dataclass
class ParsedCollaboratorPayload:
    collaborator: dict[str, Any]
    company_label: str | None
    period_start: date
    period_end: date
    daily_rows: list[dict[str, Any]]
    summary_rows: list[dict[str, Any]]


@dataclass
class ParsedImportPayload:
    period_start: date
    period_end: date
    collaborators: list[ParsedCollaboratorPayload]
    errors: list[str]


def load_json_payload(content: bytes) -> dict[str, Any]:
    payload = json.loads(content.decode("utf-8"))
    if not isinstance(payload, dict):
        raise ValueError("Unsupported JSON payload")
    return payload


def _dict_rows(item: dict[str, Any], key: str) -> list[dict[str, Any]]:
    return [row for row in item.get(key, []) if isinstance(row, dict)]


def _parse_collaborator_payload(item: dict[str, Any], period_start: date, period_end: date) -> ParsedCollaboratorPayload:
    collaborator = item["collaborator"]
    if not collaborator.get("employee_code"):
        raise ValueError("missing employee_code")
    collaborator_period_start = parse_portal_date(item.get("period_start")) or period_start
    collaborator_period_end = parse_portal_date(item.get("period_end")) or period_end
    return ParsedCollaboratorPayload(
        collaborator=collaborator,
        company_label=item.get("company_label"),
        period_start=collaborator_period_start,
        period_end=collaborator_period_end,
        daily_rows=_dict_rows(item, "daily_rows"),
        summary_rows=_dict_rows(item, "summary_rows"),
    )


def parse_import_payload(payload: dict[str, Any]) -> ParsedImportPayload:
    period_start = parse_portal_date(payload.get("period_start"))
    period_end = parse_portal_date(payload.get("period_end"))
    if period_start is None or period_end is None:
        raise ValueError("Payload missing period_start/period_end")

    collaborators: list[ParsedCollaboratorPayload] = []
    errors: list[str] = []
    for index, item in enumerate(payload.get("employees", []), start=1):
        try:
            collaborators.append(_parse_collaborator_payload(item, period_start, period_end))
        except Exception as exc:
            errors.append(f"employee {index}: {exc}")

    return ParsedImportPayload(
        period_start=period_start,
        period_end=period_end,
        collaborators=collaborators,
        errors=errors,
    )
