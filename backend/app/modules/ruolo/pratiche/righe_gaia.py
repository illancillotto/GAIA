"""Gli avvisi di un contribuente letti da GAIA, con gli importi per tributo.

È l'unica lettura da usare per precompilare le pratiche: carico e sgravio vengono
dagli avvisi inCASS, la ripartizione fra 648, 668 e 985 dal ruolo.
"""

from collections.abc import Iterable, Mapping
from datetime import date
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.ruolo.models import RuoloAvviso
from app.modules.ruolo.pratiche.engine_types import TRIBUTI, ZERO, TipoRiga
from app.modules.ruolo.services.capacitas_role_codes import (
    CAPACITAS_ROLE_KIND_AGGREGATED_NOTICE,
    CAPACITAS_ROLE_KIND_ORDINARY,
    classify_capacitas_role_code,
)
from app.modules.ruolo.services.incass_notice_match import CNC_PREFIX
from app.modules.ruolo.services.incass_read_model import notice_amount
from app.modules.utenze.models import AnagraficaPaymentNotice

Tributo = Literal["648", "668", "985"]
Importo = Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=2)]

_TIPI = {
    CAPACITAS_ROLE_KIND_ORDINARY: TipoRiga.RUOLO,
    CAPACITAS_ROLE_KIND_AGGREGATED_NOTICE: TipoRiga.BOLLETTINO,
}
_RIMBORSO_ASSENTE = {"", "0", "0.00", "None"}


class ImportiRiga(BaseModel):
    carichi: dict[Tributo, Importo] = Field(default_factory=dict)
    sgravi: dict[Tributo, Importo] = Field(default_factory=dict)
    rimborso: Importo = ZERO
    oneri: Importo = ZERO


class AvvisoGaia(BaseModel):
    """Un avviso inCASS. `carichi` e `sgravi` sono None se GAIA ha solo il totale."""

    avviso_id: UUID
    numero: str
    subject_id: UUID | None
    ruolo: str
    tipo: TipoRiga
    data_scadenza: date | None
    carico: Decimal
    sgravio: Decimal
    riscosso: Decimal
    rateizzato: Decimal
    annullato: Decimal
    residuo: Decimal
    rimborso_presente: bool
    carichi: dict[Tributo, Decimal] | None
    sgravi: dict[Tributo, Decimal] | None

    def importi(self) -> ImportiRiga:
        return ImportiRiga(carichi=self.carichi or {}, sgravi=self.sgravi or {})

    def da_ripartire(self) -> list[str]:
        """I totali che l'operatore deve dividere fra i tributi."""
        totali = {"il carico": self.carichi, "lo sgravio": self.sgravi}
        return [nome for nome, ripartizione in totali.items() if ripartizione is None]

    def coincide(self, importi: ImportiRiga) -> bool:
        """Vero se gli importi ripartiscono i totali di GAIA senza cambiarli.

        inCASS segnala che un rimborso esiste ma non quanto vale: in quel caso
        l'importo indicato dall'operatore non è una differenza.
        """
        return (
            self._carichi_uguali(importi)
            and _somma(importi.sgravi) == self.sgravio
            and (importi.rimborso == 0 or self.rimborso_presente)
        )

    def _carichi_uguali(self, importi: ImportiRiga) -> bool:
        if self.carichi is None:
            return _somma(importi.carichi) + importi.oneri == self.carico
        uguali = all(importi.carichi.get(t, ZERO) == self.carichi[t] for t in TRIBUTI)
        return uguali and importi.oneri == 0


def avvisi_contribuente(db: Session, subject_id: UUID) -> list[AvvisoGaia]:
    """Avvisi ordinari e accorpati (2525, 2626) del contribuente, dal più vecchio."""
    query = (
        select(AnagraficaPaymentNotice)
        .where(AnagraficaPaymentNotice.subject_id == subject_id)
        .order_by(AnagraficaPaymentNotice.anno, AnagraficaPaymentNotice.source_notice_id)
    )
    return _leggi(db, db.scalars(query))


def avvisi_per_id(db: Session, ids: Iterable[UUID]) -> dict[UUID, AvvisoGaia]:
    query = select(AnagraficaPaymentNotice).where(AnagraficaPaymentNotice.id.in_(list(ids)))
    return {a.avviso_id: a for a in _leggi(db, db.scalars(query))}


