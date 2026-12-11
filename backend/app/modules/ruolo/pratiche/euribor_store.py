"""Serie dell'Euribor 3 mesi usata dalla formula «ufficio tributi»."""

from collections.abc import Iterable, Mapping
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.ruolo.pratiche.engine_types import EuriborPoint
from app.modules.ruolo.pratiche.errors import NonTrovato
from app.modules.ruolo.pratiche.models import RuoloEuribor
from app.modules.ruolo.pratiche.registro_legacy import data, numero_o_none
from app.modules.ruolo.pratiche.schemas import EuriborImportOut, EuriborIn

SEI_DECIMALI = Decimal("0.000001")
DURATA = "3M"


def lista(db: Session) -> list[RuoloEuribor]:
    query = select(RuoloEuribor).where(RuoloEuribor.durata == DURATA).order_by(RuoloEuribor.data)
    return list(db.scalars(query))


def serie_motore(db: Session) -> tuple[EuriborPoint, ...]:
    return tuple(EuriborPoint(p.data, Decimal(p.valore)) for p in lista(db))


def imposta(db: Session, giorno: date, payload: EuriborIn, *, actor_id: int) -> RuoloEuribor:
    """Inserisce o corregge il valore del giorno; fa flush, il commit spetta al chiamante."""
    punto = _punto(db, giorno)
    if punto is None:
        punto = RuoloEuribor(durata=DURATA, data=giorno)
        db.add(punto)
    punto.valore = payload.valore
    punto.fonte = payload.fonte
    punto.updated_by = actor_id
    db.flush()
    return punto


def elimina(db: Session, giorno: date) -> None:
    punto = _punto(db, giorno)
    if punto is None:
        raise NonTrovato(f"Nessun valore Euribor 3M al {giorno}")
    db.delete(punto)
    db.flush()


def importa_legacy(
    db: Session, punti: Iterable[Mapping[str, Any]], *, actor_id: int
) -> EuriborImportOut:
    """Importa la serie di `euribor_3m.js`; a parità di data vale l'ultimo punto.

    I valori uguali a quelli già presenti restano come sono, fonte compresa.
    """
    validi, scartati = _valida(punti)
    esistenti = {p.data: p for p in lista(db)}
    conteggi = {"inseriti": 0, "aggiornati": 0, "invariati": 0}
    for giorno, payload in validi.items():
        punto = esistenti.get(giorno)
        if punto is not None and Decimal(punto.valore) == payload.valore:
            conteggi["invariati"] += 1
            continue
        conteggi["aggiornati" if punto is not None else "inseriti"] += 1
        imposta(db, giorno, payload, actor_id=actor_id)
    return EuriborImportOut(**conteggi, scartati=scartati)


def _valida(punti: Iterable[Mapping[str, Any]]) -> tuple[dict[date, EuriborIn], int]:
    validi: dict[date, EuriborIn] = {}
    scartati = 0
    for punto in punti:
        giorno, valore = data(punto.get("date")), numero_o_none(punto.get("value"))
        try:
            if giorno is None or valore is None:
                raise ValueError("data o valore mancante")
            validi[giorno] = EuriborIn(
                valore=valore.quantize(SEI_DECIMALI, rounding=ROUND_HALF_UP),
                fonte=punto.get("fonte"),
            )
        except (ValueError, ValidationError):
            scartati += 1
    return validi, scartati


def _punto(db: Session, giorno: date) -> RuoloEuribor | None:
    query = select(RuoloEuribor).where(RuoloEuribor.durata == DURATA, RuoloEuribor.data == giorno)
    return db.scalar(query)
