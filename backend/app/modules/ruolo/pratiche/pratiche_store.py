"""Pratiche tributi: calcolo, bozza, modifica, conferma, annullamento e storico.

Ogni modifica richiede la `versione` letta dal client: se nel frattempo un altro
utente ha salvato, l'operazione è rifiutata invece di sovrascrivere.
"""

from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from pydantic import TypeAdapter
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.ruolo.pratiche import euribor_store, parametri_store
from app.modules.ruolo.pratiche.engine import calcola_pratica
from app.modules.ruolo.pratiche.engine_types import RisultatoPratica
from app.modules.ruolo.pratiche.errors import Conflitto, NonTrovato, NonValido, Vietato
from app.modules.ruolo.pratiche.euribor_series import round2
from app.modules.ruolo.pratiche.models import (
    RuoloPratica,
    RuoloPraticaEvento,
    RuoloPraticheParametri,
)
from app.modules.ruolo.pratiche.pratica_schemas import AnnullaIn, CalcoloIn, PraticaIn
from app.modules.utenze.models import AnagraficaSubject

RISULTATO = TypeAdapter(RisultatoPratica)
LIMITE_LISTA = 200


def calcola(db: Session, calcolo: CalcoloIn) -> tuple[RuoloPraticheParametri, RisultatoPratica]:
    """Calcolo con i parametri in vigore alla data di calcolo e la serie Euribor attuale."""
    versione, parametri = parametri_store.parametri_motore(db, calcolo.data_calcolo)
    serie = euribor_store.serie_motore(db)
    return versione, calcola_pratica(calcolo.motore(), parametri, serie)


def crea(db: Session, payload: PraticaIn, *, actor_id: int) -> RuoloPratica:
    """Salva una nuova bozza; fa flush, il commit spetta al chiamante."""
    pratica = RuoloPratica(stato="bozza", origine="gaia", versione=1, created_by=actor_id)
    _applica(db, pratica, payload, actor_id)
    db.add(pratica)
    db.flush()
    _evento(db, pratica, "creata", actor_id, {"totale": str(pratica.totale)})
    return pratica


def aggiorna(
    db: Session, pratica_id: UUID, payload: PraticaIn, versione: int, *, actor_id: int
) -> RuoloPratica:
    pratica = _bozza(db, pratica_id, versione)
    prima = pratica.totale
    _applica(db, pratica, payload, actor_id)
    pratica.versione += 1
    db.flush()
    dettaglio = {"totale_prima": str(prima), "totale": str(pratica.totale)}
    _evento(db, pratica, "modificata", actor_id, dettaglio)
    return pratica


def conferma(db: Session, pratica_id: UUID, versione: int, *, actor_id: int) -> RuoloPratica:
    """Blocca la bozza. Se oggi il calcolo darebbe un altro totale, chiede di ricalcolare."""
    pratica = _bozza(db, pratica_id, versione)
    _, risultato = calcola(db, CalcoloIn.model_validate(pratica.input_json["calcolo"]))
    if risultato.totale != pratica.totale:
        raise Conflitto(
            f"Con i parametri e l'Euribor attuali il totale è {risultato.totale} € anziché "
            f"{pratica.totale} €: ricalcola la pratica prima di confermarla"
        )
    pratica.stato = "confermata"
    pratica.confermata_by = actor_id
    pratica.confermata_at = datetime.now(UTC)
    pratica.versione += 1
    db.flush()
    _evento(db, pratica, "confermata", actor_id, {"totale": str(pratica.totale)})
    return pratica


def annulla(
    db: Session,
    pratica_id: UUID,
    payload: AnnullaIn,
    *,
    actor_id: int,
    puo_annullare_confermate: bool,
) -> RuoloPratica:
    pratica = _in_versione(db, pratica_id, payload.versione)
    if pratica.stato == "annullata":
        raise Conflitto("La pratica è già annullata")
    if pratica.stato == "confermata" and not puo_annullare_confermate:
        raise Vietato("Solo un amministratore dei tributi può annullare una pratica confermata")
    stato_prima = pratica.stato
    pratica.stato = "annullata"
    pratica.motivo_annullamento = payload.motivo
    pratica.annullata_by = actor_id
    pratica.annullata_at = datetime.now(UTC)
    pratica.versione += 1
    db.flush()
    dettaglio = {"stato_prima": stato_prima, "motivo": payload.motivo}
    _evento(db, pratica, "annullata", actor_id, dettaglio)
    return pratica


def lista(
    db: Session, *, codice_fiscale: str | None = None, stato: str | None = None
) -> list[RuoloPratica]:
    """Le pratiche più recenti, filtrate per codice fiscale e stato."""
    query = select(RuoloPratica).order_by(RuoloPratica.updated_at.desc()).limit(LIMITE_LISTA)
    if codice_fiscale:
        query = query.where(RuoloPratica.codice_fiscale == codice_fiscale.strip().upper())
    if stato:
        query = query.where(RuoloPratica.stato == stato)
    return list(db.scalars(query))


def dettaglio(db: Session, pratica_id: UUID, *, blocca: bool = False) -> RuoloPratica:
    pratica = db.get(RuoloPratica, pratica_id, with_for_update=blocca)
    if pratica is None:
        raise NonTrovato("Pratica non trovata")
    return pratica


def eventi(db: Session, pratica_id: UUID) -> list[RuoloPraticaEvento]:
    dettaglio(db, pratica_id)
    query = (
        select(RuoloPraticaEvento)
        .where(RuoloPraticaEvento.pratica_id == pratica_id)
        .order_by(RuoloPraticaEvento.versione)
    )
    return list(db.scalars(query))


def _applica(db: Session, pratica: RuoloPratica, payload: PraticaIn, actor_id: int) -> None:
    if payload.subject_id is not None and db.get(AnagraficaSubject, payload.subject_id) is None:
        raise NonValido("Soggetto anagrafico non trovato")
    versione, risultato = calcola(db, payload.calcolo)
    rate = risultato.rateizzazione
    pratica.codice_fiscale = payload.codice_fiscale
    pratica.intestatario = payload.intestatario
    pratica.subject_id = payload.subject_id
    pratica.data_calcolo = payload.calcolo.data_calcolo
    pratica.metodo_interessi = payload.calcolo.metodo_interessi.value
    pratica.input_json = payload.model_dump(mode="json")
    pratica.risultato_json = RISULTATO.dump_python(risultato, mode="json")
    pratica.totale = risultato.totale
    pratica.n_rate = rate.n_rate
    pratica.totale_rateizzato = round2(rate.totale) if rate.n_rate else None
    pratica.parametri_id = versione.id
    pratica.note = payload.note
    pratica.updated_by = actor_id


def _in_versione(db: Session, pratica_id: UUID, versione: int) -> RuoloPratica:
    pratica = dettaglio(db, pratica_id, blocca=True)
    if pratica.versione != versione:
        raise Conflitto("La pratica è stata modificata da un altro utente: ricaricala")
    return pratica


def _bozza(db: Session, pratica_id: UUID, versione: int) -> RuoloPratica:
    pratica = _in_versione(db, pratica_id, versione)
    if pratica.stato != "bozza":
        raise Conflitto(f"La pratica è {pratica.stato}: si modifica solo una bozza")
    return pratica


def _evento(
    db: Session, pratica: RuoloPratica, tipo: str, actor_id: int, dettaglio: dict[str, Any]
) -> None:
    db.add(
        RuoloPraticaEvento(
            pratica_id=pratica.id,
            tipo=tipo,
            versione=pratica.versione,
            utente_id=actor_id,
            dettaglio=dettaglio,
        )
    )
    db.flush()
