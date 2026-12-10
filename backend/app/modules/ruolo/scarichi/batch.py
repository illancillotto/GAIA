"""Drafts for many payers at once: GAIA proposes, the operator confirms.

For each payer only the selected years with an approved, non-zero share enter
the draft: in a private-only year the public payers are simply absent. The plan
changes nothing; the drafts are then created one by one through ``notices.create``.
"""

from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.ruolo.scarichi import notices, schemas
from app.modules.ruolo.scarichi.common import Conflict
from app.modules.ruolo.scarichi.models import ScarichiRun, ScarichiRunPayer


def _charged(db: Session, years: list[int]) -> dict[str, dict[int, ScarichiRunPayer]]:
    """Approved shares to request, by payer and year."""
    query = (
        select(ScarichiRun.year, ScarichiRunPayer)
        .join(ScarichiRun, ScarichiRun.id == ScarichiRunPayer.run_id)
        .where(
            ScarichiRun.year.in_(years),
            ScarichiRun.status == "approved",
            ScarichiRunPayer.amount > 0,
        )
    )
    found: dict[str, dict[int, ScarichiRunPayer]] = {}
    for year, row in db.execute(query):
        found.setdefault(row.tax_code, {})[year] = row
    return found


def _years(db: Session, tax_code: str, years: list[int]) -> tuple[list[int], list[str]]:
    """Years that can enter a draft and why the others cannot (hold, earlier request)."""
    usable, reasons = [], []
    for year in years:
        try:
            notices._payable(db, year, tax_code)
            usable.append(year)
        except Conflict as exc:
            reasons.append(str(exc))
    return usable, reasons


def _state(db: Session, tax_code: str, years: list[int], layout: str) -> tuple[str, str | None]:
    try:
        return (
            ("existing", None) if notices.existing(db, tax_code, years, layout) else ("new", None)
        )
    except Conflict as exc:
        return "conflict", str(exc)


def _drafts(db: Session, tax_code: str, rows: dict, years: list[int], layout: str) -> list[dict]:
    groups = [[year] for year in years] if layout == "separate" else [years]
    category = notices.category(db, tax_code, years)
    items = []
    for group in groups:
        state, reason = _state(db, tax_code, group, layout)
        total = sum((rows[year].amount for year in group), Decimal(0))
        items.append(
            {"years": group, "total": total, "state": state, "reason": reason, "category": category}
        )
    return items


def plan(db: Session, body: schemas.NoticePlanInput) -> dict:
    years = sorted(body.years)
    items, skipped = [], []
    for tax_code, rows in _charged(db, years).items():
        name = rows[max(rows)].name
        usable, reasons = _years(db, tax_code, sorted(rows))
        skipped += [{"tax_code": tax_code, "name": name, "reason": reason} for reason in reasons]
        if usable:
            drafts = _drafts(db, tax_code, rows, usable, body.layout)
            items += [{"tax_code": tax_code, "name": name, **draft} for draft in drafts]
    items.sort(key=lambda item: (item["name"].upper(), item["years"]))
    return {"years": years, "layout": body.layout, "items": items, "skipped": skipped}
