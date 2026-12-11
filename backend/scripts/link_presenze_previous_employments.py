"""Link attested pairs of INAZ employee codes in one transaction. Dry run by default."""

from __future__ import annotations

import argparse
import json
import sys
from datetime import date
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:  # pragma: no cover - direct script bootstrap
    sys.path.insert(0, str(REPO_ROOT))

from sqlalchemy import select  # noqa: E402 - direct repository script bootstrap

from app.core.database import SessionLocal  # noqa: E402 - direct repository script bootstrap
from app.models.application_user import (  # noqa: E402 - direct repository script bootstrap
    ApplicationUser,
)
from app.modules.presenze.models import (  # noqa: E402 - direct repository script bootstrap
    PresenzeCollaborator,
)
from app.modules.presenze.services.previous_employments import (  # noqa: E402 - direct repository script bootstrap
    EmploymentLink,
    PreviousEmploymentError,
    link_previous_employment,
)


def _collaborator_id(db, value: str):
    """Resolve an attested "company/code" pair, unique in INAZ."""
    company, code = value.split("/")
    found = db.scalar(
        select(PresenzeCollaborator.id).where(
            PresenzeCollaborator.company_code == company,
            PresenzeCollaborator.employee_code == code,
        )
    )
    if found is None:
        raise PreviousEmploymentError(f"Matricola {value} non trovata")
    return found


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--changed-by-gaia-user-id", required=True, type=int)
    parser.add_argument("--reason", required=True)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args(argv)
    pairs = json.loads(args.manifest.read_text(encoding="utf-8"))
    with SessionLocal() as db:
        actor = db.get(ApplicationUser, args.changed_by_gaia_user_id)
        if actor is None:
            raise PreviousEmploymentError("Utente GAIA autore non trovato")
        for pair in pairs:
            link = EmploymentLink(
                _collaborator_id(db, pair["precedente"]),
                _collaborator_id(db, pair["nuova"]),
                date.fromisoformat(pair["fine"]),
                date.fromisoformat(pair["inizio"]),
            )
            report = link_previous_employment(db, link, actor=actor, reason=args.reason)
            print(pair["precedente"], "->", pair["nuova"], json.dumps(report))
        if args.apply:
            db.commit()
        else:
            db.rollback()
        print("applicato" if args.apply else "simulazione: nessuna modifica")
    return 0


if __name__ == "__main__":  # pragma: no cover - exercised through main()
    raise SystemExit(main())
