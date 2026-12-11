"""Piano di recupero: confronta gli export con GAIA senza scrivere."""

import hashlib
import json
from dataclasses import asdict, dataclass, field
from datetime import datetime
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.elaborazioni.capacitas.incremental.dispatch import identity_candidates
from app.modules.elaborazioni.capacitas.recovery_identity import audit_recovery_subjects
from app.modules.ruolo.models import RuoloAvviso
from app.modules.ruolo.recupero_incass.collections import TOLERANCE, moved_collections
from app.modules.ruolo.recupero_incass.status import payment_status
from app.modules.ruolo.recupero_incass.workbook import AMOUNTS, ZERO, NoticeRow, Snapshot
from app.modules.ruolo.services.incass_read_model import notice_amount
from app.modules.utenze.models import AnagraficaPaymentNotice

UPDATE = "aggiornamento"
NEW = "nuovo"
BREAKDOWN = "ripartizione"
BREAKDOWN_FIELDS = ("importo_totale_0648", "importo_totale_0668", "importo_totale_0985")
STATE_FIELDS = (*AMOUNTS.values(), "stato_label", "data_pagamento")


@dataclass(frozen=True)
class Change:
    kind: str
    avviso: str
    anno: str
    codice_fiscale: str
    nominativo: str
    target_id: str
    before: dict[str, str | None]
    after: dict[str, str | None]


@dataclass(frozen=True)
class Excluded:
    avviso: str
    anno: str
    codice_fiscale: str
    nominativo: str
    residuo: Decimal
    motivo: str


@dataclass
class Plan:
    snapshot_at: datetime
    include_review: bool = False
    changes: list[Change] = field(default_factory=list)
    held: list[Change] = field(default_factory=list)
    excluded: list[Excluded] = field(default_factory=list)

    def of(self, kind: str) -> list[Change]:
        return [change for change in self.changes if change.kind == kind]

    def digest(self) -> str:
        """Impronta da approvare: se i dati cambiano dopo la prova, non coincide più."""
        payload = [self.snapshot_at.isoformat(), *(asdict(change) for change in self.changes)]
        return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()


def amount_text(value: Decimal) -> str:
    """Stesso formato della sincronizzazione inCASS: «435.2», «50», «0»."""
    return format(value.normalize(), "f") if value else "0"


def cnc(avviso: str) -> str:
    return f"01.{avviso[:-1]}"


def notice_state(notice) -> dict[str, str | None]:
    state = {name: getattr(notice, name) for name in STATE_FIELDS}
    paid_on = state["data_pagamento"]
    return state | {"data_pagamento": paid_on.isoformat() if paid_on else None}


def row_state(row: NoticeRow) -> dict[str, str | None]:
    return {
        **{name: amount_text(value) for name, value in row.amounts.items()},
        "stato_label": payment_status(row.amounts),
        "data_pagamento": row.data_pagamento.isoformat() if row.data_pagamento else None,
    }


def differs(notice, row: NoticeRow) -> bool:
    """Lo stato ricavato non basta: «Pagamento tardivo» non è deducibile dall'Excel."""
    return notice.data_pagamento != row.data_pagamento or any(
        (notice_amount(getattr(notice, name)) or ZERO) != value
        for name, value in row.amounts.items()
    )


def balanced(values: tuple[Decimal, ...], total: Decimal | None) -> bool:
    amount = sum(values)
    return bool(amount) and total is not None and abs(amount - total) <= TOLERANCE


def breakdown_state(values: tuple[Decimal, ...]) -> dict[str, str | None]:
    """Uno zero in Minuta vale «tributo assente», come negli avvisi già in GAIA."""
    return {
        name: str(value) if value else None
        for name, value in zip(BREAKDOWN_FIELDS, values, strict=True)
    }


def build_plan(
    db: Session, snapshot: Snapshot, snapshot_at: datetime, include_review: bool = False
) -> Plan:
    plan = Plan(snapshot_at, include_review)
    known = {notice.source_notice_id: notice for notice in _notices(db)}
    _exclude_unreadable(plan, snapshot, known)
    for avviso, row in sorted(snapshot.notices.items()):
        if avviso in known:
            _plan_update(plan, known[avviso], row)
        else:
            _plan_new(db, plan, row, snapshot)
    _hold_lost_collections(plan)
    _plan_breakdowns(db, plan, snapshot)
    return plan


def _exclude_unreadable(plan: Plan, snapshot: Snapshot, known: dict) -> None:
    unreadable = {*snapshot.duplicates, *snapshot.broken}
    missing = sorted(known.keys() - snapshot.notices.keys() - unreadable)
    for numbers, reason in (
        (snapshot.duplicates, "Avviso ripetuto nell'export"),
        (snapshot.broken, "Riga spezzata nell'export"),
        (missing, "Presente in GAIA ma non nell'export"),
    ):
        for avviso in numbers:
            plan.excluded.append(_unreadable(avviso, known.get(avviso), reason))


