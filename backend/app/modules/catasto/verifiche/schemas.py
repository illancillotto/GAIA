"""Contratto API della verifica territoriale."""

from __future__ import annotations

from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

Stato = Literal[
    "da_verificare", "in_lavorazione", "verificata", "attesa_documenti", "non_verificabile"
]
Motivazione = Literal[
    "non_rilevata_ruolo",
    "intestatario_da_verificare",
    "possibile_errore_catastale",
    "possibile_mancato_assoggettamento",
    "verifica_avviso",
    "verifica_pagamento",
    "necessaria_visura",
    "altra_anomalia",
]
# Esito di un'annualità per la particella: l'assenza di righe non è mai una prova di omissione.
EsitoAnno = Literal[
    "presente", "assente_attestata", "non_disponibile", "non_verificabile", "ambiguo"
]
ANNO_CORRENTE = 2025


class VerificaFiltri(BaseModel):
    distretto: str | None = Field(default=None, max_length=10)
    comune: str | None = Field(default=None, max_length=100)
    foglio: str | None = Field(default=None, max_length=10)
    particella: str | None = Field(default=None, max_length=20)
    anno: int = Field(default=ANNO_CORRENTE, ge=2000, le=2100)
    stato: Stato | None = None
    assegnataria_id: int | None = None
    accorpamenti: bool = Field(
        default=False,
        description="Solo particelle che ne hanno assorbite altre e iscritte a ruolo solo in parte",
    )

    @field_validator("distretto", "comune", "foglio", "particella")
    @classmethod
    def _blank_is_none(cls, value: str | None) -> str | None:
        return value.strip() or None if value else None

    @property
    def ha_perimetro(self) -> bool:
        """Le particelle senza verifica si elencano solo dentro un distretto o un comune.

        Gli accorpamenti da controllare sono pochi: si elencano anche su tutto il territorio.
        """
        return bool(self.distretto or self.comune or self.accorpamenti)


class ElencoFiltri(VerificaFiltri):
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=25, ge=1, le=100)


class LayerFiltri(VerificaFiltri):
    bbox: str | None = Field(
        default=None, max_length=120, description="minx,miny,maxx,maxy in WGS84"
    )
    limit: int = Field(default=4000, ge=1, le=8000)


class Riferimento(BaseModel):
    comune: str | None
    codice_catastale: str | None
    sezione: str | None
    foglio: str
    particella: str
    subalterno: str | None


class AccorpamentoSintesi(BaseModel):
    """Confronto mostrato nell'elenco degli accorpamenti da controllare."""

    assorbite: int
    superficie_mancante_mq: float


class VerificaRiga(BaseModel):
    particella_id: UUID
    riferimento: Riferimento
    distretto: str | None
    stato: Stato
    registrata: bool
    motivazione: Motivazione | None = None
    assegnataria_id: int | None = None
    assegnataria: str | None = None
    aggiornata_il: datetime | None = None
    version: int = 0
    accorpamento: AccorpamentoSintesi | None = None


class VerificaElenco(BaseModel):
    items: list[VerificaRiga]
    total: int
    page: int
    page_size: int
    perimetro_richiesto: bool


class VerificaRiepilogo(BaseModel):
    totale: int
    da_verificare: int
    in_lavorazione: int
    verificata: int
    attesa_documenti: int
    non_verificabile: int
    pratiche_in_attesa: int
    avanzamento_pct: float
    perimetro_richiesto: bool


class VerificaLayer(BaseModel):
    type: Literal["FeatureCollection"] = "FeatureCollection"
    features: list[dict]
    truncated: bool
    limit: int


class Operatore(BaseModel):
    id: int
    nome: str


class VerificaSalvataggio(BaseModel):
    expected_version: int = Field(ge=0, description="0 per una verifica nuova")
    azione: Literal[
        "salva", "in_lavorazione", "approfondimento", "completa", "non_verificabile"
    ] = "salva"
    stato: Stato
    motivazione: Motivazione | None = None
    note: str | None = Field(default=None, max_length=5000)
    anno_riferimento: int = Field(default=ANNO_CORRENTE, ge=2000, le=2100)
    # L'operatore non si sceglie: è sempre l'utente collegato che salva.
    data_verifica: date | None = None
    prossima_attivita: str | None = Field(default=None, max_length=300)
    prossima_attivita_entro: date | None = None
    documento_ids: list[UUID] = Field(default_factory=list, max_length=50)
    pratica_id: UUID | None = None


class VerificaStato(BaseModel):
    id: UUID
    particella_id: UUID
    stato: Stato
    motivazione: Motivazione | None
    note: str | None
    anno_riferimento: int
    assegnataria_id: int | None
    assegnataria: str | None
    data_verifica: date | None
    prossima_attivita: str | None
    prossima_attivita_entro: date | None
    documento_ids: list[UUID]
    pratica_id: UUID | None
    version: int
    aperta_da: str | None
    aperta_il: datetime | None
    aggiornata_da: str | None
    aggiornata_il: datetime | None


class VerificaEvento(BaseModel):
    version: int
    azione: str
    autore: str | None
    creato_il: datetime | None
    modifiche: dict


class AnnoStorico(BaseModel):
    anno: int
    esito: EsitoAnno
    spiegazione: str


class RigaRuolo(BaseModel):
    """Una riga particella del ruolo: importi della sola riga, stato e pagamenti dell'intero avviso."""

    anno: int
    riga_id: UUID
    avviso_id: UUID
    codice_cnc: str | None
    contribuente: str | None
    codice_fiscale: str | None
    codice_partita: str | None
    riferimento_fonte: str
    riferimento_diverso: bool
    abbinamento: str | None
    importo_manutenzione: float | None
    importo_irrigazione: float | None
    importo_istituzionale: float | None
    stato_pagamento_avviso: str | None
    saldo_avviso: float | None


class Documento(BaseModel):
    id: UUID
    creato_il: datetime | None
    descrizione: str


class Pratica(BaseModel):
    id: UUID
    stato: str
    version: int
    collegata: bool


class PraticaApribile(BaseModel):
    indice_id: UUID
    etichetta: str


class ParticellaCollegata(BaseModel):
    """L'altra particella di un accorpamento, con la prova della soppressione quando c'è."""

    particella_id: UUID
    riferimento: Riferimento
    certezza: Literal["visura", "probabile"]
    soppressa_dal: date | None
    documento_id: UUID | None
    quota: float
    superficie_mq: float
    superficie_ruolo_mq: float | None


class Accorpamento(BaseModel):
    """Particelle assorbite e confronto tra superficie a ruolo dell'anno e superficie attuale."""

    superficie_attuale_mq: float
    superficie_ruolo_mq: float | None
    totale_ruolo_mq: float
    superficie_mancante_mq: float
    da_controllare: bool
    assorbite: list[ParticellaCollegata]


class VerificaDettaglio(BaseModel):
    particella_id: UUID
    riferimento: Riferimento
    distretto: str | None
    nome_distretto: str | None
    superficie_mq: float | None
    stato_catastale: str
    intestatari: list[dict]
    utenze: int
    anomalie_aperte: list[str]
    anno: int
    presenza_anno: EsitoAnno
    storico: list[AnnoStorico]
    righe_ruolo: list[RigaRuolo]
    righe_ambigue: int
    documenti: list[Documento]
    pratiche: list[Pratica]
    pratiche_apribili: list[PraticaApribile]
    geometria: dict | None
    accorpamento: Accorpamento | None
    confluita_in: ParticellaCollegata | None
    verifica: VerificaStato | None
    eventi: list[VerificaEvento]
