"""Holders of the land of a district, as the district export of Catasto lists them.

Same sources and same precedence as catasto/routes/anagrafica/matching.py, with one query
per source for the whole district instead of several per parcel:

- a parcel with active sub-units: for each sub, the holders of the current certificate;
- any other parcel: the holders of its latest 25 irrigation accounts, else the registry
  persons with the tax codes of those accounts, else the name on the latest account.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable, Iterator
from dataclasses import dataclass, field
from datetime import date, datetime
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
    CatUtenzaIntestatario,
    CatUtenzaIrrigua,
)
from app.modules.catasto.routes.anagrafica.intestatari import (
    _append_snapshot_intestatari,
    _context_from_occupancy,
    _is_sentinel_cco,
    _is_usable_certificato_snapshot,
)
from app.modules.catasto.routes.anagrafica.normalization import _normalize_cf
from app.modules.catasto.services.indici import expand_distretto_code_variants
from app.modules.utenze.models import AnagraficaPerson

ACCOUNTS_PER_PARCEL = 25
# PostgreSQL accepts at most 65,535 parameters in one statement.
CHUNK = 5_000
PAYLOAD_CHUNK = 100
CERTIFICATE_PLACE = (
    CatCapacitasCertificato.id,
    CatCapacitasCertificato.cco,
    CatCapacitasCertificato.com,
    CatCapacitasCertificato.pvc,
    CatCapacitasCertificato.fra,
    CatCapacitasCertificato.ccs,
)

Context = tuple[str | None, str | None, str | None, str | None]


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


def chunks(values: Iterable, size: int = CHUNK) -> Iterator[list]:
    items = list(values)
    for start in range(0, len(items), size):
        yield items[start : start + size]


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


def _capacitas_holder(row: CatUtenzaIntestatario | CatCapacitasIntestatario) -> Holder:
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


def _snapshot_holder(item) -> Holder:
    return Holder(
        tax_code=None if item.codice_fiscale == "UNKNOWN" else item.codice_fiscale,
        name=item.denominazione or item.ragione_sociale,
        birth_place=item.luogo_nascita,
        address=item.indirizzo,
        city=item.comune_residenza,
        cap=item.cap,
        phone=item.telefono,
        email=item.email,
        seen_at=item.last_verified_at,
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
        """Holders of the certificate of each unit's best occupancy, when it is current."""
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
        current = {
            unit_id: (row.cco, _context_from_occupancy(row))
            for unit_id, row in best.items()
            if row.cco and row.is_current and not _is_sentinel_cco(row.cco)
        }
        holders = self._certificate_holders(set(current.values()))
        return {unit_id: holders.get(key, []) for unit_id, key in current.items()}

    def _certificate_holders(
        self, keys: set[tuple[str, Context]]
    ) -> dict[tuple[str, Context], list[Holder]]:
        snapshots: dict[str, list[Row]] = defaultdict(list)
        for ccos in chunks({cco for cco, _ in keys}):
            for certificate in self.db.execute(
                select(*CERTIFICATE_PLACE)
                .where(CatCapacitasCertificato.cco.in_(ccos))
                .order_by(CatCapacitasCertificato.collected_at.desc(), CatCapacitasCertificato.id)
            ):
                snapshots[certificate.cco].append(certificate)
        found = {
            key: [row.id for row in snapshots[key[0]] if _matches(row, key[1])] for key in keys
        }
        chosen = self._best_certificates({key: ids for key, ids in found.items() if ids})
        certified = self._certified_holders(set(chosen.values()))
        for row in self._payloads(set(chosen.values()) - certified.keys()):
            certified[row.id] = [
                _snapshot_holder(item) for item in _append_snapshot_intestatari(row, [], set())
            ]
        return {key: certified.get(certificate_id, []) for key, certificate_id in chosen.items()}

    def _payloads(self, certificate_ids: Iterable[UUID]) -> Iterator[Row]:
        """Parsed pages, few at a time: one can exceed 200 KB and a district has thousands."""
        for ids in chunks(certificate_ids, PAYLOAD_CHUNK):
            yield from self.db.execute(
                select(
                    CatCapacitasCertificato.id,
                    CatCapacitasCertificato.collected_at,
                    CatCapacitasCertificato.parsed_json,
                ).where(CatCapacitasCertificato.id.in_(ids))
            )

    def _best_certificates(self, found: dict[tuple, list[UUID]]) -> dict[tuple, UUID]:
        """The latest usable snapshot of each place, else the latest one.

        Snapshots are read only where there is a choice, from the latest backwards."""
        best = {key: ids[0] for key, ids in found.items()}
        undecided = {key: ids for key, ids in found.items() if len(ids) > 1}
        while undecided:
            latest = {ids[0] for ids in undecided.values()}
            usable = {
                row.id for row in self._payloads(latest) if _is_usable_certificato_snapshot(row)
            }
            best |= {key: ids[0] for key, ids in undecided.items() if ids[0] in usable}
            undecided = {
                key: ids[1:]
                for key, ids in undecided.items()
                if ids[0] not in usable and len(ids) > 1
            }
        return best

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

    def _accounts(self):
        """The latest accounts of each parcel, numbered from the most recent."""
        ranked = (
            select(
                CatUtenzaIrrigua.id,
                CatUtenzaIrrigua.particella_id,
                func.upper(func.trim(CatUtenzaIrrigua.codice_fiscale)).label("tax_code"),
                CatUtenzaIrrigua.denominazione.label("name"),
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
        return (
            select(ranked)
            .where(ranked.c.position <= ACCOUNTS_PER_PARCEL)
            .subquery("latest_account")
        )

    def _account_holders(self) -> dict[UUID, list[Holder]]:
        accounts = self._accounts()
        holders = self._annual_holders(accounts)
        for parcel_id, fallback in self._named_holders(accounts).items():
            holders.setdefault(parcel_id, fallback)
        return holders

    def _annual_holders(self, accounts) -> dict[UUID, list[Holder]]:
        rows = self.db.execute(
            select(accounts.c.particella_id, CatUtenzaIntestatario, AnagraficaPerson)
            .options(defer(CatUtenzaIntestatario.raw_payload_json))
            .join(CatUtenzaIntestatario, CatUtenzaIntestatario.utenza_id == accounts.c.id)
            .outerjoin(
                AnagraficaPerson, AnagraficaPerson.subject_id == CatUtenzaIntestatario.subject_id
            )
            .order_by(
                CatUtenzaIntestatario.anno_riferimento.desc(),
                CatUtenzaIntestatario.data_agg.desc(),
                CatUtenzaIntestatario.denominazione,
                CatUtenzaIntestatario.id,
            )
        )
        holders: dict[UUID, list[Holder]] = defaultdict(list)
        seen: set[tuple] = set()
        for parcel_id, row, person in rows:
            # The same person comes back every year: the latest description is enough.
            key = row.subject_id or _normalize_cf(row.codice_fiscale) or row.idxana or row.id
            if (parcel_id, key) in seen:
                continue
            seen.add((parcel_id, key))
            holders[parcel_id].append(
                person_holder(person, deceased=row.deceduto) if person else _capacitas_holder(row)
            )
        return dict(holders)

    def _named_holders(self, accounts) -> dict[UUID, list[Holder]]:
        """Registry persons with the accounts' tax codes, else the name on the latest one."""
        rows = self.db.execute(
            select(accounts, AnagraficaPerson)
            .outerjoin(AnagraficaPerson, AnagraficaPerson.codice_fiscale == accounts.c.tax_code)
            .order_by(accounts.c.position)
        )
        people: dict[UUID, list[Holder]] = defaultdict(list)
        latest: dict[UUID, list[Holder]] = {}
        for row in rows:
            if row.AnagraficaPerson is not None:
                people[row.particella_id].append(person_holder(row.AnagraficaPerson))
            if row.position == 1 and (row.tax_code or row.name):
                latest[row.particella_id] = [Holder(tax_code=row.tax_code, name=row.name)]
        return {**latest, **people}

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


def _matches(certificate: Row, context: Context) -> bool:
    com, pvc, fra, ccs = context
    pairs = ((com, certificate.com), (pvc, certificate.pvc), (fra, certificate.fra))
    same_place = all(wanted is None or wanted == found for wanted, found in pairs)
    return same_place and ccs == (certificate.ccs if certificate.ccs is not None else "00000")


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
