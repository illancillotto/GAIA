"""Register of district changes: detection from the ruoli, office decisions, avviso line."""

from uuid import uuid4

import pytest
from pydantic import ValidationError
from sqlalchemy import select

from app.modules.ruolo.crea_avviso import district_changes, eligibility
from app.modules.ruolo.crea_avviso.district_changes import Change, ChangeFilter, detect
from app.modules.ruolo.crea_avviso.errors import NotFound
from app.modules.ruolo.crea_avviso.models import RuoloDistrictChange
from app.modules.ruolo.crea_avviso.schemas import DistrictChangeDecision

from .fixtures_parcels import (
    add_parcel,
    add_ruolo_avviso,
    add_ruolo_parcel,
    add_user,
    sqlite_session,
)


@pytest.fixture
def db():
    with sqlite_session() as session:
        yield session


def _ruolo(db, parcel, *years) -> None:
    for anno, code in years:
        avviso = add_ruolo_avviso(db, anno, nominativo=uuid4().hex)
        add_ruolo_parcel(
            db,
            avviso,
            parcel.foglio,
            parcel.particella,
            cat_particella_id=parcel.id,
            distretto=code,
        )


def _rows(db):
    query = select(RuoloDistrictChange).order_by(
        RuoloDistrictChange.anno_da, RuoloDistrictChange.origine
    )
    return [
        (row.distretto_da, row.distretto_a, row.anno_da, row.anno_a, row.origine, row.stato)
        for row in db.scalars(query)
    ]


def _decision(**fields) -> DistrictChangeDecision:
    return DistrictChangeDecision(stato="confermata", motivo="Linea d'acqua dal 35", **fields)


# --- Rilevamento -------------------------------------------------------------------------------


def test_detect_follows_single_district_years_then_gaia() -> None:
    years = {2016: {"08"}, 2017: {"08", "13"}, 2018: {"08"}, 2019: {"35"}, 2021: {"35"}}
    assert detect(years, "36") == [
        Change("08", "35", 2018, 2019, "ruolo"),
        Change("35", "36", 2021, None, "catasto"),
    ]
    assert detect(years, "35") == [Change("08", "35", 2018, 2019, "ruolo")]
    assert detect(years, "") == [Change("08", "35", 2018, 2019, "ruolo")]
    assert detect({2020: {"08", "13"}}, "13") == []
    assert detect({}, "13") == []


def test_refresh_adds_follows_and_drops_pending_changes_only(db) -> None:
    user = add_user(db)
    baratili = add_parcel(db, particella="955", num_distretto="35")
    _ruolo(db, baratili, (2018, "8"), (2019, "35"))
    still_old = add_parcel(db, particella="7", num_distretto="13")
    _ruolo(db, still_old, (2020, "14"), (2021, "14"))
    repeated = add_parcel(db, particella="27", num_distretto="13")
    _ruolo(db, repeated, (2022, "13"), (2022, "14"))
    unlinked = add_parcel(db, particella="99", num_distretto="FD")
    _ruolo(db, unlinked, (2020, "FD"))

    result = district_changes.refresh(db)
    assert (result.nuove, result.aggiornate, result.rimosse, result.da_confermare) == (2, 0, 0, 2)
    assert _rows(db) == [
        ("08", "35", 2018, 2019, "ruolo", "da_confermare"),
        ("14", "13", 2021, None, "catasto", "da_confermare"),
    ]

    district_changes.decide(
        db,
        DistrictChangeDecision(stato="scartata", motivo="Da verificare", ids=[_id(db, "14")]),
        actor_id=user.id,
    )
    _ruolo(db, baratili, (2017, "8"), (2020, "35"))
    _ruolo(db, still_old, (2022, "14"))
    result = district_changes.refresh(db)
    assert (result.nuove, result.aggiornate, result.rimosse, result.da_confermare) == (0, 0, 0, 1)
    assert _rows(db)[1][2] == 2021, "a decided change keeps its years"

    _ruolo(db, baratili, (2019, "08"), (2019, "07"))
    result = district_changes.refresh(db)
    assert (result.nuove, result.aggiornate) == (0, 1)
    assert _rows(db)[0][:4] == ("08", "35", 2018, 2020)

    baratili.num_distretto = "08"
    _ruolo(db, baratili, (2021, "8"))
    result = district_changes.refresh(db)
    assert (result.nuove, result.rimosse, result.da_confermare) == (1, 0, 2)
    _ruolo(db, baratili, (2022, "35"))
    result = district_changes.refresh(db)
    assert result.rimosse == 0


def _id(db, da):
    return db.scalar(select(RuoloDistrictChange.id).where(RuoloDistrictChange.distretto_da == da))


def test_refresh_drops_a_pending_change_the_ruoli_no_longer_show(db) -> None:
    parcel = add_parcel(db, num_distretto="10")
    _ruolo(db, parcel, (2020, "11"))
    assert district_changes.refresh(db).nuove == 1
    parcel.num_distretto = "11"
    result = district_changes.refresh(db)
    assert (result.rimosse, result.da_confermare) == (1, 0)
    assert _rows(db) == []


