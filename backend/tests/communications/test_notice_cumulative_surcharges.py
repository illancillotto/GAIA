"""A cumulative can leave out surcharge and interest: the tributes residual only."""

from decimal import Decimal
from uuid import UUID

from sqlalchemy import select

from app.modules.ruolo.models import RuoloTributiPayment
from app.modules.ruolo.notice_cumulative_models import CumulativeNotice, CumulativePosition
from app.modules.ruolo.services import notice_cumulative as service
from app.modules.ruolo.services.notice_cumulative_payment import waived_amounts
from tests.communications.test_notice_cumulative import URL, _publish_for_payment, _setup

FEE = service.REGISTERED_MAIL_NOTIFICATION_AMOUNT


def _with_surcharges(api, monkeypatch):
    body = _setup(api, monkeypatch)
    api.summary.update(surcharge_amount="2.00", interest_amount="1.00")
    return body


def test_draft_with_and_without_surcharges(api, monkeypatch):
    body = _with_surcharges(api, monkeypatch)
    full = api.client.post(URL, json=body)
    assert full.status_code == 200, full.text
    assert Decimal(str(full.json()["total"])) == Decimal("20.00") + FEE
    reduced = api.client.post(URL, json={**body, "include_surcharges": False})
    assert reduced.status_code == 200, reduced.text
    assert Decimal(str(reduced.json()["total"])) == Decimal("14.00") + FEE
    with api.session() as db:
        payload = db.get(CumulativeNotice, UUID(reduced.json()["id"])).draft["payload"]
    assert payload["surcharges_waived"] is True
    assert (payload["saldo_amount"], payload["surcharge_amount"], payload["interest_amount"]) == (
        "14.00",
        "0.00",
        "0.00",
    )
    assert [p["waived_amount"] for p in payload["avvisi"]] == ["3.00", "3.00"]
    assert set(waived_amounts(payload).values()) == {Decimal("3.00")}


def test_published_cumulative_without_surcharges_is_paid_in_full(api, monkeypatch):
    body = _with_surcharges(api, monkeypatch)
    monkeypatch.setattr(service.copies, "preview", lambda _: b"%PDF-1.4 cumulativo")
    draft = _publish_for_payment(api, {**body, "include_surcharges": False})
    with api.session() as db:
        amounts = db.scalars(select(CumulativePosition.amount)).all()
    assert amounts == [Decimal("7.00"), Decimal("7.00")]
    payment = {
        "amount": draft["total"],
        "reference": "accredito-s",
        "paid_at": "2026-12-14T10:00:00+01:00",
    }
    paid = api.client.post(f"{URL}/{draft['number']}/pagamento", json=payment)
    assert paid.status_code == 200, paid.text
    with api.session() as db:
        assert sorted(db.scalars(select(RuoloTributiPayment.amount))) == [Decimal("7.00")] * 2


def test_surcharges_never_bring_a_position_below_zero():
    position = {
        "id": "a",
        "saldo_amount": "2.00",
        "due_amount": "12.00",
        "surcharge_amount": "3.00",
        "interest_amount": "0.50",
    }
    row = service._without_surcharges(position)
    assert (row["saldo_amount"], row["due_amount"], row["waived_amount"]) == (
        "0.00",
        "10.00",
        "2.00",
    )
    assert waived_amounts({}) == {}
