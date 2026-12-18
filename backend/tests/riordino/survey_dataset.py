"""An invented district for the survey tests. Names, codes and addresses are made up."""

from __future__ import annotations

from datetime import UTC, date, datetime

from sqlalchemy.orm import Session

from app.core.security import create_access_token
from app.models.application_user import ApplicationUser
from app.models.catasto_phase1 import (
    CatCapacitasCertificato,
    CatCapacitasIntestatario,
    CatComune,
    CatConsorzioOccupancy,
    CatConsorzioUnit,
    CatConsorzioUnitSegment,
    CatDistretto,
    CatImportBatch,
    CatParticella,
    CatUtenzaIntestatario,
    CatUtenzaIrrigua,
)
from app.modules.utenze.models import AnagraficaCompany, AnagraficaPerson, AnagraficaSubject
from app.scripts.bootstrap_sections import ensure_default_sections

MARIO = "RSSMRA80A01H501U"
CLARA = "BNCLRA75E50L122O"
LUCA = "VRDLCU60C15A357D"
ANNA = "DMRNNA62A41L122W"
GIANNI = "PRVGNN55H20L496V"
COMPANY = "01234567897"
OTHER_COMPANY = "98765432103"
NOW = datetime(2026, 12, 1, 9, tzinfo=UTC)
EARLIER = datetime(2025, 12, 1, 9, tzinfo=UTC)
USERS = {"admin": 1, "operator": 2, "viewer": 3, "outsider": 4}


def seed_users(db: Session) -> None:
    for name, user_id in USERS.items():
        db.add(
            ApplicationUser(
                id=user_id,
                username=name,
                email=f"{name}@example.test",
                password_hash="unused",
                role="admin" if name in ("admin", "outsider") else name,
                is_active=True,
                module_riordino=name != "outsider",
            )
        )
    db.flush()
    ensure_default_sections(db)


def headers(name: str = "admin") -> dict[str, str]:
    token = create_access_token(str(USERS[name]), "admin", ["riordino"])
    return {"Authorization": f"Bearer {token}"}


def add(db: Session, row):
    db.add(row)
    db.flush()
    return row


def add_person(db: Session, code: str, last: str, first: str, **values) -> AnagraficaPerson:
    subject = add(db, AnagraficaSubject(source_name_raw=f"{last} {first}", subject_type="person"))
    return add(
        db,
        AnagraficaPerson(
            subject_id=subject.id, codice_fiscale=code, cognome=last, nome=first, **values
        ),
    )


def add_company(db: Session, vat: str, name: str, **values) -> AnagraficaCompany:
    subject = add(db, AnagraficaSubject(source_name_raw=name, subject_type="company"))
    return add(
        db,
        AnagraficaCompany(subject_id=subject.id, partita_iva=vat, ragione_sociale=name, **values),
    )


