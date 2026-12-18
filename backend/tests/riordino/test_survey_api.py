"""The Indagine from its routes. Names, codes and addresses are made up."""

from io import BytesIO
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from openpyxl import load_workbook
from riordino.survey_dataset import (
    ANNA,
    CLARA,
    COMPANY,
    GIANNI,
    LUCA,
    MARIO,
    OTHER_COMPANY,
    add_company,
    add_person,
    headers,
    seed_district,
    seed_users,
)
from sqlalchemy import create_engine, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.database import get_db
from app.db.base import Base
from app.main import app
from app.models.catasto_phase1 import CatImportBatch, CatParticella, CatUtenzaIrrigua
from app.models.section_permission import Section, UserSectionPermission
from app.modules.riordino.models import (
    RiordinoSurvey,
    RiordinoSurveyContact,
    RiordinoSurveyDeclaration,
)
from app.modules.riordino.services import survey_contacts
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem, PosteDispatchLot
from app.modules.utenze.models import AnagraficaAuditLog, AnagraficaCompany, AnagraficaPerson

URL = "/api/riordino/surveys"
AREA = [{"comune": " URAS ", "fogli": ["08", "10", "11"]}]


class Office:
    def __init__(self, engine) -> None:
        self.engine = engine
        self.client = TestClient(app)

    def call(self, method, path="", expected=200, user="admin", **kwargs):
        response = self.client.request(method, URL + path, headers=headers(user), **kwargs)
        assert response.status_code == expected, response.text
        return response

    def survey(self, **values) -> dict:
        data = {"title": "Indagine prova", "district_code": "28", "letter_area": AREA} | values
        return self.call("POST", "", 201, json=data).json()

    def people(self, survey_id, **params) -> dict[str, dict]:
        items = self.call("GET", f"/{survey_id}/contacts", params=params).json()["items"]
        return {item["tax_code"]: item for item in items}


@pytest.fixture
def office():
    engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        seed_users(db)
        seed_district(db)
        db.commit()

    def session():
        with Session(engine, autoflush=False) as db:
            yield db

    app.dependency_overrides[get_db] = session
    yield Office(engine)
    app.dependency_overrides.clear()
    engine.dispose()


@pytest.fixture
def survey(office):
    return office.survey()


def test_districts_count_each_spelling_once(office):
    assert office.call("GET", "/districts").json() == [
        {"code": "08", "name": "Otto", "parcel_count": 2},
        {"code": "28", "name": "Distretto Prova", "parcel_count": 5},
    ]


def test_creation_loads_people_and_selects_who_can_receive_the_letter(office, survey):
    assert survey["district_name"] == "Distretto Prova"
    assert survey["letter_config"]["subject"] and survey["declaration_config"]["plan_reference"]
    assert survey["letter_area"] == [{"comune": "URAS", "fogli": ["08", "10", "11"]}]
    totals = (
        "contacts_total", "selected_total", "incomplete_total", "parcels_total",
        "parcels_without_holder", "letters_sent", "declarations_total", "declarations_signed",
    )  # fmt: skip
    assert [survey[name] for name in totals] == [5, 3, 2, 6, 2, 0, 0, 0]
    people = office.people(survey["id"])
    assert {code for code, row in people.items() if row["selected_for_letter"]} == {
        MARIO, CLARA, ANNA,
    }  # fmt: skip
    mario = people[MARIO]
    assert (mario["parcels_count"], mario["in_letter_area"], mario["source"]) == (
        2,
        True,
        "catasto",
    )
    assert (mario["province"], mario["phone"], mario["birth_date"]) == (
        "OR", "0783000000", "1980-01-01",
    )  # fmt: skip
    # Split proved by the tax code, and the municipality written as cadastral code.
    assert (people[ANNA]["last_name"], people[ANNA]["first_name"]) == ("DE MARTIS", "ANNA")
    assert people[ANNA]["city"] == "Terralba"
    assert people[LUCA]["deceased"] and not people[LUCA]["in_letter_area"]
    company = people[COMPANY]
    assert (company["kind"], company["display_name"]) == ("PG", "AGRICOLA PROVA SRL")
    assert (company["last_name"], company["address_complete"]) == (None, False)


