"""Import delle pratiche salvate dall'app «Calcolo Tributi».

Totali, rate e importi restano quelli del registro, cioè quelli consegnati ai
contribuenti. Soggetto e avvisi si collegano a GAIA; ciò che non coincide si
segnala e si conserva, il ricalcolo con i parametri GAIA è solo un confronto.
"""

from collections.abc import Iterable
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.ruolo.pratiche import euribor_store, parametri_store, soggetti
from app.modules.ruolo.pratiche.engine import calcola_pratica
from app.modules.ruolo.pratiche.engine_types import (
    TRIBUTI,
    PraticaInput,
    RigaInput,
    TipoRiga,
)
from app.modules.ruolo.pratiche.errors import NonTrovato
from app.modules.ruolo.pratiche.euribor_series import round2
from app.modules.ruolo.pratiche.import_schemas import (
    DifferenzaRiga,
    PraticaImportata,
    PraticaLegacy,
)
from app.modules.ruolo.pratiche.models import (
    RuoloPratica,
    RuoloPraticaEvento,
    RuoloPraticaRiga,
)
from app.modules.ruolo.pratiche.registro_legacy import pratica_da_legacy
from app.modules.ruolo.pratiche.righe_gaia import AvvisoGaia, ImportiRiga, avvisi_per_numero
from app.modules.ruolo.pratiche.righe_pratica import valori_gaia

MOTIVO_REGISTRO = "Importi del registro dell'app, diversi da quelli di GAIA"
_OPZIONI = ("applica_maggiorazione", "interessi", "selezionata")
_CAMPI_RISULTATO = ("rata", "speseRata", "incassRU", "bollettino")


def importa(
    db: Session, pratiche: Iterable[PraticaLegacy], *, actor_id: int
) -> list[PraticaImportata]:
    """Importa le pratiche non ancora presenti; fa flush, il commit spetta al chiamante."""
    return [_importa_una(db, p, actor_id) for p in pratiche]


def _importa_una(db: Session, legacy: PraticaLegacy, actor_id: int) -> PraticaImportata:
    esito = PraticaImportata(legacy_id=legacy.id, esito="gia_presente", totale=legacy.totale)
    esistente = db.scalar(select(RuoloPratica.id).where(RuoloPratica.legacy_id == legacy.id))
    if esistente is not None:
        esito.pratica_id = esistente
        return esito
    calcolo = pratica_da_legacy(legacy.pratica)
    usate = _righe_usate(legacy, calcolo)
    avvisi = avvisi_per_numero(db, [numero for numero, _ in usate if numero])
    subject_id, esito.esito = _soggetto(db, legacy.cf, avvisi.values())
    if subject_id is None:
        return esito
    uguale = _pratica_identica(db, legacy, subject_id)
    if uguale is not None:
        esito.esito, esito.pratica_id = "doppione", uguale
        return esito
    righe = []
    for posizione, (numero, riga) in enumerate(usate):
        avviso = avvisi.get(numero or "")
        differenza = _differenza(riga, numero, avviso, subject_id)
        if differenza is not None:
            esito.differenze.append(differenza)
        righe.append(_riga(posizione, riga, numero, avviso))
    esito.totale_ricalcolato = _ricalcola(db, calcolo)
    pratica = _pratica(legacy, calcolo, subject_id, actor_id)
    pratica.righe = righe
    db.add(pratica)
    db.flush()
    esito.pratica_id = pratica.id
    _evento(db, pratica, legacy, esito, actor_id)
    return esito


def _pratica_identica(db: Session, legacy: PraticaLegacy, subject_id: UUID) -> UUID | None:
    """Una pratica già importata con lo stesso contenuto, salvata due volte nell'app."""
    query = select(RuoloPratica).where(
        RuoloPratica.subject_id == subject_id,
        RuoloPratica.origine == "registro_app",
        RuoloPratica.totale == round2(legacy.totale),
    )
    contenuto = _contenuto(legacy)
    uguali = (p.id for p in db.scalars(query) if p.atto_json["registro_app"] == contenuto)
    return next(uguali, None)


def _contenuto(legacy: PraticaLegacy) -> dict[str, Any]:
    return legacy.model_dump(mode="json")["pratica"]


def _righe_usate(
    legacy: PraticaLegacy, calcolo: PraticaInput
) -> list[tuple[str | None, RigaInput]]:
    """L'app salva una riga per ogni ruolo, anche vuota: si tengono quelle compilate."""
    numeri = [str(r.get("avviso") or "").strip() or None for r in legacy.pratica.get("ruoli", [])]
    return [
        (numero, riga)
        for numero, riga in zip(numeri, calcolo.righe, strict=True)
        if numero or riga.oneri or any(riga.carichi.values())
    ]


def _soggetto(db: Session, codice: str, avvisi: Iterable[AvvisoGaia]) -> tuple[UUID | None, str]:
    """Il soggetto col codice fiscale; se sono più d'uno decide l'intestatario degli avvisi."""
    candidati = soggetti.per_codice_fiscale(db, codice)
    if not candidati:
        return None, "soggetto_mancante"
    if len(candidati) > 1:
        candidati &= {a.subject_id for a in avvisi}
    if len(candidati) != 1:
        return None, "soggetto_ambiguo"
    return candidati.pop(), "importata"


def _importi(riga: RigaInput) -> ImportiRiga:
    return ImportiRiga(
        carichi={t: round2(v) for t, v in riga.carichi.items()},
        sgravi={t: round2(v) for t, v in riga.sgravi.items()},
        rimborso=round2(riga.rimborso),
        oneri=round2(riga.oneri),
    )


