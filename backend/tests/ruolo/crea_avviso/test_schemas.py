from decimal import Decimal
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.modules.ruolo.crea_avviso.schemas import DraftIn, DraftLineIn, RateIn, SubjectCreate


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


def test_a_rate_out_of_scale_is_refused() -> None:
    assert RateIn(aliquota_0648="0.00304189", aliquota_0985="0.0021").costo_0668 is None
    with pytest.raises(ValidationError, match="euro al mq"):
        RateIn(aliquota_0648="0.03", aliquota_0985="0.0021")


def test_district_and_crop_must_be_in_the_tariff_tables() -> None:
    line = DraftLineIn(
        cat_particella_id=uuid4(), distretto=" 8 ", coltura="mais", seconda_coltura=True
    )
    assert (line.distretto, line.coltura) == ("8", "MAIS")
    for extra, message in (
        ({"distretto": "FD"}, "Distretto irriguo sconosciuto"),
        ({"coltura": "BANANE"}, "Coltura non presente"),
        ({"seconda_coltura": True}, "Indicare la coltura"),
        ({"sup_irrigata_mq": "10"}, "Indicare la coltura"),
    ):
        with pytest.raises(ValidationError, match=message):
            DraftLineIn(cat_particella_id=uuid4(), **extra)
