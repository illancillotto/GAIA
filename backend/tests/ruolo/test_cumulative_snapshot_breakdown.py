from __future__ import annotations

from decimal import Decimal
from types import SimpleNamespace

from app.modules.ruolo.services import notice_cumulative_ruolo_sources as ruolo


def _position(**amounts: Decimal | None) -> SimpleNamespace:
    base = dict.fromkeys(ruolo.BREAKDOWN)
    return SimpleNamespace(
        anno_tributario=2022,
        codice_utenza="U1",
        codice_fiscale_raw="RSSMRA80A01H501Z",
        **{**base, **amounts},
    )


def _current() -> dict:
    return {"saldo_amount": "149.41", "payment_status": "unpaid", "adjusted_due_amount": "149.41"}


def test_snapshot_recovers_the_split_reconciled_after_generation() -> None:
    position = _position(
        importo_totale_0648=Decimal("86.41"),
        importo_totale_0668=Decimal("0"),
        importo_totale_0985=Decimal("54.54"),
    )
    saved = {"id": "a", **dict.fromkeys(ruolo.BREAKDOWN), "importo_totale_euro": 140.95}

    row = ruolo.snapshot(position, saved, _current())

    assert [row[key] for key in ruolo.BREAKDOWN] == ["86.41", "0.00", "54.54"]
    assert row["due_amount"] == "149.41"


def test_snapshot_keeps_a_split_already_printed() -> None:
    position = _position(importo_totale_0648=Decimal("1.00"))
    saved = {
        "id": "a",
        "importo_totale_0648": "114.32",
        "importo_totale_0668": None,
        "importo_totale_0985": "71.77",
    }

    row = ruolo.snapshot(position, saved, _current())

    assert (row["importo_totale_0648"], row["importo_totale_0668"], row["importo_totale_0985"]) == (
        "114.32",
        None,
        "71.77",
    )


def test_snapshot_without_any_split_stays_empty() -> None:
    row = ruolo.snapshot(_position(), {"id": "a"}, _current())

    assert all(key not in row for key in ruolo.BREAKDOWN)
