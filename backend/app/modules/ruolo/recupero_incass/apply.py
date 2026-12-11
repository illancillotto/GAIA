"""Scrittura del piano approvato, con copia dei valori precedenti e ripristino."""

import json
import os
import uuid
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.elaborazioni.capacitas.apps.incass.client import DETTAGLIO_AVVISO_URL
from app.modules.ruolo.models import RuoloAvviso
from app.modules.ruolo.recupero_incass.plan import (
    BREAKDOWN,
    BREAKDOWN_FIELDS,
    NEW,
    STATE_FIELDS,
    UPDATE,
    Change,
    Plan,
    cnc,
    notice_state,
)
from app.modules.ruolo.recupero_incass.workbook import AMOUNTS, NoticeRow, Snapshot
from app.modules.ruolo.services.incass_read_model import materialize_incass_notice_header
from app.modules.utenze.models import AnagraficaPaymentNotice

RAW_ORIGIN = "recupero_excel"


class RecoveryConflict(RuntimeError):
    """I dati sono cambiati dopo la prova: nessuna scrittura."""


def apply_plan(db: Session, plan: Plan, snapshot: Snapshot, backup: Path) -> None:
    """Non esegue il commit. La copia è su disco prima che il chiamante confermi."""
    descriptions = dict(
        db.execute(
            select(AnagraficaPaymentNotice.lista_id, AnagraficaPaymentNotice.lista_descrizione)
            .where(AnagraficaPaymentNotice.lista_descrizione.is_not(None))
            .distinct()
        ).all()
    )
    saved = []
    for change in plan.changes:
        if change.kind == UPDATE:
            saved.append(_apply_update(db, change, plan.snapshot_at))
        elif change.kind == NEW:
            row = snapshot.notices[change.avviso]
            saved.append(
                _apply_new(db, change, row, plan.snapshot_at, descriptions.get(row.lista_id))
            )
        else:
            saved.append(_apply_breakdown(db, change))
    db.flush()
    _write_backup(backup, {"impronta": plan.digest(), "modifiche": saved})


def _write_backup(path: Path, payload: dict) -> None:
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(descriptor, "w", encoding="utf-8") as stream:
        json.dump(payload, stream, ensure_ascii=False)
        stream.flush()
        os.fsync(stream.fileno())


def _set_state(notice: AnagraficaPaymentNotice, state: dict[str, str | None]) -> None:
    for name in STATE_FIELDS:
        setattr(notice, name, state[name])
    paid_on = state["data_pagamento"]
    notice.data_pagamento = date.fromisoformat(paid_on) if paid_on else None


def _raw_row(state: dict[str, str | None], snapshot_at: datetime) -> dict[str, str | None]:
    paid_on = state["data_pagamento"]
    return {
        **{header: state[name] for header, name in AMOUNTS.items()},
        "DataPagamento": date.fromisoformat(paid_on).strftime("%d/%m/%Y") if paid_on else "",
        "stato_pagamento_label": state["stato_label"],
        RAW_ORIGIN: snapshot_at.isoformat(),
    }


def _locked(db: Session, model, target_id: str):
    return db.scalar(select(model).where(model.id == uuid.UUID(target_id)).with_for_update())


def _apply_update(db: Session, change: Change, snapshot_at: datetime) -> dict:
    notice = _locked(db, AnagraficaPaymentNotice, change.target_id)
    if notice is None or notice_state(notice) != change.before:
        raise RecoveryConflict(f"Avviso {change.avviso} cambiato dopo la prova")
    saved = {
        "tipo": UPDATE,
        "id": change.target_id,
        "prima": change.before,
        "dopo": change.after,
        "raw_row_json": notice.raw_row_json,
        "synced_at": notice.synced_at.isoformat() if notice.synced_at else None,
    }
    _set_state(notice, change.after)
    notice.raw_row_json = {**(notice.raw_row_json or {}), **_raw_row(change.after, snapshot_at)}
    notice.synced_at = snapshot_at
    return saved


