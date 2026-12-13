"""Calculation versions: simulate, calculate, compare, approve and look across years."""

import json
from decimal import Decimal
from hashlib import sha256
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.ruolo.scarichi import engine
from app.modules.ruolo.scarichi.common import Conflict, audit, fields, lock_year, require
from app.modules.ruolo.scarichi.models import (
    ScarichiArea,
    ScarichiImport,
    ScarichiIndex,
    ScarichiNotice,
    ScarichiNoticePosition,
    ScarichiPayer,
    ScarichiRun,
    ScarichiRunPayer,
    ScarichiYear,
)
from app.modules.ruolo.scarichi.years import RUN_FIELDS, summary

RECIPIENT = ("pec", "address", "city", "cap", "province")


def _inputs(db: Session, year: int):
    indexes = {"category": {}, "basin": {}}
    for row in db.scalars(select(ScarichiIndex).where(ScarichiIndex.year == year)):
        indexes[row.kind][row.code] = row.value
    rows = db.scalars(select(ScarichiArea).where(ScarichiArea.year == year)).all()
    areas = [
        engine.AreaInput(
            key=str(row.lineage_id),
            tax_code=row.tax_code,
            category=row.category,
            basin=row.basin,
            surface=row.surface,
            details={
                **row.references,
                **fields(row, "name", "municipality", "provenance", "source_row"),
            },
        )
        for row in rows
        if row.excluded_reason is None
    ]
    return indexes, areas, rows


def _allocate(db: Session, year: int, amount: Decimal | None):
    indexes, areas, rows = _inputs(db, year)
    try:
        result = engine.allocate(amount, indexes["category"], indexes["basin"], areas)
    except engine.AllocationError as exc:
        raise Conflict(f"Annualità {year}: {exc}") from exc
    return result, indexes, rows


def _classes(db: Session, year: int) -> dict[str, tuple[str, bool | None, str | None]]:
    query = select(
        ScarichiPayer.tax_code, ScarichiPayer.name, ScarichiPayer.private, ScarichiPayer.category
    )
    return {code: rest for code, *rest in db.execute(query.where(ScarichiPayer.year == year))}


def _charged(db: Session, record: ScarichiYear, result) -> tuple[list, str, Decimal]:
    """A private-only year allocates over everyone and charges the private payers only."""
    charged, digest = result.payers, result.input_hash
    if record.scope == "private":
        classes = _classes(db, record.year)
        unknown = sum(classes.get(p.tax_code, ("", None, None))[1] is None for p in result.payers)
        if unknown:
            raise Conflict(f"Annualità {record.year}: {unknown} contribuenti da classificare")
        charged = [payer for payer in result.payers if classes[payer.tax_code][1]]
        payload = [digest, "private", [payer.tax_code for payer in charged]]
        digest = sha256(json.dumps(payload).encode()).hexdigest()
    return charged, digest, sum((payer.amount for payer in charged), Decimal(0))


def _preview_rows(classes: dict, payers: list) -> list[dict]:
    rows = []
    for payer in payers:
        name, private, category = classes.get(payer.tax_code, (payer.tax_code, None, None))
        rows.append(
            {
                "name": name,
                "private": private,
                "category": category,
                **fields(payer, "tax_code", "surface", "weighted", "amount"),
            }
        )
    return rows


def _preview_charge(scope: str, rows: list[dict]) -> dict:
    """What the year would charge, and how many payers still wait for a decision."""
    private = scope == "private"
    charged = (Decimal(row["amount"]) for row in rows if not private or row["private"])
    unclassified = sum(row["private"] is None for row in rows) if private else 0
    return {"charged": str(sum(charged, Decimal(0))), "unclassified": unclassified}


def simulate(db: Session, year: int, amount: Decimal | None) -> dict:
    """Nothing is stored: a what-if has no administrative effect."""
    record = require(db, ScarichiYear, year, "Annualità")
    result, _, _ = _allocate(db, year, amount or record.amount)
    rows = _preview_rows(_classes(db, year), result.payers)
    return {
        "year": year,
        "scope": record.scope,
        **fields(result, "amount", "weighted_total", "allocated", "residual", "coefficient"),
        **_preview_charge(record.scope, rows),
        "payers": rows,
    }


def _anomalies(result, rows, payers) -> list[dict]:
    found = []
    if result.residual:
        found.append(
            {"code": "residual", "message": f"Residuo di arrotondamento {result.residual}"}
        )
    for label, total in (
        ("superfici non verificate", sum(not row.verified for row in rows)),
        ("superfici escluse", sum(row.excluded_reason is not None for row in rows)),
        ("contribuenti senza PEC", sum(not payer.pec for payer in payers)),
        ("contribuenti non collegati alle Utenze", sum(not p.subject_id for p in payers)),
    ):
        if total:
            found.append({"code": label.replace(" ", "_"), "message": f"{total} {label}"})
    return found


