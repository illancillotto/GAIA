"""Whether INAZ itself says a day with full absence minutes is not a justified absence.

``absence_minutes`` counts every absence hour, including the "Assenza da Giustificare"
of a day without punches, and the import fills it from another field when INAZ reports
zero absence on a worked day. The day summary of the cartellino is authoritative: a day
that still has hours to justify, or that INAZ counts as worked, is not a justified absence.
"""

from __future__ import annotations

from typing import Any

from app.modules.presenze.services.parser import duration_to_minutes

_TO_JUSTIFY = "Assenza da Giustificare"
_WORKED = "Giorno Lavorato"


def inaz_denies_justified_absence(raw_payload: Any) -> bool:
    summary = raw_payload.get("detail_day_summary") if isinstance(raw_payload, dict) else None
    if not isinstance(summary, dict):
        return False
    to_justify = duration_to_minutes(str(summary.get(_TO_JUSTIFY) or "")) or 0
    return to_justify > 0 or _WORKED in summary


def full_justified_absence(record: Any) -> bool:
    """Absence minutes cover the theoretical day of the record and INAZ does not say otherwise."""
    teo = record.teo_minutes or 0
    if teo <= 0 or (record.absence_minutes or 0) < teo:
        return False
    return not inaz_denies_justified_absence(record.raw_payload_json)