def test_creation_refuses_unknown_and_empty_districts(office, monkeypatch):
    data = {"title": "x", "district_code": "77"}
    assert "77" in office.call("POST", "", 422, json=data).json()["detail"]
    monkeypatch.setattr("app.modules.riordino.services.survey_service.load_district", lambda *_: [])
    office.call("POST", "", 422, json=data | {"district_code": "28"})
    assert office.call("GET").json() == []


def test_list_and_missing_survey(office, survey):
    (row,) = office.call("GET").json()
    assert (row["id"], row["contacts_total"], row["selected_total"]) == (survey["id"], 5, 3)
    office.call("GET", f"/{uuid4()}", 404)
    with Session(office.engine) as db:
        db.get_one(RiordinoSurvey, UUID(survey["id"])).deleted_at = func.now()
        db.commit()
    office.call("GET", f"/{survey['id']}", 404)
    assert office.call("GET").json() == []


def test_settings_change_only_what_is_sent(office, survey):
    changed = office.call(
        "PATCH", f"/{survey['id']}",
        json={"title": "Nuovo", "letter_config": {"protocol_number": "12", "protocol_date": ""},
              "declaration_config": {"default_place": "Uras"}},
    ).json()  # fmt: skip
    assert changed["title"] == "Nuovo"
    assert changed["letter_config"]["protocol_number"] == "12"
    assert changed["letter_config"]["subject"] == survey["letter_config"]["subject"]
    assert changed["declaration_config"]["default_place"] == "Uras"
    assert changed["selected_total"] == 3
    office.call("PATCH", f"/{survey['id']}", 422, json={"altro": 1})


def test_new_sheets_keep_the_selection_unless_asked(office, survey):
    path, area = f"/{survey['id']}", [{"comune": "Uras", "fogli": ["11"]}]
    assert office.call("PATCH", path, json={"letter_area": area}).json()["selected_total"] == 3
    assert set(office.people(survey["id"], filter="letter_area")) == {MARIO, ANNA}
    changed = office.call("PATCH", path, json={"letter_area": area, "reselect": True}).json()
    assert changed["selected_total"] == 2


def test_refresh_adds_what_is_new_and_keeps_corrections(office, survey):
    path = f"/{survey['id']}"
    clara = office.people(survey["id"])[CLARA]
    office.call("PATCH", f"{path}/contacts/{clara['id']}", json={"address": "VIA CORRETTA 9"})
    assert office.call("POST", f"{path}/refresh").json() == {"added": 0, "parcels_added": 0}
    with Session(office.engine) as db:
        parcel = db.scalar(select(CatParticella).where(CatParticella.foglio == "12"))
        new = CatParticella(
            nome_comune="Uras", cod_comune_capacitas=289, foglio="8", particella="50",
            num_distretto="28",
        )  # fmt: skip
        db.add(new)
        db.flush()
        batch = db.scalar(select(CatImportBatch.id))
        for target, code in ((new, GIANNI), (parcel, CLARA)):
            db.add(
                CatUtenzaIrrigua(
                    import_batch_id=batch,
                    anno_campagna=2026,
                    particella_id=target.id,
                    codice_fiscale=code,
                    denominazione="PROVA",
                )
            )
        db.commit()
        add_person(
            db, GIANNI, "PROVA", "GIANNI", indirizzo="VIA N 1", comune_residenza="Uras", cap="09099"
        )
        db.commit()
    assert office.call("POST", f"{path}/refresh").json() == {"added": 1, "parcels_added": 1}
    people = office.people(survey["id"])
    assert people[GIANNI]["selected_for_letter"]
    assert (people[CLARA]["address"], people[CLARA]["parcels_count"]) == ("VIA CORRETTA 9", 2)


def test_filters_search_and_pages(office, survey):
    found = {
        name: set(office.people(survey["id"], filter=name))
        for name in ("selected", "incomplete", "deceased", "no_declaration", "letter_area")
    }
    assert found == {
        "selected": {MARIO, CLARA, ANNA},
        "incomplete": {LUCA, COMPANY},
        "deceased": {LUCA},
        "no_declaration": {MARIO, CLARA, ANNA, LUCA, COMPANY},
        "letter_area": {MARIO, CLARA, ANNA, COMPANY},
    }
    assert set(office.people(survey["id"], q="rossi prova")) == {MARIO}
    assert office.people(survey["id"], q="%") == {}
    page = office.call("GET", f"/{survey['id']}/contacts?page=2&page_size=2").json()
    assert (page["total"], len(page["items"])) == (5, 2)
    office.call("GET", f"/{survey['id']}/contacts?filter=altro", 422)


