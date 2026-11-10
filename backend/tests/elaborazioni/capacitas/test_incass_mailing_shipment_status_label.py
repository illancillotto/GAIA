"""Characterization of the inCass mailing shipment status label decoding."""

from __future__ import annotations

import pytest

from app.modules.elaborazioni.capacitas.apps.incass.client import InCassClient
from app.modules.elaborazioni.capacitas.models import CapacitasInCassMailingShipmentRow

_ALL_FLAGS = (
    "Avviso di non accettazione, Anomalia messaggio, Accettazione, "
    "Mancata consegna per superamento tempo massimo, Avviso di mancata consegna, Consegna"
)


@pytest.mark.parametrize(
    ("status_code", "expected_label"),
    [
        (None, "Nessuna ricevuta rilevata"),
        (0, "Nessuna ricevuta rilevata"),
        (1, "Avviso di non accettazione"),
        (2, "Anomalia messaggio"),
        (4, "Accettazione"),
        (8, "Mancata consegna per superamento tempo massimo"),
        (16, "Avviso di mancata consegna"),
        (32, "Consegna"),
        (36, "Accettazione, Consegna"),
        (63, _ALL_FLAGS),
        (-1, _ALL_FLAGS),
        (64, None),
        (64 | 4, "Accettazione"),
    ],
)
def test_normalize_mailing_shipment_status_label(
    status_code: int | None, expected_label: str | None
) -> None:
    shipment = CapacitasInCassMailingShipmentRow.model_construct(
        status_code=status_code, status_label="stale"
    )

    normalized = InCassClient._normalize_mailing_shipment(shipment)

    assert normalized is shipment
    assert normalized.status_label == expected_label
    assert normalized.status_code == status_code
