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
    anno_tributario=2025, aliquota_0648=Decimal("0.003042"), aliquota_0985=Decimal("0.002172")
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
        utenza=utenza,
        available=True,
        conflicts=[],
    )


def _run(items: list[tuple[ParcelOption, dict]], anno: int = 2025):
    parcels: dict[UUID, ParcelOption] = {parcel.cat_particella_id: parcel for parcel, _ in items}
    lines = [
        DraftLineIn(cat_particella_id=parcel.cat_particella_id, **extra) for parcel, extra in items
    ]
    return compute(anno=anno, subject=SUBJECT, rate=RATE, lines=lines, parcels=parcels)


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


def test_operator_index_and_cadastral_surface_without_utenza() -> None:
    draft = _run([(_parcel(superficie="5000"), {"indice_spese_fisse": Decimal("0.6")})])
    line = draft.partite[0].lines[0]
    assert (line.sup_irrigabile_mq, line.superficie_source) == (Decimal("5000"), "catasto")
    assert line.indice_source == "operatore"
    assert line.imponibile == Decimal("3000.00")
    assert line.importo_0648 == Decimal("9.13")  # 9.126 rounded half-up
    assert line.importo_0985 == Decimal("6.52")  # 6.516


def test_operator_index_wins_over_utenza_and_missing_utenza_surface_falls_back() -> None:
    draft = _run([(_parcel(utenza=_utenza(sup=None)), {"indice_spese_fisse": Decimal("1")})])
    line = draft.partite[0].lines[0]
    assert line.sup_irrigabile_mq == Decimal("12000")
    assert (line.indice_spese_fisse, line.indice_source) == (Decimal("1"), "operatore")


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
    idx = {"indice_spese_fisse": Decimal("1")}
    parcels = [
        _parcel("10", "2", comune="TERRALBA", codice="L122"),
        _parcel("2", "100", "10", comune="ARBOREA"),
        _parcel("2", "100", "2", comune="ARBOREA"),
        _parcel("2", "100", comune="ARBOREA"),
        _parcel("2", "9A", comune="ARBOREA"),
        _parcel("10", "1", comune=None, codice="B314"),
        _parcel("1", "1", comune=None, codice=None),
    ]
    draft = _run([(parcel, idx) for parcel in parcels], anno=2019)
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
        _run([(parcel, {"indice_spese_fisse": Decimal("1")})])
    assert (
        exc.value.message
        == "Indicare la superficie irrigabile per la particella ARBOREA foglio 3 particella 7 sub 1"
    )
    assert exc.value.detail == {"cat_particella_id": str(parcel.cat_particella_id)}


def test_operator_surface_fills_a_parcel_without_surface() -> None:
    parcel = _parcel(superficie=None)
    line = (
        _run([(parcel, {"indice_spese_fisse": Decimal("1"), "sup_irrigabile_mq": Decimal("2500")})])
        .partite[0]
        .lines[0]
    )
    assert (line.sup_irrigabile_mq, line.superficie_source) == (Decimal("2500"), "operatore")
    assert line.superficie_mq is None
    assert line.imponibile == Decimal("2500.00")


def test_operator_surface_wins_over_utenza() -> None:
    parcel = _parcel(utenza=_utenza())
    line = _run([(parcel, {"sup_irrigabile_mq": Decimal("100")})]).partite[0].lines[0]
    assert (line.sup_irrigabile_mq, line.superficie_source) == (Decimal("100"), "operatore")


def test_missing_index_is_invalid() -> None:
    parcel = _parcel(utenza=_utenza(indice=None))
    with pytest.raises(errors.Invalid) as exc:
        _run([(parcel, {})])
    assert "indice spese fisse" in exc.value.message
    assert exc.value.detail == {"cat_particella_id": str(parcel.cat_particella_id)}


def test_unknown_parcel_is_not_found() -> None:
    line = DraftLineIn(cat_particella_id=uuid4())
    with pytest.raises(errors.NotFound):
        compute(anno=2025, subject=SUBJECT, rate=RATE, lines=[line], parcels={})
