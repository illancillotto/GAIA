from __future__ import annotations

from collections.abc import Generator
from datetime import UTC, datetime
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import get_db
from app.core.security import hash_password
from app.db.base import Base
from app.main import app
from app.models.application_user import ApplicationUser
from app.modules.riordino.models import RiordinoRegisteredMailLink
from app.modules.riordino.services import registered_mail_service as service
from app.modules.ruolo import tributi_repositories as repo
from app.modules.ruolo.models import RuoloTributiRegisteredMail as Mail
from app.modules.ruolo.notice_register_models import NoticeAttempt, NoticeDocument
from app.modules.ruolo.services import registered_mail_category as category_service
from app.modules.ruolo.services.notice_register import RegisterConflict, RegisterNotFound
from app.modules.ruolo.services.notice_registered_mail_link import _registered_mail
from app.modules.utenze.models import AnagraficaCompany, AnagraficaPerson, AnagraficaSubject
from app.scripts.bootstrap_sections import ensure_default_sections

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSession = sessionmaker(bind=engine, autocommit=False, autoflush=False)
client = TestClient(app)

RUOLO = "/ruolo/tributi/raccomandate"
RIORDINO = "/api/riordino/registered-mails"
RIORDINO_CAT = category_service.RIORDINO_CATEGORY


def _override_db() -> Generator[Session, None, None]:
    db = TestingSession()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True)
def database() -> Generator[None, None, None]:
    app.dependency_overrides[get_db] = _override_db
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with TestingSession() as db:
        for username, role in (("admin", "admin"), ("viewer", "viewer")):
            db.add(
                ApplicationUser(
                    username=username,
                    email=f"{username}@example.local",
                    password_hash=hash_password("secret123"),
                    role=role,
                    is_active=True,
                    module_riordino=True,
                    module_ruolo=True,
                )
            )
        ensure_default_sections(db)
        db.commit()
    yield
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def headers(username: str = "admin") -> dict[str, str]:
    response = client.post("/auth/login", json={"username": username, "password": "secret123"})
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def add_mail(
    db: Session, *, shipment: str = "S1", index: int = 0, cf: str | None = None, **values
) -> Mail:
    mail = Mail(
        source_shipment_id=shipment,
        recipient_index=index,
        recipient_name=values.pop("name", f"Destinatario {shipment}-{index}"),
        sent_at=values.pop("sent_at", datetime(2024, 7, 26, 10, tzinfo=UTC)),
        raw_payload_json=values.pop("raw_payload_json", {"raw": {"recipient_cf": cf}}),
        **values,
    )
    db.add(mail)
    db.flush()
    return mail


def add_person(
    db: Session, cf: str, cognome: str = "ROSSI", nome: str = "MARIO"
) -> AnagraficaSubject:
    subject = AnagraficaSubject(
        source_name_raw=f"{cognome} {nome}", subject_type="person", status="active"
    )
    db.add(subject)
    db.flush()
    db.add(AnagraficaPerson(subject_id=subject.id, cognome=cognome, nome=nome, codice_fiscale=cf))
    db.flush()
    return subject


def add_company(
    db: Session, piva: str, cf: str | None = None, name: str = "AGRICOLA SRL"
) -> AnagraficaSubject:
    subject = AnagraficaSubject(source_name_raw=name, subject_type="company", status="active")
    db.add(subject)
    db.flush()
    db.add(
        AnagraficaCompany(
            subject_id=subject.id, ragione_sociale=name, partita_iva=piva, codice_fiscale=cf
        )
    )
    db.flush()
    return subject


def classify(mail_ids=(), shipment_ids=(), category=RIORDINO_CAT, user="admin"):
    return client.post(
        f"{RUOLO}/category",
        headers=headers(user),
        json={
            "mail_ids": [str(item) for item in mail_ids],
            "shipment_ids": list(shipment_ids),
            "category": category,
            "reason": "Spedizione Ufficio Riordino",
        },
    )


# --- Ruolo: categoria --------------------------------------------------------


