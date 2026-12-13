"""Characterization of `_apply_mailing_contact_to_subject` (person/company contact merge)."""

import uuid
from unittest.mock import Mock, call

import pytest

from app.modules.elaborazioni.capacitas.models import CapacitasInCassMailingContactRow
from app.modules.utenze.models import AnagraficaCompany, AnagraficaPerson
from app.services import elaborazioni_capacitas_incass as incass

PERSON = "person"
COMPANY = "company"
BOTH = "both"


def _records(kind: str, email: str | None, telefono: str | None) -> tuple[object, object]:
    person = AnagraficaPerson(email=email, telefono=telefono) if kind in (PERSON, BOTH) else None
    company = (
        AnagraficaCompany(email_pec=email, telefono=telefono) if kind in (COMPANY, BOTH) else None
    )
    return person, company


CASES = [
    # (kind, existing email, existing phone, contact email, contact type, contact phone, expected email, expected phone)
    (PERSON, None, None, " Mario@Example.it ", "Email", "0783", "mario@example.it", "0783"),
    (PERSON, "old@example.org", "123", "new@example.org", "Email", "070", "old@example.org", "123"),
    (PERSON, "old@example.org", None, "new@example.org", " pec ", None, "new@example.org", None),
    (PERSON, "old@example.org", None, "new@PEC.example.org", None, "", "new@pec.example.org", None),
    (COMPANY, None, None, "info@acme.it", "Email", "070", "info@acme.it", "070"),
    (COMPANY, "old@acme.it", "999", "info@acme.it", "Email", "070", "old@acme.it", "999"),
    (COMPANY, "old@acme.it", None, "info@acme.it", "PEC", "070", "info@acme.it", "070"),
    (COMPANY, "old@acme.it", None, "info@pec.acme.it", "Email", None, "info@pec.acme.it", None),
]


@pytest.mark.parametrize(
    (
        "kind",
        "old_email",
        "old_phone",
        "email",
        "contact_type",
        "phone",
        "expected_email",
        "expected_phone",
    ),
    CASES,
)
def test_contact_is_merged_into_the_subject_record(
    kind: str,
    old_email: str | None,
    old_phone: str | None,
    email: str,
    contact_type: str | None,
    phone: str | None,
    expected_email: str,
    expected_phone: str | None,
) -> None:
    person, company = _records(kind, old_email, old_phone)
    db = Mock()
    db.get.side_effect = [person, company]
    subject_id = uuid.uuid4()

    incass._apply_mailing_contact_to_subject(
        db,
        subject_id=subject_id,
        contact=CapacitasInCassMailingContactRow(email=email, type=contact_type, phone=phone),
    )

    assert db.get.call_args_list == [
        call(AnagraficaPerson, subject_id),
        call(AnagraficaCompany, subject_id),
    ]
    record = person if kind == PERSON else company
    assert record is not None
    email_attr = "email" if kind == PERSON else "email_pec"
    assert getattr(record, email_attr) == expected_email
    assert record.telefono == expected_phone


def test_company_wins_when_both_records_exist() -> None:
    person, company = _records(BOTH, None, None)
    db = Mock()
    db.get.side_effect = [person, company]

    incass._apply_mailing_contact_to_subject(
        db,
        subject_id=uuid.uuid4(),
        contact=CapacitasInCassMailingContactRow(email="info@acme.it", type="Email", phone="070"),
    )

    assert company.email_pec == "info@acme.it"
    assert company.telefono == "070"
    assert person.email is None
    assert person.telefono is None


def test_no_record_is_a_no_op() -> None:
    db = Mock()
    db.get.side_effect = [None, None]

    incass._apply_mailing_contact_to_subject(
        db,
        subject_id=uuid.uuid4(),
        contact=CapacitasInCassMailingContactRow(email="info@acme.it", phone="070"),
    )

    assert db.get.call_count == 2


@pytest.mark.parametrize("email", [None, "", "   "])
def test_blank_email_skips_lookups(email: str | None) -> None:
    db = Mock()

    incass._apply_mailing_contact_to_subject(
        db,
        subject_id=uuid.uuid4(),
        contact=CapacitasInCassMailingContactRow(email=email, phone="070"),
    )

    db.get.assert_not_called()
