"""Salvataggio della verifica: controllo ottimistico, validazioni e storico versionato.

Si scrivono solo le due tabelle della verifica: ruolo, pratiche e geometrie restano intatti.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.application_user import ApplicationUser
from app.models.catasto_phase1 import CatParticella
from app.modules.catasto.verifiche import collegamenti
from app.modules.catasto.verifiche.models import (
    CatVerificaTerritoriale,
    CatVerificaTerritorialeEvento,
)
from app.modules.catasto.verifiche.schemas import VerificaSalvataggio

STATO_DA_AZIONE = {
    "in_lavorazione": "in_lavorazione",
    "approfondimento": "attesa_documenti",
    "completa": "verificata",
    "non_verificabile": "non_verificabile",
}
CAMPI = (
    "stato",
    "motivazione",
    "note",
    "anno_riferimento",
    "assegnataria_id",
    "data_verifica",
    "prossima_attivita",
    "prossima_attivita_entro",
    "documento_ids",
    "pratica_id",
)


class VerificaConflitto(Exception):
    """Un'altra operatrice ha salvato dopo la lettura: la verifica attuale va riletta."""

    def __init__(self, verifica: CatVerificaTerritoriale | None):
        super().__init__("Verifica modificata da un'altra operatrice")
        self.verifica = verifica


def can_be_assigned(user: ApplicationUser | None) -> bool:
    return bool(
        user and user.is_active and (user.is_super_admin or "catasto" in user.enabled_modules)
    )


def fotografia(verifica: CatVerificaTerritoriale) -> dict[str, Any]:
    values = {campo: getattr(verifica, campo) for campo in CAMPI}
    values["documento_ids"] = [str(value) for value in verifica.documento_ids or []]
    for campo in ("data_verifica", "prossima_attivita_entro", "pratica_id"):
        values[campo] = str(values[campo]) if values[campo] is not None else None
    return values


def _stato_error(payload: VerificaSalvataggio, stato: str) -> str | None:
    """Ogni stato chiede le informazioni che servono a chi riprende la pratica."""
    if stato == "attesa_documenti" and not (payload.prossima_attivita or "").strip():
        return "Indicare quale documento o approfondimento serve"
    if stato in {"verificata", "non_verificabile"} and payload.motivazione is None:
        return "Scegliere la motivazione prima di chiudere la verifica"
    return None


def _validate(
    db: Session, payload: VerificaSalvataggio, stato: str, user: ApplicationUser, pratiche_ok: set
) -> None:
    if payload.assegnataria_id is not None and not can_be_assigned(
        db.get(ApplicationUser, payload.assegnataria_id)
    ):
        raise ValueError("Operatrice non abilitata al Catasto")
    error = _stato_error(payload, stato)
    if error:
        raise ValueError(error)
    missing = set(payload.documento_ids) - collegamenti.documenti_leggibili(
        db, payload.documento_ids, user
    )
    if missing:
        raise ValueError("Documento non trovato o non consultabile")
    if payload.pratica_id is not None and payload.pratica_id not in pratiche_ok:
        raise ValueError("La pratica non riguarda questa particella")


def _locked(db: Session, particella_id: uuid.UUID) -> CatVerificaTerritoriale | None:
    statement = (
        select(CatVerificaTerritoriale)
        .where(CatVerificaTerritoriale.particella_id == particella_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    return db.scalar(statement)


def _current(db: Session, particella: CatParticella, payload: VerificaSalvataggio, user_id: int):
    verifica = _locked(db, particella.id)
    expected = verifica.version if verifica is not None else 0
    if payload.expected_version != expected:
        raise VerificaConflitto(verifica)
    if verifica is not None:
        return verifica, fotografia(verifica)
    # Aggiunta alla sessione solo dopo le validazioni, quando i campi obbligatori sono valorizzati.
    return CatVerificaTerritoriale(
        particella_id=particella.id, aperta_da=user_id, documento_ids=[]
    ), {}


def salva(
    db: Session,
    particella: CatParticella,
    payload: VerificaSalvataggio,
    user: ApplicationUser,
    pratiche_ok: set[uuid.UUID],
) -> CatVerificaTerritoriale:
    verifica, prima = _current(db, particella, payload, user.id)
    stato = STATO_DA_AZIONE.get(payload.azione, payload.stato)
    _validate(db, payload, stato, user, pratiche_ok)
    values = payload.model_dump(include=set(CAMPI))
    values.update(stato=stato, documento_ids=[str(value) for value in payload.documento_ids])
    for campo, valore in values.items():
        setattr(verifica, campo, valore)
    verifica.aggiornata_da = user.id
    verifica.aggiornata_il = datetime.now(UTC)
    db.add(verifica)
    db.flush()
    dopo = fotografia(verifica)
    db.add(
        CatVerificaTerritorialeEvento(
            verifica_id=verifica.id,
            version=verifica.version,
            azione=payload.azione if prima else "apertura",
            autore_id=user.id,
            modifiche={
                campo: [prima.get(campo), dopo[campo]]
                for campo in CAMPI
                if prima.get(campo) != dopo[campo]
            },
            fotografia=dopo,
        )
    )
    db.flush()
    return verifica
