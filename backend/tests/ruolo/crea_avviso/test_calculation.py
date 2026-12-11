from decimal import Decimal
from uuid import UUID, uuid4

import pytest

from app.modules.ruolo.crea_avviso import errors
from app.modules.ruolo.crea_avviso.calculation import compute, round2
from app.modules.ruolo.crea_avviso.models import RuoloNoticeRate
from app.modules.ruolo.crea_avviso.schemas import (
    DraftLineIn,
    ParcelOption,
    SubjectOption,
    UtenzaValues,
)

RATE = RuoloNoticeRate(
    anno_tributario=2025,
    aliquota_0648=Decimal("0.003042"),
    aliquota_0985=Decimal("0.002172"),
    costo_0668=Decimal("40.000"),
)
SUBJECT = SubjectOption(
    subject_id=uuid4(),
    subject_type="person",
    codice_fiscale="RSSMRA80A01H501U",
    partita_iva=None,
    display_name="ROSSI MARIO",
    indirizzo=None,
    comune=None,
    cap=None,
)


def _utenza(
    sup: str | None = "10000", indice: str | None = "1.2", esente: bool = False
) -> UtenzaValues:
    return UtenzaValues(
        sup_irrigabile_mq=None if sup is None else Decimal(sup),
        ind_spese_fisse=None if indice is None else Decimal(indice),
        esente_0648=esente,
        num_distretto=8,
    )


def _parcel(
    foglio: str = "1",
    particella: str = "10",
    sub: str | None = None,
    *,
    comune: str | None = "ARBOREA",
    codice: str | None = "A357",
    superficie: str | None = "12000",
    utenza: UtenzaValues | None = None,
    distretto: str | None = "09",
) -> ParcelOption:
    return ParcelOption(
        cat_particella_id=uuid4(),
        comune_nome=comune,
        codice_catastale=codice,
        cod_comune_capacitas=None,
        sezione_catastale=None,
        foglio=foglio,
        particella=particella,
        subalterno=sub,
        superficie_mq=None if superficie is None else Decimal(superficie),
        num_distretto="08",
        distretto=distretto,
        distretto_source="catasto" if distretto else None,
        utenza=utenza,
        available=True,
        conflicts=[],
    )


def _run(items: list[tuple[ParcelOption, dict]], anno: int = 2025, rate=RATE):
    parcels: dict[UUID, ParcelOption] = {parcel.cat_particella_id: parcel for parcel, _ in items}
    lines = [
        DraftLineIn(cat_particella_id=parcel.cat_particella_id, **extra) for parcel, extra in items
    ]
    return compute(anno=anno, subject=SUBJECT, rate=rate, lines=lines, parcels=parcels)


def _only_line(parcel: ParcelOption, anno: int = 2025, rate=RATE, **extra):
    return _run([(parcel, extra)], anno, rate).partite[0].lines[0]


def test_round2_is_half_up() -> None:
    assert round2(Decimal("0.125")) == Decimal("0.13")
    assert round2(Decimal("0.124999")) == Decimal("0.12")


def test_line_uses_utenza_surface_and_index() -> None:
    draft = _run([(_parcel(utenza=_utenza()), {})])
    assert draft.status == "preview"
    assert draft.id is None
    assert draft.subject == SUBJECT
    assert (draft.aliquota_0648, draft.aliquota_0985) == (Decimal("0.003042"), Decimal("0.002172"))
    line = draft.partite[0].lines[0]
    assert (line.sup_irrigabile_mq, line.superficie_source) == (Decimal("10000"), "utenza")
    assert line.superficie_mq == Decimal("12000")
    assert (line.indice_spese_fisse, line.indice_source) == (Decimal("1.2"), "utenza")
    assert line.imponibile == Decimal("12000.00")
    assert line.calc_0648 == line.importo_0648 == Decimal("36.50")
    assert line.calc_0985 == line.importo_0985 == Decimal("26.06")
    assert line.importo_0668 == Decimal("0.00")
    assert line.esente_0648 is False
    assert draft.totale == Decimal("62.56")


def test_district_index_and_cadastral_surface_without_utenza() -> None:
    draft = _run([(_parcel(superficie="5000", distretto="18"), {})])
    line = draft.partite[0].lines[0]
    assert (line.sup_irrigabile_mq, line.superficie_source) == (Decimal("5000"), "catasto")
    assert (line.indice_spese_fisse, line.indice_source) == (Decimal("0.6"), "distretto")
    assert (line.num_distretto, line.distretto_source) == ("18", "catasto")
    assert line.imponibile == Decimal("3000.00")
    assert line.importo_0648 == Decimal("9.13")  # 9.126 rounded half-up
    assert line.importo_0985 == Decimal("6.52")  # 6.516


