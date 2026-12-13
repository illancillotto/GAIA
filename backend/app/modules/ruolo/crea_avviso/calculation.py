"""Amounts of a hand-made avviso: district and crop indexes x yearly rates, reasoned overrides."""

import re
from decimal import ROUND_HALF_UP, Decimal
from uuid import UUID

from app.modules.ruolo.crea_avviso import errors, tariffs
from app.modules.ruolo.crea_avviso.models import RuoloNoticeRate
from app.modules.ruolo.crea_avviso.schemas import (
    DraftLineIn,
    DraftLineOut,
    DraftOut,
    ParcelOption,
    PartitaOut,
    SubjectOption,
)

_CENT = Decimal("0.01")
_ZERO = Decimal("0.00")
_SQUARE_METRES_PER_HECTARE = Decimal("10000")
_UNKNOWN_COMUNE = "SCONOSCIUTO"
_TOKEN = re.compile(r"\d+|\D+")


def round2(value: Decimal) -> Decimal:
    """Round half-up to cents."""
    return Decimal(value).quantize(_CENT, rounding=ROUND_HALF_UP)


def _comune_nome(parcel: ParcelOption) -> str:
    return parcel.comune_nome or parcel.codice_catastale or _UNKNOWN_COMUNE


def _parcel_label(parcel: ParcelOption) -> str:
    label = f"{_comune_nome(parcel)} foglio {parcel.foglio} particella {parcel.particella}"
    if parcel.subalterno:
        label += f" sub {parcel.subalterno}"
    return label


def _surface(line: DraftLineIn, parcel: ParcelOption) -> tuple[Decimal, str]:
    """Operator value first, then the irrigable surface of the utenza, then the cadastral one."""
    if line.sup_irrigabile_mq is not None:
        return Decimal(line.sup_irrigabile_mq), "operatore"
    utenza = parcel.utenza
    if utenza is not None and utenza.sup_irrigabile_mq is not None:
        return Decimal(utenza.sup_irrigabile_mq), "utenza"
    if parcel.superficie_mq is not None:
        return Decimal(parcel.superficie_mq), "catasto"
    raise errors.Invalid(
        f"Indicare la superficie irrigabile per la particella {_parcel_label(parcel)}",
        detail={"cat_particella_id": str(parcel.cat_particella_id)},
    )


def _district(line: DraftLineIn, parcel: ParcelOption) -> tuple[str | None, str | None]:
    """The operator names the district only when the records do not tell one."""
    if parcel.distretto is not None:
        return parcel.distretto, parcel.distretto_source
    return line.distretto, "operatore" if line.distretto else None


def _index(anno: int, parcel: ParcelOption, district: str | None) -> tuple[Decimal, str]:
    utenza = parcel.utenza
    if utenza is not None and utenza.ind_spese_fisse is not None:
        return Decimal(utenza.ind_spese_fisse), "utenza"
    index = tariffs.fixed_index(anno, district)
    if index is not None:
        return index, "distretto"
    raise errors.Invalid(
        f"Indicare il distretto irriguo per la particella {_parcel_label(parcel)}",
        detail={"cat_particella_id": str(parcel.cat_particella_id)},
    )


def _rate_0648(
    anno: int, line: DraftLineIn, parcel: ParcelOption, district: str | None, rate: RuoloNoticeRate
) -> Decimal:
    """The utenza of the year knows its exemption; otherwise the rule of that year applies."""
    if parcel.utenza is not None:
        treatment = "exempt" if parcel.utenza.esente_0648 else "full"
    else:
        treatment = tariffs.treatment_0648(
            anno,
            district,
            comune=parcel.comune_nome,
            foglio=parcel.foglio,
            irrigated=line.coltura is not None,
        )
    rates = {"exempt": _ZERO, "reduced": rate.aliquota_0985, "full": rate.aliquota_0648}
    return Decimal(rates[treatment])


def _calc_0985(
    anno: int, surface: Decimal, imponibile: Decimal, district: str | None, rate: RuoloNoticeRate
) -> Decimal:
    if tariffs.pays_irrigation_only(district):
        return _ZERO
    special = tariffs.special_rate_0985(anno, district)
    if special is not None:
        return round2(surface * special)
    return round2(imponibile * Decimal(rate.aliquota_0985))


def _irrigation(
    anno: int,
    line: DraftLineIn,
    parcel: ParcelOption,
    district: str | None,
    surface: Decimal,
    rate: RuoloNoticeRate,
) -> dict[str, Decimal | None]:
    """0668 fields of the line: nothing without a crop, the whole surface unless told otherwise."""
    if line.coltura is None:
        return {"sup_irrigata_mq": None, "tariffa_0668_ha": None, "calc_0668": _ZERO}
    irrigated = surface if line.sup_irrigata_mq is None else Decimal(line.sup_irrigata_mq)
    tariff = _irrigation_tariff(anno, line, district, rate)
    if tariff is None and line.importo_0668 is None:
        raise errors.Invalid(
            f"Costo 0668 del {anno} non disponibile per la particella {_parcel_label(parcel)}: "
            "indicare l'importo 0668 a mano",
            detail={"cat_particella_id": str(parcel.cat_particella_id)},
        )
    amount = _ZERO if tariff is None else round2(irrigated * tariff / _SQUARE_METRES_PER_HECTARE)
    return {"sup_irrigata_mq": irrigated, "tariffa_0668_ha": tariff, "calc_0668": amount}


