from decimal import Decimal
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.modules.ruolo.crea_avviso.schemas import DraftIn, DraftLineIn, SubjectCreate


def test_person_needs_name_and_tax_code():
    with pytest.raises(ValidationError, match="persona"):
        SubjectCreate(subject_type="person", cognome="Rossi")
    person = SubjectCreate(
        subject_type="person", cognome="Rossi", nome="Mario", codice_fiscale="rssmra80a01h501u"
    )
    assert person.codice_fiscale == "RSSMRA80A01H501U"


def test_company_needs_name_and_vat_number():
    with pytest.raises(ValidationError, match="societa"):
        SubjectCreate(subject_type="company", ragione_sociale="Agricola Srl")
    company = SubjectCreate(
        subject_type="company", ragione_sociale="Agricola Srl", partita_iva="12345678903"
    )
    assert company.partita_iva == "12345678903"


def test_manual_amount_needs_a_reason():
    with pytest.raises(ValidationError, match="motivazione"):
        DraftLineIn(cat_particella_id=uuid4(), importo_0668="10.00")
    line = DraftLineIn(cat_particella_id=uuid4(), override_0648="1.00", motivazione="Rettifica")
    assert line.motivazione == "Rettifica"


def test_a_parcel_appears_once():
    parcel = uuid4()
    line = {"cat_particella_id": parcel}
    with pytest.raises(ValidationError, match="piu volte"):
        DraftIn(anno_tributario=2025, subject_id=uuid4(), lines=[line, line])
    assert len(DraftIn(anno_tributario=2025, subject_id=uuid4(), lines=[line]).lines) == 1


def test_operator_surface_must_be_positive_square_metres() -> None:
    line = DraftLineIn(cat_particella_id=uuid4(), sup_irrigabile_mq="1234.5")
    assert line.sup_irrigabile_mq == Decimal("1234.5")
    for value in ("0", "-1", "1.234"):
        with pytest.raises(ValidationError):
            DraftLineIn(cat_particella_id=uuid4(), sup_irrigabile_mq=value)
