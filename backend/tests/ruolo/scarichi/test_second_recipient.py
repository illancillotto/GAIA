"""Who else receives a scarichi notice, printed in its recipient box: every name is invented."""

from uuid import UUID

import pytest

from app.modules.ruolo.scarichi import document
from app.modules.ruolo.scarichi.models import ScarichiExtraPec, ScarichiNotice, ScarichiPayer

from .conftest import PERSON
from .test_holders import assign, draft, subject
from .test_holders import office as office  # The fixture, requested by name.

SECOND = {
    "second_name": "Bianchi Carlo (liquidatore)", "second_address": "Via Finta 9",
    "second_cap": "00100", "second_city": "Roma", "second_province": "RM",
}  # fmt: skip
LIQUIDATOR = "in persona del liquidatore pro tempore Bianchi Carlo"
DASH = chr(0x2013)  # the en dash of the printed lines
CONTACT = f"Via Finta 9, 00100 Roma RM {DASH} PEC liquidatore@pec.example.test"


def _card(api, **values):
    with api.session() as db:
        payer = db.get(ScarichiPayer, (2024, PERSON))
        for name, value in values.items():
            setattr(payer, name, value)
        db.commit()


def _extra(api, *addresses):
    with api.session() as db:
        for address in addresses:
            db.add(
                ScarichiExtraPec(
                    tax_code=PERSON, address=address, label="Prova", reference="prova",
                    reason="prova", actor_id=1,
                )
            )  # fmt: skip
        db.commit()


def _pdf(api, notice_id) -> str:
    with api.session() as db:
        return db.get(ScarichiNotice, UUID(notice_id)).pdf.decode()


def test_the_liquidator_speaks_for_the_company(office):
    _card(office, **SECOND)
    _extra(office, "liquidatore@pec.example.test")
    text = _pdf(office, draft(office))
    assert f'<div class="qualification">{LIQUIDATOR}</div>' in text
    assert f'<div class="also">Recapito del liquidatore: {CONTACT}</div>' in text


def test_another_body_is_named_e_p_c_without_a_pec_when_more_than_one(office):
    _card(office, **SECOND | {"second_name": "Ministero Finto"})
    _extra(office, "uno@pec.example.test", "due@pec.example.test")
    text = _pdf(office, draft(office))
    line = f"e p.c.: Ministero Finto {DASH} Via Finta 9, 00100 Roma RM"
    assert f'<div class="also">{line}</div>' in text
    assert "qualification" not in text.split("Destinatario avviso")[1].split("Codice fiscale")[0]


def test_no_second_address_no_line_and_the_holder_goes_alone(office):
    _extra(office, "solo@pec.example.test")
    assert (
        'class="also"' not in _pdf(office, draft(office)).split("<style>")[1].split("</style>")[1]
    )
    _card(office, **SECOND)
    assign(office, subject(office))
    text = _pdf(office, draft(office))
    assert "Recapito del liquidatore" not in text and LIQUIDATOR not in text


@pytest.mark.parametrize(
    ("others", "line", "rows"),
    [
        ([], "", []),
        (
            [
                document.Other("Rossi (Liquidatore)", "", None),
                document.Other("Verdi (liquidatore)", "Via 1", "x@p.it"),
            ],
            "in persona del liquidatore pro tempore Rossi",
            ["Recapito del liquidatore: ", f"e p.c.: Verdi {DASH} Via 1 {DASH} PEC x@p.it"],
        ),
    ],
)
def test_lines_of_the_other_recipients(others, line, rows):
    assert document._others(others) == (line, rows)


def test_the_drawn_notice_reads_through_to_the_notice():
    drawn = document.Addressed(ScarichiNotice(name="Finto"), [])
    assert drawn.name == "Finto" and drawn.others == ()
