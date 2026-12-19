"""Ricalcola le particelle accorpate mostrate nella verifica territoriale.

Senza opzioni stampa solo l'esame dei dati. ``--apply`` richiede i conteggi mostrati
dall'esame (``--expected-visura`` e ``--expected-probabile``): se i dati sono cambiati non
viene scritto nulla. ``--svuota`` toglie tutte le informazioni di accorpamento. In ogni caso
cambia solo la tabella ``cat_accorpamenti``.
"""

from __future__ import annotations

import argparse
import json
import sys
from typing import Any

from sqlalchemy.orm import Session

import app.db.base  # noqa: F401 - registra le tabelle a cui rimandano le chiavi esterne
from app.core.database import SessionLocal
from app.modules.catasto.verifiche import accorpamenti_calcolo


def run(db: Session, attesi: tuple[int, int] | None) -> tuple[dict[str, Any], int]:
    legami = accorpamenti_calcolo.calcola(db)
    report = accorpamenti_calcolo.esame(legami)
    if attesi is None:
        return report, 0
    trovati = (report["visura"], report["probabile"])
    if trovati != attesi:
        report["errore"] = (
            f"Attesi {attesi[0]} con visura e {attesi[1]} probabili, "
            f"trovati {trovati[0]} e {trovati[1]}"
        )
        return report, 1
    report["sostituite"] = accorpamenti_calcolo.sostituisci(db, legami)
    db.commit()
    return report, 0


def _svuota(db: Session) -> tuple[dict[str, Any], int]:
    report = {"tolte": accorpamenti_calcolo.svuota(db)}
    db.commit()
    return report, 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--apply", action="store_true")
    mode.add_argument("--svuota", action="store_true")
    parser.add_argument("--expected-visura", type=int)
    parser.add_argument("--expected-probabile", type=int)
    args = parser.parse_args(argv)
    attesi = (args.expected_visura, args.expected_probabile) if args.apply else None
    if attesi and None in attesi:
        parser.error("--apply richiede --expected-visura e --expected-probabile")
    with SessionLocal() as db:
        report, code = _svuota(db) if args.svuota else run(db, attesi)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return code


if __name__ == "__main__":
    sys.exit(main())
