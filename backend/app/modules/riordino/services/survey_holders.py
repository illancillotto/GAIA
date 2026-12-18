"""Holders of the land of a district.

Who holds a parcel is the person of its irrigation accounts, the one the Ruolo charges.
Co-owners come from the Capacitas certificate of the same account, but only from one that
names that person too and does not repeat the owners of the certificate read just before it:
since September 2026 the portal answered most requests with the owners of the previous one,
and the Catasto export (catasto/routes/anagrafica) still lists those.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable, Iterator
from dataclasses import dataclass, field
from datetime import date, datetime
from itertools import groupby
from operator import attrgetter
from uuid import UUID

from sqlalchemy import Row, func, or_, select
from sqlalchemy.orm import Session, defer

from app.models.catasto_phase1 import (
    CatCapacitasCertificato,
    CatCapacitasIntestatario,
    CatComune,
    CatConsorzioOccupancy,
    CatConsorzioUnit,
    CatConsorzioUnitSegment,
    CatParticella,
    CatUtenzaIrrigua,
)
from app.modules.catasto.routes.anagrafica.intestatari import _is_sentinel_cco
from app.modules.catasto.routes.anagrafica.normalization import _normalize_cf
from app.modules.catasto.services.indici import expand_distretto_code_variants
from app.modules.utenze.models import AnagraficaPerson

ACCOUNTS_PER_PARCEL = 25
# PostgreSQL accepts at most 65,535 parameters in one statement.
CHUNK = 5_000
# Account number, municipality and section: the number alone is used in several places.
Place = tuple[str, str, str]
Payer = tuple[Place, str]


@dataclass(frozen=True)
class Holder:
    """One source's description of a holder. Later sources fill only what is missing."""

    tax_code: str | None
    name: str | None = None
    last_name: str | None = None
    first_name: str | None = None
    birth_date: date | None = None
    birth_place: str | None = None
    address: str | None = None
    city: str | None = None
    cap: str | None = None
    phone: str | None = None
    email: str | None = None
    deceased: bool = False
    subject_id: UUID | None = None
    seen_at: datetime | None = None


@dataclass
class LoadedParcel:
    cat_particella_id: UUID
    comune: str
    sezione: str | None
    foglio: str
    particella: str
    sub: str | None
    area_sqm: float | None
    riordino_code: str | None = None
    maglia: str | None = None
    lotto: str | None = None
    holders: list[Holder] = field(default_factory=list)

    @property
    def key(self) -> tuple[str, str, str, str, str]:
        """Identity of the parcel in the survey: Catasto ids change at each new version."""
        values = (self.comune, self.sezione, self.foglio, self.particella, self.sub)
        return tuple((value or "").strip().casefold() for value in values)


def chunks(values: Iterable) -> Iterator[list]:
    items = list(values)
    for start in range(0, len(items), CHUNK):
        yield items[start : start + CHUNK]


def person_holder(person: AnagraficaPerson, *, deceased: bool = False) -> Holder:
    return Holder(
        tax_code=person.codice_fiscale,
        name=f"{person.cognome} {person.nome}".strip(),
        last_name=person.cognome,
        first_name=person.nome,
        birth_date=person.data_nascita,
        birth_place=person.comune_nascita,
        address=person.indirizzo,
        city=person.comune_residenza,
        cap=person.cap,
        phone=person.telefono,
        email=person.email,
        deceased=deceased,
        subject_id=person.subject_id,
        seen_at=person.updated_at,
    )


def _capacitas_holder(row: CatCapacitasIntestatario) -> Holder:
    return Holder(
        tax_code=_normalize_cf(row.codice_fiscale),
        name=row.denominazione,
        birth_date=row.data_nascita,
        birth_place=row.luogo_nascita,
        address=row.residenza,
        city=row.comune_residenza,
        cap=row.cap,
        deceased=row.deceduto,
        seen_at=row.collected_at,
    )