def test_missing_utenza_values_fall_back_to_cadastre_and_district() -> None:
    draft = _run([(_parcel(utenza=_utenza(sup=None, indice=None)), {})])
    line = draft.partite[0].lines[0]
    assert line.sup_irrigabile_mq == Decimal("12000")
    assert (line.indice_spese_fisse, line.indice_source) == (Decimal("1.0"), "distretto")


def test_esente_0648_overrides_and_0668() -> None:
    exempt = _parcel(utenza=_utenza(esente=True))
    manual = _parcel(particella="11", utenza=_utenza())
    draft = _run(
        [
            (exempt, {}),
            (
                manual,
                {
                    "override_0648": Decimal("10.00"),
                    "override_0985": Decimal("0"),
                    "importo_0668": Decimal("15.50"),
                    "motivazione": "Accordo con il consorziato",
                },
            ),
        ]
    )
    first, second = draft.partite[0].lines
    assert first.esente_0648 is True
    assert first.calc_0648 == first.importo_0648 == Decimal("0.00")
    assert second.calc_0648 == Decimal("36.50")
    assert second.importo_0648 == Decimal("10.00")
    assert second.importo_0985 == Decimal("0.00")
    assert second.importo_0668 == Decimal("15.50")
    assert second.motivazione == "Accordo con il consorziato"
    partita = draft.partite[0]
    assert partita.importo_0648 == Decimal("10.00")
    assert partita.importo_0985 == Decimal("26.06")
    assert partita.importo_0668 == Decimal("15.50")
    assert (draft.totale_0648, draft.totale_0985, draft.totale_0668) == (
        Decimal("10.00"),
        Decimal("26.06"),
        Decimal("15.50"),
    )
    assert draft.totale == Decimal("51.56")


def test_partite_grouped_by_comune_and_lines_sorted_naturally() -> None:
    parcels = [
        _parcel("10", "2", comune="TERRALBA", codice="L122"),
        _parcel("2", "100", "10", comune="ARBOREA"),
        _parcel("2", "100", "2", comune="ARBOREA"),
        _parcel("2", "100", comune="ARBOREA"),
        _parcel("2", "9A", comune="ARBOREA"),
        _parcel("10", "1", comune=None, codice="B314"),
        _parcel("1", "1", comune=None, codice=None),
    ]
    draft = _run([(parcel, {}) for parcel in parcels], anno=2019)
    summary = [(p.codice_partita, p.comune_nome, p.comune_codice) for p in draft.partite]
    assert summary == [
        ("G2019-1", "ARBOREA", "A357"),
        ("G2019-2", "B314", "B314"),
        ("G2019-3", "SCONOSCIUTO", None),
        ("G2019-4", "TERRALBA", "L122"),
    ]
    arborea = [(line.foglio, line.particella, line.subalterno) for line in draft.partite[0].lines]
    assert arborea == [("2", "9A", None), ("2", "100", None), ("2", "100", "2"), ("2", "100", "10")]
    assert draft.totale == sum(
        (p.importo_0648 + p.importo_0985 + p.importo_0668 for p in draft.partite), Decimal("0")
    )


def test_missing_surface_is_invalid() -> None:
    parcel = _parcel("3", "7", "1", superficie=None)
    with pytest.raises(errors.Invalid) as exc:
        _run([(parcel, {})])
    assert (
        exc.value.message
        == "Indicare la superficie irrigabile per la particella ARBOREA foglio 3 particella 7 sub 1"
    )
    assert exc.value.detail == {"cat_particella_id": str(parcel.cat_particella_id)}


def test_operator_surface_fills_a_parcel_without_surface() -> None:
    parcel = _parcel(superficie=None)
    line = _only_line(parcel, sup_irrigabile_mq=Decimal("2500"))
    assert (line.sup_irrigabile_mq, line.superficie_source) == (Decimal("2500"), "operatore")
    assert line.superficie_mq is None
    assert line.imponibile == Decimal("2500.00")


def test_operator_surface_wins_over_utenza() -> None:
    parcel = _parcel(utenza=_utenza())
    line = _run([(parcel, {"sup_irrigabile_mq": Decimal("100")})]).partite[0].lines[0]
    assert (line.sup_irrigabile_mq, line.superficie_source) == (Decimal("100"), "operatore")