def _irrigation_tariff(
    anno: int, line: DraftLineIn, district: str | None, rate: RuoloNoticeRate
) -> Decimal | None:
    if rate.costo_0668 is None:
        return None
    crop = tariffs.CROPS[line.coltura]
    base = Decimal(rate.costo_0668)
    return tariffs.irrigation_tariff(anno, district, crop, base, second=line.seconda_coltura)


def _pick(override: Decimal | None, computed: Decimal) -> Decimal:
    return computed if override is None else round2(override)


def _line(
    anno: int, line: DraftLineIn, parcel: ParcelOption, rate: RuoloNoticeRate
) -> DraftLineOut:
    surface, surface_source = _surface(line, parcel)
    district, district_source = _district(line, parcel)
    index, index_source = _index(anno, parcel, district)
    imponibile = round2(surface * index)
    rate_0648 = _rate_0648(anno, line, parcel, district, rate)
    calc_0648 = round2(imponibile * rate_0648)
    calc_0985 = _calc_0985(anno, surface, imponibile, district, rate)
    irrigation = _irrigation(anno, line, parcel, district, surface, rate)
    return DraftLineOut(
        cat_particella_id=parcel.cat_particella_id,
        comune_nome=_comune_nome(parcel),
        codice_catastale=parcel.codice_catastale,
        sezione_catastale=parcel.sezione_catastale,
        foglio=parcel.foglio,
        particella=parcel.particella,
        subalterno=parcel.subalterno,
        num_distretto=district or parcel.num_distretto,
        distretto_source=district_source,
        distretto_anno=parcel.distretto_anno,
        distretto_attuale=parcel.distretto_attuale,
        distretti_ruolo=parcel.distretti_ruolo,
        cambio_distretto=parcel.cambio_distretto,
        superficie_mq=parcel.superficie_mq,
        sup_irrigabile_mq=surface,
        superficie_source=surface_source,
        indice_spese_fisse=index,
        indice_source=index_source,
        imponibile=imponibile,
        esente_0648=rate_0648 == 0,
        calc_0648=calc_0648,
        calc_0985=calc_0985,
        coltura=line.coltura,
        seconda_coltura=line.seconda_coltura,
        **irrigation,
        importo_0648=_pick(line.override_0648, calc_0648),
        importo_0985=_pick(line.override_0985, calc_0985),
        importo_0668=_pick(line.importo_0668, irrigation["calc_0668"]),
        motivazione=line.motivazione,
    )


def _natural(value: str | None) -> tuple[tuple[int, int, str], ...]:
    """Numeric-aware sort key: "2" < "10" < "10A"; None sorts like ""."""
    parts = _TOKEN.findall((value or "").strip().upper())
    return tuple((0, int(part), "") if part.isdigit() else (1, 0, part) for part in parts)


def _line_order(line: DraftLineOut) -> tuple:
    return (_natural(line.foglio), _natural(line.particella), _natural(line.subalterno))


def _sum(values: list[Decimal]) -> Decimal:
    return sum(values, _ZERO)


def _partite(anno: int, lines: list[DraftLineOut]) -> list[PartitaOut]:
    groups: dict[tuple[str, str | None], list[DraftLineOut]] = {}
    for line in lines:
        groups.setdefault((line.comune_nome, line.codice_catastale), []).append(line)
    ordered = sorted(groups.items(), key=lambda item: (item[0][0], item[0][1] or ""))
    partite = []
    for number, ((comune_nome, codice), members) in enumerate(ordered, start=1):
        members.sort(key=_line_order)
        partite.append(
            PartitaOut(
                codice_partita=f"G{anno}-{number}",
                comune_nome=comune_nome,
                comune_codice=codice,
                importo_0648=_sum([member.importo_0648 for member in members]),
                importo_0985=_sum([member.importo_0985 for member in members]),
                importo_0668=_sum([member.importo_0668 for member in members]),
                lines=members,
            )
        )
    return partite


def _parcel_for(line: DraftLineIn, parcels: dict[UUID, ParcelOption]) -> ParcelOption:
    parcel = parcels.get(line.cat_particella_id)
    if parcel is None:
        raise errors.NotFound(
            "Particella non trovata",
            detail={"cat_particella_id": str(line.cat_particella_id)},
        )
    return parcel


def compute(
    *,
    anno: int,
    subject: SubjectOption,
    rate: RuoloNoticeRate,
    lines: list[DraftLineIn],
    parcels: dict[UUID, ParcelOption],
) -> DraftOut:
    """Pure calculation, status "preview"; raises errors.Invalid for missing surface/district."""
    computed = [_line(anno, line, _parcel_for(line, parcels), rate) for line in lines]
    partite = _partite(anno, computed)
    totale_0648 = _sum([partita.importo_0648 for partita in partite])
    totale_0985 = _sum([partita.importo_0985 for partita in partite])
    totale_0668 = _sum([partita.importo_0668 for partita in partite])
    return DraftOut(
        id=None,
        status="preview",
        anno_tributario=anno,
        subject=subject,
        aliquota_0648=Decimal(rate.aliquota_0648),
        aliquota_0985=Decimal(rate.aliquota_0985),
        partite=partite,
        totale_0648=totale_0648,
        totale_0985=totale_0985,
        totale_0668=totale_0668,
        totale=totale_0648 + totale_0985 + totale_0668,
    )
