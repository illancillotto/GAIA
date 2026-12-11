"""Pratiche tributi: calcolo, bozza, modifica, conferma, annullamento e storico.

Ogni modifica richiede la `versione` letta dal client: se nel frattempo un altro
utente ha salvato, l'operazione è rifiutata invece di sovrascrivere.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, TypeVar
from uuid import UUID

from pydantic import TypeAdapter
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.ruolo.pratiche import euribor_store, parametri_store, soggetti
from app.modules.ruolo.pratiche.engine import calcola_pratica
from app.modules.ruolo.pratiche.engine_types import RisultatoPratica
from app.modules.ruolo.pratiche.errors import Conflitto, NonTrovato, Vietato
from app.modules.ruolo.pratiche.euribor_series import round2
from app.modules.ruolo.pratiche.models import (
    RuoloPratica,
    RuoloPraticaEvento,
    RuoloPraticheParametri,
)
from app.modules.ruolo.pratiche.pratica_schemas import (
    AnnullaIn,
    CalcoloIn,
    PraticaIn,
    PraticaOut,
    PraticaSintesi,
)
from app.modules.ruolo.pratiche.righe_pratica import RigaRisolta, richiesta_salvata, risolvi

RISULTATO = TypeAdapter(RisultatoPratica)
LIMITE_LISTA = 200
Vista = TypeVar("Vista", bound=PraticaSintesi)


@dataclass(frozen=True)
class Calcolo:
    parametri: RuoloPraticheParametri
    righe: list[RigaRisolta]
    risultato: RisultatoPratica


def calcola(db: Session, calcolo: CalcoloIn, *, subject_id: UUID | None = None) -> Calcolo:
    """Importi letti da GAIA, parametri in vigore alla data di calcolo, Euribor attuale."""
    versione, parametri = parametri_store.parametri_motore(db, calcolo.data_calcolo)
    righe = risolvi(db, calcolo.righe, subject_id=subject_id)
    serie = euribor_store.serie_motore(db)
    risultato = calcola_pratica(calcolo.motore(r.motore() for r in righe), parametri, serie)
    return Calcolo(versione, righe, risultato)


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
    """Blocca la bozza e fotografa l'atto, se il calcolo di oggi è ancora quello salvato."""
    pratica = _bozza(db, pratica_id, versione)
    attuale = calcola(db, calcolo_salvato(pratica), subject_id=pratica.subject_id)
    if attuale.risultato.totale != pratica.totale:
        raise Conflitto(
            f"Con gli avvisi, i parametri e l'Euribor attuali il totale è "
            f"{attuale.risultato.totale} € anziché {pratica.totale} €: "
            "ricalcola la pratica prima di confermarla"
        )
    if [r.importi.model_dump(mode="json") for r in attuale.righe] != [
        r.importi for r in pratica.righe
    ]:
        raise Conflitto(
            "Gli importi degli avvisi in GAIA sono cambiati: "
            "ricalcola la pratica prima di confermarla"
        )
    pratica.atto_json = soggetti.fotografia(db, pratica.subject_id, pratica.istanza_json)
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
        ids = soggetti.per_codice_fiscale(db, codice_fiscale)
        query = query.where(RuoloPratica.subject_id.in_(ids))
    if stato:
        query = query.where(RuoloPratica.stato == stato)
    return list(db.scalars(query))


def dettaglio(db: Session, pratica_id: UUID, *, blocca: bool = False) -> RuoloPratica:
    pratica = db.get(RuoloPratica, pratica_id, with_for_update=blocca)
    if pratica is None:
        raise NonTrovato("Pratica non trovata")
    return pratica


def sintesi(db: Session, pratiche: Sequence[RuoloPratica]) -> list[PraticaSintesi]:
    """Le pratiche con nome e codice fiscale letti dall'anagrafica."""
    return _con_identita(db, pratiche, PraticaSintesi)


def completa(db: Session, pratica: RuoloPratica) -> PraticaOut:
    return _con_identita(db, [pratica], PraticaOut)[0]


def _con_identita(
    db: Session, pratiche: Sequence[RuoloPratica], schema: type[Vista]
) -> list[Vista]:
    chi = soggetti.identita(db, {p.subject_id for p in pratiche})
    viste = []
    for pratica in pratiche:
        vista = schema.model_validate(pratica)
        vista.intestatario = chi[pratica.subject_id].nome
        vista.codice_fiscale = chi[pratica.subject_id].codice_fiscale
        viste.append(vista)
    return viste


def eventi(db: Session, pratica_id: UUID) -> list[RuoloPraticaEvento]:
    dettaglio(db, pratica_id)
    query = (
        select(RuoloPraticaEvento)
        .where(RuoloPraticaEvento.pratica_id == pratica_id)
        .order_by(RuoloPraticaEvento.versione)
    )
    return list(db.scalars(query))


def calcolo_salvato(pratica: RuoloPratica) -> CalcoloIn:
    righe = [richiesta_salvata(riga) for riga in pratica.righe]
    return CalcoloIn.model_validate(pratica.input_json | {"righe": righe})


def _applica(db: Session, pratica: RuoloPratica, payload: PraticaIn, actor_id: int) -> None:
    soggetti.verifica(db, payload.subject_id)
    calcolo = calcola(db, payload.calcolo, subject_id=payload.subject_id)
    risultato, rate = calcolo.risultato, calcolo.risultato.rateizzazione
    if pratica.righe:
        pratica.righe.clear()
        db.flush()
    pratica.righe = [riga.record(posizione) for posizione, riga in enumerate(calcolo.righe)]
    pratica.subject_id = payload.subject_id
    pratica.data_calcolo = payload.calcolo.data_calcolo
    pratica.metodo_interessi = payload.calcolo.metodo_interessi.value
    pratica.input_json = payload.calcolo.model_dump(mode="json", exclude={"righe"})
    pratica.istanza_json = payload.istanza and payload.istanza.model_dump(mode="json")
    pratica.risultato_json = RISULTATO.dump_python(risultato, mode="json")
    pratica.totale = risultato.totale
    pratica.n_rate = rate.n_rate
    pratica.totale_rateizzato = round2(rate.totale) if rate.n_rate else None
    pratica.parametri_id = calcolo.parametri.id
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