def _place(cco: str, com: str | int | None, fra: str | int | None) -> Place:
    """The sources write the same codes as 97 and "097"."""
    return (cco, str(com or "").lstrip("0"), str(fra or "").lstrip("0"))


def _payer(account: Row) -> Payer:
    place = _place(account.cco or "", account.cod_comune_capacitas, account.cod_frazione)
    return (place, account.tax_code)


ACCOUNT_COLUMNS = (
    CatUtenzaIrrigua.id,
    CatUtenzaIrrigua.particella_id,
    CatUtenzaIrrigua.cco,
    CatUtenzaIrrigua.cod_comune_capacitas,
    CatUtenzaIrrigua.cod_frazione,
    func.upper(func.trim(CatUtenzaIrrigua.codice_fiscale)).label("tax_code"),
    CatUtenzaIrrigua.denominazione.label("name"),
)


def current_parcels_filter(district_code: str) -> tuple:
    codes = {code.lower() for code in expand_distretto_code_variants(district_code)}
    return (
        CatParticella.is_current.is_(True),
        CatParticella.suppressed.is_(False),
        func.lower(func.trim(CatParticella.num_distretto)).in_(sorted(codes)),
    )


def _blank_sub():
    return func.trim(func.coalesce(CatParticella.subalterno, "")) == ""