def _apply_new(
    db: Session,
    change: Change,
    row: NoticeRow,
    snapshot_at: datetime,
    description: str | None,
) -> dict:
    tax_code = row.codice_fiscale
    notice = AnagraficaPaymentNotice(
        id=uuid.uuid4(),
        source_system="incass",
        source_notice_id=row.avviso,
        subject_id=uuid.UUID(change.target_id),
        codice_fiscale=tax_code,
        partita_iva=tax_code if len(tax_code) == 11 else None,
        display_name=row.denominazione,
        anno=row.anno,
        data_scadenza=row.data_scadenza,
        tipo_anagrafica=row.tipo_anagrafica,
        ultimo_invio=row.ultimo_invio,
        lista_id=row.lista_id,
        lista_descrizione=description,
        indirizzo=row.indirizzo or None,
        cap=row.cap,
        citta=row.citta,
        provincia=row.provincia,
        detail_url=f"{DETTAGLIO_AVVISO_URL}?avviso={row.avviso}",
        raw_row_json={
            "Avviso": row.avviso,
            "Anno": row.anno,
            "CodFisc": tax_code,
            "Denominaz": row.denominazione,
            "IDLista": row.lista_id,
            **_raw_row(change.after, snapshot_at),
        },
        synced_at=snapshot_at,
    )
    _set_state(notice, change.after)
    db.add(notice)
    db.flush()
    return {
        "tipo": NEW,
        "id": str(notice.id),
        "avviso_ruolo_id": _new_header(db, notice, change),
        "dopo": change.after,
    }


def _new_header(db: Session, notice: AnagraficaPaymentNotice, change: Change) -> str | None:
    """Crea l'avviso di ruolo solo se manca; restituisce l'id di quello creato."""
    header = select(RuoloAvviso.id).where(RuoloAvviso.codice_cnc == cnc(change.avviso))
    if db.scalar(header) is not None:
        return None
    avviso = materialize_incass_notice_header(db, notice)
    if avviso is None:
        return None
    for name in BREAKDOWN_FIELDS:
        setattr(avviso, name, _decimal(change.after.get(name)))
    return str(avviso.id)


def _decimal(value: str | None) -> Decimal | None:
    return Decimal(value) if value is not None else None


def _apply_breakdown(db: Session, change: Change) -> dict:
    avviso = _locked(db, RuoloAvviso, change.target_id)
    if avviso is None or any(getattr(avviso, name) is not None for name in BREAKDOWN_FIELDS):
        raise RecoveryConflict(f"Ripartizione dell'avviso {change.avviso} cambiata dopo la prova")
    for name in BREAKDOWN_FIELDS:
        setattr(avviso, name, _decimal(change.after[name]))
    return {"tipo": BREAKDOWN, "id": change.target_id, "dopo": change.after}


def restore(db: Session, backup: Path) -> int:
    """Riporta i valori della copia, solo dove nessuno li ha cambiati nel frattempo."""
    actions = {UPDATE: _restore_update, NEW: _restore_new, BREAKDOWN: _restore_breakdown}
    saved = json.loads(backup.read_text(encoding="utf-8"))["modifiche"]
    for item in reversed(saved):
        actions[item["tipo"]](db, item)
    db.flush()
    return len(saved)


def _unchanged_notice(db: Session, item: dict) -> AnagraficaPaymentNotice:
    notice = _locked(db, AnagraficaPaymentNotice, item["id"])
    expected = {name: item["dopo"][name] for name in STATE_FIELDS}
    if notice is None or notice_state(notice) != expected:
        raise RecoveryConflict(f"Avviso con id {item['id']} cambiato dopo il recupero")
    return notice


def _restore_update(db: Session, item: dict) -> None:
    notice = _unchanged_notice(db, item)
    _set_state(notice, item["prima"])
    notice.raw_row_json = item["raw_row_json"]
    notice.synced_at = datetime.fromisoformat(item["synced_at"]) if item["synced_at"] else None


def _restore_new(db: Session, item: dict) -> None:
    db.delete(_unchanged_notice(db, item))
    if item["avviso_ruolo_id"] is not None:
        db.delete(_locked(db, RuoloAvviso, item["avviso_ruolo_id"]))


def _restore_breakdown(db: Session, item: dict) -> None:
    avviso = _locked(db, RuoloAvviso, item["id"])
    expected = [_decimal(item["dopo"][name]) for name in BREAKDOWN_FIELDS]
    if avviso is None or [getattr(avviso, name) for name in BREAKDOWN_FIELDS] != expected:
        raise RecoveryConflict(f"Ripartizione con id {item['id']} cambiata dopo il recupero")
    for name in BREAKDOWN_FIELDS:
        setattr(avviso, name, None)