def test_selection_skips_who_cannot_receive_a_letter(office, survey):
    path = f"/{survey['id']}/contacts/selection"
    everybody = [row["id"] for row in office.people(survey["id"]).values()]
    cleared = office.call("POST", path, json={"filter": "letter_area", "selected": False})
    assert cleared.json() == {"changed": 3, "selected_total": 0}
    chosen = office.call("POST", path, json={"contact_ids": everybody, "selected": True})
    assert chosen.json() == {"changed": 3, "selected_total": 3}
    assert office.call("POST", path, json={"contact_ids": [], "selected": False}).json() == {
        "changed": 0, "selected_total": 3,
    }  # fmt: skip
    office.call("POST", path, 422, json={"selected": True})


def test_detail_lists_parcels_in_numeric_order(office, survey):
    row = office.people(survey["id"])[MARIO]
    detail = office.call("GET", f"/{survey['id']}/contacts/{row['id']}").json()
    assert [(item["foglio"], item["sub"], item["maglia"]) for item in detail["parcels"]] == [
        ("8", None, "M1"), ("11", "A", None),
    ]  # fmt: skip
    assert detail["declaration"] is None
    office.call("GET", f"/{survey['id']}/contacts/{uuid4()}", 404)
    other = office.survey(title="Altra")
    office.call("GET", f"/{other['id']}/contacts/{row['id']}", 404)


def _letters_and_declarations(office, survey) -> dict[str, dict]:
    people = office.people(survey["id"])
    with Session(office.engine) as db:
        lot = PosteDispatchLot(title="Lotto", postal_options={}, created_by=1)
        db.add(lot)
        db.flush()
        for number, (code, status) in enumerate(
            ((MARIO, "sent"), (CLARA, "cancelled"), (ANNA, "address_ok"), (LUCA, "altro"))
        ):
            db.add(
                PosteDispatchItem(
                    lot_id=lot.id,
                    riordino_contact_id=UUID(people[code]["id"]),
                    status=status,
                    notice_number=str(number),
                    shipment_name=str(number),
                    recipient={},
                    artifact_sha256="0",
                    artifact_size=1,
                )
            )
        for code, filename in ((MARIO, "firmata.pdf"), (CLARA, None)):
            db.add(
                RiordinoSurveyDeclaration(
                    contact_id=UUID(people[code]["id"]), signed_filename=filename, updated_by=1
                )
            )
        db.commit()
    return office.people(survey["id"])


def test_letter_and_declaration_status(office, survey):
    people = _letters_and_declarations(office, survey)
    assert {code: row["letter_status"] for code, row in people.items()} == {
        MARIO: "sent", CLARA: None, ANNA: "address_ok", LUCA: "altro", COMPANY: None,
    }  # fmt: skip
    assert people[MARIO]["declaration_status"] == "signed"
    assert people[CLARA]["declaration_status"] == "draft"
    assert people[ANNA]["declaration_status"] == "none"
    detail = office.call("GET", f"/{survey['id']}/contacts/{people[MARIO]['id']}").json()
    assert detail["declaration"]["has_signed_pdf"] is True
    totals = office.call("GET", f"/{survey['id']}").json()
    assert [totals[name] for name in ("letters_sent", "declarations_total", "declarations_signed")] == [
        1, 2, 1,
    ]  # fmt: skip
    assert set(office.people(survey["id"], filter="no_declaration")) == {ANNA, LUCA, COMPANY}


