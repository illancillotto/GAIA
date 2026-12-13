"""District and crop indexes of the three tributi, as the ruoli 2011-2025 actually applied them.

0648 and 0985: surface x fixed index of the district x yearly rate per square metre.
0668: irrigated hectares x yearly base cost x index of the district x index of the crop.
Method and checks are in ``domain-docs/ruolo/docs/CREA_AVVISO.md``.
"""

from dataclasses import dataclass
from decimal import Decimal

from app.modules.catasto.services.indici import (
    DISTRETTO_INDEX_CATALOG,
    get_indice_metadata,
    normalize_num_distretto,
)

D = Decimal
CANALETTA, BASSA, ALTA, ARBOREA = "canaletta", "bassa_pressione", "alta_pressione", "arborea"
SECOND_CROP = D("1.1")
_ARBOREA_DISTRICTS = {"24", "25"}
# Parcels watered by the feeder canals pay 0668 only.
_CANALI_ADDUTTORI = "50"
# The ruoli until 2024 often wrote 29 for the three lots 291, 292 and 293, all alta pressione.
_UNSPLIT_29 = {"29": "29a"}
_FIXED_INDEX = {CANALETTA: D("0.6"), BASSA: D("1.0"), ALTA: D("1.2"), ARBOREA: D("1.2")}
_IRRIGATION_INDEX = {CANALETTA: D("0.44"), BASSA: D("0.72"), ALTA: D("1"), ARBOREA: D("1.24")}
_CANALETTA_2015 = D("0.53178")
# Billed with their own 0668 index although they belong to another group for 0648 and 0985.
_IRRIGATION_AS_CANALETTA = {"09", "12", _CANALI_ADDUTTORI}


@dataclass(frozen=True, slots=True)
class Crop:
    """``index`` selects the year exceptions too: crops with the same index were billed alike."""

    key: str
    index: Decimal


def _crops(index: str, *keys: str) -> dict[str, Crop]:
    return {key: Crop(key, D(index)) for key in keys}


CROPS: dict[str, Crop] = {
    **_crops("0.5", "SEM.ERBAI.AUT"),
    **_crops(
        "0.7",
        "AGRUMETO",
        "ASPARAGO",
        "BOSCO",
        "CAVOLFIORE",
        "CEREALI",
        "CETRIOLO",
        "CIPOLLA",
        "FAVINO",
        "FINOCCHIO",
        "GIRASOLE",
        "GRANO",
        "LATTUGA",
        "LEGUMINOSE",
        "LOIETTO",
        "LUMACHE",
        "MELONE",
        "OLIVO",
        "ROSMARINO",
        "VITE",
    ),
    **_crops(
        "1",
        "ANGURIA",
        "CARCIOFO",
        "CAROTA",
        "FRAGOLA",
        "FRUTTETO",
        "MIRTO",
        "OFFICINALI",
        "PATATA",
        "PEPERONE",
        "ROSETO",
        "SOIA",
        "VIVAIO",
    ),
    **_crops("1.3", "BIETOLE", "MELANZANA", "ORTIVE", "POMODORO", "ZUCCHINA"),
    **_crops("1.6", "ERBAI", "MAIS", "MEDICA", "PANICO", "SORGO"),
    **_crops("2", "LADINO", "PRATO-PASCOLO"),
    **_crops("2.4", "RISO"),
}

