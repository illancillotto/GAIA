"""Notices addressed to an heir, a coobligor or a new holder: every name and code is invented."""

from pathlib import Path
from uuid import UUID, uuid4

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.util import load_python_file
from sqlalchemy import select

from app.models.application_user import ApplicationUser
from app.models.catasto_phase1 import CatComune
from app.models.posta_online import PostaOnlineCredential
from app.modules.communications import scarichi_source
from app.modules.ruolo.notice_register_models import NoticeDocument
from app.modules.ruolo.scarichi import document, holders
from app.modules.ruolo.scarichi.models import (
    ScarichiAttachment,
    ScarichiAudit,
    ScarichiHolder,
    ScarichiNotice,
    ScarichiPayer,
)
from app.modules.ruolo.services import poste_dispatch_scarichi as poste
from app.modules.utenze.contact_models import AnagraficaElectronicContact as Contact
from app.modules.utenze.models import AnagraficaCompany, AnagraficaPerson, AnagraficaSubject

from .conftest import PERSON, ROADS, TOWN

WHY = {"reason": "prova"}
ALL_TEXTS = {name: "Testo finto" for name in document.NOTICE_TEXTS.values()}
HEIR_CF = "VRDLGU70A01G113X"


@pytest.fixture
def office(api):
    """Year 2024 approved and cleared with texts; user 1 also reaches Utenze."""
    api.approved(2024)
    api.call("PUT", "/years/2024/clearance", json={"cleared": True, "note": "nota finta"})
    texts = {
        **ALL_TEXTS,
        "notice_text_privato": "Gentile {destinatario} {qualifica}, debito di {nome}",
        "payment_text": "Pagamento finto",
        **WHY,
    }
    api.call("PATCH", "/years/2024", json=texts)
    with api.session() as db:
        db.get(ApplicationUser, 1).module_utenze = True
        db.add(CatComune(nome_comune="Oristano", codice_catastale="G113",
                         cod_comune_capacitas=113, sigla_provincia="OR"))  # fmt: skip
        db.add(PostaOnlineCredential(id=1, label="Account 1", username="p", password_encrypted="x"))
        db.commit()
    return api


def subject(api, tax_code=HEIR_CF, pec="erede@example.test", status="active", **address):
    """A person in Utenze; the address defaults to a complete one in Oristano."""
    values = {"indirizzo": "Via Erede 5", "cap": "09170", "comune_residenza": "Oristano"}
    with api.session() as db:
        row = AnagraficaSubject(subject_type="person", status=status, source_name_raw="Erede")
        db.add(row)
        db.flush()
        db.add(
            AnagraficaPerson(
                subject_id=row.id, cognome="Verdi", nome="Luigi", codice_fiscale=tax_code,
                **{**values, **address},
            )
        )  # fmt: skip
        if pec:
            db.add(
                Contact(
                    subject_id=row.id, address=pec, channel="pec", state="active",
                    source="prova", evidence_reference="prova", version=1, updated_by=1,
                )
            )  # fmt: skip
        db.commit()
        return str(row.id)


def assign(api, subject_id, tax_code=PERSON, expected=201, role="heir", **extra):
    body = {"subject_id": subject_id, "role": role, "reason": "Successione", **extra}
    return api.call("POST", f"/recipients/{tax_code}/holder", expected, json=body)


def draft(api, tax_code=PERSON) -> str:
    body = {"tax_code": tax_code, "years": [2024], "layout": "separate"}
    return api.call("POST", "/notices", json=body)["items"][0]["id"]


def notice_row(api, notice_id):
    return next(row for row in api.call("GET", "/notices")["items"] if row["id"] == notice_id)


