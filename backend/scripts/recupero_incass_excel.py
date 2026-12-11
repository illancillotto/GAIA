"""Recupero degli avvisi inCASS dagli export Excel. Senza «--applica» non scrive nel database."""

import argparse
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.database import SessionLocal
from app.modules.ruolo.recupero_incass.apply import apply_plan, restore
from app.modules.ruolo.recupero_incass.plan import build_plan
from app.modules.ruolo.recupero_incass.report import write_report
from app.modules.ruolo.recupero_incass.workbook import read_snapshot


def moment(value: str) -> datetime:
    parsed = datetime.fromisoformat(value)
    if parsed.tzinfo is None:
        raise argparse.ArgumentTypeError("La data della fotografia deve avere il fuso orario")
    return parsed


def parse_args(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cartella", type=Path, help="cartella con gli export Excel")
    parser.add_argument("--fotografia", type=moment, help="inizio dell'export, ISO 8601 con fuso")
    parser.add_argument("--report", type=Path, help="elenco Excel da creare")
    parser.add_argument(
        "--includi-da-revisionare",
        action="store_true",
        help="accetta anche le anagrafiche segnate da revisionare",
    )
    parser.add_argument("--applica", metavar="IMPRONTA", help="impronta della prova approvata")
    parser.add_argument("--copia", type=Path, help="file JSON con i valori precedenti")
    parser.add_argument("--ripristina", type=Path, help="annulla usando la copia indicata")
    args = parser.parse_args(argv)
    if args.ripristina is None and not (args.cartella and args.fotografia and args.report):
        parser.error("servono --cartella, --fotografia e --report")
    if args.applica and not args.copia:
        parser.error("--applica richiede --copia")
    return args


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    with SessionLocal() as db:
        if args.ripristina:
            print(f"Ripristinate {restore(db, args.ripristina)} modifiche")
            db.commit()
            return 0
        snapshot = read_snapshot(args.cartella)
        plan = build_plan(db, snapshot, args.fotografia, args.includi_da_revisionare)
        for label, total in write_report(db, plan, args.report).items():
            print(f"{label}: {total}")
        print(f"Impronta: {plan.digest()}")
        if not args.applica:
            print("Prova a vuoto: nessuna modifica scritta")
            return 0
        if args.applica != plan.digest():
            print("L'impronta non corrisponde alla prova approvata: nessuna modifica scritta")
            return 2
        apply_plan(db, plan, snapshot, args.copia)
        db.commit()
        print(f"Scritte {len(plan.changes)} modifiche")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
