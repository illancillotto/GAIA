"""Scheda completa di una particella per il wizard, caricata solo alla selezione."""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.application_user import ApplicationUser
from app.models.catasto_phase1 import CatParticella
from app.modules.catasto.verifiche import collegamenti
from app.modules.catasto.verifiche.models import (
    CatVerificaTerritoriale,
    CatVerificaTerritorialeEvento,
)
from app.modules.catasto.verifiche.perimetro import user_names
from app.modules.catasto.verifiche.schemas import (
    Riferimento,
    VerificaDettaglio,
    VerificaEvento,
    VerificaStato,
)
from app.modules.catasto.verifiche.storico import storico

MAX_EVENTI = 30


def particella_or_404(db: Session, particella_id: uuid.UUID) -> CatParticella:
    particella = db.get(CatParticella, particella_id)
    if particella is None:
        raise LookupError("Particella non trovata")
    return particella


def verifica_of(db: Session, particella_id: uuid.UUID) -> CatVerificaTerritoriale | None:
    return db.scalar(
        select(CatVerificaTerritoriale).where(
            CatVerificaTerritoriale.particella_id == particella_id
        )
    )


def stato_view(db: Session, verifica: CatVerificaTerritoriale | None) -> VerificaStato | None:
    if verifica is None:
        return None
    names = user_names(db, {verifica.assegnataria_id, verifica.aperta_da, verifica.aggiornata_da})
    return VerificaStato(
        id=verifica.id,
        particella_id=verifica.particella_id,
        stato=verifica.stato,
        motivazione=verifica.motivazione,
        note=verifica.note,
        anno_riferimento=verifica.anno_riferimento,
        assegnataria_id=verifica.assegnataria_id,
        assegnataria=names.get(verifica.assegnataria_id),
        data_verifica=verifica.data_verifica,
        prossima_attivita=verifica.prossima_attivita,
        prossima_attivita_entro=verifica.prossima_attivita_entro,
        documento_ids=verifica.documento_ids or [],
        pratica_id=verifica.pratica_id,
        version=verifica.version,
        aperta_da=names.get(verifica.aperta_da),
        aperta_il=verifica.aperta_il,
        aggiornata_da=names.get(verifica.aggiornata_da),
        aggiornata_il=verifica.aggiornata_il,
    )


def eventi(db: Session, verifica: CatVerificaTerritoriale | None) -> list[VerificaEvento]:
    if verifica is None:
        return []
    rows = list(
        db.scalars(
            select(CatVerificaTerritorialeEvento)
            .where(CatVerificaTerritorialeEvento.verifica_id == verifica.id)
            .order_by(CatVerificaTerritorialeEvento.version.desc())
            .limit(MAX_EVENTI)
        )
    )
    names = user_names(db, {row.autore_id for row in rows})
    return [
        VerificaEvento(
            version=row.version,
            azione=row.azione,
            autore=names.get(row.autore_id),
            creato_il=row.creato_il,
            modifiche=row.modifiche,
        )
        for row in rows
    ]


def _stato_catastale(particella: CatParticella) -> str:
    if particella.suppressed:
        return "soppressa"
    return "corrente" if particella.is_current else "non più corrente"


def pratiche_consentite(db: Session, particella: CatParticella, anno: int) -> set[uuid.UUID]:
    righe = storico(db, particella, anno).righe_sorgente
    verifica = verifica_of(db, particella.id)
    linked, _ = collegamenti.pratiche(db, righe, verifica.pratica_id if verifica else None)
    return {item.id for item in linked}


def dettaglio(
    db: Session, particella: CatParticella, anno: int, user: ApplicationUser
) -> VerificaDettaglio:
    history = storico(db, particella, anno)
    verifica = verifica_of(db, particella.id)
    intestatari, utenze = collegamenti.intestatari(db, particella.id)
    pratiche, apribili = collegamenti.pratiche(
        db, history.righe_sorgente, verifica.pratica_id if verifica else None
    )
    return VerificaDettaglio(
        particella_id=particella.id,
        riferimento=Riferimento(
            comune=particella.nome_comune,
            codice_catastale=particella.codice_catastale,
            sezione=particella.sezione_catastale,
            foglio=particella.foglio,
            particella=particella.particella,
            subalterno=particella.subalterno,
        ),
        distretto=particella.num_distretto,
        nome_distretto=particella.nome_distretto,
        superficie_mq=float(particella.superficie_mq)
        if particella.superficie_mq is not None
        else None,
        stato_catastale=_stato_catastale(particella),
        intestatari=intestatari,
        utenze=utenze,
        anomalie_aperte=collegamenti.anomalie_aperte(db, particella.id),
        anno=anno,
        presenza_anno=history.esito(anno),
        storico=history.anni,
        righe_ruolo=history.righe,
        righe_ambigue=history.righe_ambigue,
        documenti=collegamenti.documenti(db, particella, user),
        pratiche=pratiche,
        pratiche_apribili=apribili,
        geometria=collegamenti.geometria(db, particella),
        verifica=stato_view(db, verifica),
        eventi=eventi(db, verifica),
    )
