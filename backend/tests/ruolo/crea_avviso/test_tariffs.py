"""The expected figures are rows or fitted tariffs of the real ruoli."""

from decimal import Decimal as D

import pytest

from app.modules.ruolo.crea_avviso import tariffs


@pytest.mark.parametrize(
    ("anno", "district", "index"),
    [
        (2025, "8", "0.6"),
        (2025, "09", "1.0"),
        (2025, "1", "1.2"),
        (2025, "24", "1.2"),
        (2025, "291", "1.2"),
        (2020, "29", "1.2"),
        (2015, "7", "0.6"),
        (2016, "7", "1.2"),
        (2025, "50", "0.6"),
        (2025, "FD", None),
        (2025, None, None),
    ],
)
def test_fixed_index(anno, district, index) -> None:
    assert tariffs.fixed_index(anno, district) == (None if index is None else D(index))


def _treatment(anno, district="11", comune="cabras ", foglio="023", irrigated=False):
    return tariffs.treatment_0648(anno, district, comune=comune, foglio=foglio, irrigated=irrigated)


def test_treatment_0648() -> None:
    years = {anno: _treatment(anno) for anno in (2014, 2015, 2017, 2018, 2021, 2022, 2025)}
    assert years == {
        2014: "full",
        2015: "reduced",
        2017: "reduced",
        2018: "full",
        2021: "full",
        2022: "exempt",
        2025: "exempt",
    }
    assert _treatment(2025, irrigated=True) == "full"
    assert _treatment(2025, foglio="24") == "full"
    assert _treatment(2025, comune=None) == "full"
    assert _treatment(2025, district="18") == "full"
    assert _treatment(2014, district="50", irrigated=True) == "exempt"


def test_special_rate_0985() -> None:
    assert tariffs.special_rate_0985(2013, "25") == D("0.00710832")
    assert tariffs.special_rate_0985(2013, "24") is None
    assert tariffs.special_rate_0985(2025, None) is None


@pytest.mark.parametrize(
    ("anno", "district", "crop", "base", "expected"),
    [
        (2025, "1", "CARCIOFO", "40.743", "40.743"),
        (2025, "10", "MAIS", "40", "46.08"),
        (2025, "24", "MAIS", "40", "79.36"),
        (2025, "9", "MAIS", "40", "28.16"),
        (2015, "8", "CARCIOFO", "100", "53.178"),
        (2012, "1", "MEDICA", "124.044", "175.032"),
        (2012, "7", "MEDICA", "100", "70.4"),
        (2015, "13", "RISO", "106.543", "171.607"),
        (2016, "13", "RISO", "102.345", "228.434"),
        (2017, "15", "RISO", "100", "172.8"),
        (2018, "15", "RISO", "100", "240"),
    ],
)
def test_irrigation_tariff(anno, district, crop, base, expected) -> None:
    tariff = tariffs.irrigation_tariff(anno, district, tariffs.CROPS[crop], D(base))
    assert tariff == D(expected)


def test_second_crop_and_unknown_district() -> None:
    crop = tariffs.CROPS["CARCIOFO"]
    assert tariffs.irrigation_tariff(2025, "1", crop, D("40"), second=True) == D("44")
    assert tariffs.irrigation_tariff(2025, "FD", crop, D("40")) is None