class DistrictReader:
    """Reads one district. Every method runs a fixed number of queries."""

    def __init__(self, db: Session, district_code: str) -> None:
        self.db = db
        self.where = current_parcels_filter(district_code)
        self.scope = select(CatParticella.id).where(*self.where)

    def parcels(self) -> list[LoadedParcel]:
        subs = self._sub_units()
        unit_holders = self._unit_holders()
        account_holders = self._account_holders()
        riordino = self._riordino_fields()
        loaded: dict[tuple, LoadedParcel] = {}
        for row in self._particelle():
            for unit_id, sub in subs.get(row.id) or [(None, row.subalterno)]:
                holders = unit_holders if unit_id else account_holders
                source = unit_id or row.id
                parcel = _parcel(row, sub, riordino.get(source), holders.get(source, []))
                _merge(loaded, parcel)
        return list(loaded.values())

    def _particelle(self) -> list[Row]:
        comune = func.coalesce(CatParticella.nome_comune, CatComune.nome_comune)
        return self.db.execute(
            select(
                CatParticella.id,
                comune.label("comune"),
                CatParticella.cod_comune_capacitas,
                CatParticella.sezione_catastale,
                CatParticella.foglio,
                CatParticella.particella,
                CatParticella.subalterno,
                CatParticella.superficie_mq,
                CatParticella.superficie_grafica_mq,
            )
            .outerjoin(CatComune, CatComune.id == CatParticella.comune_id)
            .where(*self.where)
            .order_by(
                comune,
                CatParticella.foglio,
                CatParticella.particella,
                CatParticella.subalterno,
                CatParticella.id,
            )
        ).all()

    def _unit_query(self, *columns):
        """Active sub-units of the parcels without a sub of their own."""
        return (
            select(*columns)
            .select_from(CatParticella)
            .join(
                CatConsorzioUnit,
                (CatConsorzioUnit.foglio == CatParticella.foglio)
                & (CatConsorzioUnit.particella == CatParticella.particella)
                & (CatConsorzioUnit.cod_comune_capacitas == CatParticella.cod_comune_capacitas),
            )
            .where(
                *self.where,
                _blank_sub(),
                CatConsorzioUnit.subalterno.is_not(None),
                CatConsorzioUnit.is_active.is_(True),
            )
        )

    def _sub_units(self) -> dict[UUID, list[tuple[UUID, str]]]:
        query = self._unit_query(CatParticella.id, CatConsorzioUnit.id, CatConsorzioUnit.subalterno)
        units: dict[UUID, list[tuple[UUID, str]]] = defaultdict(list)
        for parcel_id, unit_id, sub in self.db.execute(query.order_by(CatConsorzioUnit.subalterno)):
            units[parcel_id].append((unit_id, sub))
        return units

    def _unit_holders(self) -> dict[UUID, list[Holder]]:
        """Holders of the account of each unit's best occupancy, when it is current."""
        occupancies = self.db.scalars(
            select(CatConsorzioOccupancy)
            .where(
                CatConsorzioOccupancy.unit_id.in_(self._unit_query(CatConsorzioUnit.id)),
                CatConsorzioOccupancy.cco.is_not(None),
            )
            .order_by(
                CatConsorzioOccupancy.unit_id,
                CatConsorzioOccupancy.is_current.desc(),
                CatConsorzioOccupancy.valid_from.desc(),
                CatConsorzioOccupancy.updated_at.desc(),
                CatConsorzioOccupancy.id,
            )
        )
        best: dict[UUID, CatConsorzioOccupancy] = {}
        for occupancy in occupancies:
            best.setdefault(occupancy.unit_id, occupancy)
        places = {
            unit_id: _place(row.cco, row.com, row.fra)
            for unit_id, row in best.items()
            if row.cco and row.is_current and not _is_sentinel_cco(row.cco)
        }
        accounts = self._accounts_by_place(set(places.values()))
        holders = self._holders(accounts.values())
        return {
            unit_id: holders[_payer(accounts[place])]
            for unit_id, place in places.items()
            if place in accounts
        }

    def _accounts_by_place(self, places: set[Place]) -> dict[Place, Row]:
        """The latest account of each place whose person is known."""
        accounts: dict[Place, Row] = {}
        for ccos in chunks({cco for cco, _, _ in places}):
            for account in self.db.execute(
                select(*ACCOUNT_COLUMNS)
                .where(CatUtenzaIrrigua.cco.in_(ccos), CatUtenzaIrrigua.codice_fiscale.is_not(None))
                .order_by(CatUtenzaIrrigua.anno_campagna.desc(), CatUtenzaIrrigua.id)
            ):
                accounts.setdefault(_payer(account)[0], account)
        return {place: account for place, account in accounts.items() if place in places}

    def _holders(self, accounts: Iterable[Row]) -> dict[Payer, list[Holder]]:
        """The person of each account, then the owners of its certificate."""
        names: dict[Payer, str | None] = {}
        for account in accounts:
            names.setdefault(_payer(account), account.name)
        chosen = self._certificates(names.keys())
        certified = self._certified_holders(set(chosen.values()))
        return {
            payer: [Holder(tax_code=payer[1], name=name), *certified.get(chosen.get(payer), [])]
            for payer, name in names.items()
        }

    def _certificates(self, payers: Iterable[Payer]) -> dict[Payer, UUID]:
        """The latest certificate naming the account's person, repeated answers excluded."""
        wanted = set(payers)
        rows = self.db.execute(
            select(
                CatCapacitasCertificato.id,
                CatCapacitasCertificato.cco,
                CatCapacitasCertificato.com,
                CatCapacitasCertificato.fra,
                CatCapacitasIntestatario.codice_fiscale,
            )
            .join(CatCapacitasIntestatario)
            .where(CatCapacitasIntestatario.codice_fiscale.is_not(None))
            .order_by(CatCapacitasCertificato.collected_at, CatCapacitasCertificato.id)
        )
        chosen: dict[Payer, UUID] = {}
        previous: set[str | None] = set()
        for certificate_id, group in groupby(rows, key=attrgetter("id")):
            owners = list(group)
            codes = {_normalize_cf(row.codice_fiscale) for row in owners}
            if codes != previous:
                place = _place(owners[0].cco, owners[0].com, owners[0].fra)
                chosen |= {(place, code): certificate_id for code in codes}
            previous = codes
        return {payer: chosen[payer] for payer in wanted & chosen.keys()}

    def _certified_holders(self, certificate_ids: set[UUID]) -> dict[UUID, list[Holder]]:
        holders: dict[UUID, list[Holder]] = defaultdict(list)
        for ids in chunks(certificate_ids):
            for row in self.db.scalars(
                select(CatCapacitasIntestatario)
                .options(defer(CatCapacitasIntestatario.raw_payload_json))
                .where(CatCapacitasIntestatario.certificato_id.in_(ids))
                .order_by(CatCapacitasIntestatario.denominazione)
            ):
                holders[row.certificato_id].append(_capacitas_holder(row))
        return holders

    def _account_holders(self) -> dict[UUID, list[Holder]]:
        """Holders of the latest accounts of each parcel, the most recent first."""
        ranked = (
            select(
                *ACCOUNT_COLUMNS,
                func.row_number()
                .over(
                    partition_by=CatUtenzaIrrigua.particella_id,
                    order_by=(CatUtenzaIrrigua.anno_campagna.desc(), CatUtenzaIrrigua.id),
                )
                .label("position"),
            )
            .where(CatUtenzaIrrigua.particella_id.in_(self.scope))
            .subquery()
        )
        accounts = self.db.execute(
            select(ranked)
            .where(ranked.c.position <= ACCOUNTS_PER_PARCEL, ranked.c.tax_code.is_not(None))
            .order_by(ranked.c.position)
        ).all()
        people = self._holders(accounts)
        holders: dict[UUID, list[Holder]] = defaultdict(list)
        for account in accounts:
            holders[account.particella_id].extend(people[_payer(account)])
        return holders

    def _riordino_fields(self) -> dict[UUID, Row]:
        """Latest reorganisation references, by parcel and by unit."""
        segment = CatConsorzioUnitSegment
        rows = self.db.execute(
            select(
                CatConsorzioUnit.particella_id,
                CatConsorzioUnit.is_active,
                segment.unit_id,
                segment.riordino_code,
                segment.riordino_maglia,
                segment.riordino_lotto,
            )
            .join(CatConsorzioUnit, CatConsorzioUnit.id == segment.unit_id)
            .where(
                or_(
                    CatConsorzioUnit.particella_id.in_(self.scope),
                    CatConsorzioUnit.id.in_(self._unit_query(CatConsorzioUnit.id)),
                ),
                segment.is_current.is_(True),
                or_(
                    segment.riordino_code.is_not(None),
                    segment.riordino_maglia.is_not(None),
                    segment.riordino_lotto.is_not(None),
                ),
            )
            .order_by(segment.updated_at.desc(), segment.id)
        )
        fields: dict[UUID, Row] = {}
        for row in rows:
            fields.setdefault(row.unit_id, row)
            if row.is_active:
                fields.setdefault(row.particella_id, row)
        return fields


