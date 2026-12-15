"""Corregge particelle e distretti spostati di circa 76 m dall'import di aprile 2026.

Senza opzioni stampa solo l'esame dei dati. ``--apply`` richiede i conteggi mostrati
dall'esame (``--expected-parcels`` e ``--expected-districts``): se i dati sono cambiati
non viene scritto nulla. ``--rollback`` rimette le geometrie precedenti.
"""

from __future__ import annotations

import argparse
import json
import sys
from typing import Any

from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.modules.catasto.services import datum_correction


def run_apply(db: Session, *, parcels: int, districts: int) -> tuple[dict[str, Any], int]:
    report = datum_correction.audit(db)
    found = (report["particelle_da_correggere"], report["distretti_da_correggere"])
    if found != (parcels, districts):
        report["errore"] = (
            f"Attesi {parcels} particelle e {districts} distretti, trovati {found[0]} e {found[1]}"
        )
        return report, 1
    report["applicato"] = datum_correction.apply_correction(db, report)
    done = (report["applicato"]["particelle"], report["applicato"]["distretti"])
    if done != found:
        db.rollback()
        report["errore"] = f"Corretti {done[0]} e {done[1]} invece di {found[0]} e {found[1]}"
        return report, 1
    db.commit()
    return report, 0


def _run_rollback(db: Session) -> tuple[dict[str, Any], int]:
    report = {"ripristinato": datum_correction.rollback(db)}
    db.commit()
    return report, 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--apply", action="store_true")
    mode.add_argument("--rollback", action="store_true")
    parser.add_argument("--expected-parcels", type=int)
    parser.add_argument("--expected-districts", type=int)
    args = parser.parse_args(argv)
    if args.apply and None in (args.expected_parcels, args.expected_districts):
        parser.error("--apply richiede --expected-parcels e --expected-districts")
    with SessionLocal() as db:
        if args.apply:
            report, code = run_apply(
                db, parcels=args.expected_parcels, districts=args.expected_districts
            )
        elif args.rollback:
            report, code = _run_rollback(db)
        else:
            report, code = datum_correction.audit(db), 0
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return code


if __name__ == "__main__":
    sys.exit(main())