def test_missing_district_is_invalid() -> None:
    parcel = _parcel(utenza=_utenza(indice=None), distretto=None)
    with pytest.raises(errors.Invalid) as exc:
        _run([(parcel, {})])
    assert "distretto irriguo" in exc.value.message
    assert exc.value.detail == {"cat_particella_id": str(parcel.cat_particella_id)}


def test_unknown_parcel_is_not_found() -> None:
    line = DraftLineIn(cat_particella_id=uuid4())
    with pytest.raises(errors.NotFound):
        compute(anno=2025, subject=SUBJECT, rate=RATE, lines=[line], parcels={})


def test_operator_district_is_used_only_when_no_record_names_one() -> None:
    chosen = _only_line(_parcel(distretto=None), distretto="18")
    assert (chosen.num_distretto, chosen.distretto_source) == ("18", "operatore")
    assert chosen.indice_spese_fisse == Decimal("0.6")
    known = _only_line(_parcel(), distretto="18")
    assert (known.num_distretto, known.distretto_source) == ("09", "catasto")
    nobody = _only_line(_parcel(utenza=_utenza(), distretto=None))
    assert (nobody.num_distretto, nobody.distretto_source) == ("08", None)


@pytest.mark.parametrize(
    ("anno", "coltura", "expected"),
    [
        (2016, None, "13.03"),  # at the 0985 rate
        (2016, "MAIS", "18.25"),
        (2020, None, "18.25"),
        (2023, None, "0.00"),
        (2023, "MAIS", "18.25"),
    ],
)
def test_0648_of_the_cabras_and_nurachi_fogli(anno, coltura, expected) -> None:
    parcel = _parcel("23", comune="CABRAS", superficie="10000", distretto="11")
    line = _only_line(parcel, anno, coltura=coltura)
    assert line.calc_0648 == Decimal(expected)
    assert line.esente_0648 is (expected == "0.00")
    assert line.calc_0985 == Decimal("13.03")


def test_the_utenza_exemption_wins_over_the_rule_of_the_year() -> None:
    parcel = _parcel("23", comune="CABRAS", utenza=_utenza(), distretto="11")
    assert _only_line(parcel).calc_0648 == Decimal("36.50")


def test_0985_special_rate_and_feeder_canals() -> None:
    special = _only_line(_parcel(superficie="10000", distretto="25"), 2013)
    assert special.calc_0985 == Decimal("71.08")
    canal = _only_line(_parcel(distretto="50"), coltura="MAIS")
    assert (canal.calc_0648, canal.calc_0985) == (Decimal("0.00"), Decimal("0.00"))
    assert canal.calc_0668 == Decimal("33.79")  # 1.2 ha x 40 x 0.44 x 1.6


def test_0668_from_crop_district_and_irrigated_surface() -> None:
    whole = _only_line(_parcel(distretto="10"), coltura="MAIS")
    assert (whole.sup_irrigata_mq, whole.tariffa_0668_ha) == (Decimal("12000"), Decimal("46.08"))
    assert whole.calc_0668 == whole.importo_0668 == Decimal("55.30")
    second = _only_line(
        _parcel(distretto="10"),
        coltura="MAIS",
        seconda_coltura=True,
        sup_irrigata_mq=Decimal("5000"),
    )
    assert second.calc_0668 == Decimal("25.34")
    typed = _only_line(
        _parcel(distretto="10"),
        coltura="MAIS",
        importo_0668=Decimal("9"),
        motivazione="Conguaglio",
    )
    assert (typed.calc_0668, typed.importo_0668) == (Decimal("55.30"), Decimal("9.00"))


def test_0668_without_a_yearly_cost_is_typed_by_hand() -> None:
    rate = RuoloNoticeRate(
        anno_tributario=2026, aliquota_0648=Decimal("0.003"), aliquota_0985=Decimal("0.002")
    )
    with pytest.raises(errors.Invalid, match="Costo 0668 del 2026 non disponibile"):
        _only_line(_parcel(), 2026, rate, coltura="MAIS")
    line = _only_line(
        _parcel(), 2026, rate, coltura="MAIS", importo_0668=Decimal("12"), motivazione="Contatore"
    )
    assert (line.tariffa_0668_ha, line.calc_0668) == (None, Decimal("0.00"))
    assert line.importo_0668 == Decimal("12.00")


def test_the_line_keeps_the_trace_of_the_district() -> None:
    trace = {"distretto_anno": 2018, "distretto_attuale": "35", "distretti_ruolo": ["08", "35"]}
    line = _only_line(_parcel().model_copy(update=trace))
    assert {key: getattr(line, key) for key in trace} == trace
