"""The recipient box written by the office for a taxpayer: every name is invented."""

from uuid import UUID, uuid4

import pytest
from sqlalchemy import select

from app.modules.ruolo.scarichi import document, schemas
from app.modules.ruolo.scarichi.models import ScarichiAudit, ScarichiNotice

from .conftest import PERSON
from .test_holders import assign, draft, subject
from .test_holders import office as office  # The fixture, requested by name.

WHY = {"reason": "Decisione dell'ufficio"}
BOX = f"SOCIETÀ FINTA IN LIQUIDAZIONE\nIn persona del liquidatore pro tempore\nMario Bianchi\n\nCodice fiscale: {PERSON}"


def _pdf(api, notice_id) -> str:
    with api.session() as db:
        return db.get(ScarichiNotice, UUID(notice_id)).pdf.decode()


def _box(text: str) -> str:
    return text.split("Destinatario avviso")[1].split("</div></div></div>")[0]


def test_the_office_lines_replace_the_card_and_redraw_the_drafts(office):
    call = office.call
    notice_id = draft(office)
    assert "Mario Bianchi" not in _pdf(office, notice_id)
    saved = call(
        "PUT", f"/recipients/{PERSON.lower()}/box", json={"text": f"\n{BOX}  \r\n\n", **WHY}
    )
    assert saved["text"] == BOX and saved["redrawn"] == 1 and saved["state"] == "active"
    box = _box(_pdf(office, notice_id))
    assert box.startswith(
        '</h2><div class="body"><div class="recipient">SOCIETÀ FINTA IN LIQUIDAZIONE</div>'
    )
    assert '<div>Mario Bianchi</div><div class="gap"></div>' in box and "kv" not in box

    assert (
        "già questo"
        in call("PUT", f"/recipients/{PERSON}/box", 409, json={"text": BOX, **WHY})["detail"]
    )
    changed = call(
        "PUT", f"/recipients/{PERSON}/box", json={"text": BOX + "\nPEC: x@pec.it", **WHY}
    )
    listing = call("GET", f"/recipients/{PERSON}/box")
    assert listing["active"]["id"] == changed["id"]
    assert [row["state"] for row in listing["items"]] == ["revoked", "active"]
    rows = {row["tax_code"]: row for row in call("GET", "/years/2024/recipients")["items"]}
    assert rows[PERSON]["recipient_box"]["text"].endswith("PEC: x@pec.it")

    revoked = call("DELETE", f"/recipient-boxes/{changed['id']}", json=WHY)
    assert revoked["state"] == "revoked" and revoked["redrawn"] == 1
    assert "Mario Bianchi" not in _pdf(office, notice_id)
    assert (
        "già ritirato"
        in call("DELETE", f"/recipient-boxes/{changed['id']}", 409, json=WHY)["detail"]
    )
    call("DELETE", f"/recipient-boxes/{uuid4()}", 404, json=WHY)
    with office.session() as db:
        actions = list(
            db.scalars(
                select(ScarichiAudit.action).where(ScarichiAudit.action.like("recipient_box%"))
            )
        )
    assert actions.count("recipient_box_set") == 2 and actions.count("recipient_box_revoke") == 1


def test_a_box_needs_the_tax_code_and_a_known_taxpayer(office):
    call = office.call
    assert (
        "codice fiscale"
        in call("PUT", f"/recipients/{PERSON}/box", 409, json={"text": "Altro", **WHY})["detail"]
    )
    call("PUT", "/recipients/ZZZZZZ00A00Z000Z/box", 404, json={"text": "ZZZZZZ00A00Z000Z", **WHY})


def test_the_holder_goes_alone(office):
    office.call("PUT", f"/recipients/{PERSON}/box", json={"text": BOX, **WHY})
    assign(office, subject(office))
    assert "Mario Bianchi" not in _pdf(office, draft(office))


@pytest.mark.parametrize(
    ("text", "message"),
    [(" \n \n", "almeno una riga"), ("x\n" * 21, "20 righe"), ("x" * 121, "120 caratteri")],
)
def test_box_lines_are_checked(text, message):
    with pytest.raises(ValueError, match=message):
        schemas.box_lines(text)


def test_without_box_the_card_is_printed():
    assert document.Addressed(ScarichiNotice(name="Finto"), []).box == ()
