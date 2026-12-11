"""Versioni dei parametri di calcolo e loro conversione per il motore."""

from datetime import date
from decimal import Decimal

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.ruolo.pratiche.engine_types import FasciaRate, Parametri, ParametriRuolo
from app.modules.ruolo.pratiche.errors import Conflitto, NonTrovato, NonValido
from app.modules.ruolo.pratiche.models import RuoloPraticheParametri
from app.modules.ruolo.pratiche.registro_legacy import parametri_da_legacy
from app.modules.ruolo.pratiche.schemas import (
    ParametriConfig,
    ParametriIn,
    ParametriLegacyIn,
)
from app.modules.ruolo.tributi_policy_repository import get_calculation_policy_for_year

CENTO = Decimal(100)


def lista_versioni(db: Session) -> list[RuoloPraticheParametri]:
    """Tutte le versioni, la più recente per prima."""
    query = select(RuoloPraticheParametri).order_by(RuoloPraticheParametri.valido_dal.desc())
    return list(db.scalars(query))


def crea_versione(db: Session, payload: ParametriIn, *, actor_id: int) -> RuoloPraticheParametri:
    """Registra una nuova versione; fa flush, il commit spetta al chiamante."""
    esistente = db.scalar(
        select(RuoloPraticheParametri).where(
            RuoloPraticheParametri.valido_dal == payload.valido_dal
        )
    )
    if esistente is not None:
        raise Conflitto(f"Esiste già una versione dei parametri valida dal {payload.valido_dal}")
    versione = RuoloPraticheParametri(
        valido_dal=payload.valido_dal,
        config=payload.config.model_dump(mode="json"),
        note=payload.note,
        created_by=actor_id,
    )
    db.add(versione)
    db.flush()
    return versione


def crea_da_legacy(
    db: Session, payload: ParametriLegacyIn, *, actor_id: int
) -> RuoloPraticheParametri:
    """Importa `parametri.json` dell'app «Calcolo Tributi» come nuova versione."""
    try:
        config = config_da_motore(parametri_da_legacy(payload.config))
    except (KeyError, TypeError, ValueError, ValidationError) as exc:
        raise NonValido(f"Parametri dell'app non validi: {exc}") from exc
    versione = ParametriIn(valido_dal=payload.valido_dal, note=payload.note, config=config)
    return crea_versione(db, versione, actor_id=actor_id)


def versione_vigente(db: Session, giorno: date) -> RuoloPraticheParametri:
    """La versione con `valido_dal` più recente non successivo a `giorno`."""
    versione = db.scalar(
        select(RuoloPraticheParametri)
        .where(RuoloPraticheParametri.valido_dal <= giorno)
        .order_by(RuoloPraticheParametri.valido_dal.desc())
        .limit(1)
    )
    if versione is None:
        raise NonTrovato(f"Nessuna versione dei parametri in vigore al {giorno}")
    return versione


def tassi_regole_gaia(db: Session, config: ParametriConfig) -> dict[str, Decimal | None]:
    """Tasso annuo delle regole ruolo GAIA (Euribor 6M + delibera) per ogni ruolo, in frazione.

    Solo i ruoli identificati da un anno hanno una regola; per gli altri il valore è None.
    """
    return {r.ruolo: _tasso_regola(db, r.ruolo) for r in config.ruoli}


def parametri_motore(db: Session, giorno: date) -> tuple[RuoloPraticheParametri, Parametri]:
    """La versione in vigore a `giorno` e i parametri pronti per il motore."""
    versione = versione_vigente(db, giorno)
    config = ParametriConfig.model_validate(versione.config)
    return versione, config_a_motore(config, tassi_regole_gaia(db, config))


def config_a_motore(config: ParametriConfig, tassi: dict[str, Decimal | None]) -> Parametri:
    ruoli = tuple(
        ParametriRuolo(
            ruolo=r.ruolo,
            scadenza=r.scadenza,
            euribor_scadenza=r.euribor_scadenza,
            maggiorazione=r.maggiorazione,
            interessi=r.interessi,
            tasso_regole_gaia=tassi.get(r.ruolo),
        )
        for r in config.ruoli
    )
    return Parametri(
        ruoli=ruoli,
        fasce=tuple(FasciaRate(da=f.da, rate=f.rate) for f in config.fasce),
        spread_pre=config.spread_pre,
        spread_post=config.spread_post,
        primo_ruolo_ridotto=config.primo_ruolo_ridotto,
        base=config.base,
        spread_rate=config.spread_rate,
        spese_rata=config.spese_rata,
        max_giorni_euribor=config.max_giorni_euribor,
    )


def config_da_motore(parametri: Parametri) -> ParametriConfig:
    return ParametriConfig(
        spread_pre=parametri.spread_pre,
        spread_post=parametri.spread_post,
        primo_ruolo_ridotto=parametri.primo_ruolo_ridotto,
        base=parametri.base,
        spread_rate=parametri.spread_rate,
        spese_rata=parametri.spese_rata,
        max_giorni_euribor=parametri.max_giorni_euribor,
        ruoli=[
            {
                "ruolo": r.ruolo,
                "scadenza": r.scadenza,
                "euribor_scadenza": r.euribor_scadenza,
                "maggiorazione": r.maggiorazione,
                "interessi": r.interessi,
            }
            for r in parametri.ruoli
        ],
        fasce=[{"da": f.da, "rate": f.rate} for f in parametri.fasce],
    )


def _tasso_regola(db: Session, ruolo: str) -> Decimal | None:
    if not ruolo.isdigit():
        return None
    policy = get_calculation_policy_for_year(db, int(ruolo))
    if policy is None:
        return None
    return Decimal(str(policy.effective_interest_rate_percent)) / CENTO
