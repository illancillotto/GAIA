"""Differential check of `_apply_mailing_contact_to_subject` against a frozen reference.

`_reference_apply` is the pre-refactoring body copied verbatim; every combination of
records, stored values and contact fields must leave both copies in the same state.
"""

import itertools
import uuid
from unittest.mock import Mock

import pytest

from app.modules.elaborazioni.capacitas.models import CapacitasInCassMailingContactRow
from app.modules.utenze.models import AnagraficaCompany, AnagraficaPerson
from app.services import elaborazioni_capacitas_incass as incass


def _reference_apply(db, *, subject_id, contact) -> None:
    email = incass._normalize_email(contact.email)
    if not email:
        return
    person = db.get(AnagraficaPerson, subject_id)
    company = db.get(AnagraficaCompany, subject_id)
    contact_type = (contact.type or "").strip().upper()
    is_pec = contact_type == "PEC" or "pec" in email.lower()
    if company is not None:
        if is_pec or not company.email_pec:
            company.email_pec = email
        if contact.phone and not company.telefono:
            company.telefono = contact.phone
        return
    if person is not None:
        if is_pec or not person.email:
            person.email = email
        if contact.phone and not person.telefono:
            person.telefono = contact.phone


RECORDS = [(False, False), (True, False), (False, True), (True, True)]
STORED_EMAILS = [None, "", "old@example.org"]
STORED_PHONES = [None, "", "123"]
CONTACT_EMAILS = [None, "  ", " Info@Example.it ", "info@PEC.example.it"]
CONTACT_TYPES = [None, "", "Email", " pec ", "PEC"]
CONTACT_PHONES = [None, "", "070"]
GRID = list(
    itertools.product(
        RECORDS, STORED_EMAILS, STORED_PHONES, CONTACT_EMAILS, CONTACT_TYPES, CONTACT_PHONES
    )
)


def _state(record: object | None) -> tuple[object, ...] | None:
    if record is None:
        return None
    email_attr = "email_pec" if isinstance(record, AnagraficaCompany) else "email"
    return (getattr(record, email_attr), record.telefono)


def _run(apply, records, stored_email, stored_phone, contact):
    has_person, has_company = records
    person = AnagraficaPerson(email=stored_email, telefono=stored_phone) if has_person else None
    company = (
        AnagraficaCompany(email_pec=stored_email, telefono=stored_phone) if has_company else None
    )
    db = Mock()
    db.get.side_effect = [person, company]
    subject_id = uuid.UUID(int=7)
    apply(db, subject_id=subject_id, contact=contact)
    return db.get.call_args_list, _state(person), _state(company)


def test_grid_covers_every_branch_combination() -> None:
    assert len(GRID) == 4 * 3 * 3 * 4 * 5 * 3


@pytest.mark.parametrize(
    ("records", "stored_email", "stored_phone", "email", "contact_type", "phone"), GRID
)
def test_matches_reference_implementation(
    records: tuple[bool, bool],
    stored_email: str | None,
    stored_phone: str | None,
    email: str | None,
    contact_type: str | None,
    phone: str | None,
) -> None:
    contact = CapacitasInCassMailingContactRow(email=email, type=contact_type, phone=phone)

    expected = _run(_reference_apply, records, stored_email, stored_phone, contact)
    actual = _run(
        incass._apply_mailing_contact_to_subject, records, stored_email, stored_phone, contact
    )

    assert actual == expected