def _differenza(
    riga: RigaInput, numero: str | None, avviso: AvvisoGaia | None, subject_id: UUID
) -> DifferenzaRiga | None:
    if riga.tipo is TipoRiga.ADER:
        return None
    importi = _importi(riga)
    if numero is None:
        motivo = "avviso_senza_numero"
    elif avviso is None:
        motivo = "avviso_non_trovato"
    elif avviso.subject_id != subject_id:
        motivo = "avviso_di_altro_soggetto"
    elif not avviso.coincide(importi):
        motivo = "importi_diversi"
    else:
        return None
    return DifferenzaRiga(
        ruolo=riga.ruolo,
        avviso=numero,
        motivo=motivo,
        registro=importi.model_dump(mode="json"),
        gaia=valori_gaia(avviso) if avviso else None,
    )


def _riga(
    posizione: int, riga: RigaInput, numero: str | None, avviso: AvvisoGaia | None
) -> RuoloPraticaRiga:
    importi = _importi(riga)
    opzioni: dict[str, Any] = {nome: getattr(riga, nome) for nome in _OPZIONI}
    opzioni["acconto_su"] = [t for t in TRIBUTI if t in riga.acconto_su]
    opzioni["data_inizio"] = _iso(riga.data_inizio)
    opzioni["data_fine"] = _iso(riga.data_fine)
    return RuoloPraticaRiga(
        posizione=posizione,
        avviso_id=avviso.avviso_id if avviso else None,
        riferimento=None if avviso else numero,
        ruolo=riga.ruolo,
        tipo=riga.tipo.value,
        opzioni=opzioni,
        importi=importi.model_dump(mode="json"),
        importi_manuali=True,
        importi_gaia=valori_gaia(avviso) if avviso else None,
        motivo=MOTIVO_REGISTRO if avviso and not avviso.coincide(importi) else None,
    )


def _iso(giorno: date | None) -> str | None:
    return giorno.isoformat() if giorno else None


def _ricalcola(db: Session, calcolo: PraticaInput) -> Decimal | None:
    try:
        _, parametri = parametri_store.parametri_motore(db, calcolo.data_calcolo)
    except NonTrovato:
        return None
    return calcola_pratica(calcolo, parametri, euribor_store.serie_motore(db)).totale


def _pratica(
    legacy: PraticaLegacy, calcolo: PraticaInput, subject_id: UUID, actor_id: int
) -> RuoloPratica:
    totale = round2(legacy.totale)
    rateizzato = legacy.totaleRateizzato if calcolo.n_rate else None
    extra = legacy.model_extra or {}
    risultato = {"totale": str(totale), "n_rate": calcolo.n_rate}
    return RuoloPratica(
        subject_id=subject_id,
        stato="confermata",
        origine="registro_app",
        legacy_id=legacy.id,
        data_calcolo=calcolo.data_calcolo,
        metodo_interessi=calcolo.metodo_interessi.value,
        input_json=_opzioni_calcolo(calcolo),
        atto_json={
            "intestatario": {"nome": legacy.ditta, "codice_fiscale": legacy.cf},
            "richiedente": legacy.pratica.get("istanza"),
            "operatore": legacy.operatore,
            "registro_app": _contenuto(legacy),
        },
        risultato_json=risultato | {k: extra.get(k) for k in _CAMPI_RISULTATO},
        totale=totale,
        n_rate=calcolo.n_rate,
        totale_rateizzato=None if rateizzato is None else round2(rateizzato),
        versione=1,
        created_by=actor_id,
        updated_by=actor_id,
        confermata_at=_istante(extra.get("aggiornatoIl")),
    )


def _opzioni_calcolo(calcolo: PraticaInput) -> dict[str, Any]:
    """Le stesse chiavi di `CalcoloIn` senza le righe, che stanno nella loro tabella."""
    return {
        "data_calcolo": calcolo.data_calcolo.isoformat(),
        "metodo_interessi": calcolo.metodo_interessi.value,
        "euribor_manuale": _testo(calcolo.euribor_manuale),
        "acconto_importo": str(calcolo.acconto_importo),
        "acconto_data": _iso(calcolo.acconto_data),
        "spese_notifica": str(calcolo.spese_notifica),
        "spese_postali": str(calcolo.spese_postali),
        "n_rate": calcolo.n_rate,
        "data_prima_rata": _iso(calcolo.data_prima_rata),
        "spese_rata": _testo(calcolo.spese_rata),
        "escludi_interessi_rate": calcolo.escludi_interessi_rate,
    }


def _testo(valore: Decimal | None) -> str | None:
    return None if valore is None else str(valore)


def _istante(valore: object) -> datetime | None:
    try:
        istante = datetime.fromisoformat(str(valore))
    except ValueError:
        return None
    return istante if istante.tzinfo else istante.replace(tzinfo=UTC)


def _evento(
    db: Session, pratica: RuoloPratica, legacy: PraticaLegacy, esito: PraticaImportata, actor: int
) -> None:
    db.add(
        RuoloPraticaEvento(
            pratica_id=pratica.id,
            tipo="importata",
            versione=1,
            utente_id=actor,
            dettaglio={
                "operatore": legacy.operatore,
                "totale": str(pratica.totale),
                "totale_ricalcolato": _testo(esito.totale_ricalcolato),
                "differenze": [d.model_dump(mode="json") for d in esito.differenze],
            },
        )
    )
    db.flush()
