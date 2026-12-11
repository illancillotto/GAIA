"""Fixture API condivise dai test delle pratiche tributi."""

from __future__ import annotations

import json
from collections.abc import Iterator
from pathlib import Path
from types import SimpleNamespace
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import get_db
from app.core.security import create_access_token
from app.db.base import Base
from app.models.application_user import ApplicationUser
from app.models.section_permission import Section, UserSectionPermission
from app.modules.ruolo.models import RuoloAvviso, RuoloImportJob
from app.modules.ruolo.router import router as ruolo_router
from app.modules.utenze.models import (
    AnagraficaCompany,
    AnagraficaPaymentNotice,
    AnagraficaPerson,
    AnagraficaSubject,
)

URL = "/ruolo/pratiche"
ADMIN, VIEWER, EDITOR = 1, 2, 3
ORACOLO = json.loads(
    (Path(__file__).parent / "fixtures" / "oracolo_calcolo_tributi.json").read_text("utf-8")
)
SECTIONS = {
    "ruolo.tributi.view": "viewer",
    "ruolo.tributi.manage_status": "admin",
    "ruolo.tributi.admin": "admin",
}


@pytest.fixture
def engine():
    engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        for user_id, role in ((ADMIN, "admin"), (VIEWER, "viewer"), (EDITOR, "admin")):
            db.add(
                ApplicationUser(
                    id=user_id,
                    username=f"pratiche-{user_id}",
                    email=f"pratiche-{user_id}@example.test",
                    password_hash="not-used-with-token-auth",
                    role=role,
                    module_ruolo=True,
                    is_active=True,
                )
            )
        sections = [
            Section(key=key, label=key, module="ruolo", min_role=role)
            for key, role in SECTIONS.items()
        ]
        db.add_all(sections)
        db.flush()
        admin = next(s for s in sections if s.key == "ruolo.tributi.admin")
        db.add(UserSectionPermission(user_id=EDITOR, section_id=admin.id, is_granted=False))
        db.commit()
    yield engine
    engine.dispose()


@pytest.fixture
def api(engine) -> Iterator[SimpleNamespace]:
    app = FastAPI()
    app.include_router(ruolo_router, prefix="/ruolo")
    factory = sessionmaker(bind=engine, autoflush=False)

    def database():
        db = factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = database
    with TestClient(app) as client:
        client.headers.update(headers(ADMIN))
        yield SimpleNamespace(client=client, factory=factory)


def headers(user_id: int) -> dict[str, str]:
    token = create_access_token(str(user_id), "admin", ["ruolo"])
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def pronta(api) -> SimpleNamespace:
    """Parametri e serie Euribor dell'app caricati."""
    parametri = {"valido_dal": "2000-01-01", "config": ORACOLO["parametri"]}
    assert api.client.post(f"{URL}/parametri/import-legacy", json=parametri).status_code == 201
    api.client.post(f"{URL}/euribor-3m/import-legacy", json={"serie": ORACOLO["serie"]})
    return api


def persona(db: Session, codice_fiscale: str, **campi) -> UUID:
    soggetto = AnagraficaSubject(
        subject_type="person", source_system="gaia", source_name_raw="Contribuente di prova"
    )
    db.add(soggetto)
    db.flush()
    db.add(
        AnagraficaPerson(
            subject_id=soggetto.id,
            cognome="Prova",
            nome="Persona",
            codice_fiscale=codice_fiscale,
            **campi,
        )
    )
    db.flush()
    return soggetto.id


def societa(db: Session, partita_iva: str, **campi) -> UUID:
    soggetto = AnagraficaSubject(subject_type="company", source_name_raw="Società di prova")
    db.add(soggetto)
    db.flush()
    db.add(
        AnagraficaCompany(
            subject_id=soggetto.id, ragione_sociale="Prova Srl", partita_iva=partita_iva, **campi
        )
    )
    db.flush()
    return soggetto.id


def avviso(db: Session, subject_id: UUID | None, anno: str, numero: str, **campi) -> UUID:
    """Un avviso inCASS con gli importi scritti come li scrive la sincronizzazione."""
    valori = {"importo_carico": "150.0"} | campi
    notice = AnagraficaPaymentNotice(
        subject_id=subject_id, anno=anno, source_notice_id=numero, **valori
    )
    db.add(notice)
    db.flush()
    return notice.id


def ruolo(db: Session, numero: str, anno: int, **tributi) -> None:
    """La riga del ruolo dell'avviso: CNC senza la cifra di controllo."""
    job = RuoloImportJob(anno_tributario=anno, status="completed")
    db.add(job)
    db.flush()
    db.add(
        RuoloAvviso(
            import_job_id=job.id,
            codice_cnc=f"01.{numero[:-1]}",
            anno_tributario=anno,
            **{f"importo_totale_{codice[1:]}": valore for codice, valore in tributi.items()},
        )
    )
    db.flush()