def _reconcile(db: Session, year: int, result) -> dict | None:
    """Compare with the amounts computed by the office workbook, when one was imported."""
    source = db.scalar(
        select(ScarichiImport).where(
            ScarichiImport.year == year, ScarichiImport.status == "confirmed"
        )
    )
    if source is None:
        return None
    expected = {
        code: Decimal(value).quantize(engine.CENT, engine.ROUND_HALF_UP)
        for code, value in source.parsed["expected"].items()
    }
    actual = {payer.tax_code: payer.amount for payer in result.payers}
    return {
        "import_id": str(source.id),
        "expected_total": str(sum(expected.values())),
        "compared": len(expected),
        "differences": [
            {
                "tax_code": code,
                "expected": str(expected.get(code, 0)),
                "amount": str(actual.get(code, 0)),
            }
            for code in sorted(expected.keys() | actual.keys())
            if expected.get(code) != actual.get(code)
        ],
    }


def calculate(db: Session, year: int, note: str | None, actor_id: int) -> dict:
    record = lock_year(db, year)
    result, indexes, rows = _allocate(db, year, record.amount)
    charged, digest, allocated = _charged(db, record, result)
    latest = db.scalar(
        select(ScarichiRun)
        .where(ScarichiRun.year == year)
        .order_by(ScarichiRun.version.desc())
        .limit(1)
    )
    payers = {
        payer.tax_code: payer
        for payer in db.scalars(select(ScarichiPayer).where(ScarichiPayer.year == year))
    }
    missing = sorted({payer.tax_code for payer in result.payers} - payers.keys())
    if missing:
        raise Conflict(f"Contribuenti assenti nel {year}: {', '.join(missing)}")
    run = ScarichiRun(
        year=year,
        version=latest.version + 1 if latest else 1,
        status="calculated",
        rules_version=engine.RULES_VERSION,
        input_hash=digest,
        amount=result.amount,
        weighted_total=result.weighted_total,
        allocated=allocated,
        inputs={
            "scope": record.scope,
            "uncharged": engine.number(result.allocated - allocated),
            "amount_source": record.amount_source,
            "act_reference": record.act_reference,
            "indexes": {
                kind: {code: engine.number(value) for code, value in values.items()}
                for kind, values in indexes.items()
            },
        },
        anomalies=_anomalies(result, rows, [payers[p.tax_code] for p in charged]),
        reconciliation=_reconcile(db, year, result),
        note=note,
        actor_id=actor_id,
    )
    db.add(run)
    db.flush()
    _add_payers(db, run, charged, payers)
    audit(db, actor_id, "calculate", f"run:{run.id}", year=year, after={"version": run.version})
    return fields(run, *RUN_FIELDS)


def _add_payers(db: Session, run: ScarichiRun, charged: list, payers: dict) -> None:
    """Each charged payer with the recipient data known when the run was calculated."""
    for payer in charged:
        current = payers[payer.tax_code]
        db.add(
            ScarichiRunPayer(
                run_id=run.id,
                name=current.name,
                recipient=fields(current, *RECIPIENT),
                tax_code=payer.tax_code,
                surface=payer.surface,
                weighted=payer.weighted,
                amount=payer.amount,
                lines=payer.lines,
            )
        )
    db.flush()


def _totals(run: ScarichiRun) -> dict:
    """The part of public payers in a private-only year is neither charged nor residual."""
    uncharged = Decimal(run.inputs.get("uncharged", "0"))
    return {
        "uncharged": engine.number(uncharged),
        "residual": str(run.amount - run.allocated - uncharged),
        "coefficient": str(engine.coefficient(run.amount, run.weighted_total)),
    }


def get(db: Session, run_id: UUID) -> dict:
    run = require(db, ScarichiRun, run_id, "Riparto")
    return {
        **fields(run, *RUN_FIELDS, "inputs"),
        **_totals(run),
        "payers": _run_payers(db, run),
    }


def _run_payers(db: Session, run: ScarichiRun) -> list[dict]:
    """Charged payers with the category decided for them, which picks the notice text."""
    kinds = {code: kind for code, (_, _, kind) in _classes(db, run.year).items()}
    names = ("tax_code", "name", "surface", "weighted", "amount")
    return [
        {**fields(payer, *names), "category": kinds.get(payer.tax_code)}
        for payer in payer_rows(db, run.id)
    ]


def payer_rows(db: Session, run_id: UUID):
    query = select(ScarichiRunPayer).where(ScarichiRunPayer.run_id == run_id)
    return db.scalars(query.order_by(ScarichiRunPayer.name, ScarichiRunPayer.tax_code)).all()


def lines(db: Session, run_id: UUID, tax_code: str) -> dict:
    payer = require(db, ScarichiRunPayer, (run_id, tax_code), "Contribuente del riparto")
    return fields(payer, "tax_code", "name", "surface", "weighted", "amount", "recipient", "lines")