class District:
    """Builds parcels, accounts, sub-units and certificates one by one."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.batch = add(db, CatImportBatch(filename="prova.xlsx", tipo="capacitas_ruolo"))
        self.towns = {
            name: add(
                db,
                CatComune(
                    nome_comune=name,
                    codice_catastale=code,
                    cod_comune_capacitas=number,
                    sigla_provincia="OR",
                ),
            )
            for name, code, number in (("Uras", "L496", 289), ("Terralba", "L122", 280))
        }

    def parcel(self, foglio: str, particella: str, comune: str = "Uras", **values):
        town = self.towns[comune]
        return add(
            self.db,
            CatParticella(
                **{
                    "comune_id": town.id,
                    "cod_comune_capacitas": town.cod_comune_capacitas,
                    "nome_comune": comune,
                    "foglio": foglio,
                    "particella": particella,
                    "num_distretto": "28",
                    "superficie_mq": 1000,
                }
                | values
            ),
        )

    def account(self, parcel: CatParticella, year: int = 2026, **values) -> CatUtenzaIrrigua:
        return add(
            self.db,
            CatUtenzaIrrigua(
                import_batch_id=self.batch.id,
                anno_campagna=year,
                particella_id=parcel.id,
                **values,
            ),
        )

    def holder(self, account: CatUtenzaIrrigua, code: str | None, name: str, **values):
        return add(
            self.db,
            CatUtenzaIntestatario(
                **{
                    "utenza_id": account.id,
                    "codice_fiscale": code,
                    "denominazione": name,
                    "anno_riferimento": account.anno_campagna,
                    "collected_at": NOW,
                }
                | values
            ),
        )

    def unit(self, parcel: CatParticella, sub: str | None, **values) -> CatConsorzioUnit:
        return add(
            self.db,
            CatConsorzioUnit(
                foglio=parcel.foglio,
                particella=parcel.particella,
                cod_comune_capacitas=parcel.cod_comune_capacitas,
                subalterno=sub,
                **values,
            ),
        )

    def occupancy(self, unit: CatConsorzioUnit, cco: str, **values) -> CatConsorzioOccupancy:
        return add(
            self.db,
            CatConsorzioOccupancy(
                **{"unit_id": unit.id, "cco": cco, "com": "289", "pvc": "95", "fra": "1"} | values
            ),
        )

    def certificate(self, cco: str, *holders, **values) -> CatCapacitasCertificato:
        row = add(
            self.db,
            CatCapacitasCertificato(
                **{
                    "cco": cco,
                    "com": "289",
                    "pvc": "095",
                    "fra": "01",
                    "ccs": "00000",
                    "parsed_json": {"partita_code": "1"},
                    "collected_at": NOW,
                }
                | values
            ),
        )
        for code, name in holders:
            add(
                self.db,
                CatCapacitasIntestatario(
                    certificato_id=row.id,
                    codice_fiscale=code,
                    denominazione=name,
                    residenza="VIA CERTIFICATO 1",
                    comune_residenza="L122",
                    cap="09098",
                    collected_at=NOW,
                ),
            )
        return row

    def segment(self, unit: CatConsorzioUnit, **values) -> CatConsorzioUnitSegment:
        return add(self.db, CatConsorzioUnitSegment(unit_id=unit.id, **values))


def seed_district(db: Session) -> District:
    """Five parcels of district 28, one for each way a holder can be known."""
    for code, name in (("28", "Distretto Prova"), ("8", "Otto"), ("FD", "Fuori")):
        add(db, CatDistretto(num_distretto=code, nome_distretto=name))
    district = District(db)
    mario = add_person(
        db, MARIO, "ROSSI", "MARIO", indirizzo="VIA PROVA 1", comune_residenza="URAS",
        cap="09099", data_nascita=date(1980, 1, 1), telefono="0783000000",
    )  # fmt: skip
    # 8/1: co-owners of the account, one in the registry and one known by Capacitas only.
    shared = district.parcel("8", "1")
    account = district.account(shared)
    district.holder(account, MARIO, "ROSSI MARIO", subject_id=mario.subject_id)
    district.holder(
        account, CLARA, "BIANCHI CLARA", residenza="VIA CAPACITAS 2", comune_residenza="TERRALBA",
        cap="09098", data_agg=NOW,
    )  # fmt: skip
    old = district.account(shared, 2025)
    district.holder(old, MARIO, "ROSSI M.", subject_id=mario.subject_id)
    district.segment(district.unit(shared, None, particella_id=shared.id), riordino_maglia="M1")
    # 9/2, outside the letter's sheets: the registry person with the account's tax code.
    add_person(db, LUCA, "VERDI", "LUCA", capacitas_deceduto=True)
    district.account(district.parcel("9", "2"), codice_fiscale=LUCA, denominazione="VERDI L.")
    # 10/3: only the name written on the latest account.
    named = district.parcel("10", "3")
    district.account(named, codice_fiscale=COMPANY, denominazione="AGRICOLA PROVA SRL")
    # 11/4: two subs, with the holders of their certificates.
    divided = district.parcel("11", "4", superficie_mq=None, superficie_grafica_mq=500)
    first, second = district.unit(divided, "A"), district.unit(divided, "B")
    district.occupancy(first, "0001")
    owners = ((ANNA, "DE MARTIS ANNA"), (MARIO, "ROSSI MARIO"), (None, "SENZA CODICE"))
    district.certificate("0001", *owners)
    district.segment(first, riordino_code="R1", riordino_lotto="L1")
    district.occupancy(second, "0002", is_current=False)
    # 12/5: nobody known. The districts below are not part of the survey.
    district.parcel("12", "5")
    district.parcel("1", "1", num_distretto="8")
    district.parcel("1", "2", num_distretto="08")
    district.parcel("1", "3", num_distretto="FD")
    district.parcel("8", "99", is_current=False)
    return district
