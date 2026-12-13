from types import SimpleNamespace

import pytest

from app.modules.presenze.services.absence_coverage import (
    full_justified_absence,
    inaz_denies_justified_absence,
)


@pytest.mark.parametrize(
    ("payload", "denied"),
    [
        (None, False),
        ({}, False),
        ({"detail_day_summary": "Ore teoriche"}, False),
        ({"detail_day_summary": {"Ore teoriche": "03:00", "Festività Goduta": "03:00"}}, False),
        ({"detail_day_summary": {"Assenza da Giustificare": "00:00"}}, False),
        ({"detail_day_summary": {"Assenza da Giustificare": None}}, False),
        ({"detail_day_summary": {"Assenza da Giustificare": "03:00"}}, True),
        ({"detail_day_summary": {"Giorno Lavorato": "01:00", "Ore Ordinarie": "03:00"}}, True),
    ],
)
def test_inaz_summary_decides_whether_a_full_absence_is_justified(payload, denied) -> None:
    assert inaz_denies_justified_absence(payload) is denied


def test_full_justified_absence_needs_full_minutes_and_no_inaz_objection() -> None:
    def day(teo, absence, payload=None):
        return SimpleNamespace(teo_minutes=teo, absence_minutes=absence, raw_payload_json=payload)

    to_justify = {"detail_day_summary": {"Assenza da Giustificare": "03:00"}}
    assert full_justified_absence(day(None, 180)) is False
    assert full_justified_absence(day(180, None)) is False
    assert full_justified_absence(day(180, 120)) is False
    assert full_justified_absence(day(180, 180)) is True
    assert full_justified_absence(day(180, 180, to_justify)) is False
