"""Il contribuente della pratica, letto dall'anagrafica GAIA."""

from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.modules.ruolo.pratiche.errors import NonValido
from app.modules.utenze.models import AnagraficaCompany, AnagraficaPerson, AnagraficaSubject


@dataclass(frozen=True)
class Identita:
    nome: str
    codice_fiscale: str | None


def verifica(db: Session, subject_id: UUID) -> None:
    soggetto = db.get(AnagraficaSubject, subject_id)
    if soggetto is None:
        raise NonValido("Soggetto anagrafico non trovato")
    if soggetto.status == "duplicate":
        raise NonValido("Il soggetto è segnato come doppione: usa quello principale")


def identita(db: Session, ids: Iterable[UUID]) -> dict[UUID, Identita]:
    """Nome e codice fiscale: persona, altrimenti società, altrimenti nome d'origine."""
    query = (
        select(AnagraficaSubject, AnagraficaPerson, AnagraficaCompany)
        .outerjoin(AnagraficaPerson, AnagraficaPerson.subject_id == AnagraficaSubject.id)
        .outerjoin(AnagraficaCompany, AnagraficaCompany.subject_id == AnagraficaSubject.id)
        .where(AnagraficaSubject.id.in_(list(ids)))
    )
    return {s.id: _identita(s, persona, societa) for s, persona, societa in db.execute(query)}


def _identita(
    soggetto: AnagraficaSubject, persona: AnagraficaPerson | None, societa: AnagraficaCompany | None
) -> Identita:
    if persona is not None:
        return Identita(f"{persona.cognome} {persona.nome}".strip(), persona.codice_fiscale)
    if societa is not None:
        return Identita(societa.ragione_sociale, societa.codice_fiscale or societa.partita_iva)
    return Identita(soggetto.source_name_raw, None)


def per_codice_fiscale(db: Session, codice: str) -> set[UUID]:
    """Soggetti, esclusi i doppioni, con quel codice fiscale o partita IVA."""
    codice = codice.strip().upper()
    query = (
        select(AnagraficaSubject.id)
        .outerjoin(AnagraficaPerson, AnagraficaPerson.subject_id == AnagraficaSubject.id)
        .outerjoin(AnagraficaCompany, AnagraficaCompany.subject_id == AnagraficaSubject.id)
        .where(
            AnagraficaSubject.status != "duplicate",
            or_(
                func.upper(AnagraficaPerson.codice_fiscale) == codice,
                func.upper(AnagraficaCompany.codice_fiscale) == codice,
                AnagraficaCompany.partita_iva == codice,
            ),
        )
    )
    return set(db.scalars(query))


def fotografia(db: Session, subject_id: UUID, istanza: dict[str, Any] | None) -> dict[str, Any]:
    """Intestatario e richiedente come risultano oggi, da conservare con l'atto."""
    chi = identita(db, [subject_id])[subject_id]
    intestatario = {"nome": chi.nome, "codice_fiscale": chi.codice_fiscale}
    if istanza is None:
        return {"intestatario": intestatario, "richiedente": None}
    dichiarati = {k: v for k, v in istanza.items() if v is not None}
    if not _stessa_persona(dichiarati, chi):
        return {"intestatario": intestatario, "richiedente": dichiarati}
    return {
        "intestatario": intestatario,
        "richiedente": _recapiti(db, subject_id) | intestatario | dichiarati,
    }


def _stessa_persona(dichiarati: dict[str, Any], chi: Identita) -> bool:
    """Un richiedente diverso (erede, legale) non eredita i dati dell'intestatario."""
    codice = dichiarati.get("codice_fiscale")
    if codice is not None:
        return codice == (chi.codice_fiscale or "").upper()
    return "nome" not in dichiarati


def _recapiti(db: Session, subject_id: UUID) -> dict[str, Any]:
    persona = db.get(AnagraficaPerson, subject_id)
    societa = db.get(AnagraficaCompany, subject_id)
    dati: dict[str, Any] = {}
    if persona is not None:
        dati = {
            "luogo_nascita": persona.comune_nascita,
            "data_nascita": persona.data_nascita and persona.data_nascita.isoformat(),
            "residenza": persona.comune_residenza,
            "indirizzo": persona.indirizzo,
            "telefono": persona.telefono,
            "email": persona.email,
        }
    elif societa is not None:
        dati = {
            "residenza": societa.comune_sede,
            "indirizzo": societa.sede_legale,
            "telefono": societa.telefono,
            "email": societa.email_pec,
        }
    return {k: v for k, v in dati.items() if v is not None}
