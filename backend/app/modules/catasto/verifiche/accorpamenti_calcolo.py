"""Calcolo degli accorpamenti: geometrie AdE e visure in archivio, senza toccare altri dati.

Una particella storica coperta dalle particelle AdE è confluita in quella che ne contiene la
parte maggiore. Il legame è «visura» se una visura ne prova la soppressione; è «probabile» se
la vecchia particella è tutta dentro una AdE che si è ingrandita o che ne ha già assorbite
altre con prova. I numeri uguali (stessa particella ridisegnata), le strade e le acque non
sono accorpamenti. Le funzioni non eseguono il commit.
"""

from __future__ import annotations

import uuid
from collections import Counter
from dataclasses import dataclass
from typing import Any

from sqlalchemy import Row, delete, insert, text
from sqlalchemy.orm import Session

from app.modules.catasto.verifiche.models import CatAccorpamento
from app.modules.catasto.verifiche.visure_soppressione import (
    Chiave,
    Registro,
    Soppressione,
    Visura,
)

QUOTA_INTERA = 0.95
IOU_IDENTICA = 0.9

# Per ogni particella storica coperta oltre il 95% dalle AdE, quella che ne contiene di più.
_COPPIE_SQL = """
    WITH storiche AS MATERIALIZED (
        SELECT id, geometry AS originale, ST_MakeValid(ST_Transform(geometry, 32632)) AS g
        FROM cat_particelle
        WHERE is_current AND source_type = 'shapefile' AND nome_comune IS NOT NULL
          AND geometry IS NOT NULL AND NOT ST_IsEmpty(geometry)
    ), vicine AS MATERIALIZED (
        SELECT s.id AS particella_id, a.id AS assorbente_id, s.g,
               ST_MakeValid(ST_Transform(a.geometry, 32632)) AS ga
        FROM storiche s
        JOIN cat_particelle a ON a.geometry && s.originale
        WHERE a.is_current AND NOT a.suppressed AND a.source_type = 'ade_wfs'
    ), misure AS MATERIALIZED (
        SELECT particella_id, assorbente_id, ST_Area(g) AS area, ST_Area(ga) AS area_assorbente,
               ST_Area(ST_Intersection(g, ga)) AS comune
        FROM vicine WHERE ST_Intersects(g, ga)
    ), migliori AS MATERIALIZED (
        SELECT DISTINCT ON (particella_id) *,
               sum(comune) OVER (PARTITION BY particella_id) AS coperta
        FROM misure WHERE area > 0
        ORDER BY particella_id, comune DESC, assorbente_id
    ), prima AS MATERIALIZED (
        SELECT DISTINCT ON (h.particella_id) h.particella_id,
               ST_Area(ST_Transform(h.geometry, 32632)) AS area
        FROM cat_particelle_history h
        WHERE h.geometry IS NOT NULL
          AND h.particella_id IN (SELECT assorbente_id FROM migliori)
        ORDER BY h.particella_id, h.changed_at, h.history_id
    )
    SELECT m.particella_id, m.assorbente_id, m.area, m.area_assorbente,
           m.comune / m.area AS quota,
           m.comune / (m.area + m.area_assorbente - m.comune) AS iou,
           COALESCE(h.area < 0.8 * m.area_assorbente AND m.area_assorbente - h.area > 50, false)
               AS cresciuta,
           COALESCE(p.codice_catastale, '') AS codice, COALESCE(p.foglio, '') AS foglio,
           p.particella, COALESCE(a.foglio, '') AS foglio_assorbente,
           a.particella AS particella_assorbente
    FROM migliori m
    JOIN cat_particelle p ON p.id = m.particella_id
    JOIN cat_particelle a ON a.id = m.assorbente_id
    LEFT JOIN prima h ON h.particella_id = m.assorbente_id
    WHERE m.coperta > 0.95 * m.area
    ORDER BY m.particella_id
"""

_RIGA_UTILE = "foglio|soppress|variati i seguenti|situazione dell|immobiliare dal"
_VISURE_SQL = f"""
    SELECT e.document_id, e.observed_at, s.comune_codice, s.foglio, s.particella,
           (SELECT string_agg(riga, E'\\n' ORDER BY posizione)
            FROM json_array_elements_text(e.payload_json->'raw_lines')
                 WITH ORDINALITY AS righe(riga, posizione)
            WHERE riga ~* '{_RIGA_UTILE}') AS testo
    FROM catasto_sister_parcels s
    JOIN catasto_sister_extractions e ON e.id = s.extraction_id
    WHERE json_typeof(e.payload_json->'raw_lines') = 'array'
      AND (e.payload_json->'raw_lines')::text ~* 'soppress'
    ORDER BY e.observed_at NULLS FIRST, e.document_id
"""
_CON_VISURA_SQL = "SELECT DISTINCT comune_codice, foglio, particella FROM catasto_sister_parcels"


