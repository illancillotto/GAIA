"""Storico del ruolo per una particella del catasto consortile, in sola lettura.

Distingue presenza documentata, assenza attestata su fonte completa, annualità
non importata, dato non verificabile e abbinamento ambiguo. Gli importi sono quelli
della singola riga particella; stato e saldo appartengono all'intero avviso.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.catasto_phase1 import CatParticella
from app.modules.catasto.services.gis_popup_ruolo import ruolo_parcel_match_condition
from app.modules.catasto.verifiche.schemas import AnnoStorico, RigaRuolo
from app.modules.ruolo.models import (
    RuoloAvviso,
    RuoloImportJob,
    RuoloParticella,
    RuoloPartita,
    RuoloTributiAvvisoStatus,
)
from app.modules.ruolo.parcel_control_models import ParcelControlState
from app.modules.ruolo.services.catasto_linking import _ARBOREA_TERRALBA_SWAP_CODES

MAX_RIGHE = 200
SPIEGAZIONI = {
    "presente": "Presente nel ruolo: righe importate collegate alla particella.",
    "ambiguo": "Righe del ruolo con lo stesso riferimento ma abbinamento ambiguo: serve una verifica sui documenti.",
    "non_disponibile": "Ruolo dell'annualità non importato in GAIA.",
    "assente_attestata": "Nessuna riga, con annualità attestata completa dall'ufficio.",
    "non_verificabile": "Nessuna riga trovata, ma l'annualità non è attestata completa: l'assenza non è provata.",
}


@dataclass
class Storico:
    righe: list[RigaRuolo] = field(default_factory=list)
    anni: list[AnnoStorico] = field(default_factory=list)
    righe_ambigue: int = 0
    righe_sorgente: list[tuple[RuoloParticella, RuoloPartita]] = field(default_factory=list)

    def esito(self, anno: int) -> str:
        return next((item.esito for item in self.anni if item.anno == anno), "non_disponibile")


def _norm(value: str | None) -> str:
    return (value or "").strip().upper().lstrip("0")


def _codici_comune(particella: CatParticella) -> set[str]:
    code = (particella.codice_catastale or "").strip().upper()
    return {code, _ARBOREA_TERRALBA_SWAP_CODES.get(code, code)} - {""}


def _riferimento_diverso(
    particella: CatParticella, riga: RuoloParticella, partita: RuoloPartita
) -> bool:
    return (
        (partita.comune_codice or "").strip().upper()
        != (particella.codice_catastale or "").strip().upper()
        or _norm(riga.foglio) != _norm(particella.foglio)
        or _norm(riga.particella) != _norm(particella.particella)
        or _norm(riga.subalterno) != _norm(particella.subalterno)
    )


def _abbinamento(particella: CatParticella, riga: RuoloParticella) -> str:
    if riga.cat_particella_id == particella.id:
        detail = (
            riga.cat_particella_match_confidence or riga.cat_particella_match_status or "collegata"
        )
        return f"Collegata alla particella ({detail})"
    return "Stesso riferimento catastale (archivio storico), non collegata direttamente"


def _money(value) -> float | None:
    return float(value) if value is not None else None


def _riga(particella, riga, partita, avviso, stato) -> RigaRuolo:
    sub = f" Sub.{riga.subalterno}" if riga.subalterno else ""
    return RigaRuolo(
        anno=riga.anno_tributario,
        riga_id=riga.id,
        avviso_id=avviso.id,
        codice_cnc=avviso.codice_cnc,
        contribuente=avviso.nominativo_raw,
        codice_fiscale=avviso.codice_fiscale_raw or partita.contribuente_cf,
        codice_partita=partita.codice_partita,
        riferimento_fonte=f"{partita.comune_nome} Fg.{riga.foglio} Part.{riga.particella}{sub}",
        riferimento_diverso=_riferimento_diverso(particella, riga, partita),
        abbinamento=_abbinamento(particella, riga),
        importo_manutenzione=_money(riga.importo_manut),
        importo_irrigazione=_money(riga.importo_irrig),
        importo_istituzionale=_money(riga.importo_ist),
        stato_pagamento_avviso=stato.payment_status if stato else None,
        saldo_avviso=_money(stato.saldo_amount) if stato else None,
    )


def _righe(db: Session, particella: CatParticella) -> list[tuple]:
    statement = (
        select(RuoloParticella, RuoloPartita, RuoloAvviso, RuoloTributiAvvisoStatus)
        .join(RuoloPartita, RuoloPartita.id == RuoloParticella.partita_id)
        .join(RuoloAvviso, RuoloAvviso.id == RuoloPartita.avviso_id)
        .outerjoin(RuoloTributiAvvisoStatus, RuoloTributiAvvisoStatus.avviso_id == RuoloAvviso.id)
        .where(ruolo_parcel_match_condition(particella))
        .order_by(RuoloParticella.anno_tributario.desc(), RuoloPartita.codice_partita)
        .limit(MAX_RIGHE)
    )
    return list(db.execute(statement).all())


def _anni_ambigui(db: Session, particella: CatParticella) -> dict[int, int]:
    """Righe non collegate per ambiguità che riportano lo stesso foglio e particella nel comune."""
    codes = _codici_comune(particella)
    if not codes:
        return {}
    statement = (
        select(RuoloParticella.anno_tributario, func.count())
        .join(RuoloPartita, RuoloPartita.id == RuoloParticella.partita_id)
        .where(
            RuoloParticella.cat_particella_id.is_(None),
            RuoloParticella.cat_particella_match_status == "ambiguous",
            func.upper(RuoloPartita.comune_codice).in_(codes),
            func.ltrim(func.trim(RuoloParticella.foglio), "0") == _norm(particella.foglio),
            func.ltrim(func.upper(func.trim(RuoloParticella.particella)), "0")
            == _norm(particella.particella),
        )
        .group_by(RuoloParticella.anno_tributario)
    )
    return dict(db.execute(statement).all())


def _anni_importati(db: Session) -> set[int]:
    statement = (
        select(RuoloImportJob.anno_tributario)
        .where(RuoloImportJob.status == "completed")
        .distinct()
    )
    return set(db.scalars(statement))


def _anni_attestati(db: Session) -> set[int]:
    """Annualità attestate complete nel controllo particelle e con fonti non cambiate da allora."""
    state = db.get(ParcelControlState, 1)
    if state is None:
        return set()
    signatures = state.signatures or {}
    return {
        int(year)
        for year, attestation in (state.coverage or {}).items()
        if attestation.get("signature") and attestation.get("signature") == signatures.get(year)
    }


def _esito(
    anno: int, presenti: set[int], ambigui: dict[int, int], importati: set[int], attestati: set[int]
) -> str:
    if anno in presenti:
        return "presente"
    if anno in ambigui:
        return "ambiguo"
    if anno not in importati:
        return "non_disponibile"
    return "assente_attestata" if anno in attestati else "non_verificabile"


def _chiave_completa(particella: CatParticella) -> bool:
    return all((particella.codice_catastale, particella.foglio, particella.particella))


def storico(db: Session, particella: CatParticella, anno: int) -> Storico:
    rows = _righe(db, particella)
    ambigui = _anni_ambigui(db, particella)
    importati = _anni_importati(db)
    attestati = _anni_attestati(db) if _chiave_completa(particella) else set()
    presenti = {row[0].anno_tributario for row in rows}
    years = presenti | set(ambigui) | importati | {anno}
    anni = []
    for year in range(min(years), max(years) + 1):
        esito = _esito(year, presenti, ambigui, importati, attestati)
        anni.append(AnnoStorico(anno=year, esito=esito, spiegazione=SPIEGAZIONI[esito]))
    return Storico(
        righe=[_riga(particella, *row) for row in rows],
        anni=sorted(anni, key=lambda item: item.anno, reverse=True),
        righe_ambigue=sum(ambigui.values()),
        righe_sorgente=[(row[0], row[1]) for row in rows],
    )