def test_drafts_are_addressed_to_the_holder_and_the_final_notice_keeps_it(office):
    call = office.call
    notice_id = draft(office)
    heir = subject(office)
    saved = assign(office, heir)
    assert saved["redrawn"] == 1 and saved["name"] == "Verdi Luigi" and saved["reachable"]
    assert saved["address"] == "VIA EREDE 5, 09170 ORISTANO OR" and saved["pec"]
    row = notice_row(office, notice_id)
    assert row["recipient_name"] == "Verdi Luigi" and row["recipient_tax_code"] == HEIR_CF
    assert row["qualification"] == "in qualità di erede di Rossi Mario"
    assert row["recipient"]["province"] == "OR" and row["recipient"]["pec"] == "erede@example.test"
    checks = {check["code"]: check for check in row["review"]["checks"]}
    assert checks["holder"]["level"] == "info" and "pec_missing" not in checks
    assert row["review"]["recipient_pec"] == "erede@example.test"
    text = call("GET", f"/notices/{notice_id}/pdf").text
    assert "Intestatario: Rossi Mario \u2013 CF RSSMRA80A01H501U" in text
    assert "VIA EREDE 5<br>09170 - ORISTANO OR" in text and "erede@example.test" in text
    assert "Gentile Verdi Luigi in qualità di erede di Rossi Mario, debito di Rossi Mario" in text

    # The same request again creates nothing: the draft already belongs to the holder.
    again = call(
        "POST", "/notices", json={"tax_code": PERSON, "years": [2024], "layout": "separate"}
    )
    assert again["items"][0]["existing"] is True
    assert "già un destinatario" in assign(office, heir, expected=409)["detail"]
    overview = call("GET", "/years/2024/recipients")["items"]
    person = next(item for item in overview if item["tax_code"] == PERSON)
    assert person["holder"]["name"] == "Verdi Luigi" and person["category"] == "privato"

    final = call("POST", f"/notices/{notice_id}/finalize", json=WHY)
    assert final["recipient_name"] == "Verdi Luigi"
    call("PUT", f"/notices/{notice_id}/protocol", json={"reference": "1/2026"})
    with office.session() as db:
        notice = db.get(ScarichiNotice, UUID(notice_id))
        original = db.get(NoticeDocument, notice.register_document_id).original_json
        assert original["recipient"]["qualification"] == "in qualità di erede di Rossi Mario"
        assert poste.recipient(db, notice) == {
            "name": "VERDI LUIGI", "name_extra": "IN QUALITÀ DI EREDE DI ROSSI MARIO",
            "address": "VIA EREDE 5", "cap": "09170", "city": "ORISTANO", "province": "OR",
        }  # fmt: skip
        assert poste.second_recipient(db, notice) is None
        found = scarichi_source.contacts(db, notice)
        assert found["pec"] == "erede@example.test"
        assert scarichi_source.recipient_pec(found) == "erede@example.test"
        values = scarichi_source.template_variables(db, notice)
        assert values["destinatario"] == "Verdi Luigi" and values["nome"] == "Rossi Mario"
        assert values["qualifica"] == "in qualità di erede di Rossi Mario"
        db.get(ScarichiPayer, (2024, PERSON)).second_address = "Piazza Due 2"
        db.commit()
    lot = {"notice_ids": [notice_id], "addresses": "second"}
    assert "nessun secondo indirizzo" in call("POST", "/poste/lots", 409, json=lot)["detail"]

    holder_id = saved["id"]
    revoked = call("DELETE", f"/holders/{holder_id}", json={"reason": "errore"})
    assert revoked["state"] == "revoked" and revoked["redrawn"] == 0
    assert notice_row(office, notice_id)["recipient_name"] == "Verdi Luigi"
    assert "già ritirata" in call("DELETE", f"/holders/{holder_id}", 409, json=WHY)["detail"]
    call("DELETE", f"/holders/{uuid4()}", 404, json=WHY)
    listing = call("GET", f"/recipients/{PERSON}/holder")
    assert listing["active"] is None and [row["state"] for row in listing["items"]] == ["revoked"]
    with office.session() as db:
        actions = set(db.scalars(select(ScarichiAudit.action)))
    assert {"holder_assign", "holder_revoke"} <= actions


def test_a_revoked_holder_returns_the_drafts_to_the_taxpayer(office):
    notice_id = draft(office)
    holder = assign(office, subject(office))
    template = office.call("GET", f"/notices/{notice_id}/pdf").text
    assert "Verdi Luigi" in template
    office.call("DELETE", f"/holders/{holder['id']}", json=WHY)
    row = notice_row(office, notice_id)
    assert row["recipient"] is None and row["recipient_name"] is None
    text = office.call("GET", f"/notices/{notice_id}/pdf").text
    assert "Intestatario:" not in text and "Gentile Rossi Mario , debito di Rossi Mario" in text
    assert office.call("GET", f"/recipients/{PERSON}/holder")["active"] is None


def test_holder_choice_is_checked(office):
    call = office.call
    heir = subject(office)
    assert (
        "non trovato" in assign(office, heir, tax_code="ZZZZZZ70A01H501Z", expected=404)["detail"]
    )
    same = subject(office, tax_code=PERSON, pec=None)
    assert "diverso dal contribuente" in assign(office, same, expected=409)["detail"]
    inactive = subject(office, tax_code="BNCLRA70A41G113Y", status="inactive")
    assert "attivo in Utenze" in assign(office, inactive, expected=409)["detail"]
    assert "attivo in Utenze" in assign(office, str(uuid4()), expected=409)["detail"]
    # The subject linked to the taxpayer cannot hold its notices.
    with office.session() as db:
        db.get(ScarichiPayer, (2024, PERSON)).subject_id = UUID(heir)
        db.commit()
    assert "diverso dal contribuente" in assign(office, heir, expected=409)["detail"]
    # A Comune or another body needs an explicit confirmation.
    detail = assign(office, heir, tax_code=ROADS, expected=409)["detail"]
    assert "altro ente" in detail and "confermare" in detail
    saved = assign(office, heir, tax_code=ROADS, role="new_holder", confirm_category=True)
    assert saved["role"] == "new_holder" and saved["redrawn"] == 0
    call("POST", f"/recipients/{TOWN}/holder", 422, json={"subject_id": heir, "role": "x", **WHY})
    # Utenze is needed to choose the subject.
    with office.session() as db:
        db.get(ApplicationUser, 1).module_utenze = False
        db.commit()
    assign(office, heir, tax_code=TOWN, expected=403)


