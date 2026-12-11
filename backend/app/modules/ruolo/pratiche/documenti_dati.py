"""I dati di un documento della pratica: quelli salvati, senza ricalcolare nulla."""

from dataclasses import dataclass
from typing import Any
from uuid import UUID

from sqlalchemy.orm import Session

from app.models.application_user import ApplicationUser
from app.modules.ruolo.pratiche import pratiche_store, soggetti
from app.modules.ruolo.pratiche.engine_types import FasciaRate, RigaRisultato, RisultatoPratica
from app.modules.ruolo.pratiche.errors import Conflitto
from app.modules.ruolo.pratiche.models import RuoloPratica, RuoloPraticheParametri
from app.modules.ruolo.pratiche.pratica_schemas import CalcoloIn, RigaIn
from app.modules.ruolo.pratiche.schemas import ParametriConfig


@dataclass(frozen=True)
class RigaDocumento:
    numero: str | None
    richiesta: RigaIn
    risultato: RigaRisultato


@dataclass(frozen=True)
class DatiDocumento:
    stato: str
    nome: str
    codice_fiscale: str
    richiedente: dict[str, Any]
    operatore: str
    calcolo: CalcoloIn
    risultato: RisultatoPratica
    righe: tuple[RigaDocumento, ...]
    fasce: tuple[FasciaRate, ...]

    @property
    def in_proprio(self) -> bool:
        """Falso se il richiedente ha un altro codice fiscale o agisce per altri."""
        codice = self.richiedente.get("codice_fiscale")
        if codice and codice != self.codice_fiscale.upper():
            return False
        return self.richiedente.get("qualita") in (None, "", "proprietario")


def carica(db: Session, pratica_id: UUID) -> DatiDocumento:
    pratica = pratiche_store.dettaglio(db, pratica_id)
    if pratica.origine != "gaia":
        raise Conflitto(
            "La pratica viene dal registro dell'app, che ne conserva solo i totali: "
            "vale il documento già consegnato al contribuente"
        )
    # Una pratica annullata da bozza non ha fotografia, come la bozza.
    atto = pratica.atto_json or soggetti.fotografia(db, pratica.subject_id, pratica.istanza_json)
    risultato = pratiche_store.RISULTATO.validate_python(pratica.risultato_json)
    return DatiDocumento(
        stato=pratica.stato,
        nome=atto["intestatario"]["nome"],
        codice_fiscale=atto["intestatario"]["codice_fiscale"] or "",
        richiedente=atto["richiedente"] or {},
        operatore=_operatore(db, pratica),
        calcolo=pratiche_store.calcolo_salvato(pratica),
        risultato=risultato,
        righe=_righe(pratica, risultato),
        fasce=_fasce(db, pratica),
    )


def _righe(pratica: RuoloPratica, risultato: RisultatoPratica) -> tuple[RigaDocumento, ...]:
    """Il motore restituisce le righe selezionate, nello stesso ordine; le vuote si omettono."""
    richieste = [(r.numero_avviso, pratiche_store.richiesta_salvata(r)) for r in pratica.righe]
    selezionate = [(numero, r) for numero, r in richieste if r.selezionata]
    return tuple(
        RigaDocumento(numero, richiesta, riga)
        for (numero, richiesta), riga in zip(selezionate, risultato.righe, strict=True)
        if pratiche_store.round2(riga.totale)
    )


def _operatore(db: Session, pratica: RuoloPratica) -> str:
    utente = db.get(ApplicationUser, pratica.confermata_by or pratica.updated_by)
    return (utente.full_name or utente.username) if utente else ""


def _fasce(db: Session, pratica: RuoloPratica) -> tuple[FasciaRate, ...]:
    versione = db.get(RuoloPraticheParametri, pratica.parametri_id)
    config = ParametriConfig.model_validate(versione.config)
    return tuple(FasciaRate(f.da, f.rate) for f in config.fasce)
