"""Import da riga di comando dei file AdER, uno per transazione.

    python -m app.modules.ruolo.ader.cli --utente 1 FILE [FILE ...]

Conviene importare prima le cartelle e poi gli articoli, ma l'ordine non cambia il
risultato: i due tipi sono indipendenti.
"""

import argparse
import hashlib
import sys
from collections.abc import Callable, Sequence
from pathlib import Path

from sqlalchemy.orm import Session

import app.db.base  # noqa: F401 - registra i modelli referenziati dalle foreign key
from app.core.database import SessionLocal
from app.modules.ruolo.ader.import_service import importa
from app.modules.ruolo.ader.models import RuoloAderImport


def sha256(percorso: Path) -> str:
    impronta = hashlib.sha256()
    with percorso.open("rb") as file:
        while blocco := file.read(1 << 20):
            impronta.update(blocco)
    return impronta.hexdigest()


def importa_file(db: Session, percorso: Path, actor_id: int | None) -> RuoloAderImport:
    with percorso.open(encoding="utf-8", newline="") as linee:
        esito = importa(
            db, linee, nome_file=percorso.name, sha256=sha256(percorso), actor_id=actor_id
        )
    db.commit()
    return esito


def _riepilogo(esito: RuoloAderImport) -> str:
    return (
        f"{esito.nome_file}: {esito.tipo}, {esito.righe} righe, {esito.scartate} scartate, "
        f"{esito.nuove} nuove, {esito.sparite} sparite, {esito.agganciate} agganciate a un avviso"
    )


def main(argv: Sequence[str] | None = None, sessione: Callable[[], Session] = SessionLocal) -> int:
    parser = argparse.ArgumentParser(description="Importa le estrazioni AdER in GAIA")
    parser.add_argument("--utente", type=int, default=None, help="id dell'utente GAIA")
    parser.add_argument("file", nargs="+", type=Path)
    argomenti = parser.parse_args(argv)
    with sessione() as db:
        for percorso in argomenti.file:
            print(_riepilogo(importa_file(db, percorso, argomenti.utente)))
    return 0


if __name__ == "__main__":  # pragma: no cover - ingresso da riga di comando
    sys.exit(main())