def _unreadable(avviso: str, notice, reason: str) -> Excluded:
    if notice is None:
        return Excluded(avviso, "", "", "", ZERO, reason)
    return Excluded(
        avviso,
        notice.anno or "",
        notice.codice_fiscale or "",
        notice.display_name or "",
        notice_amount(notice.importo_residuo) or ZERO,
        reason,
    )


def _notices(db: Session):
    notice = AnagraficaPaymentNotice
    columns = [getattr(notice, name) for name in STATE_FIELDS]
    return db.execute(
        select(
            notice.id,
            notice.source_notice_id,
            notice.anno,
            notice.display_name,
            notice.codice_fiscale,
            notice.partita_iva,
            notice.synced_at,
            *columns,
        ).where(notice.source_system == "incass")
    )


def _exclude(plan: Plan, row: NoticeRow, reason: str) -> None:
    plan.excluded.append(
        Excluded(
            row.avviso,
            row.anno,
            row.codice_fiscale,
            row.denominazione,
            row.amounts["importo_residuo"],
            reason,
        )
    )


def is_newer(synced_at: datetime | None, snapshot_at: datetime) -> bool:
    """SQLite restituisce date senza fuso: sono comunque UTC."""
    if synced_at is None:
        return False
    return synced_at.replace(tzinfo=synced_at.tzinfo or snapshot_at.tzinfo) > snapshot_at


def _plan_update(plan: Plan, notice, row: NoticeRow) -> None:
    if not differs(notice, row):
        return
    if row.codice_fiscale not in {notice.codice_fiscale, notice.partita_iva}:
        _exclude(plan, row, "Codice fiscale diverso da quello in GAIA")
    elif is_newer(notice.synced_at, plan.snapshot_at):
        _exclude(plan, row, "Già aggiornato in GAIA dopo l'export")
    else:
        plan.changes.append(
            _change(UPDATE, row, str(notice.id), notice_state(notice), row_state(row))
        )


def _change(kind: str, row: NoticeRow, target_id: str, before: dict, after: dict) -> Change:
    return Change(
        kind,
        row.avviso,
        row.anno,
        row.codice_fiscale,
        row.denominazione,
        target_id,
        before,
        after,
    )


def find_owner(db: Session, tax_code: str, include_review: bool) -> tuple[str | None, str]:
    """Restituisce l'anagrafica certa oppure il motivo per cui manca."""
    candidates = identity_candidates(db, tax_code)
    if not candidates:
        return None, "Anagrafica assente in GAIA"
    eligible, _ = audit_recovery_subjects(db, candidates)
    if len(eligible) != 1:
        return None, "Anagrafica non univoca o con codice non valido"
    if eligible[0].requires_review and not include_review:
        return None, "Anagrafica da revisionare in GAIA"
    return str(eligible[0].subject_id), ""


def _plan_new(db: Session, plan: Plan, row: NoticeRow, snapshot: Snapshot) -> None:
    if len(row.codice_fiscale) not in {11, 16}:
        _exclude(plan, row, "Codice fiscale mancante o non valido")
        return
    owner, reason = find_owner(db, row.codice_fiscale, plan.include_review)
    if owner is None:
        _exclude(plan, row, reason)
        return
    values = snapshot.breakdowns.get(row.avviso, ())
    parts = breakdown_state(values) if balanced(values, row.amounts["importo_carico"]) else {}
    plan.changes.append(_change(NEW, row, owner, {}, row_state(row) | parts))


def _hold_lost_collections(plan: Plan) -> None:
    """Se l'incasso complessivo cala, nessuna modifica del contribuente viene applicata."""
    lost = {item.codice_fiscale for item in moved_collections(plan.changes) if item.lost}
    plan.held = [change for change in plan.changes if change.codice_fiscale in lost]
    plan.changes = [change for change in plan.changes if change.codice_fiscale not in lost]


def _plan_breakdowns(db: Session, plan: Plan, snapshot: Snapshot) -> None:
    by_cnc = {cnc(avviso): avviso for avviso in snapshot.breakdowns}
    empty = select(RuoloAvviso).where(
        *(getattr(RuoloAvviso, name).is_(None) for name in BREAKDOWN_FIELDS)
    )
    for avviso in db.scalars(empty.order_by(RuoloAvviso.codice_cnc)):
        number = by_cnc.get(avviso.codice_cnc)
        if number is None or not any(snapshot.breakdowns[number]):
            continue
        values = snapshot.breakdowns[number]
        tax_code, name = avviso.codice_fiscale_raw or "", avviso.nominativo_raw or ""
        year = str(avviso.anno_tributario)
        if balanced(values, avviso.importo_totale_euro):
            plan.changes.append(
                Change(
                    BREAKDOWN,
                    number,
                    year,
                    tax_code,
                    name,
                    str(avviso.id),
                    dict.fromkeys(BREAKDOWN_FIELDS),
                    breakdown_state(values),
                )
            )
        else:
            plan.excluded.append(
                Excluded(number, year, tax_code, name, ZERO, "Ripartizione che non quadra")
            )