def test_excel_registry(office, survey):
    _letters_and_declarations(office, survey)
    mario = office.people(survey["id"])[MARIO]
    with Session(office.engine) as db:
        db.get_one(RiordinoSurveyContact, UUID(mario["id"])).address = '=HYPERLINK("x")'
        db.commit()
    response = office.call("GET", f"/{survey['id']}/contacts.xlsx")
    sheet = load_workbook(BytesIO(response.content)).active
    rows = {row[2].value: row for row in sheet.iter_rows(min_row=2)}
    assert sheet["A1"].value == "Cognome / Denominazione"
    assert (rows[MARIO][3].value, rows[MARIO][3].data_type) == ('=HYPERLINK("x")', "s")
    assert rows[MARIO][9].value == "Uras fg. 8 part. 1; Uras fg. 11 part. 4 sub A"
    assert [rows[MARIO][index].value for index in (10, 11, 12)] == ["Sì", "No", "Spedita"]
    assert (rows[COMPANY][0].value, rows[COMPANY][1].value) == ("AGRICOLA PROVA SRL", None)
    assert (rows[LUCA][11].value, rows[LUCA][12].value) == ("Sì", "altro")
    only = office.call("GET", f"/{survey['id']}/contacts.xlsx?filter=deceased")
    assert load_workbook(BytesIO(only.content)).active.max_row == 2


NEW = {
    "tax_code": " prvgnn55h20l496v ", "last_name": "PROVA", "first_name": "GIANNI",
    "birth_date": "1955-06-20", "birth_place": "URAS", "address": "VIA NUOVA 3", "city": "URAS",
    "cap": "09099", "email": "gianni@example.test", "notes": "allo sportello",
}  # fmt: skip


def _create(office, survey, expected=201, **values):
    path = f"/{survey['id']}/contacts"
    return office.call("POST", path, expected, json=NEW | values).json()


def test_new_person_enters_the_registry_once(office, survey):
    created = _create(office, survey, source="puntofisco")
    assert (created["tax_code"], created["display_name"]) == (GIANNI, "PROVA GIANNI")
    assert (created["source"], created["province"], created["notes"]) == (
        "puntofisco", "OR", "allo sportello",
    )  # fmt: skip
    assert created["selected_for_letter"] is False and created["parcels"] == []
    assert "già presente" in _create(office, survey, 409)["detail"]
    other = office.survey(title="Altra")
    again = _create(office, other, address="", city="", cap="", province="ca")
    assert (again["source"], again["address"], again["province"]) == (
        "manuale",
        "VIA NUOVA 3",
        "CA",
    )
    with Session(office.engine) as db:
        person = db.scalars(select(AnagraficaPerson).filter_by(codice_fiscale=GIANNI)).one()
        assert (person.comune_nascita, person.email) == ("URAS", "gianni@example.test")
        audit = db.scalars(select(AnagraficaAuditLog).filter_by(subject_id=person.subject_id)).one()
        assert (audit.action, audit.changed_by_user_id) == ("created_from_riordino_survey", 1)


def test_typed_address_is_never_mixed_with_the_registry(office, survey):
    with Session(office.engine) as db:
        add_person(
            db, GIANNI, "PROVA", "GIANNI", indirizzo="VIA VECCHIA 1", comune_residenza="Terralba",
            cap="09098", telefono="0783111111",
        )  # fmt: skip
        db.commit()
    created = _create(office, survey, cap=None, city=None, last_name=None)
    assert (created["address"], created["cap"], created["city"]) == ("VIA NUOVA 3", None, None)
    assert (created["province"], created["phone"]) == (None, "0783111111")
    assert (created["last_name"], created["address_complete"]) == ("PROVA", False)


def test_new_company(office, survey):
    company = {"last_name": None, "first_name": None, "tax_code": OTHER_COMPANY}
    assert "denominazione" in _create(office, survey, 422, **company)["detail"]
    created = _create(office, survey, **company, company_name="SOCIETÀ PROVA")
    assert (created["kind"], created["display_name"]) == ("PG", "SOCIETÀ PROVA")
    with Session(office.engine) as db:
        stored = db.scalars(select(AnagraficaCompany).filter_by(partita_iva=OTHER_COMPANY)).one()
        assert (stored.sede_legale, stored.comune_sede) == ("VIA NUOVA 3", "URAS")


