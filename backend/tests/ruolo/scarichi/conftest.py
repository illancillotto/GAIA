"""Synthetic drainage dataset: every name, code and amount below is invented."""

import os
from io import BytesIO
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from openpyxl import Workbook
from sqlalchemy import MetaData, create_engine, event
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool
from sqlalchemy.schema import CreateSchema, DropSchema

from app.core.database import get_db
from app.core.security import create_access_token
from app.db.base import Base
from app.models.application_user import ApplicationUser
from app.models.section_permission import Section
from app.modules.ruolo.router import router
from app.modules.ruolo.scarichi import document
from app.modules.ruolo.scarichi.models import TABLES

TOWN, ROADS, PERSON = "80000000011", "00000000022", "RSSMRA80A01H501U"
CLASSIFIED = {
    "reason": "prova",
    "items": [
        {"tax_code": TOWN, "category": "comune"},
        {"tax_code": ROADS, "category": "ente"},
        {"tax_code": PERSON, "category": "privato"},
    ],
}
HEADER = [
    "Tipo", "Nome", "Competenza", "Superficie", "Indice", "COMUNE", "CODI_FISC_", "SEZI_CENS",
    "NUME_FOGL", "NUME_PART", "Scarico", "Bacino", "Ind_Bac", "CF-PI", "Sup con Indici",
    "Somma dovuta €",
]  # fmt: skip
ROWS = [
    ["Centro Abitato", "Borgo", "Comune Finto", 1000, 12, "FINTO", "Z999", None, 18.0, None, "C1", "b01", 2, TOWN, 24000, 480],
    ["Centro Abitato", "Rione", "Comune Finto", 1000, 15, "FINTO", "Z999", None, 18.0, None, None, "b01", 2, TOWN, 30000, 600],
    ["Strada", "SP Finta", "Ente Strade", 4000, 10, "FINTO", None, None, None, None, None, "b02", 1, ROADS, 40000, 800],
    ["Area Agricola", "Podere", "#ERROR!", 6000, 1, "FINTO", None, None, None, None, None, "b02", 1, PERSON.lower(), 6000, 120],
]  # fmt: skip
REGISTER_TABLES = (
    "ruolo_notice_documents", "ruolo_notice_positions", "ruolo_notice_attempts",
    "ruolo_notice_evidence", "ruolo_notice_notifications", "ruolo_notice_recoveries",
    "ruolo_notice_audit",
)  # fmt: skip
POSTE_TABLES = (
    "ruolo_poste_dispatch_lots", "ruolo_poste_dispatch_items", "ruolo_poste_dispatch_events",
    "posta_online_credentials", "posta_online_registered_mail_sync_jobs",
    "ruolo_tributi_registered_mails",
)  # fmt: skip
RECIPIENTS = [
    ["Comune Finto", 80000000011, 2000, 1080, "comune@example.test", "FINTO", "Via Uno 1", "09170"],
    ["Ente Strade", ROADS, 4000, 800, "strade@example.test", "FINTO", "Via Due 2", "09170"],
    ["Rossi Mario", PERSON, 6000, 120, None, "FINTO", "Via Tre 3", "09170"],
]


def workbook_bytes(rows=ROWS, recipients=RECIPIENTS, header=HEADER, amount=2000):
    book = Workbook()
    sheet = book.active
    sheet.title = "riparto"
    sheet.append(header)
    for row in rows:
        sheet.append(row)
    if amount is not None:
        sheet.append([])
        sheet.append([None, "Somma da ripartire"] + [None] * 12 + [amount])
    if recipients is not None:
        other = book.create_sheet("indirizzi")
        other.append(
            ["Competenza", "CF-PI", "Superficie (mq)", "Somma", "Pec", "Comune", "Indirizzo", "Cap"]
        )
        for row in recipients:
            other.append(row)
    output = BytesIO()
    book.save(output)
    return output.getvalue()


