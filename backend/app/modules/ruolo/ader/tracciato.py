"""Lettura delle estrazioni CSV della consultazione ruoli AdER (area enti).

File con `;` come separatore, una riga di intestazione e un `;` finale; importi con
la virgola decimale e il punto delle migliaia, date gg/mm/aaaa. Il tipo del file si riconosce
dall'intestazione, non dal nome.
"""

import csv
from collections.abc import Callable, Iterable, Iterator
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from typing import Any

CODICE_ENTE = "14215"
LUNGHEZZA_CNC = 14
LUNGHEZZA_ID_PARTITA_CNC = 33


class TracciatoNonRiconosciuto(ValueError):
    """L'intestazione non corrisponde a nessun tracciato gestito."""


def _testo(valore: str) -> str | None:
    return valore or None


def _intero(valore: str) -> int | None:
    return int(valore) if valore else None


def _importo(valore: str) -> Decimal:
    if not valore:
        return Decimal("0")
    try:
        return Decimal(valore.replace(".", "").replace(",", "."))
    except InvalidOperation as exc:
        raise ValueError(f"importo non valido: {valore!r}") from exc


def _data(valore: str) -> date | None:
    return datetime.strptime(valore, "%d/%m/%Y").date() if valore else None


def _provvedimento(valore: str) -> str | None:
    return None if valore in ("", "-") else valore


def _si(valore: str) -> bool:
    return valore == "SI"


def _sospeso(valore: str) -> bool:
    return valore == "S"


Conversione = Callable[[str], Any]

_CHIAVE_RUOLO: dict[str, tuple[str, Conversione]] = {
    "ANNO RUOLO": ("anno_ruolo", int),
    "NUMERO RUOLO": ("numero_ruolo", int),
    "CODICE FISCALE": ("codice_fiscale", str),
}

COLONNE: dict[str, dict[str, tuple[str, Conversione]]] = {
    "articoli": _CHIAVE_RUOLO
    | {
        "ID. PARTITA ENTE": ("id_partita_ente", str),
        "PROGRESSIVO TRIBUTO IN PARTITA": ("progressivo_tributo", int),
        "IDENTIFICATIVO CARTELLA": ("cartella", str),
        "CODICE TRIBUTO": ("codice_tributo", str),
        "ANNO TRIBUTO": ("anno_tributo", _intero),
        "COD. TIPO IMPOSTA": ("tipo_imposta", _testo),
        "IMP. CARICO": ("carico", _importo),
        "IMPORTO DISCARICO": ("discarico", _importo),
        "IMPORTO SGRAVATO": ("sgravato", _importo),
        "IMPORTO RISCOSSO": ("riscosso", _importo),
        "IMPORTO RIMBORSO": ("rimborso", _importo),
        "IMPORTO MORA": ("mora", _importo),
        "IMPORTO RENDICONTATO": ("rendicontato", _importo),
        "IMPORTO RESIDUO": ("residuo", _importo),
        "DIM. TOTALE CARICO DA NORM.": ("diminuzione_da_norma", _importo),
        "FLAG SOSPENSIONE": ("sospeso", _sospeso),
        "PROVV. AGEV.": ("provvedimento_agevolazione", _provvedimento),
        "PROVV. AGEV DA COOBBL": ("agevolazione_da_coobbligato", _si),
        "STATO DEF. AGEV.": ("stato_agevolazione", _testo),
        "FLAG TRIB. AGEV.": ("flag_tributo_agevolazione", _testo),
    },
    "cartelle": _CHIAVE_RUOLO
    | {
        "CARTELLA": ("cartella", str),
        "DATA NOTIFICA": ("data_notifica", _data),
        "DATA MINUTA": ("data_minuta", _data),
        "NUM. MINUTA": ("numero_minuta", _intero),
        "AMBITO": ("ambito", _testo),
    },
}

# Colonne aggiunte nelle estrazioni più recenti: se mancano valgono come vuote.
OPZIONALI = frozenset({"PROVV. AGEV DA COOBBL"})

CHIAVI: dict[str, tuple[str, ...]] = {
    "articoli": ("anno_ruolo", "numero_ruolo", "id_partita_ente", "progressivo_tributo"),
    "cartelle": ("anno_ruolo", "numero_ruolo", "cartella"),
}


@dataclass(frozen=True)
class Lettura:
    tipo: str
    righe: Iterator[dict[str, Any] | None]
    """Una riga convertita, oppure None per una riga scartata."""


def leggi(linee: Iterable[str]) -> Lettura:
    """Riconosce il tracciato e restituisce le righe convertite, una alla volta."""
    lettore = csv.reader(linee, delimiter=";")
    intestazione = [colonna.strip() for colonna in next(lettore, [])]
    tipo = _tipo(intestazione)
    posizioni = {
        campo: (intestazione.index(colonna) if colonna in intestazione else None, conversione)
        for colonna, (campo, conversione) in COLONNE[tipo].items()
    }
    ente = intestazione.index("COD.ENTE")
    return Lettura(tipo, (_riga(valori, posizioni, ente) for valori in lettore))


def _tipo(intestazione: list[str]) -> str:
    for tipo, colonne in COLONNE.items():
        if (set(colonne) - OPZIONALI) | {"COD.ENTE"} <= set(intestazione):
            return tipo
    raise TracciatoNonRiconosciuto(
        "Il file non è un'estrazione AdER di articoli o cartelle della consultazione ruoli"
    )


def _riga(
    valori: list[str], posizioni: dict[str, tuple[int | None, Conversione]], ente: int
) -> dict[str, Any] | None:
    valori = [valore.strip() for valore in valori]
    try:
        if valori[ente] != CODICE_ENTE:
            return None
        return {
            campo: conversione("" if i is None else valori[i])
            for campo, (i, conversione) in posizioni.items()
        }
    except (IndexError, ValueError):
        return None


def cnc_della_partita(id_partita_ente: str) -> str | None:
    """Le cifre del CNC consortile contenute nell'ID partita, se ha la forma che lo porta."""
    if len(id_partita_ente) != LUNGHEZZA_ID_PARTITA_CNC or not id_partita_ente.isdigit():
        return None
    return id_partita_ente[-LUNGHEZZA_CNC:]