def test_known_company_is_linked_by_its_vat_number(office, survey):
    with Session(office.engine) as db:
        known = add_company(db, OTHER_COMPANY, "NOTA SRL", codice_fiscale=None).subject_id
        db.commit()
    created = office.call(
        "POST", f"/{survey['id']}/contacts", 201, json={"tax_code": OTHER_COMPANY}
    ).json()
    assert created["display_name"] == "NOTA SRL"
    with Session(office.engine) as db:
        assert db.get_one(RiordinoSurveyContact, UUID(created["id"])).subject_id == known


def test_person_with_a_numeric_temporary_code(office, survey):
    created = _create(office, survey, tax_code=OTHER_COMPANY, kind="PF")
    assert (created["kind"], created["display_name"]) == ("PF", "PROVA GIANNI")


def test_new_person_needs_a_valid_code_and_a_name(office, survey):
    for code in (None, "00000000000", "PRVGNN55H20L496X"):
        assert "odice fiscale" in _create(office, survey, 422, tax_code=code)["detail"]
    assert "obbligatori" in _create(office, survey, 422, last_name="")["detail"]


def test_two_operators_adding_the_same_person(office, survey, monkeypatch):
    def busy(*_args, **_kwargs):
        raise IntegrityError("insert", {}, Exception("duplicate"))

    monkeypatch.setattr(survey_contacts, "create_registry_subject", busy)
    assert "altro operatore" in _create(office, survey, 409)["detail"]


def test_corrections_stay_in_the_survey(office, survey):
    people = office.people(survey["id"])
    path = f"/{survey['id']}/contacts/{people[MARIO]['id']}"
    changed = office.call(
        "PATCH", path, json={"last_name": "ROSSINI", "province": "ca", "phone": "", "kind": "PF"}
    ).json()
    assert (changed["display_name"], changed["province"]) == ("ROSSINI MARIO", "CA")
    assert changed["phone"] is None and changed["selected_for_letter"] is True
    with Session(office.engine) as db:
        person = db.scalars(select(AnagraficaPerson).filter_by(codice_fiscale=MARIO)).one()
        assert (person.cognome, person.telefono) == ("ROSSI", "0783000000")
    # No letter can be sent any more.
    assert office.call("PATCH", path, json={"cap": ""}).json()["selected_for_letter"] is False
    clara = f"/{survey['id']}/contacts/{people[CLARA]['id']}"
    changed = office.call("PATCH", clara, json={"deceased": True, "tax_code": CLARA}).json()
    assert (changed["deceased"], changed["selected_for_letter"]) == (True, False)
    company = f"/{survey['id']}/contacts/{people[COMPANY]['id']}"
    changed = office.call("PATCH", company, json={"company_name": "NUOVO NOME"}).json()
    assert changed["display_name"] == "NUOVO NOME"
    unnamed = office.call("PATCH", company, json={"company_name": "", "notes": "x"}).json()
    assert (unnamed["display_name"], unnamed["notes"]) == ("NUOVO NOME", "x")


def test_corrected_tax_code_follows_the_registry(office, survey):
    people = office.people(survey["id"])
    path = f"/{survey['id']}/contacts/{people[CLARA]['id']}"
    office.call("PATCH", path, 409, json={"tax_code": MARIO})
    office.call("PATCH", path, 422, json={"tax_code": ""})
    changed = office.call("PATCH", path, json={"tax_code": GIANNI.lower()}).json()
    assert (changed["tax_code"], changed["parcels_count"]) == (GIANNI, 1)
    with Session(office.engine) as db:
        assert db.get_one(RiordinoSurveyContact, UUID(changed["id"])).subject_id is None
        linked = add_person(db, CLARA, "BIANCHI", "CLARA").subject_id
        db.commit()
    office.call("PATCH", path, json={"tax_code": CLARA})
    with Session(office.engine) as db:
        assert db.get_one(RiordinoSurveyContact, UUID(changed["id"])).subject_id == linked


def test_puntofisco_saves_nothing(office):
    answer = office.call("POST", "/parse-puntofisco", json={"text": f"Codice fiscale: {GIANNI}"})
    assert answer.json()["fields"]["tax_code"] == GIANNI
    with Session(office.engine) as db:
        assert db.scalar(select(func.count()).select_from(RiordinoSurveyContact)) == 0


