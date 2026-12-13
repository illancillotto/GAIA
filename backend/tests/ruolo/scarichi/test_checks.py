"""What the Avvisi tab reports for each payer: every name and address is synthetic."""

from datetime import date
from uuid import UUID

from app.modules.ruolo.scarichi.models import ScarichiNotice, ScarichiPayer, ScarichiYear
from app.modules.utenze.contact_models import AnagraficaElectronicContact as Contact
from app.modules.utenze.models import AnagraficaCompany, AnagraficaPerson, AnagraficaSubject

from .conftest import PERSON, ROADS, TOWN
from .test_invii import ALL_TEXTS, WHY, pdf, send


def _draft(api, tax_code, year=2024):
    body = {"tax_code": tax_code, "years": [year], "layout": "cumulative"}
    return api.call("POST", "/notices", json=body)["items"][0]["id"]


def _review(api, notice_id):
    rows = {row["id"]: row["review"] for row in api.call("GET", "/notices")["items"]}
    return rows[notice_id], {row["code"]: row for row in rows[notice_id]["checks"]}


def _edit(api, tax_code, **values):
    with api.session() as db:
        payer = db.get(ScarichiPayer, (2024, tax_code))
        for name, value in values.items():
            setattr(payer, name, value)
        db.commit()


def _link(api, tax_code, pec=None, **person):
    with api.session() as db:
        kind = "person" if person else "company"
        subject = AnagraficaSubject(subject_type=kind, status="active", source_name_raw="Finto")
        db.add(subject)
        db.flush()
        if person:
            base = {"cognome": "Rossi", "nome": "Mario", "codice_fiscale": tax_code}
            db.add(AnagraficaPerson(subject_id=subject.id, **base, **person))
        else:
            db.add(
                AnagraficaCompany(
                    subject_id=subject.id, ragione_sociale="Finta", partita_iva=tax_code,
                    codice_fiscale=tax_code, email_pec=pec,
                )
            )  # fmt: skip
        db.get(ScarichiPayer, (2024, tax_code)).subject_id = subject.id
        db.commit()
        return subject.id


def test_contacts_address_and_attachments_are_reviewed(api):
    api.approved(2024)
    town, roads, person = (_draft(api, code) for code in (TOWN, ROADS, PERSON))
    review, found = _review(api, town)
    assert review["category"] == "comune" and review["pec"] == "comune@example.test"
    assert review["address"] == "VIA UNO 1, 09170 FINTO" and review["subject_id"] is None
    assert found["unlinked"]["level"] == "medium" and found["address"]["level"] == "medium"
    assert "provincia" in found["address"]["message"] and "via" not in found["address"]["message"]
    assert "planimetria, dettaglio delle aree" in found["attachments"]["message"]
    # Without a PEC the registered letter is the only way: an incomplete address is serious.
    _, found = _review(api, person)
    assert "raccomandata" in found["pec_missing"]["message"]
    assert found["address"]["level"] == "high"

    _link(api, TOWN, pec="altra@example.test")
    _link(api, ROADS, pec="STRADE@example.test")
    _edit(api, TOWN, province="OR", second_address="Piazza Due 2", second_city="Altrove")
    send(api, ("Comune_Finto_dettaglio_aree.pdf", pdf(f"Dettaglio aree {TOWN}")))
    review, found = _review(api, town)
    assert review["utenze_pec"] == "altra@example.test" and review["subject_id"]
    assert found["pec_different"]["level"] == "high" and "unlinked" not in found
    assert "altra@example.test" in found["pec_different"]["message"]
    assert "address" not in found and "address_changed" not in found
    assert found["second_address"]["message"] == "Anche a: Piazza Due 2, Altrove"
    assert found["attachments"]["message"] == "Non caricati: planimetria"
    levels = [row["level"] for row in review["checks"]]
    assert levels == sorted(levels, key=["high", "medium", "info"].index)
    _, found = _review(api, roads)
    assert not {"pec_different", "pec_missing", "unlinked"} & set(found)

    _edit(api, ROADS, pec=None, address="Via Nuova 9")
    _, found = _review(api, roads)
    assert "solo in Utenze" in found["pec_unconfirmed"]["message"]
    assert "Via Nuova 9" in found["address_changed"]["message"]
    _edit(api, ROADS, address=None, city=None, cap=None)
    assert "vuoto" in _review(api, roads)[1]["address_changed"]["message"]


def test_subject_and_several_active_pec_are_reported(api):
    api.approved(2024)
    person = _draft(api, PERSON)
    subject = _link(api, PERSON, data_decesso=date(2023, 5, 1))
    with api.session() as db:
        for name in ("uno", "due"):
            db.add(
                Contact(
                    subject_id=subject, address=f"{name}@example.test", channel="pec",
                    state="active", source="prova", evidence_reference="prova", version=1,
                    updated_by=1,
                )
            )  # fmt: skip
        db.get(ScarichiNotice, UUID(person)).name = "Ditta Finta in liquidazione"
        db.commit()
    _, found = _review(api, person)
    assert found["deceased"]["level"] == "high" and found["insolvency"]["level"] == "medium"
    assert found["pec_many"]["label"] == "Più PEC in Utenze"


def test_text_class_and_position_are_checked_on_drafts_only(api):
    api.approved(2024)
    town = _draft(api, TOWN)
    assert _review(api, town)[1]["text"]["label"] == "Testo mancante"
    texts = {**ALL_TEXTS, "notice_text": "Atti. [Atti 2024 da indicare]", "payment_text": "Paga"}
    api.call("PATCH", "/years/2024", json={**texts, **WHY})
    assert "[Atti 2024 da indicare]" in _review(api, town)[1]["text"]["message"]
    api.call("PATCH", "/years/2024", json={"notice_text": "Testo finito", **WHY})
    assert "text" not in _review(api, town)[1]

    _edit(api, TOWN, hold_reason="in riesame", requested_reference="Nota finta", category=None)
    found = _review(api, town)[1]
    assert found["hold"]["message"] == "2024: in riesame"
    assert found["requested"]["message"] == "2024: Nota finta"
    assert found["category"]["level"] == "high" and "text" not in found
    _edit(api, TOWN, hold_reason=None, requested_reference=None, requested_amount=5)
    assert "non indicato" in _review(api, town)[1]["requested"]["message"]
    _edit(api, TOWN, requested_amount=None, category="comune")
    run = api.call("POST", "/runs", json={"years": [2024]})["items"][0]["run"]
    api.call("POST", f"/runs/{run['id']}/approve", json={"reason": "ok"})
    assert "rigenerare" in _review(api, town)[1]["outdated"]["message"]

    with api.session() as db:
        db.get(ScarichiYear, 2024).notices_cleared = True
        db.commit()
    api.call("POST", f"/notices/{town}/cancel", json=WHY)
    assert _review(api, town)[0]["checks"] == []
    again = _draft(api, TOWN)
    api.call("POST", f"/notices/{again}/finalize", json=WHY)
    _edit(api, TOWN, hold_reason="in riesame")
    found = _review(api, again)[1]
    assert "hold" not in found and "attachments" in found