def approve(db: Session, run_id: UUID, reason: str, actor_id: int) -> dict:
    """Technical approval of a calculation. It does not authorize notices."""
    run = require(db, ScarichiRun, run_id, "Riparto")
    year = lock_year(db, run.year)
    db.refresh(run)
    if run.status != "calculated":
        raise Conflict("Solo un riparto calcolato può essere approvato")
    if not year.act_reference or not year.amount_source:
        raise Conflict("Indicare fonte dell'importo e atto di riferimento prima di approvare")
    if summary(db, run.year)["unverified"]:
        raise Conflict("Superfici o indici ancora da verificare")
    current, _, _ = _allocate(db, run.year, year.amount)
    if _charged(db, year, current)[1] != run.input_hash:
        raise Conflict("I dati dell'annualità sono cambiati: ricalcolare il riparto")
    for previous in db.scalars(
        select(ScarichiRun).where(ScarichiRun.year == run.year, ScarichiRun.status == "approved")
    ):
        previous.status = "superseded"
    run.status = "approved"
    audit(db, actor_id, "approve", f"run:{run.id}", year=run.year, reason=reason)
    db.flush()
    return fields(run, *RUN_FIELDS)


def _difference(after, before, threshold: Decimal) -> dict:
    known = after or before
    amount, previous = (payer.amount if payer else Decimal(0) for payer in (after, before))
    surface, earlier = (payer.surface if payer else Decimal(0) for payer in (after, before))
    variation = (amount - previous) * 100 / previous if previous else None
    return {
        **fields(known, "tax_code", "name"),
        "amount": str(amount),
        "previous": str(previous),
        "difference": str(amount - previous),
        "surface_difference": str(surface - earlier),
        "variation": None if variation is None else str(round(variation, 2)),
        "flagged": variation is None or abs(variation) > threshold,
    }


def compare(db: Session, run_id: UUID, other_id: UUID, threshold: Decimal) -> dict:
    """Payer differences between two versions or two years; threshold is a percentage."""
    for identity in (run_id, other_id):
        require(db, ScarichiRun, identity, "Riparto")
    new, old = ({p.tax_code: p for p in payer_rows(db, key)} for key in (run_id, other_id))
    codes = sorted(new.keys() | old.keys())
    rows = [_difference(new.get(code), old.get(code), threshold) for code in codes]
    return {"items": rows, "flagged": sum(row["flagged"] for row in rows)}


def matrix(db: Session, tax_code: str | None = None) -> dict:
    """Payers by years, with as many columns as there are years."""
    years = db.scalars(select(ScarichiYear.year).order_by(ScarichiYear.year)).all()
    rows: dict[str, dict] = {}
    query = select(ScarichiPayer).order_by(ScarichiPayer.year)
    if tax_code:
        query = query.where(ScarichiPayer.tax_code == tax_code)
    for payer in db.scalars(query):
        row = rows.setdefault(
            payer.tax_code, {"tax_code": payer.tax_code, "subject_id": None, "years": {}}
        )
        row["name"] = payer.name
        row["subject_id"] = fields(payer, "subject_id")["subject_id"] or row["subject_id"]
        row["years"][payer.year] = {
            **fields(payer, "hold_reason", "requested_amount", "requested_reference"),
            "amount": None,
            "run_id": None,
            "notice": None,
        }
    _add_amounts(db, rows)
    _add_notices(db, rows)
    for row in rows.values():
        amounts = [Decimal(cell["amount"]) for cell in row["years"].values() if cell["amount"]]
        row["total"] = str(sum(amounts, Decimal(0)))
    return {"years": list(years), "items": sorted(rows.values(), key=lambda row: row["name"])}


def _add_amounts(db: Session, rows: dict) -> None:
    query = (
        select(ScarichiRun.year, ScarichiRun.id, ScarichiRunPayer.tax_code, ScarichiRunPayer.amount)
        .join(ScarichiRunPayer, ScarichiRunPayer.run_id == ScarichiRun.id)
        .where(ScarichiRun.status == "approved", ScarichiRunPayer.tax_code.in_(rows))
    )
    for year, run_id, code, amount in db.execute(query):
        rows[code]["years"][year].update(amount=str(amount), run_id=str(run_id))


def _add_notices(db: Session, rows: dict) -> None:
    query = (
        select(ScarichiNoticePosition, ScarichiNotice)
        .join(ScarichiNotice, ScarichiNotice.id == ScarichiNoticePosition.notice_id)
        .where(ScarichiNoticePosition.active_key.is_not(None), ScarichiNotice.tax_code.in_(rows))
    )
    for position, notice in db.execute(query):
        cell = rows[notice.tax_code]["years"][position.year]
        cell["notice"] = {
            **fields(notice, "id", "status", "protocol_reference"),
            "amount": str(position.amount),
            # A later approved revision changed the debt: cancel and reissue.
            "outdated": str(position.run_id) != cell["run_id"],
        }


def position(db: Session, subject_id: UUID) -> dict:
    """All years of one registry subject."""
    codes = db.scalars(
        select(func.distinct(ScarichiPayer.tax_code)).where(ScarichiPayer.subject_id == subject_id)
    ).all()
    items = [item for code in codes for item in matrix(db, code)["items"]]
    for item in items:
        cells = item.pop("years")
        item["positions"] = [{"year": year, **cell} for year, cell in cells.items()]
    return {"items": items}