def test_a_parcel_moving_back_and_forth_is_registered_once(db) -> None:
    parcel = add_parcel(db, num_distretto="35")
    _ruolo(db, parcel, (2016, "8"), (2017, "35"), (2018, "8"), (2019, "35"))
    assert district_changes.refresh(db).nuove == 2
    assert [row[:4] for row in _rows(db)] == [("08", "35", 2016, 2017), ("35", "08", 2017, 2018)]


# --- Elenco e decisioni ------------------------------------------------------------------------


def _register(db):
    user = add_user(db)
    for number in ("1", "2"):
        parcel = add_parcel(db, particella=number, num_distretto="35")
        _ruolo(db, parcel, (2018, "8"), (2019, "35"))
    other = add_parcel(db, foglio="3", particella="56", code="B314", num_distretto="13")
    _ruolo(db, other, (2020, "14"))
    district_changes.refresh(db)
    return user


def test_groups_and_pages_filter_by_status_comune_and_districts(db) -> None:
    _register(db)
    groups = district_changes.list_groups(db, stato="da_confermare")
    assert [
        (g.comune, g.distretto_da, g.distretto_a, g.particelle, g.dal_anno) for g in groups
    ] == [
        ("Oristano", "08", "35", 2, 2019),
        ("Cabras", "14", "13", 1, None),
    ]
    assert district_changes.list_groups(db, stato="confermata") == []

    where = ChangeFilter("da_confermare", "Oristano", "08", "35")
    page = district_changes.list_changes(db, where, limit=1, offset=1)
    assert page.total == 2
    (item,) = page.items
    assert (item.particella, item.distretto_gaia, item.anno_a, item.motivo) == (
        "2",
        "35",
        2019,
        None,
    )
    everything = district_changes.list_changes(db, ChangeFilter(), limit=10, offset=0)
    assert [item.comune for item in everything.items] == ["Cabras", "Oristano", "Oristano"]


def test_decide_a_block_or_single_changes(db) -> None:
    user = _register(db)
    block = {"comune": "Oristano", "distretto_da": "8", "distretto_a": "35"}
    assert district_changes.decide(db, _decision(gruppo=block), actor_id=user.id) == 2
    with pytest.raises(NotFound):
        district_changes.decide(db, _decision(gruppo=block), actor_id=user.id)
    confirmed = district_changes.list_changes(
        db, ChangeFilter(stato="confermata"), limit=10, offset=0
    )
    assert {(item.motivo, item.deciso_da) for item in confirmed.items} == {
        ("Linea d'acqua dal 35", user.id)
    }
    assert all(item.deciso_il for item in confirmed.items)

    again = DistrictChangeDecision(stato="scartata", motivo="Errore", ids=[confirmed.items[0].id])
    assert district_changes.decide(db, again, actor_id=user.id) == 1
    with pytest.raises(NotFound):
        district_changes.decide(db, _decision(ids=[uuid4()]), actor_id=user.id)


def test_a_decision_names_either_changes_or_a_block() -> None:
    block = {"comune": "Oristano", "distretto_da": "8", "distretto_a": "35"}
    with pytest.raises(ValidationError):
        _decision()
    with pytest.raises(ValidationError):
        _decision(ids=[uuid4()], gruppo=block)
    with pytest.raises(ValidationError):
        _decision(gruppo={**block, "distretto_a": "99x"})
    assert _decision(gruppo=block).gruppo.distretto_da == "08"


# --- Riga dell'avviso --------------------------------------------------------------------------


def test_the_avviso_line_shows_the_latest_change_and_its_decision(db) -> None:
    user = _register(db)
    first, _second, other = (
        eligibility.load_parcels(db, 2018, [parcel_id])
        for parcel_id in db.scalars(
            select(RuoloDistrictChange.cat_particella_id).order_by(RuoloDistrictChange.anno_da)
        )
    )
    (option,) = first.values()
    change = option.cambio_distretto
    assert (
        change.distretto_da,
        change.distretto_a,
        change.anno_da,
        change.anno_a,
        change.stato,
    ) == (
        "08",
        "35",
        2018,
        2019,
        "da_confermare",
    )
    district_changes.decide(db, _decision(ids=[_id(db, "08")]), actor_id=user.id)
    (option,) = eligibility.load_parcels(db, 2018, [option.cat_particella_id]).values()
    assert option.cambio_distretto.stato == "confermata"
    (option,) = other.values()
    assert (option.cambio_distretto.origine, option.cambio_distretto.anno_a) == ("catasto", None)
    plain = add_parcel(db, particella="500", num_distretto="10")
    _ruolo(db, plain, (2020, "10"))
    assert eligibility.load_parcels(db, 2020, [plain.id])[plain.id].cambio_distretto is None