def test_classification_moves_mails_out_of_anomalies_and_matching_list():
    with TestingSession() as db:
        first = add_mail(db, shipment="R1", index=0).id
        add_mail(db, shipment="R1", index=1)
        add_mail(db, shipment="T1", avviso_id=uuid4(), match_status="matched")
        add_mail(db, shipment="T2")
        db.commit()

    assert client.get(f"{RUOLO}/summary", headers=headers()).json() == {
        "total": 4,
        "associated": 1,
        "anomalies": 3,
        "riordino": 0,
        "atti_2023": 0,
        "archivio_cartoline": 0,
    }
    response = classify(shipment_ids=["R1"])
    assert response.json() == {"updated": 2, "category": RIORDINO_CAT}
    assert client.get(f"{RUOLO}/summary", headers=headers()).json() == {
        "total": 4,
        "associated": 1,
        "anomalies": 1,
        "riordino": 2,
        "atti_2023": 0,
        "archivio_cartoline": 0,
    }

    def names(**params):
        body = client.get(RUOLO, headers=headers(), params=params).json()
        return sorted(item["source_shipment_id"] for item in body["items"])

    assert names(anomalies_only=True) == ["T2"]
    assert names(anomalies_only=True, category="tributi") == ["T2"]
    assert names(anomalies_only=True, category="riordino_fondiario") == ["R1", "R1"]
    assert names(category="riordino_fondiario") == ["R1", "R1"]
    assert names(category="tributi") == ["T1", "T2"]
    assert len(names()) == 4
    stored = client.get(RUOLO, headers=headers(), params={"category": "riordino_fondiario"}).json()
    assert stored["items"][0]["category_reason"] == "Spedizione Ufficio Riordino"

    assert classify(mail_ids=[first], category=None).json()["updated"] == 1
    assert client.get(f"{RUOLO}/summary", headers=headers()).json()["riordino"] == 1


def test_tax_mail_list_reports_manual_association_ids():
    first, second = uuid4(), uuid4()
    with TestingSession() as db:
        add_mail(
            db,
            shipment="M1",
            avviso_id=first,
            match_status="matched",
            raw_payload_json={"manual_association": {"avviso_ids": [str(first), str(second)]}},
        )
        db.commit()
    body = client.get(RUOLO, headers=headers(), params={"category": "tributi"}).json()
    assert body["items"][0]["avviso_ids"] == [str(first), str(second)]


def test_classification_is_all_or_nothing_on_conflicts():
    with TestingSession() as db:
        free = add_mail(db, shipment="A", index=0).id
        associated = add_mail(db, shipment="A", index=1, avviso_id=uuid4()).id
        attempted = add_mail(db, shipment="B").id
        document = NoticeDocument(
            source_system="manual", source_key="k", document_number="1", original_json={}
        )
        db.add(document)
        db.flush()
        db.add(
            NoticeAttempt(
                document_id=document.id,
                source_system="registered_mail_link",
                source_key="k",
                channel="raccomandata",
                registered_mail_id=attempted,
            )
        )
        db.commit()

    response = classify(mail_ids=[free, associated, attempted])
    assert response.status_code == 409
    assert response.json()["detail"]["conflicts"] == {
        str(associated): "associata ad avvisi",
        str(attempted): "collegata a un sollecito nel Registro",
    }
    with TestingSession() as db:
        assert db.get(Mail, free).category is None


def test_classification_errors_and_permissions():
    with TestingSession() as db:
        mail_id = add_mail(db).id
        db.commit()
    assert classify(mail_ids=[uuid4()]).status_code == 404
    assert classify(shipment_ids=["missing"]).status_code == 404
    assert classify().status_code == 422
    assert classify(mail_ids=[mail_id], category="altro").status_code == 422
    assert classify(mail_ids=[mail_id], user="viewer").status_code == 403


def test_category_service_guards(monkeypatch):
    with TestingSession() as db:
        mail = add_mail(db)
        kwargs = {"mail_ids": [mail.id], "shipment_ids": [], "reason": "x", "actor_id": 1}
        with pytest.raises(ValueError, match="Categoria non ammessa"):
            category_service.set_category(db, category="altro", **kwargs)
        monkeypatch.setattr(category_service, "MAX_MAILS", 0)
        with pytest.raises(ValueError, match="Troppe raccomandate"):
            category_service.set_category(db, category=RIORDINO_CAT, **kwargs)


def test_classified_mail_cannot_be_associated_or_unclassified_while_linked():
    with TestingSession() as db:
        subject = add_person(db, "RSSMRA80A01H501U")
        mail = add_mail(db, category=RIORDINO_CAT)
        db.add(
            RiordinoRegisteredMailLink(
                registered_mail_id=mail.id,
                subject_id=subject.id,
                link_source="operator",
                created_by=1,
            )
        )
        db.commit()
        mail_id = mail.id

    response = client.patch(
        f"{RUOLO}/{mail_id}/association", headers=headers(), json={"avviso_ids": [str(uuid4())]}
    )
    assert response.status_code == 409
    response = classify(mail_ids=[mail_id], category=None)
    assert response.status_code == 409
    assert response.json()["detail"]["conflicts"] == {
        str(mail_id): "collegata a un'anagrafica nel Riordino"
    }
    with TestingSession() as db:
        with pytest.raises(RegisterConflict, match="Riordino"):
            _registered_mail(db, mail_id)
        with pytest.raises(RegisterNotFound):
            _registered_mail(db, uuid4())