def metadata():
    result = MetaData()
    names = {
        "application_users", "sections", "role_section_permissions", "user_section_permissions",
        "ana_subjects", "ana_persons", "ana_companies", "ana_electronic_contacts",
        "ana_audit_log", "communication_messages", "cat_comuni", *REGISTER_TABLES, *POSTE_TABLES,
        *(table.name for table in TABLES),
    }  # fmt: skip
    for name in names:
        Base.metadata.tables[name].to_metadata(result)
    # Foreign keys toward unrelated modules are not part of this dataset.
    for table in result.tables.values():
        for constraint in list(table.foreign_key_constraints):
            if constraint.elements[0].target_fullname.split(".")[0] not in names:
                table.constraints.remove(constraint)
                for element in constraint.elements:
                    element.parent.foreign_keys.discard(element)
                    table.foreign_keys.discard(element)
    return result


@pytest.fixture(params=["sqlite", "postgresql"])
def engine(request):
    if request.param == "sqlite":
        engine = create_engine(
            "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
        )
        event.listen(engine, "connect", lambda raw, _: raw.execute("PRAGMA foreign_keys=ON"))
        metadata().create_all(engine)
        yield engine
        engine.dispose()
        return
    url = os.getenv("GAIA_TEST_POSTGRES_URL")
    if not url:
        pytest.skip("GAIA_TEST_POSTGRES_URL non configurato")
    admin = create_engine(url)
    schema = f"test_scarichi_{uuid4().hex}"
    with admin.begin() as connection:
        connection.execute(CreateSchema(schema))
    engine = create_engine(url, connect_args={"options": f"-csearch_path={schema}"})
    try:
        metadata().create_all(engine)
        yield engine
    finally:
        engine.dispose()
        with admin.begin() as connection:
            connection.execute(DropSchema(schema, cascade=True))
        admin.dispose()


def _seed(db):
    for user_id, role in ((1, "admin"), (2, "reviewer"), (3, "viewer")):
        db.add(
            ApplicationUser(
                id=user_id,
                username=f"scarichi-{user_id}",
                email=f"scarichi-{user_id}@example.test",
                password_hash="unused",
                role=role,
                module_ruolo=True,
                is_active=True,
            )
        )
    for key, role in (("view", "viewer"), ("manage", "reviewer"), ("approve", "admin")):
        db.add(Section(key=f"ruolo.scarichi.{key}", label=key, module="ruolo", min_role=role))
    db.commit()


@pytest.fixture
def api(engine, monkeypatch):
    monkeypatch.setattr(document, "render", lambda *args: document.html(*args).encode())
    with Session(engine) as db:
        _seed(db)

    def database():
        with Session(engine, autoflush=False) as db:
            yield db

    app = FastAPI()
    app.include_router(router, prefix="/ruolo")
    app.dependency_overrides[get_db] = database

    with TestClient(app) as client:

        def call(method, path, expected=200, user=1, **options):
            token = create_access_token(str(user), "admin", ["ruolo"])
            response = client.request(
                method,
                f"/ruolo/scarichi{path}",
                headers={"Authorization": f"Bearer {token}"},
                **options,
            )
            assert response.status_code == expected, response.text
            if response.headers["content-type"].startswith("application/json"):
                return response.json()
            return response

        # One file per test: every xlsx carries its own creation time, so its hash changes.
        default = workbook_bytes()

        def upload(year, content=None, expected=200):
            files = {"file": ("finto.xlsx", content or default)}
            return call("POST", f"/years/{year}/imports", expected, files=files)

        def approved(year):
            """A year imported, classified, verified, calculated and approved."""
            call("POST", "/years", json={"year": year})
            call("POST", f"/imports/{upload(year)['id']}/confirm")
            call("PUT", f"/years/{year}/classification", json=CLASSIFIED)
            return approve(year)

        def approve(year):
            patch = {"act_reference": f"Atto finto {year}", "reason": "prova"}
            call("PATCH", f"/years/{year}", json=patch)
            call("POST", f"/years/{year}/verify", json={"reason": "controllato"})
            run = call("POST", "/runs", json={"years": [year]})["items"][0]["run"]
            return call("POST", f"/runs/{run['id']}/approve", json={"reason": "ok"})

        yield SimpleNamespace(
            call=call, upload=upload, approved=approved, approve=approve,
            session=lambda: Session(engine),
        )  # fmt: skip
