"""Import idempotente delle estrazioni AdER: upsert per chiave naturale.

Ogni file è una fotografia completa: le righe presenti puntano al nuovo import,
quelle assenti restano con l'import precedente e si contano come sparite.
"""

from collections.abc import Iterable, Iterator
from itertools import islice
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import func, select
from sqlalchemy.dialects import postgresql, sqlite
from sqlalchemy.orm import Session

from app.modules.ruolo.ader.models import RuoloAderArticolo, RuoloAderCartella, RuoloAderImport
from app.modules.ruolo.ader.tracciato import CHIAVI, cnc_della_partita, leggi
from app.modules.ruolo.models import RuoloAvviso

MODELLI = {"articoli": RuoloAderArticolo, "cartelle": RuoloAderCartella}
BLOCCO = 2000
_INSERT = {"postgresql": postgresql.insert, "sqlite": sqlite.insert}


def importa(
    db: Session, linee: Iterable[str], *, nome_file: str, sha256: str, actor_id: int | None
) -> RuoloAderImport:
    """Importa un file AdER nella transazione di `db`, senza commit."""
    lettura = leggi(linee)
    modello = MODELLI[lettura.tipo]
    esito = RuoloAderImport(
        id=uuid4(),
        tipo=lettura.tipo,
        nome_file=nome_file,
        sha256=sha256,
        righe=0,
        scartate=0,
        nuove=0,
        sparite=0,
        agganciate=0,
        created_by=actor_id,
    )
    db.add(esito)
    db.flush()
    prima = _conta(db, modello)
    righe = _valide(lettura.righe, esito)
    if lettura.tipo == "articoli":
        righe = _con_avviso(righe, _avvisi(db))
    for blocco in _blocchi(righe):
        _upsert(db, modello, CHIAVI[lettura.tipo], blocco, esito.id)
    esito.nuove = _conta(db, modello) - prima
    esito.sparite = _conta(db, modello, modello.ultimo_import_id != esito.id)
    if lettura.tipo == "articoli":
        esito.agganciate = _conta(
            db,
            modello,
            RuoloAderArticolo.ultimo_import_id == esito.id,
            RuoloAderArticolo.avviso_id.is_not(None),
        )
    db.flush()
    return esito


def _valide(
    righe: Iterator[dict[str, Any] | None], esito: RuoloAderImport
) -> Iterator[dict[str, Any]]:
    for riga in righe:
        esito.righe += 1
        if riga is None:
            esito.scartate += 1
        else:
            yield riga


def _avvisi(db: Session) -> dict[tuple[str, int], UUID]:
    """Gli avvisi consortili per (cifre del CNC, anno tributario)."""
    righe = db.execute(select(RuoloAvviso.codice_cnc, RuoloAvviso.anno_tributario, RuoloAvviso.id))
    return {
        (cnc.removeprefix("01.").replace(".", ""), anno): avviso_id
        for cnc, anno, avviso_id in righe
    }


def _con_avviso(
    righe: Iterator[dict[str, Any]], avvisi: dict[tuple[str, int], UUID]
) -> Iterator[dict[str, Any]]:
    for riga in righe:
        cnc = cnc_della_partita(riga["id_partita_ente"])
        riga["avviso_id"] = avvisi.get((cnc, riga["anno_tributo"])) if cnc else None
        yield riga


def _blocchi(righe: Iterator[dict[str, Any]]) -> Iterator[list[dict[str, Any]]]:
    while blocco := list(islice(righe, BLOCCO)):
        yield blocco


def _upsert(
    db: Session, modello, chiave: tuple[str, ...], righe: list[dict[str, Any]], import_id: UUID
) -> None:
    # Una chiave ripetuta nello stesso blocco farebbe fallire l'upsert: vale l'ultima riga.
    per_chiave = {tuple(riga[campo] for campo in chiave): riga for riga in righe}
    valori = [riga | {"id": uuid4(), "ultimo_import_id": import_id} for riga in per_chiave.values()]
    istruzione = _INSERT[db.get_bind().dialect.name](modello).values(valori)
    aggiornati = {
        colonna: istruzione.excluded[colonna]
        for colonna in valori[0]
        if colonna not in (*chiave, "id")
    }
    db.execute(istruzione.on_conflict_do_update(index_elements=list(chiave), set_=aggiornati))


def _conta(db: Session, modello, *condizioni) -> int:
    return db.scalar(select(func.count()).select_from(modello).where(*condizioni))
