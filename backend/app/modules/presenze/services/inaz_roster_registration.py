"""Align the monthly INAZ HR roster with the employees GAIA reads every day."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session, aliased

from app.core.database import SessionLocal
from app.modules.presenze.models import PresenzeCollaborator
from app.modules.presenze.previous_employment_models import PresenzePreviousEmployment

# Entries INAZ keeps for its own tests ("Rossi Andrea", "Bianchi Mario"): not real workers.
TEST_CODES = {"9999", "101010"}


def with_previous_codes(summary: dict[str, Any]) -> dict[str, Any]:
    """Show, beside the current employee code, the one the same person had before."""
    previous, successor = aliased(PresenzeCollaborator), aliased(PresenzeCollaborator)
    with SessionLocal() as db:
        rows = db.execute(
            select(
                successor.company_code,
                successor.employee_code,
                previous.company_code,
                previous.employee_code,
            )
            .select_from(PresenzePreviousEmployment)
            .join(previous, previous.id == PresenzePreviousEmployment.collaborator_id)
            .join(successor, successor.id == PresenzePreviousEmployment.successor_collaborator_id)
        ).all()
    known = {(company, code): (old_company, old) for company, code, old_company, old in rows}
    for person in summary["personale"]:
        found = known.get((person["azienda"], person["matricola"]))
        if found is not None:
            person["precedente"] = {"azienda": found[0] or "", "matricola": found[1]}
    return summary


def register_new_workers(summary: dict[str, Any]) -> list[str]:
    """Add the workers present in INAZ that the daily sync would otherwise never read.

    They start without a GAIA user, so they stay unauthorized until someone links them.
    """
    with SessionLocal() as db:
        known = _known_codes(db)
        added = [
            person
            for person in summary["personale"]
            if person["categoria"] == "operai"
            and person["giornate"] > 0
            and person["matricola"] not in known | TEST_CODES
        ]
        db.add_all(
            PresenzeCollaborator(
                kint=person["rapporto"],
                employee_code=person["matricola"],
                company_code=person["azienda"],
                name=" ".join(part for part in (person["cognome"], person["nome"]) if part)
                or person["matricola"],
                contract_kind="operaio",
            )
            for person in added
        )
        db.commit()
    codes = [person["matricola"] for person in added]
    print("nuove matricole", codes)
    return codes


def _known_codes(db: Session) -> set[str]:
    # The INAZ reader selects by employee code alone, so a code cannot exist twice.
    return set(db.scalars(select(PresenzeCollaborator.employee_code)))
