"""Import the archive registered letters into the Raccomandate list.

Usage (dry run by default):
    python -m app.scripts.import_registered_mail_archive --atti-2023 \
        --riordino ricevute_riordino.csv --cartoline cartoline.csv [--apply]

The CSV files are prepared from the NAS: see domain-docs/ruolo/docs/RACCOMANDATE_ARCHIVIO_NAS.md.
Order matters: the acts first, so a postcard of an act never becomes a second row.
"""

import argparse
import json
import sys
from pathlib import Path

import app.db.base  # noqa: F401  registra tutti i modelli usati dalle chiavi esterne
from app.core.database import SessionLocal
from app.modules.ruolo.services import registered_mail_archive as archive


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--atti-2023", action="store_true", help="lettere degli atti 2023 dal registro"
    )
    parser.add_argument("--riordino", type=Path, help="CSV delle ricevute di accettazione Riordino")
    parser.add_argument("--cartoline", type=Path, help="CSV dell'indice delle cartoline")
    parser.add_argument("--apply", action="store_true", help="salva; senza, prova a vuoto")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = _parser().parse_args(argv)
    with SessionLocal() as db:
        rows = archive.atti_rows(db) if args.atti_2023 else []
        if args.riordino:
            rows += archive.riordino_rows(args.riordino)
        if args.cartoline:
            rows += archive.cartoline_rows(args.cartoline)
        report = archive.import_rows(db, rows)
        if args.apply:
            db.commit()
        else:
            db.rollback()
    print(json.dumps({"applied": args.apply, "rows": len(rows), **report.as_dict()}, indent=2))
    return 0


if __name__ == "__main__":  # pragma: no cover
    sys.exit(main())