def test_permissions(office, survey):
    office.call("GET", "", 403, user="outsider")
    path = f"/{survey['id']}"
    for user in ("operator", "viewer"):
        office.call("GET", path, user=user)
        office.call("PATCH", path, 403, user=user, json={"title": "No"})
    # An operator writes once an administrator grants the section to that person.
    with Session(office.engine) as db:
        section = db.scalars(select(Section).filter_by(key="riordino.indagini.manage")).one()
        db.add(UserSectionPermission(user_id=2, section_id=section.id, is_granted=True))
        db.commit()
    assert office.call("PATCH", path, user="operator", json={"title": "Sì"}).json()["title"] == "Sì"


def test_documents_and_poste_are_under_the_same_prefix():
    paths = {route.path for route in app.routes}
    assert {f"{URL}/{{survey_id}}/letter.pdf", f"{URL}/{{survey_id}}/poste/lots"} <= paths


def test_a_corrected_tax_code_does_not_bring_the_person_back(office, survey):
    path = f"/{survey['id']}"
    clara = office.people(survey["id"])[CLARA]
    office.call("PATCH", f"{path}/contacts/{clara['id']}", json={"tax_code": GIANNI})
    assert office.call("POST", f"{path}/refresh").json() == {"added": 0, "parcels_added": 0}
    people = office.people(survey["id"])
    assert CLARA not in people and people[GIANNI]["id"] == clara["id"]


def _second_code(office, foglio: str) -> None:
    """Land held by the company of the district under its other code."""
    with Session(office.engine) as db:
        new = CatParticella(
            nome_comune="Uras", cod_comune_capacitas=289, foglio=foglio, particella="77",
            num_distretto="28",
        )  # fmt: skip
        db.add(new)
        db.flush()
        db.add(
            CatUtenzaIrrigua(
                import_batch_id=db.scalar(select(CatImportBatch.id)),
                anno_campagna=2026,
                particella_id=new.id,
                codice_fiscale=OTHER_COMPANY,
                denominazione="COOP PROVA",
            )
        )
        db.commit()


@pytest.mark.parametrize("later", [False, True])
def test_a_company_with_two_codes_is_one_contact(office, later):
    with Session(office.engine) as db:
        for known in db.scalars(select(AnagraficaCompany)):
            db.delete(known)
        db.flush()
        add_company(db, OTHER_COMPANY, "COOP PROVA", codice_fiscale=COMPANY)
        db.commit()
    if not later:
        _second_code(office, "10")
    survey = office.survey()
    path = f"/{survey['id']}"
    before = office.people(survey["id"])[COMPANY]["parcels_count"]
    if later:
        _second_code(office, "10")
        assert office.call("POST", f"{path}/refresh").json() == {"added": 0, "parcels_added": 1}
    people = office.people(survey["id"])
    assert OTHER_COMPANY not in people
    assert people[COMPANY]["parcels_count"] == before + later
    # Nor by hand, under the other code.
    refused = office.call("POST", f"{path}/contacts", 409, json={"tax_code": OTHER_COMPANY})
    assert "già presente" in refused.json()["detail"]


def test_a_company_can_turn_out_to_be_a_person(office, survey):
    company = office.people(survey["id"])[COMPANY]
    changed = office.call(
        "PATCH",
        f"/{survey['id']}/contacts/{company['id']}",
        json={"kind": "PF", "last_name": "PROVA", "first_name": "UGO"},
    ).json()
    assert (changed["kind"], changed["display_name"]) == ("PF", "PROVA UGO")


@pytest.mark.parametrize(
    "status,expected", [("address_ok", 409), ("cancelled", 200), ("sent", 200)]
)
def test_a_letter_in_preparation_freezes_name_address_and_death(office, survey, status, expected):
    letters = _letters_and_declarations(office, survey)
    contact = letters[MARIO]
    with Session(office.engine) as db:
        for item in db.scalars(
            select(PosteDispatchItem).filter_by(riordino_contact_id=UUID(contact["id"]))
        ):
            item.status = status
        db.commit()
    path = f"/{survey['id']}/contacts/{contact['id']}"
    for change in ({"deceased": True}, {"address": "VIA CORRETTA 1"}):
        office.call("PATCH", path, expected, json=change)
    assert office.call("PATCH", path, json={"phone": "0783111111"}).json()["phone"]
