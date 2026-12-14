"""Cancel wrongly recorded shipments of the notice register, all with the same reason.

Reads attempt ids (one UUID per line, ``#`` comments allowed). Without ``--apply``
it only prints counts and refusals. ``--apply`` also needs ``--expected`` equal to
the cancellable count shown by the dry run; any refusal means nothing is written.
"""

from __future__ import annotations

import argparse
import json
import sys
import uuid
from pathlib import Path

import app.db.base  # noqa: F401  registra tutti i modelli: cancelled_by punta ad application_users
from app.core.database import SessionLocal
from app.modules.ruolo.services.notice_attempt_cancellation import cancel_attempts


def read_ids(path: Path) -> list[uuid.UUID]:
    lines = (line.split("#", 1)[0].strip() for line in path.read_text("utf-8").splitlines())
    return [uuid.UUID(line) for line in lines if line]


def run(db, ids, *, reason, actor_id, apply, expected) -> tuple[dict, int]:
    report = cancel_attempts(db, ids, reason=reason, actor_id=actor_id, apply=False)
    if apply and not report["refused"] and report["cancellable"] != expected:
        report["error"] = f"Attesi {expected} annulli, cancellabili {report['cancellable']}"
    elif apply and not report["refused"]:
        report = cancel_attempts(db, ids, reason=reason, actor_id=actor_id, apply=True)
    if report["applied"]:
        db.commit()
        return report, 0
    db.rollback()
    return report, 1 if apply else 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ids_file", type=Path)
    parser.add_argument("--reason", required=True)
    parser.add_argument("--actor-id", type=int, required=True, help="application_users.id")
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--expected", type=int, help="conteggio confermato dalla prova")
    args = parser.parse_args(argv)
    if args.apply and args.expected is None:
        parser.error("--apply richiede --expected")
    ids = read_ids(args.ids_file)
    with SessionLocal() as db:
        report, code = run(
            db,
            ids,
            reason=args.reason,
            actor_id=args.actor_id,
            apply=args.apply,
            expected=args.expected,
        )
    print(json.dumps(report, ensure_ascii=False, indent=2))
    if not args.apply:
        print("PROVA: nessuna modifica salvata (usa --apply --expected N)")
    print("APPLICATO" if report["applied"] else "NESSUNA MODIFICA SALVATA")
    return code


if __name__ == "__main__":
    sys.exit(main())