@dataclass(frozen=True)
class Legame:
    particella_id: uuid.UUID
    assorbente_id: uuid.UUID
    certezza: str
    quota: float
    superficie_mq: float
    superficie_assorbente_mq: float
    prova: Soppressione | None


def _registro(db: Session) -> Registro:
    rows = db.execute(text(_VISURE_SQL).execution_options(yield_per=500))
    return Registro.da_visure(
        Visura(
            row.document_id,
            (row.comune_codice, row.foglio, row.particella),
            row.observed_at,
            row.testo,
        )
        for row in rows
    )


def _esclusa(coppia: Row) -> bool:
    """Stesso numero, strade e acque: differenze di disegno, non accorpamenti."""
    nome = coppia.particella.upper()
    return coppia.particella == coppia.particella_assorbente or "STRADA" in nome or "ACQUA" in nome


def _legame(coppia: Row, certezza: str, prova: Soppressione | None) -> Legame:
    return Legame(
        coppia.particella_id,
        coppia.assorbente_id,
        certezza,
        # Uno scarto al bordo non è una divisione: oltre il 95% la particella è intera.
        1.0 if coppia.quota >= QUOTA_INTERA else round(coppia.quota, 4),
        coppia.area,
        coppia.area_assorbente,
        prova,
    )


def _provato(coppia: Row, registro: Registro, con_visura: set[Chiave]) -> Legame | None:
    if _esclusa(coppia):
        return None
    assorbente = (coppia.foglio_assorbente, coppia.particella_assorbente)
    chiave = (coppia.codice, coppia.foglio, coppia.particella)
    prova = registro.cerca(chiave, assorbente, con_visura)
    # Particella divisa fra più AdE: vale solo se la visura nomina proprio questa.
    if prova is None or (coppia.quota < QUOTA_INTERA and assorbente not in prova.confluite_in):
        return None
    return _legame(coppia, "visura", prova)


def _probabile(coppia: Row, assorbenti: set[uuid.UUID], con_visura: set[Chiave]) -> bool:
    return (
        not _esclusa(coppia)
        and (coppia.codice, coppia.foglio, coppia.particella) not in con_visura
        and coppia.quota >= QUOTA_INTERA
        and coppia.iou <= IOU_IDENTICA
        and (coppia.cresciuta or coppia.assorbente_id in assorbenti)
    )


def calcola(db: Session) -> list[Legame]:
    coppie = db.execute(text(_COPPIE_SQL)).all()
    registro = _registro(db)
    con_visura: set[Chiave] = {tuple(row) for row in db.execute(text(_CON_VISURA_SQL))}
    provati = [legame for coppia in coppie if (legame := _provato(coppia, registro, con_visura))]
    note = {legame.particella_id for legame in provati}
    assorbenti = {legame.assorbente_id for legame in provati}
    return provati + [
        _legame(coppia, "probabile", None)
        for coppia in coppie
        if coppia.particella_id not in note and _probabile(coppia, assorbenti, con_visura)
    ]


def esame(legami: list[Legame]) -> dict[str, Any]:
    certezze = Counter(legame.certezza for legame in legami)
    return {
        "visura": certezze["visura"],
        "probabile": certezze["probabile"],
        "assorbenti": len({legame.assorbente_id for legame in legami}),
        "divise": sum(legame.quota < 1 for legame in legami),
    }


def svuota(db: Session) -> int:
    return db.execute(delete(CatAccorpamento)).rowcount


def sostituisci(db: Session, legami: list[Legame]) -> int:
    """Riscrive la tabella con il nuovo calcolo e restituisce le righe presenti prima."""
    precedenti = svuota(db)
    righe = [
        {
            "id": uuid.uuid4(),
            "particella_id": legame.particella_id,
            "assorbente_id": legame.assorbente_id,
            "certezza": legame.certezza,
            "soppressa_dal": legame.prova.dal if legame.prova else None,
            "documento_id": legame.prova.documento_id if legame.prova else None,
            "quota": legame.quota,
            "superficie_mq": round(legame.superficie_mq, 2),
            "superficie_assorbente_mq": round(legame.superficie_assorbente_mq, 2),
        }
        for legame in legami
    ]
    if righe:
        db.execute(insert(CatAccorpamento), righe)
    return precedenti
