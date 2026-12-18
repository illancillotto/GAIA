"""Rules that merge what each source knows of a person. All data are made up."""

from datetime import UTC, datetime

from riordino.survey_dataset import ANNA, COMPANY, MARIO, add, add_company
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.db.base import Base
from app.models.catasto_phase1 import CatComune
from app.modules.riordino.services.survey_holders import Holder
from app.modules.riordino.services.survey_registry import (
    Municipalities,
    clean,
    merged_contact_values,
    normalize_tax_code,
    registered_holders,
    require_valid_tax_code,
)

OLD, NEW = datetime(2020, 1, 1, tzinfo=UTC), datetime(2026, 1, 1, tzinfo=UTC)


def _db() -> Session:
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    db = Session(engine)
    add(db, CatComune(nome_comune="Uras", codice_catastale="L496", cod_comune_capacitas=289))
    return db


def test_the_most_complete_address_wins_and_is_never_mixed():
    towns = Municipalities(_db())
    partial = Holder(MARIO, name="ROSSI MARIO", address="VIA NUOVA 1", city="H501", seen_at=NEW)
    full = Holder(MARIO, address="VIA VECCHIA 2", cap="09099", city="L496", seen_at=OLD)
    values = merged_contact_values(MARIO, None, [full, partial], towns)
    assert (values["address"], values["cap"], values["city"]) == ("VIA VECCHIA 2", "09099", "Uras")
    assert values["province"] is None
    # A cadastral code without a known municipality is not an address.
    assert merged_contact_values(MARIO, None, [partial], towns)["city"] is None
    # With equal completeness the most recent comes first.
    newer = Holder(MARIO, address="VIA NUOVA 1", cap="09098", city="Uras", seen_at=NEW)
    assert merged_contact_values(MARIO, None, [full, newer], towns)["address"] == "VIA NUOVA 1"


def test_names_without_proof_keep_their_order():
    towns = Municipalities(_db())
    unproved = merged_contact_values(ANNA, None, [Holder(ANNA, name="TALE CARLA MARIA")], towns)
    assert (unproved["last_name"], unproved["first_name"]) == ("TALE", "CARLA MARIA")
    nameless = merged_contact_values(ANNA, None, [Holder(ANNA, deceased=True)], towns)
    assert (nameless["display_name"], nameless["deceased"]) == (ANNA, True)
    assert nameless["last_name"] is None


def test_placeholders_are_not_values():
    assert [clean(value) for value in (None, "0", " - ", "00000", " VIA  UNO ")] == [
        None, None, None, None, "VIA UNO",
    ]  # fmt: skip
    assert normalize_tax_code(" rss mra ") == "RSSMRA"
    assert [normalize_tax_code(value) for value in (None, "", "00000000000", "AB" * 20)] == [
        None
    ] * 4


def test_provisional_codes_of_gaia_are_accepted():
    assert require_valid_tax_code("codfiscass000012") == "CODFISCASS000012"


def test_companies_are_found_by_both_codes():
    db = _db()
    add_company(db, COMPANY, "PRIMA SRL", codice_fiscale="90000000001")
    found = registered_holders(db, ["90000000001", COMPANY])
    assert {code: row.name for code, row in found.items()} == {
        COMPANY: "PRIMA SRL", "90000000001": "PRIMA SRL",
    }  # fmt: skip