def test_reimport_skips_matcher_for_classified_mail(monkeypatch):
    with TestingSession() as db:
        mail = add_mail(db, shipment="R9", category=RIORDINO_CAT, source_system="posta_online")
        mail.match_status, mail.anomaly_key = "unmatched", "no_match"
        db.commit()

        def fail(*args, **kwargs):
            raise AssertionError("matcher must not run")

        monkeypatch.setattr(repo, "_match_registered_mail_avviso", fail)
        row = {
            "source_shipment_id": "R9",
            "recipient_index": 0,
            "recipient_name": "Riordino fondiario",
            "raw": {},
        }
        updated = repo._upsert_posta_online_registered_mail(
            db, job=SimpleNamespace(id=None), row=row, annualita=[]
        )
        assert updated.id == mail.id
        assert (updated.category, updated.match_status, updated.anomaly_key) == (
            RIORDINO_CAT,
            "unmatched",
            "no_match",
        )
        assert category_service.keeps_associations(None, False) is False


# --- Riordino: ricerca e collegamenti ------------------------------------------


def seed_riordino(db: Session) -> dict:
    person = add_person(db, "RSSMRA80A01H501U")
    twin_a = add_person(db, "BNCGNN70A01B354X", "BIANCHI", "GIANNI")
    twin_b = add_company(db, "05555555555", cf="BNCGNN70A01B354X", name="BIANCHI GIOVANNI DITTA")
    company = add_company(db, "01234567890", cf="91234567890")
    bare = AnagraficaSubject(
        source_name_raw="SOGGETTO SENZA DETTAGLI", subject_type="person", status="active"
    )
    db.add(bare)
    mails = {
        "person": add_mail(
            db,
            shipment="R1",
            index=0,
            cf="rssmra80a01h501u",
            category=RIORDINO_CAT,
            name="ROSSI MARIO RIORDINO FONDIARIO",
        ),
        "twins": add_mail(db, shipment="R1", index=1, cf="BNCGNN70A01B354X", category=RIORDINO_CAT),
        "company": add_mail(
            db,
            shipment="R2",
            index=0,
            cf="01234567890",
            category=RIORDINO_CAT,
            sent_at=datetime(2024, 8, 5, 9, tzinfo=UTC),
            price_amount=10.08,
        ),
        "company_cf": add_mail(
            db,
            shipment="R2",
            index=1,
            cf="91234567890",
            category=RIORDINO_CAT,
            sent_at=datetime(2024, 8, 5, 9, tzinfo=UTC),
        ),
        "unknown": add_mail(
            db,
            shipment="R2",
            index=2,
            cf="ZZZZZZ00Z00Z000Z",
            category=RIORDINO_CAT,
            sent_at=datetime(2024, 8, 5, 9, tzinfo=UTC),
        ),
        "no_cf": add_mail(db, shipment="R3", index=0, category=RIORDINO_CAT, recipient_city="URAS"),
        "tributi": add_mail(db, shipment="T1", cf="RSSMRA80A01H501U"),
    }
    db.commit()
    return {
        "mails": {key: mail.id for key, mail in mails.items()},
        "person": person.id,
        "twin_a": twin_a.id,
        "twin_b": twin_b.id,
        "company": company.id,
        "bare": bare.id,
    }


def riordino_list(**params) -> dict:
    response = client.get(RIORDINO, headers=headers("viewer"), params=params)
    assert response.status_code == 200, response.text
    return response.json()


def test_search_shows_only_riordino_mails_with_exact_tax_code_candidates():
    with TestingSession() as db:
        ids = seed_riordino(db)
    body = riordino_list()
    assert body["total"] == 6
    by_id = {item["id"]: item for item in body["items"]}
    assert str(ids["mails"]["tributi"]) not in by_id
    person = by_id[str(ids["mails"]["person"])]
    assert person["recipient_tax_code"] == "RSSMRA80A01H501U"
    assert [c["display_name"] for c in person["candidates"]] == ["ROSSI MARIO"]
    twins = by_id[str(ids["mails"]["twins"])]["candidates"]
    assert {c["subject_id"] for c in twins} == {str(ids["twin_a"]), str(ids["twin_b"])}
    for key in ("company", "company_cf"):
        assert [c["subject_id"] for c in by_id[str(ids["mails"][key])]["candidates"]] == [
            str(ids["company"])
        ]
    assert by_id[str(ids["mails"]["company"])]["price_amount"] == 10.08
    assert by_id[str(ids["mails"]["unknown"])]["candidates"] == []

    def total(**params):
        return riordino_list(**params)["total"]

    assert total(q="rossi") == 1
    assert total(q="RSSMRA80A01H501U") == 1
    assert total(q="uras") == 1
    assert total(q="   ") == 6
    assert total(sent_on="2024-08-05") == 3
    assert total(link_status="linked") == 0
    assert total(link_status="unlinked") == 6
    assert riordino_list(page=2, page_size=4)["items"].__len__() == 2


