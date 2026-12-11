"""Elenco Excel della prova: ogni modifica prima e dopo, esclusi e controlli."""

from collections import Counter, defaultdict
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Font
from openpyxl.utils import get_column_letter
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.ruolo.models import RuoloAvviso, RuoloTributiReminderBatchItem
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem
from app.modules.ruolo.recupero_incass.collections import CollectedChange, moved_collections
from app.modules.ruolo.recupero_incass.plan import (
    BREAKDOWN,
    BREAKDOWN_FIELDS,
    NEW,
    UPDATE,
    Change,
    Plan,
    cnc,
)
from app.modules.ruolo.recupero_incass.workbook import AMOUNTS

IDENTITY = ["Avviso", "Anno", "Codice fiscale", "Intestatario"]


@dataclass(frozen=True)
class ReminderImpact:
    sollecito: str
    avviso: str
    anno: str
    residuo_prima: str
    residuo_dopo: str
    poste: str


def _updated_roles(db: Session, plan: Plan) -> dict[str, Change]:
    updates = {
        cnc(change.avviso): change
        for change in (*plan.changes, *plan.held)
        if change.kind == UPDATE
    }
    rows = db.execute(
        select(RuoloAvviso.id, RuoloAvviso.codice_cnc).where(RuoloAvviso.codice_cnc.in_(updates))
    )
    return {str(avviso_id): updates[number] for avviso_id, number in rows}


def _poste_statuses(db: Session) -> dict[object, set[str]]:
    posted = defaultdict(set)
    for item_id, status in db.execute(
        select(PosteDispatchItem.batch_item_id, PosteDispatchItem.status)
    ):
        posted[item_id].add(status)
    return posted


def reminder_impacts(db: Session, plan: Plan) -> list[ReminderImpact]:
    roles, posted = _updated_roles(db, plan), _poste_statuses(db)
    item = RuoloTributiReminderBatchItem
    rows = db.execute(
        select(item.id, item.avviso_ids_json, item.payload_json)
        .where(item.status == "generated")
        .order_by(item.created_at)
    )
    return [
        _reminder_impact(payload, roles[avviso_id], posted[item_id])
        for item_id, avviso_ids, payload in rows
        for avviso_id in map(str, avviso_ids or [])
        if avviso_id in roles
    ]


def _reminder_impact(payload: dict | None, change: Change, statuses: set[str]) -> ReminderImpact:
    return ReminderImpact(
        sollecito=str((payload or {}).get("notice_number") or ""),
        avviso=change.avviso,
        anno=change.anno,
        residuo_prima=change.before["importo_residuo"] or "0",
        residuo_dopo=change.after["importo_residuo"],
        poste=", ".join(sorted(statuses)) or "non in Poste",
    )


def _identity(item) -> list[str]:
    return [item.avviso, item.anno, item.codice_fiscale, item.nominativo]


def _number(value: str | None) -> Decimal | None:
    return Decimal(value) if value else None


def _state_columns() -> list[tuple[str, str]]:
    return [(name, header) for header, name in AMOUNTS.items()]


def _update_row(change: Change) -> list[object]:
    cells = [
        _number(state.get(name))
        for name, _ in _state_columns()
        for state in (change.before, change.after)
    ]
    texts = [
        state.get(name)
        for name in ("stato_label", "data_pagamento")
        for state in (change.before, change.after)
    ]
    return [*_identity(change), *texts, *cells]


def _sheet(book: Workbook, title: str, headers: list[str], rows: list[list[object]]) -> None:
    sheet = book.create_sheet(title)
    sheet.append(headers)
    for cell in sheet[1]:
        cell.font = Font(bold=True)
    for row in rows:
        sheet.append(row)
    sheet.freeze_panes = "A2"
    sheet.auto_filter.ref = sheet.dimensions
    for index, header in enumerate(headers, 1):
        sheet.column_dimensions[get_column_letter(index)].width = max(14, len(header) + 3)


def _change_sheets(book: Workbook, plan: Plan) -> None:
    columns = [header for _, header in _state_columns()]
    headers = [
        f"{label} {moment}"
        for label in ("Stato", "Data pagamento", *columns)
        for moment in ("prima", "dopo")
    ]
    _sheet(book, "Aggiornamenti", [*IDENTITY, *headers], [_update_row(c) for c in plan.of(UPDATE)])
    _sheet(book, "Sospesi", [*IDENTITY, *headers], [_update_row(c) for c in plan.held])
    tributes = [name.removeprefix("importo_totale_") for name in BREAKDOWN_FIELDS]
    _sheet(
        book,
        "Avvisi nuovi",
        [*IDENTITY, "Stato", *columns, *tributes],
        [
            [
                *_identity(change),
                change.after["stato_label"],
                *(_number(change.after[name]) for name, _ in _state_columns()),
                *(_number(change.after.get(name)) for name in BREAKDOWN_FIELDS),
            ]
            for change in plan.of(NEW)
        ],
    )
    _sheet(
        book,
        "Ripartizioni",
        [*IDENTITY, *tributes],
        [
            [*_identity(change), *(_number(change.after[name]) for name in BREAKDOWN_FIELDS)]
            for change in plan.of(BREAKDOWN)
        ],
    )


def _check_sheets(
    book: Workbook, plan: Plan, moved: list[CollectedChange], impacts: list[ReminderImpact]
) -> None:
    _sheet(
        book,
        "Incassi spostati",
        ["Codice fiscale", "Intestatario", "Incassato prima", "Incassato dopo", "Esito"],
        [
            [
                item.codice_fiscale,
                item.nominativo,
                item.before,
                item.after,
                "Sospeso: incasso diminuito, da verificare" if item.lost else "Da applicare",
            ]
            for item in moved
        ],
    )
    _sheet(
        book,
        "Solleciti",
        ["Sollecito", "Avviso", "Anno", "Residuo prima", "Residuo dopo", "Poste"],
        [
            [
                item.sollecito,
                item.avviso,
                item.anno,
                _number(item.residuo_prima),
                _number(item.residuo_dopo),
                item.poste,
            ]
            for item in impacts
        ],
    )
    _sheet(
        book,
        "Esclusi",
        [*IDENTITY, "Residuo", "Motivo"],
        [[*_identity(item), item.residuo, item.motivo] for item in plan.excluded],
    )


def write_report(db: Session, plan: Plan, path: Path) -> dict[str, int]:
    impacts = reminder_impacts(db, plan)
    moved = moved_collections(
        change for change in (*plan.changes, *plan.held) if change.kind != BREAKDOWN
    )
    reasons = Counter(f"Esclusi: {item.motivo}" for item in plan.excluded)
    counts = {
        "Avvisi da aggiornare": len(plan.of(UPDATE)),
        "Avvisi nuovi": len(plan.of(NEW)),
        "Ripartizioni da completare": len(plan.of(BREAKDOWN)),
        "Contribuenti con incassi spostati": len(moved),
        "Contribuenti sospesi per incasso diminuito": sum(item.lost for item in moved),
        "Modifiche sospese": len(plan.held),
        "Solleciti coinvolti": len({item.sollecito for item in impacts}),
        **dict(sorted(reasons.items())),
    }
    book = Workbook()
    book.remove(book.active)
    _sheet(
        book,
        "Riepilogo",
        ["Voce", "Numero"],
        [
            *map(list, counts.items()),
            ["Fotografia inCASS", plan.snapshot_at.isoformat()],
            ["Impronta del piano", plan.digest()],
        ],
    )
    _change_sheets(book, plan)
    _check_sheets(book, plan, moved, impacts)
    book.save(path)
    path.chmod(0o600)
    return counts
