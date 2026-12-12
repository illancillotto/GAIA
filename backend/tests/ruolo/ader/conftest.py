"""File AdER sintetici, con la stessa intestazione delle estrazioni reali."""

from __future__ import annotations

from collections.abc import Iterator

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

import app.db.base  # noqa: F401 - registra i modelli referenziati dalle foreign key
from app.core.database import Base

INTESTAZIONE_ARTICOLI = [
    "ANNO RUOLO",
    "NUMERO RUOLO",
    "CODICE FISCALE",
    "DENOMINAZIONE",
    "IDENTIFICATIVO CARTELLA",
    "PROGRESSIVO TRIBUTO IN PARTITA",
    "CODICE TRIBUTO",
    "ANNO TRIBUTO",
    "IMP. CARICO",
    "IMPORTO DISCARICO",
    "IMPORTO SGRAVATO",
    "IMPORTO RISCOSSO",
    "IMPORTO RIMBORSO",
    "IMPORTO MORA",
    "IMPORTO RENDICONTATO",
    "IMPORTO RESIDUO",
    "FLAG SOSPENSIONE",
    "ID. PARTITA ENTE",
    "DATA MINUTA",
    "NUM. MINUTA",
    "INDIRIZZO",
    "LOCALITA",
    "AMBITO",
    "COD.ENTE",
    "DIM. TOTALE CARICO DA NORM.",
    "PROVV. AGEV.",
    "COD. TIPO IMPOSTA",
    "TIPO IMPOSTA",
    "STATO DEF. AGEV.",
    "FLAG TRIB. AGEV. ",
    "PROVV. AGEV DA COOBBL",
]
INTESTAZIONE_CARTELLE = [
    "ANNO RUOLO",
    "NUMERO RUOLO",
    "CODICE FISCALE",
    "DENOMINAZIONE",
    "AVVISI RENDICONTATI PER SUCCESSIVA EMISSIONE DI CARTELLA",
    "CARTELLA",
    "IMPORTO CARICO",
    "IMP. DI CUI VARIAZ. CARICO",
    "DIM. CARICO",
    "IMPORTO RISCOSSO",
    "IMPORTO MORA",
    "RENDICONTATO GIA",
    "IMPORTO RESIDUO",
    "INDIRIZZO",
    "LOCALITA",
    "AMBITO",
    "DATA MINUTA",
    "NUM. MINUTA",
    "DATA NOTIFICA",
    "COD.ENTE",
    "DIM. TOTALE CARICO DA NORM.",
    "PROVV. AGEV.",
    "STATO DEF. AGEV.",
    "PROVV. AGEV DA COOBBL",
]
CF = "PRVPRS80A01G113X"
CARTELLA = "07520130000000100000"
# ID partita da 33 cifre: anno tributo, 15 cifre e, in coda, le 14 cifre del CNC.
CNC = "20130123456789"
ID_PARTITA = "2013" + "0" * 15 + CNC


def articolo(**campi: str) -> dict[str, str]:
    valori = {
        "ANNO RUOLO": "2015",
        "NUMERO RUOLO": "1234",
        "CODICE FISCALE": CF,
        "DENOMINAZIONE": "PROVA PERSONA",
        "IDENTIFICATIVO CARTELLA": CARTELLA,
        "PROGRESSIVO TRIBUTO IN PARTITA": "1",
        "CODICE TRIBUTO": "0648",
        "ANNO TRIBUTO": "2013",
        "IMP. CARICO": "100,50",
        "IMPORTO RESIDUO": "40,25",
        "IMPORTO RISCOSSO": "60,25",
        "ID. PARTITA ENTE": f"       {ID_PARTITA} ",
        "DATA MINUTA": "01/03/2015",
        "NUM. MINUTA": "12",
        "AMBITO": "075",
        "COD.ENTE": "14215",
        "PROVV. AGEV.": "-",
        "COD. TIPO IMPOSTA": "I",
        "TIPO IMPOSTA": "Imposta",
        "PROVV. AGEV DA COOBBL": "NO",
    }
    return valori | campi


def cartella(**campi: str) -> dict[str, str]:
    valori = {
        "ANNO RUOLO": "2015",
        "NUMERO RUOLO": "1234",
        "CODICE FISCALE": CF,
        "DENOMINAZIONE": "PROVA PERSONA",
        "CARTELLA": CARTELLA,
        "IMPORTO CARICO": "100,50",
        "AMBITO": "075",
        "DATA MINUTA": "01/03/2015",
        "NUM. MINUTA": "12",
        "DATA NOTIFICA": "15/06/2015",
        "COD.ENTE": "14215",
        "PROVV. AGEV.": "-",
        "PROVV. AGEV DA COOBBL": "NO",
    }
    return valori | campi


def csv(intestazione: list[str], righe: list[dict[str, str]]) -> list[str]:
    """Le linee del file, con il `;` finale e il CRLF delle estrazioni reali."""
    linee = [";".join(intestazione) + ";\r\n"]
    linee += [";".join(r.get(c, "") for c in intestazione) + ";\r\n" for r in righe]
    return linee


@pytest.fixture
def db() -> Iterator[Session]:
    engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        yield session
    engine.dispose()