def test_operator_link_replace_and_unlink():
    with TestingSession() as db:
        ids = seed_riordino(db)
    mail_id = ids["mails"]["twins"]
    url = f"{RIORDINO}/{mail_id}/link"

    linked = client.put(url, headers=headers(), json={"subject_id": str(ids["twin_a"])}).json()
    assert linked["link"]["display_name"] == "BIANCHI GIANNI"
    assert linked["link"]["link_source"] == "operator"
    assert linked["candidates"] == []
    replaced = client.put(url, headers=headers(), json={"subject_id": str(ids["bare"])}).json()
    assert replaced["link"]["display_name"] == "SOGGETTO SENZA DETTAGLI"
    assert riordino_list(link_status="linked")["items"][0]["link"]["subject_id"] == str(ids["bare"])
    assert client.get(f"{RIORDINO}/summary", headers=headers()).json() == {
        "total": 6,
        "linked": 1,
        "unlinked": 5,
    }

    unlinked = client.delete(url, headers=headers()).json()
    assert unlinked["link"] is None
    assert len(unlinked["candidates"]) == 2
    again = client.delete(f"{RIORDINO}/{ids['mails']['no_cf']}/link", headers=headers()).json()
    assert again["candidates"] == []

    assert client.put(url, headers=headers(), json={"subject_id": str(uuid4())}).status_code == 404
    tributi_url = f"{RIORDINO}/{ids['mails']['tributi']}/link"
    assert (
        client.put(
            tributi_url, headers=headers(), json={"subject_id": str(ids["person"])}
        ).status_code
        == 404
    )
    assert client.delete(tributi_url, headers=headers()).status_code == 404
    assert (
        client.put(
            url, headers=headers("viewer"), json={"subject_id": str(ids["person"])}
        ).status_code
        == 403
    )


def test_tax_code_links_preview_then_apply():
    with TestingSession() as db:
        ids = seed_riordino(db)
    expected = {"linked": 3, "ambiguous": 1, "not_found": 1, "without_tax_code": 1}
    preview = client.get(f"{RIORDINO}/tax-code-links/preview", headers=headers()).json()
    assert preview == {"applied": False, **expected}
    assert riordino_list(link_status="linked")["total"] == 0

    applied = client.post(f"{RIORDINO}/tax-code-links", headers=headers()).json()
    assert applied == {"applied": True, **expected}
    linked = riordino_list(link_status="linked")["items"]
    assert {item["link"]["link_source"] for item in linked} == {"tax_code"}
    assert {item["id"] for item in linked} == {
        str(ids["mails"][key]) for key in ("person", "company", "company_cf")
    }
    again = client.post(f"{RIORDINO}/tax-code-links", headers=headers()).json()
    assert again["linked"] == 0
    assert client.post(f"{RIORDINO}/tax-code-links", headers=headers("viewer")).status_code == 403


def test_subject_search():
    with TestingSession() as db:
        seed_riordino(db)
        assert service.search_subjects(db, "ro") == []

    def found(q):
        response = client.get(f"{RIORDINO}/subjects", headers=headers("viewer"), params={"q": q})
        return [item["display_name"] for item in response.json()]

    assert found("bianchi") == ["BIANCHI GIANNI", "BIANCHI GIOVANNI DITTA"]
    assert found("agricola srl") == ["AGRICOLA SRL"]
    assert found("rssmra80a01h501u") == ["ROSSI MARIO"]
    assert found("01234567890") == ["AGRICOLA SRL"]
    assert (
        client.get(f"{RIORDINO}/subjects", headers=headers(), params={"q": "ab"}).status_code == 422
    )


def test_recipient_tax_code_handles_missing_payload():
    assert service.recipient_tax_code(Mail(raw_payload_json=None)) is None
    assert service.recipient_tax_code(Mail(raw_payload_json={"raw": "x"})) is None
    assert (
        service.recipient_tax_code(Mail(raw_payload_json={"raw": {"recipient_cf": " ab1 "}}))
        == "AB1"
    )
