"""Catasto workers who swap a scheduled Saturday with a rest Saturday of the same month.

Decided on 9/12/2026 for the catasto_magazzino group only. A scheduled Saturday missed
without any request is paired with the nearest rest Saturday worked in the same month:
the worked rest Saturday counts as the scheduled one (ordinary hours up to its theory,
overtime only beyond), and the missed Saturday is no longer due. Both days stay under review
until INAZ records the schedule change. A rest Saturday worked without a missed one keeps
counting as overtime.
"""

from dataclasses import dataclass, replace
from datetime import date, timedelta

from sqlalchemy import select

from app.modules.presenze.models import (
    PRESENZE_CONTRACT_KIND_OPERAIO,
    PRESENZE_OPERAI_GROUP_CATASTO_MAGAZZINO,
    PresenzeCollaborator,
    PresenzeDailyPunch,
    PresenzeDailyRecord,
)
from app.modules.presenze.services.operai_schedule_policy import has_individual_saturday

REST_SATURDAY_CODES = frozenset({"SAB", "RIPTURN"})
SWAP_NOTE = "Sabato scambiato con il {partner}: registrare il cambio orario in INAZ"


@dataclass(frozen=True)
class SaturdaySwap:
    worked: bool
    partner: date


def pair_saturday_swaps(days):
    """Pair (collaborator_id, date, code, worked, justified) Saturdays within each month."""
    missed: dict[tuple, list[date]] = {}
    extra: dict[tuple, list[date]] = {}
    for collaborator_id, day, code, worked, justified in sorted(days, key=lambda item: item[1]):
        key = (collaborator_id, day.year, day.month)
        rest = (code or "").strip().upper() in REST_SATURDAY_CODES
        if rest and worked:
            extra.setdefault(key, []).append(day)
        elif not rest and not worked and not justified:
            missed.setdefault(key, []).append(day)
    swaps = {}
    for key, worked_days in extra.items():
        for worked_day, skipped in _nearest_pairs(worked_days, missed.get(key, [])):
            swaps[(key[0], skipped)] = SaturdaySwap(False, worked_day)
            swaps[(key[0], worked_day)] = SaturdaySwap(True, skipped)
    return swaps


def _nearest_pairs(worked_days, skipped_days):
    """Each worked rest Saturday takes the nearest missed one, the earlier one on a tie."""
    for worked_day in worked_days[: len(skipped_days)]:
        skipped = min(skipped_days, key=lambda day: (abs((day - worked_day).days), day))
        skipped_days.remove(skipped)
        yield worked_day, skipped


def load_saturday_swaps(db, collaborator_ids, date_from, date_to):
    from app.modules.presenze.services.operational_quality import complete_punch_minutes

    if not collaborator_ids:
        return {}
    catasto_ids = db.scalars(
        select(PresenzeCollaborator.id).where(
            PresenzeCollaborator.id.in_(collaborator_ids),
            PresenzeCollaborator.contract_kind == PRESENZE_CONTRACT_KIND_OPERAIO,
            PresenzeCollaborator.operai_group == PRESENZE_OPERAI_GROUP_CATASTO_MAGAZZINO,
        )
    ).all()
    if not catasto_ids:
        return {}
    month_end = (date_to.replace(day=28) + timedelta(days=4)).replace(day=1)
    records = [
        record
        for record in db.scalars(
            select(PresenzeDailyRecord).where(
                PresenzeDailyRecord.collaborator_id.in_(catasto_ids),
                PresenzeDailyRecord.work_date >= date_from.replace(day=1),
                PresenzeDailyRecord.work_date < month_end,
            )
        ).all()
        if record.work_date.weekday() == 5
    ]
    punches: dict = {}
    for punch in db.scalars(
        select(PresenzeDailyPunch)
        .where(PresenzeDailyPunch.daily_record_id.in_([record.id for record in records]))
        .order_by(PresenzeDailyPunch.sequence)
    ).all():
        punches.setdefault(punch.daily_record_id, []).append(punch)
    return pair_saturday_swaps(
        (
            record.collaborator_id,
            record.work_date,
            record.schedule_code,
            bool(complete_punch_minutes(punches.get(record.id, []))),
            bool(record.resolved_absence_cause),
        )
        for record in records
    )


def saturday_calendar(context, collaborator, record, template, rules, matched_rules):
    """The worked rest Saturday takes the calendar of the missed one, which loses it."""
    individual = has_individual_saturday(record, template, rules)
    swap = context.saturday_swaps.get((collaborator.id, record.work_date)) if context else None
    if swap is None or not individual:
        return individual, None, matched_rules
    if not swap.worked:
        return individual, swap, []
    from app.modules.presenze.services.schedule_engine import rule_matches_date

    return individual, swap, [rule for rule in rules if rule_matches_date(rule, swap.partner, holiday_day=False)]


def with_saturday_swap(swap, policy):
    return policy if swap is None else replace(policy, saturday_swap=swap)


def review_saturday_swap(quality, policy):
    swap = getattr(policy, "saturday_swap", None)
    if swap is None:
        return quality
    status = "in_analysis" if quality.status == "ok" else quality.status
    note = SWAP_NOTE.format(partner=swap.partner.strftime("%d/%m"))
    return replace(quality, status=status, notes=(*quality.notes, note))