def test_unreachable_holders_are_reported(office):
    call = office.call
    notice_id = draft(office)
    nowhere = subject(office, pec=None, cap=None, comune_residenza=None)
    holder = assign(office, nowhere)
    assert not holder["reachable"] and holder["postal_problems"]
    checks = {row["code"]: row for row in notice_row(office, notice_id)["review"]["checks"]}
    assert checks["holder_unreachable"]["level"] == "high"
    assert "CAP" in checks["holder_unreachable"]["message"]
    call("DELETE", f"/holders/{holder['id']}", json=WHY)

    assign(office, subject(office, tax_code="BNCLRA70A41G113Y", pec=None))
    checks = {row["code"]: row for row in notice_row(office, notice_id)["review"]["checks"]}
    assert (
        checks["pec_missing"]["level"] == "medium"
        and "raccomandata" in checks["pec_missing"]["message"]
    )
    current = call("GET", f"/recipients/{PERSON}/holder")["active"]
    call("DELETE", f"/holders/{current['id']}", json=WHY)

    assign(office, subject(office, tax_code="GLLPLA70A01G113W", comune_residenza="Altrove"))
    row = notice_row(office, notice_id)
    checks = {check["code"]: check for check in row["review"]["checks"]}
    assert "provincia" in checks["address"]["message"] and row["recipient"]["province"] == ""


def test_deceased_and_insolvency_suggest_the_holder(office):
    notice_id = draft(office)
    with office.session() as db:
        row = AnagraficaSubject(subject_type="company", status="active", source_name_raw="Ditta")
        db.add(row)
        db.flush()
        db.add(AnagraficaCompany(subject_id=row.id, ragione_sociale="Ditta", partita_iva=PERSON))
        db.get(ScarichiPayer, (2024, PERSON)).subject_id = row.id
        db.get(ScarichiNotice, UUID(notice_id)).name = "Ditta Finta in liquidazione"
        db.commit()
    checks = {row["code"]: row for row in notice_row(office, notice_id)["review"]["checks"]}
    assert "Intestazione" in checks["insolvency"]["message"]


def test_a_holder_gone_from_utenze_stops_the_drawing(office):
    notice_id = draft(office)
    heir = subject(office)
    assign(office, heir)
    with office.session() as db:
        db.delete(db.get(AnagraficaPerson, UUID(heir)))
        db.commit()
    detail = office.call("POST", "/notices/refresh-drafts", 409)["detail"]
    assert "non più presente in Utenze" in detail
    assert notice_row(office, notice_id)["recipient_name"] == "Verdi Luigi"


def test_concurrent_holder_is_rejected_by_the_database(office, monkeypatch):
    heir = subject(office)
    assign(office, heir)
    monkeypatch.setattr(holders, "active", lambda *_: None)
    assert "già un destinatario" in assign(office, heir, expected=409)["detail"]
    with office.session() as db:
        assert len(db.scalars(select(ScarichiHolder)).all()) == 1


def test_downgrade_is_refused_once_a_notice_has_a_holder(office, engine):
    draft(office)
    assign(office, subject(office))
    folder = str(Path(__file__).parents[3] / "alembic" / "versions")
    migration = load_python_file(folder, "20261214_1600_scarichi_holders.py")
    with engine.begin() as connection:
        with Operations.context(MigrationContext.configure(connection)):
            with pytest.raises(RuntimeError, match="downgrade rifiutato"):
                migration.downgrade()


def test_a_province_written_in_utenze_and_complete_attachments(office):
    notice_id = draft(office)
    assign(office, subject(office, comune_residenza="Cabras (OR)"))
    with office.session() as db:
        for kind in ("map", "detail"):
            db.add(
                ScarichiAttachment(
                    year=2024, tax_code=PERSON, kind=kind, filename=f"{kind}.pdf", content=b"x",
                    sha256=kind * 8, size=1, pages=1, actor_id=1,
                )
            )  # fmt: skip
        db.commit()
    row = notice_row(office, notice_id)
    assert row["recipient"]["city"] == "CABRAS" and row["recipient"]["province"] == "OR"
    codes = {check["code"] for check in row["review"]["checks"]}
    assert codes == {"holder"}


@pytest.mark.parametrize(
    ("role", "owner", "line"),
    [
        ("heir", "ORRU' EGISTO eredi", "in qualità di erede di ORRU' EGISTO"),
        ("heir", "Rossi Mario (EREDI)", "in qualità di erede di Rossi Mario"),
        ("heir", "Bianchi Anna - Eredi", "in qualità di erede di Bianchi Anna"),
        ("heir", "Verdi Ugo \u2013 eredi", "in qualità di erede di Verdi Ugo"),
        ("heir", "PIEREDI", "in qualità di erede di PIEREDI"),
        ("heir", "EREDI", "in qualità di erede di EREDI"),
        ("coobligor", "Rossi Mario eredi", "in qualità di coobbligato di Rossi Mario eredi"),
    ],
)
def test_an_heir_is_the_heir_of_the_deceased_not_of_the_heirs(role, owner, line):
    assert holders.qualification(role, owner) == line
