"""On-demand HR pilot entry point inside GAIA presenze-worker."""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

from app.core.database import SessionLocal
from app.modules.presenze.inaz_hr_models import InazHrCredential
from app.services.catasto_credentials import get_credential_fernet

STATE = Path("/var/lib/gaia/inaz-query-hr")


def run() -> None:
    from app.modules.presenze.services.inaz_hr_acquisition import run_worker

    with SessionLocal() as db:
        row = db.get(InazHrCredential, 1)
        if row is None:
            raise LookupError("Credenziale HR assente")
        username = row.username
        password = get_credential_fernet().decrypt(row.password_encrypted.encode()).decode()
    asyncio.run(run_worker(STATE, username, password))


def main() -> int:
    try:
        run()
    except Exception as exc:
        # Browser and SQL driver exception messages can contain request data.
        print(f"Acquisizione INAZ HR interrotta ({type(exc).__name__}).", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