# Euro per hectare billed in place of base x indexes: {year: {(crop index, group): tariff}}.
_YEAR_TARIFFS: dict[int, dict[tuple[str, str], Decimal]] = {
    2011: {
        ("1.3", ALTA): D("170.876"),
        ("1.3", ARBOREA): D("170.891"),
        ("1.6", ALTA): D("170.887"),
        ("1.6", ARBOREA): D("170.876"),
        ("2", ALTA): D("170.887"),
        ("2", ARBOREA): D("170.887"),
        ("2", BASSA): D("185.744"),
        ("2.4", ALTA): D("170.874"),
        ("2.4", BASSA): D("185.739"),
    },
    2012: {
        ("1.3", ARBOREA): D("180.043"),
        ("1.6", ALTA): D("175.032"),
        ("1.6", ARBOREA): D("185.046"),
        ("2", ALTA): D("180.038"),
        ("2", ARBOREA): D("195.037"),
        ("2", BASSA): D("160.850"),
        ("2.4", ALTA): D("195.027"),
        ("2.4", BASSA): D("165.863"),
    },
    2015: {
        ("1.6", ARBOREA): D("182.905"),
        ("2", ALTA): D("182.908"),
        ("2", ARBOREA): D("189.913"),
        ("2.4", ALTA): D("189.900"),
        ("2.4", BASSA): D("171.607"),
    },
}
# Rice of Bennaxi Ovest (13) and Est (15), billed apart from their group until 2017.
_RICE_AS_BASSA = {"13": range(2011, 2016), "15": range(2011, 2018)}
_RICE_TARIFFS = {(2016, "13"): D("228.434"), (2017, "13"): D("224.440")}
# Euro per square metre of Lotto Nord Arborea, not multiplied by the index.
_RATE_0985_PER_SQM = {(2013, "25"): D("0.00710832"), (2014, "25"): D("0.00710187")}
# Fogli whose parcels, when not irrigated, paid 0648 at the 0985 rate in 2015-2017 and have paid
# none since 2022.
_REDUCED_0648_YEARS = range(2015, 2018)
_EXEMPT_0648_SINCE = 2022
_REDUCED_0648_FOGLI = {
    "CABRAS": {"23", "25", "28"},
    "NURACHI": {"4", "9", "10", "11", "12", "13", "14", "15", "16", "17"},
}


def known_district(num_distretto: str | None) -> str | None:
    """Canonical code of a district that has an index; None for FD, legacy codes and blanks."""
    code = normalize_num_distretto(num_distretto)
    code = _UNSPLIT_29.get(code, code)
    return code if code in DISTRETTO_INDEX_CATALOG or code == _CANALI_ADDUTTORI else None


def group(anno: int, district: str) -> str:
    """Tariff group of a canonical code; Baratili (07) was a canaletta district until 2015."""
    if district == _CANALI_ADDUTTORI or (district == "07" and anno <= 2015):
        return CANALETTA
    return ARBOREA if district in _ARBOREA_DISTRICTS else get_indice_metadata(district).key


def fixed_index(anno: int, num_distretto: str | None) -> Decimal | None:
    """Index of 0648 and 0985 for the year, or None when the district does not tell it."""
    district = known_district(num_distretto)
    return _FIXED_INDEX[group(anno, district)] if district else None


def pays_irrigation_only(num_distretto: str | None) -> bool:
    return known_district(num_distretto) == _CANALI_ADDUTTORI


def treatment_0648(
    anno: int, num_distretto: str | None, *, comune: str | None, foglio: str, irrigated: bool
) -> str:
    """How 0648 is due by the parcel: "full", "reduced" (at the 0985 rate) or "exempt"."""
    if pays_irrigation_only(num_distretto):
        return "exempt"
    listed = (
        not irrigated
        and known_district(num_distretto) in {"08", "11"}
        and foglio.lstrip("0") in _REDUCED_0648_FOGLI.get((comune or "").strip().upper(), ())
    )
    if listed and anno >= _EXEMPT_0648_SINCE:
        return "exempt"
    return "reduced" if listed and anno in _REDUCED_0648_YEARS else "full"


def special_rate_0985(anno: int, num_distretto: str | None) -> Decimal | None:
    """Euro per square metre that replaced index x rate for that district and year."""
    return _RATE_0985_PER_SQM.get((anno, known_district(num_distretto) or ""))


def irrigation_tariff(
    anno: int, num_distretto: str | None, crop: Crop, base: Decimal, *, second: bool = False
) -> Decimal | None:
    """Euro per irrigated hectare, or None when the district has no index."""
    district = known_district(num_distretto)
    if district is None:
        return None
    tariff = _irrigation_tariff(anno, district, crop, base)
    return tariff * SECOND_CROP if second else tariff


def _irrigation_tariff(anno: int, district: str, crop: Crop, base: Decimal) -> Decimal:
    kind = _irrigation_group(anno, district, crop)
    if crop.key == "RISO" and (anno, district) in _RICE_TARIFFS:
        return _RICE_TARIFFS[anno, district]
    billed = _YEAR_TARIFFS.get(anno, {}).get((str(crop.index), kind))
    if billed is not None:
        return billed
    index = _CANALETTA_2015 if kind == CANALETTA and anno == 2015 else _IRRIGATION_INDEX[kind]
    return base * index * crop.index


def _irrigation_group(anno: int, district: str, crop: Crop) -> str:
    if district in _IRRIGATION_AS_CANALETTA:
        return CANALETTA
    if crop.key == "RISO" and anno in _RICE_AS_BASSA.get(district, ()):
        return BASSA
    return group(anno, district)