def _parcel(row: Row, sub: str | None, riordino: Row | None, holders: list[Holder]) -> LoadedParcel:
    area = row.superficie_mq if row.superficie_mq is not None else row.superficie_grafica_mq
    parcel = LoadedParcel(
        cat_particella_id=row.id,
        comune=row.comune or str(row.cod_comune_capacitas),
        sezione=(row.sezione_catastale or "").strip() or None,
        foglio=row.foglio,
        particella=row.particella,
        sub=(sub or "").strip() or None,
        area_sqm=area,
        holders=list(holders),
    )
    if riordino is not None:
        parcel.riordino_code = riordino.riordino_code
        parcel.maglia = riordino.riordino_maglia
        parcel.lotto = riordino.riordino_lotto
    return parcel


def _merge(loaded: dict[tuple, LoadedParcel], parcel: LoadedParcel) -> None:
    """Two Catasto records of the same parcel become one, with the holders of both."""
    existing = loaded.setdefault(parcel.key, parcel)
    if existing is parcel:
        return
    existing.holders.extend(parcel.holders)
    if not (existing.riordino_code or existing.maglia or existing.lotto):
        existing.riordino_code = parcel.riordino_code
        existing.maglia, existing.lotto = parcel.maglia, parcel.lotto


def load_district(db: Session, district_code: str) -> list[LoadedParcel]:
    return DistrictReader(db, district_code).parcels()
