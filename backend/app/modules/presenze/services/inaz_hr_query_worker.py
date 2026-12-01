"""Acquire INAZ HR data using the stored GAIA account."""

import argparse
import asyncio
import sys
from contextlib import contextmanager
from functools import partial
from pathlib import Path

from app.core.database import SessionLocal
from app.modules.presenze.inaz_hr_models import InazHrCredential, mark_password_change
from app.services.catasto_credentials import get_credential_fernet

from .inaz_hr_password import PASSWORD_MESSAGE, PasswordChangeRequired

STATE = Path("/var/lib/gaia/inaz-query-hr")


@contextmanager
def worker_account():
    with SessionLocal() as db:
        row = db.get(InazHrCredential, 1)
        if row is None:
            raise LookupError("Credenziale HR assente")
        if row.password_change_required_at is not None:
            raise PasswordChangeRequired
        username = row.username
        encrypted = row.password_encrypted
        password = get_credential_fernet().decrypt(encrypted.encode()).decode()
    try:
        yield username, password
    except PasswordChangeRequired:
        with SessionLocal() as db:
            mark_password_change(db, encrypted)
        raise


def run():
    from .inaz_hr_acquisition import run_worker

    with worker_account() as (username, password):
        asyncio.run(run_worker(STATE, username, password))


def run_monthly(collect):
    from .inaz_hr_acquisition import Credentials, run_acquisition

    with worker_account() as account:
        asyncio.run(run_acquisition(STATE, Credentials(*account), collect))


def execute_command(command):
    try:
        command()
    except PasswordChangeRequired:
        print(PASSWORD_MESSAGE, file=sys.stderr)
        return 1
    except Exception as exc:
        # Browser diagnostics can contain login form values.
        print(f"Acquisizione INAZ HR interrotta ({type(exc).__name__}).", file=sys.stderr)
        return 1
    return 0


def main():
    return execute_command(run)


def cli():
    from .inaz_hr_month import collector, recent_collector

    parser = argparse.ArgumentParser()
    period = parser.add_mutually_exclusive_group()
    period.add_argument("--month")
    period.add_argument("--recent", action="store_true")
    parser.add_argument("--publish", action="store_true")
    args = parser.parse_args()
    if args.recent:
        return execute_command(partial(run_monthly, recent_collector(args.publish)))
    if args.month:
        return execute_command(lambda: run_monthly(collector(args.month, args.publish)))
    if args.publish:
        parser.error("--publish richiede --month YYYY-MM oppure --recent")
    return main()


if __name__ == "__main__":
    raise SystemExit(cli())
