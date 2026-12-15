"""Soppressioni catastali lette dal testo delle visure SISTER già in archivio.

Una visura prova la soppressione in due modi: è la visura storica della particella
soppressa, oppure è quella di un'altra particella che la nomina fra gli «immobili
soppressi». La visura della particella stessa prevale sempre su quelle delle altre.
"""

from __future__ import annotations

import re
import uuid
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import date, datetime

# Codice catastale del comune, foglio, particella.
Chiave = tuple[str, str, str]

_RIFERIMENTO = re.compile(r"Foglio:?\s*(\S+)\s+Particella:?\s*(\S+)")
_DAL = re.compile(r"Numero di mappa soppresso dal (\d{2}/\d{2}/\d{4})")
_VARIAZIONE = re.compile(r"variazione in soppressione del (\d{2}/\d{2}/\d{4})", re.IGNORECASE)
_ELENCO = re.compile(r"soppress[oi] i seguenti immobili:?")
_FINE_ELENCO = re.compile(r"variat[oi]|Situazione|immobiliare dal|costituit|soppress")
_NUMERI_SOPPRESSI = "Numeri di mappa soppressi"
_ALLA_SOPPRESSIONE = "alla data di soppressione"


@dataclass(frozen=True)
class Visura:
    documento_id: uuid.UUID
    chiave: Chiave
    osservata_il: date | None
    testo: str


@dataclass(frozen=True)
class Soppressione:
    """Prova di soppressione; `confluite_in` sono i riferimenti indicati come destinazione."""

    documento_id: uuid.UUID
    dal: date | None
    confluite_in: frozenset[tuple[str, str]]


def _data_soppressione(testo: str) -> date | None:
    match = _DAL.search(testo)
    if match is None and (_NUMERI_SOPPRESSI in testo or _ALLA_SOPPRESSIONE in testo):
        match = _VARIAZIONE.search(testo)
    return datetime.strptime(match.group(1), "%d/%m/%Y").date() if match else None


def soppressione_propria(visura: Visura) -> Soppressione | None:
    """La soppressione della particella a cui la visura è intestata."""
    dal = _data_soppressione(visura.testo)
    if dal is None and _NUMERI_SOPPRESSI not in visura.testo:
        return None
    # I riferimenti prima della prima «Situazione» sono le particelle originate o variate.
    testata = visura.testo.split("Situazione dell")[0]
    destinazioni = frozenset(_RIFERIMENTO.findall(testata)) - {visura.chiave[1:]}
    return Soppressione(visura.documento_id, dal, destinazioni)


def soppresse_nominate(testo: str) -> set[tuple[str, str]]:
    """Le altre particelle che la visura elenca come soppresse."""
    nominate: set[tuple[str, str]] = set()
    for elenco in _ELENCO.split(testo)[1:]:
        nominate.update(_RIFERIMENTO.findall(_FINE_ELENCO.split(elenco)[0]))
    return nominate


@dataclass
class Registro:
    """Soppressioni note per riferimento catastale."""

    _proprie: dict[Chiave, tuple[date, Soppressione]] = field(default_factory=dict)
    _nominate: dict[Chiave, dict[tuple[str, str], uuid.UUID]] = field(default_factory=dict)

    @classmethod
    def da_visure(cls, visure: Iterable[Visura]) -> Registro:
        registro = cls()
        for visura in visure:
            registro._aggiungi(visura)
        return registro

    def _aggiungi(self, visura: Visura) -> None:
        osservata = visura.osservata_il or date.min
        propria = soppressione_propria(visura)
        nota = self._proprie.get(visura.chiave)
        if propria is not None and (nota is None or osservata > nota[0]):
            self._proprie[visura.chiave] = (osservata, propria)
        comune, *riferimento = visura.chiave
        for foglio, particella in soppresse_nominate(visura.testo):
            chiamanti = self._nominate.setdefault((comune, foglio, particella), {})
            chiamanti.setdefault((riferimento[0], riferimento[1]), visura.documento_id)

    def cerca(
        self, chiave: Chiave, assorbente: tuple[str, str], con_visura: set[Chiave]
    ) -> Soppressione | None:
        """La prova migliore per `chiave`, preferendo la visura dell'assorbente.

        `con_visura` sono i riferimenti con una visura propria: se questa non dichiara la
        soppressione, la citazione in un'altra visura non basta.
        """
        if chiave in self._proprie:
            return self._proprie[chiave][1]
        chiamanti = self._nominate.get(chiave)
        if not chiamanti or chiave in con_visura:
            return None
        if assorbente in chiamanti:
            return Soppressione(chiamanti[assorbente], None, frozenset({assorbente}))
        return Soppressione(next(iter(chiamanti.values())), None, frozenset())
