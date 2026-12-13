"""Seed helpers for «Crea avviso» tests: catasto parcels, Capacitas utenze, ruolo rows, drafts."""

from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.application_user import ApplicationUser
from app.models.catasto_phase1 import CatComune, CatImportBatch, CatParticella, CatUtenzaIrrigua
from app.modules.ruolo.crea_avviso.models import RuoloCreatedNotice
from app.modules.ruolo.models import RuoloAvviso, RuoloImportJob, RuoloParticella, RuoloPartita
from app.modules.utenze.models import AnagraficaPaymentNotice, AnagraficaSubject

COMUNI = {
    "G113": ("Oristano", 165),
    "A357": ("Arborea", 6),
    "L122": ("Terralba", 280),
    "B314": ("Cabras", 41),
}


@contextmanager
def sqlite_session() -> Iterator[Session]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    db = Session(engine)
    try:
        yield db
    finally:
        db.close()
        engine.dispose()


def add_user(db: Session, username: str = "crea-avviso") -> ApplicationUser:
    user = ApplicationUser(
        username=username,
        email=f"{username}@example.local",
        password_hash="test",
        role="super_admin",
        is_active=True,
    )
    db.add(user)
    db.flush()
    return user


def add_comune(db: Session, code: str = "G113") -> CatComune:
    name, capacitas = COMUNI[code]
    comune = CatComune(nome_comune=name, codice_catastale=code, cod_comune_capacitas=capacitas)
    db.add(comune)
    db.flush()
    return comune


def add_parcel(
    db: Session, foglio: str = "1", particella: str = "100", code: str = "G113", **fields
) -> CatParticella:
    name, capacitas = COMUNI[code]
    values = {
        "cod_comune_capacitas": capacitas,
        "codice_catastale": code,
        "nome_comune": name,
        "foglio": foglio,
        "particella": particella,
        "superficie_mq": Decimal("1000.00"),
        **fields,
    }
    parcel = CatParticella(**values)
    db.add(parcel)
    db.flush()
    return parcel


def add_capacitas_batch(db: Session, anno: int, status: str = "completed") -> CatImportBatch:
    batch = CatImportBatch(
        filename=f"capacitas_{anno}.xlsx",
        tipo="capacitas_ruolo",
        anno_campagna=anno,
        status=status,
        completed_at=datetime.now(UTC),
    )
    db.add(batch)
    db.flush()
    return batch


def add_utenza(
    db: Session, batch: CatImportBatch, parcel: CatParticella, **fields
) -> CatUtenzaIrrigua:
    values = {
        "import_batch_id": batch.id,
        "anno_campagna": batch.anno_campagna,
        "particella_id": parcel.id,
        "foglio": parcel.foglio,
        "particella": parcel.particella,
        "sup_irrigabile_mq": Decimal("800.00"),
        "ind_spese_fisse": Decimal("1.0000"),
        "num_distretto": 7,
        **fields,
    }
    utenza = CatUtenzaIrrigua(**values)
    db.add(utenza)
    db.flush()
    return utenza


def add_ruolo_avviso(
    db: Session, anno: int, tax_code: str = "RSSMRA80A01H501U", nominativo: str = "ROSSI MARIO"
) -> RuoloAvviso:
    job = RuoloImportJob(anno_tributario=anno, status="completed")
    db.add(job)
    db.flush()
    avviso = RuoloAvviso(
        import_job_id=job.id,
        codice_cnc=f"CNC-{anno}-{nominativo[:5]}-{tax_code[-4:]}",
        anno_tributario=anno,
        codice_fiscale_raw=tax_code,
        nominativo_raw=nominativo,
    )
    db.add(avviso)
    db.flush()
    return avviso


def add_ruolo_parcel(
    db: Session,
    avviso: RuoloAvviso,
    foglio: str = "1",
    particella: str = "100",
    comune: tuple[str, str | None] = ("ORISTANO", "G113"),
    **fields,
) -> RuoloParticella:
    partita = RuoloPartita(
        avviso_id=avviso.id,
        codice_partita=f"P-{foglio}-{particella}",
        comune_nome=comune[0],
        comune_codice=comune[1],
    )
    db.add(partita)
    db.flush()
    row = RuoloParticella(
        partita_id=partita.id,
        anno_tributario=avviso.anno_tributario,
        foglio=foglio,
        particella=particella,
        **fields,
    )
    db.add(row)
    db.flush()
    return row


def add_subject(db: Session, name: str = "ROSSI MARIO") -> AnagraficaSubject:
    subject = AnagraficaSubject(source_name_raw=name)
    db.add(subject)
    db.flush()
    return subject


def draft_line(parcel: CatParticella) -> dict:
    return {
        "cat_particella_id": str(parcel.id),
        "comune_nome": parcel.nome_comune,
        "codice_catastale": parcel.codice_catastale,
        "sezione_catastale": parcel.sezione_catastale,
        "foglio": parcel.foglio,
        "particella": parcel.particella,
        "subalterno": parcel.subalterno,
    }


def add_draft(
    db: Session,
    anno: int,
    lines: list[dict],
    tax_code: str = "VRDLGU80A01H501X",
    **fields,
) -> RuoloCreatedNotice:
    """A draft whose JSON mirrors DraftIn (input_json) and DraftOut (calculation_json)."""
    user = db.query(ApplicationUser).first() or add_user(db)
    subject = add_subject(db, fields.pop("display_name", "VERDI LUIGI"))
    input_lines = fields.pop(
        "input_lines", [{"cat_particella_id": line["cat_particella_id"]} for line in lines]
    )
    draft = RuoloCreatedNotice(
        anno_tributario=anno,
        subject_id=subject.id,
        codice_fiscale=tax_code,
        status=fields.pop("status", "draft"),
        input_json={"anno_tributario": anno, "subject_id": str(subject.id), "lines": input_lines},
        calculation_json={
            "subject": {"display_name": subject.source_name_raw, "codice_fiscale": tax_code},
            "partite": [{"comune_nome": "ORISTANO", "lines": lines}],
        },
        totale=Decimal("10.00"),
        created_by=user.id,
        **fields,
    )
    db.add(draft)
    db.flush()
    return draft


def add_incass_notice(
    db: Session, anno: int, tax_code: str, notice_id: str = "020217801062586", **fields
) -> AnagraficaPaymentNotice:
    notice = AnagraficaPaymentNotice(
        source_system=fields.pop("source_system", "incass"),
        source_notice_id=notice_id,
        codice_fiscale=tax_code,
        anno=str(anno),
        **fields,
    )
    db.add(notice)
    db.flush()
    return notice


def ids(items) -> list[UUID]:
    return [item.id for item in items]