def avvisi_per_numero(db: Session, numeri: Iterable[str]) -> dict[str, AvvisoGaia]:
    query = select(AnagraficaPaymentNotice).where(
        AnagraficaPaymentNotice.source_notice_id.in_(list(numeri))
    )
    return {a.numero: a for a in _leggi(db, db.scalars(query))}


def _leggi(db: Session, avvisi: Iterable[AnagraficaPaymentNotice]) -> list[AvvisoGaia]:
    per_tipo = [(a, _tipo(a)) for a in avvisi if a.source_system == "incass"]
    calcolabili = [(a, tipo) for a, tipo in per_tipo if tipo is not None]
    ruoli = _ruoli(db, [a for a, tipo in calcolabili if tipo is TipoRiga.RUOLO])
    return [_avviso(a, tipo, ruoli.get(_cnc(a))) for a, tipo in calcolabili]


def _tipo(avviso: AnagraficaPaymentNotice) -> TipoRiga | None:
    return _TIPI.get(classify_capacitas_role_code(avviso.anno).kind)


def _cnc(avviso: AnagraficaPaymentNotice) -> str:
    """Il codice CNC del ruolo: il numero inCASS senza la cifra di controllo."""
    return CNC_PREFIX + avviso.source_notice_id[:-1]


def _ruoli(db: Session, avvisi: list[AnagraficaPaymentNotice]) -> dict[str, RuoloAvviso]:
    anni = {_cnc(a): str(a.anno).strip() for a in avvisi}
    query = select(RuoloAvviso).where(RuoloAvviso.codice_cnc.in_(list(anni)))
    return {
        r.codice_cnc: r for r in db.scalars(query) if str(r.anno_tributario) == anni[r.codice_cnc]
    }


def _avviso(
    avviso: AnagraficaPaymentNotice, tipo: TipoRiga, ruolo: RuoloAvviso | None
) -> AvvisoGaia:
    carichi = _carichi(ruolo)
    sgravio = _assoluto(avviso.importo_sgravio)
    grezzo = avviso.raw_row_json if isinstance(avviso.raw_row_json, dict) else {}
    return AvvisoGaia(
        avviso_id=avviso.id,
        numero=avviso.source_notice_id,
        subject_id=avviso.subject_id,
        ruolo=str(avviso.anno).strip(),
        tipo=tipo,
        data_scadenza=avviso.data_scadenza,
        carico=_assoluto(avviso.importo_carico),
        sgravio=sgravio,
        riscosso=_assoluto(avviso.importo_riscosso),
        rateizzato=_assoluto(avviso.importo_rateizzato),
        annullato=_assoluto(avviso.importo_annullato),
        residuo=notice_amount(avviso.importo_residuo) or ZERO,
        rimborso_presente=str(grezzo.get("Rimborsi", "")).strip() not in _RIMBORSO_ASSENTE,
        carichi=carichi,
        sgravi=_ripartisci_sgravio(carichi, sgravio),
    )


def _assoluto(valore: str | None) -> Decimal:
    """inCASS scrive sgravi e riscossioni con il segno meno."""
    return abs(notice_amount(valore) or ZERO)


def _carichi(ruolo: RuoloAvviso | None) -> dict[Tributo, Decimal] | None:
    if ruolo is None:
        return None
    importi = {t: getattr(ruolo, f"importo_totale_0{t}") for t in TRIBUTI}
    if all(valore is None for valore in importi.values()):
        return None
    return {t: Decimal(str(v or 0)).quantize(Decimal("0.01")) for t, v in importi.items()}


def _ripartisci_sgravio(
    carichi: Mapping[Tributo, Decimal] | None, sgravio: Decimal
) -> dict[Tributo, Decimal] | None:
    """Assegna lo sgravio ai tributi solo quando la scelta è una; altrimenti None."""
    if sgravio == 0:
        return {}
    positivi = {t: c for t, c in (carichi or {}).items() if c > 0}
    if _somma(positivi) == sgravio:
        return positivi
    candidati = [t for t, c in positivi.items() if c == sgravio] or list(positivi)
    return {candidati[0]: sgravio} if len(candidati) == 1 else None


def _somma(importi: Mapping[Tributo, Decimal]) -> Decimal:
    return sum(importi.values(), ZERO)
