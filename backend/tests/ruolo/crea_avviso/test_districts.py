from decimal import Decimal

import pytest

from app.models.catasto_phase1 import CatDistretto
from app.modules.ruolo.crea_avviso import districts, eligibility

from .fixtures_parcels import (
    add_capacitas_batch,
    add_parcel,
    add_ruolo_avviso,
    add_ruolo_parcel,
    add_utenza,
    sqlite_session,
)


@pytest.fixture
def db():
    with sqlite_session() as session:
        yield session


def _found(db, *parcels, anno=2025):
    options = eligibility.load_parcels(db, anno, [parcel.id for parcel in parcels])
    return [
        (option.distretto, option.distretto_source, option.indice_distretto)
        for option in options.values()
    ]


def _ruolo(db, parcel, *years) -> None:
    avvisi = {
        anno: add_ruolo_avviso(db, anno, nominativo=parcel.particella) for anno in dict(years)
    }
    for anno, code in years:
        add_ruolo_parcel(
            db,
            avvisi[anno],
            parcel.foglio,
            parcel.particella,
            cat_particella_id=parcel.id,
            distretto=code,
        )


def _option(db, parcel, anno):
    return eligibility.load_parcels(db, anno, [parcel.id])[parcel.id]


def test_utenza_then_nearest_ruolo_then_cadastre(db) -> None:
    utenza = add_parcel(db, particella="1", num_distretto="10")
    cadastre = add_parcel(db, particella="2", num_distretto="10")
    ruolo = add_parcel(db, particella="3", num_distretto="FD")
    nobody = add_parcel(db, particella="4")
    unknown_utenza = add_parcel(db, particella="5", num_distretto="11")
    batch = add_capacitas_batch(db, 2025)
    add_utenza(db, batch, utenza, num_distretto=8)
    add_utenza(db, batch, unknown_utenza, num_distretto=None)
    _ruolo(db, utenza, (2024, "10"))
    _ruolo(db, ruolo, (2019, "1"), (2021, "18"), (2022, "FD"))
    assert _found(db, utenza, cadastre, ruolo, nobody, unknown_utenza) == [
        ("8", "utenza", Decimal("0.6")),
        ("10", "catasto", Decimal("1.0")),
        ("18", "ruolo", Decimal("0.6")),
        (None, None, None),
        ("11", "catasto", Decimal("0.6")),
    ]


def test_each_year_keeps_the_district_it_was_billed_on(db) -> None:
    """Baratili 7/955: district 8 until 2018, then the water comes from 35."""
    parcel = add_parcel(db, num_distretto="35")
    _ruolo(db, parcel, (2016, "8"), (2018, "8"), (2019, "35"), (2020, "35"))
    found = {}
    for anno in (2011, 2017, 2018, 2019, 2025):
        option = _option(db, parcel, anno)
        found[anno] = (option.distretto, option.distretto_anno, option.distretto_attuale)
    assert found == {
        2011: ("8", 2016, "35"),
        2017: ("8", 2018, "35"),
        2018: ("8", 2018, "35"),
        2019: ("35", 2019, None),
        2025: ("35", None, None),
    }


def test_an_old_ruolo_gives_way_to_the_current_district(db) -> None:
    parcel = add_parcel(db, num_distretto="35")
    _ruolo(db, parcel, (2018, "8"))
    assert _found(db, parcel, anno=2020) == [("8", "ruolo", Decimal("0.6"))]
    assert _found(db, parcel, anno=2021) == [("35", "catasto", Decimal("1.2"))]


def test_several_districts_in_the_year_are_left_to_the_operator(db) -> None:
    parcel = add_parcel(db, num_distretto="19")
    _ruolo(db, parcel, (2022, "19"), (2022, "8"), (2022, "08"))
    option = _option(db, parcel, 2023)
    assert (option.distretto, option.distretto_source, option.indice_distretto) == (None,) * 3
    assert (option.distretti_ruolo, option.distretto_anno) == (["08", "19"], 2022)


def test_the_index_is_the_one_of_the_year(db) -> None:
    parcel = add_parcel(db, num_distretto="7")
    assert _found(db, parcel, anno=2015) == [("7", "catasto", Decimal("0.6"))]
    assert _found(db, parcel, anno=2016) == [("7", "catasto", Decimal("1.2"))]


def test_options_for_the_operator(db) -> None:
    db.add_all(
        [
            CatDistretto(num_distretto="8", nome_distretto="Zinnigas"),
            CatDistretto(num_distretto="50", nome_distretto="Canali adduttori"),
            CatDistretto(num_distretto="FD", nome_distretto=None),
        ]
    )
    db.flush()
    options = {option.codice: option for option in districts.list_districts(db)}
    assert (options["08"].nome, options["08"].gruppo) == ("Zinnigas", "Canaletta")
    assert options["01"].nome is None
    assert options["50"].nome == "Canali adduttori"
    crops = districts.list_crops()
    assert [crop.nome for crop in crops] == sorted(crop.nome for crop in crops)
    assert {crop.nome: crop.indice for crop in crops}["RISO"] == Decimal("2.4")
