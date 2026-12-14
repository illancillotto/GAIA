"""Archive registered letters (acts 2023, Riordino receipts, NAS postcards) in the Raccomandate list."""

from __future__ import annotations

import json
from collections.abc import Generator
from datetime import UTC, date, datetime
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import get_db
from app.core.security import hash_password
from app.db.base import Base
from app.main import app
from app.models.application_user import ApplicationUser
from app.modules.ruolo.models import RuoloTributiRegisteredMail as Mail
from app.modules.ruolo.notice_register_models import (
    NoticeAttempt,
    NoticeDocument,
    NoticeEvidence,
    NoticeNotification,
    NoticePosition,
)
from app.modules.ruolo.services import registered_mail_archive as archive
from app.modules.ruolo.services.notice_import_poste import snapshot_poste
from app.modules.ruolo.services.notice_register import RegisterConflict
from app.modules.ruolo.services.notice_registered_mail_link import _registered_mail
from app.scripts import import_registered_mail_archive as script
from app.scripts.bootstrap_sections import ensure_default_sections

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSession = sessionmaker(bind=engine, autocommit=False, autoflush=False)
client = TestClient(app)
URL = "/ruolo/tributi/raccomandate"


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
        db.add(
            ApplicationUser(
                username="admin",
                email="admin@example.local",
                password_hash=hash_password("secret123"),
                role="admin",
                is_active=True,
                module_ruolo=True,
            )
        )
        ensure_default_sections(db)
        db.commit()
    yield
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def headers() -> dict[str, str]:
    response = client.post("/auth/login", json={"username": "admin", "password": "secret123"})
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def _act(db: Session, number: str, *, tax_code=None, recipients=None, years=()) -> NoticeDocument:
    document = NoticeDocument(
        id=uuid4(),
        source_system="atti_2023",
        source_key=number,
        document_number=number,
        tax_code=tax_code,
        original_json={"recipients": recipients or []},
    )
    db.add(document)
    db.flush()
    for year in years:
        db.add(
            NoticePosition(
                document_id=document.id,
                source_namespace="atti",
                source_reference=f"{number}:{year}",
                tax_year=year,
            )
        )
    return document


def _letter(db: Session, document: NoticeDocument, tracking, *, name=None, cancelled=False):
    key = f"{document.document_number}:{tracking}"
    attempt = NoticeAttempt(
        id=uuid4(),
        document_id=document.id,
        source_system="atti_2023_invii",
        source_key=key,
        channel="raccomandata",
        tracking_code=tracking,
        sent_at=datetime(2023, 11, 3, 12, tzinfo=UTC),
        cancelled_at=datetime(2024, 1, 1, tzinfo=UTC) if cancelled else None,
        cancelled_by=1 if cancelled else None,
        cancellation_reason="Spedizione registrata per errore" if cancelled else None,
    )
    db.add(attempt)
    db.flush()
    if name:
        db.add(
            NoticeEvidence(
                document_id=document.id,
                attempt_id=attempt.id,
                source_system="atti_2023_invii",
                source_key=key,
                kind="spedizione_da_distinta",
                reference="distinta",
                original_json={"name": name, "sheet": "Distinta 03112023"},
            )
        )
    return attempt


def _card(db: Session, document, attempt, name, *, with_file=True) -> NoticeEvidence:
    evidence = NoticeEvidence(
        document_id=document.id,
        attempt_id=attempt.id,
        source_system="atti_2023_file",
        source_key=f"cartolina_ar:{name}",
        kind="cartolina_ar",
        reference=f"PDF {name}",
        original_json={"file": {"name": name}} if with_file else {},
    )
    db.add(evidence)
    db.flush()
    return evidence


def _seed_register(db: Session) -> dict:
    rossi_act = _act(db, "2023_0001", tax_code="RSSMRA80A01H501U", years=(2018, 2019))
    rossi = _letter(db, rossi_act, "201774450773", name="ROSSI MARIO")
    card = _card(db, rossi_act, rossi, "201774450773 ROSSI.pdf")
    _card(db, rossi_act, rossi, "senza-file", with_file=False)
    db.add(
        NoticeNotification(
            document_id=rossi_act.id,
            state="perfezionata",
            notified_on=date(2023, 11, 20),
            evidence_id=card.id,
        )
    )
    bianchi_act = _act(db, "2023_0002", recipients=[{"name": None}, {"name": "BIANCHI ANNA"}])
    _letter(db, bianchi_act, None)
    old_act = _act(db, "2023_0003")
    _letter(db, old_act, "201774450799", name="ANNULLATA", cancelled=True)
    db.flush()
    return {"rossi_act": rossi_act, "rossi": rossi}


def _write_csv(path, header: str, *lines: str):
    path.write_text("\n".join([header, *lines]) + "\n", encoding="utf-8")
    return path


def _riordino_csv(tmp_path):
    return _write_csv(
        tmp_path / "riordino.csv",
        "file,accepted,tracking,name,comp,address,city,cap",
        "ric/RicevutaAccettazione (1).pdf,05/08/2024,619578043201,Ibba Ferruccio,,Via Oristano 11,URAS,09099",
        "ric/RicevutaAccettazione (2).pdf,26/07/2024,619577136075,Emilio Cicu,,,,",
    )


def _cartoline_csv(tmp_path):
    return _write_csv(
        tmp_path / "cartoline.csv",
        "scan_date,tracking,surname,name,address,file",
        "2025-07-21,61959521623-8,BUSIA,GIOVANNI,VIA ROMA 1 SIAMANNA,61959521623-8_BUSIA.pdf",
        "2025-08-01,61960712345-1,ARU,,,61960712345-1_ARU.pdf",
        "2025-09-01,13799953464-9,ARAMU,GIULIO,,13799953464-9_ARAMU.pdf",
        "2025-09-02,61957804320-1,IBBA,FERRUCCIO,,riordino.pdf",
        "2025-09-03,,SENZA,NUMERO,,vuoto.pdf",
        "2025-09-04,20177445077-3,ROSSI,MARIO,,201774450773 ROSSI.pdf",
        ",61959900000-0,,,,",
    )


def test_act_letters_come_from_the_register_with_act_years_cards_and_state() -> None:
    with TestingSession() as db:
        seeded = _seed_register(db)
        rows = {row.reference["act_number"]: row for row in archive.atti_rows(db)}

    assert sorted(rows) == ["2023_0001", "2023_0002"]
    rossi = rows["2023_0001"]
    assert rossi.source_system == archive.REGISTER_ATTI
    assert rossi.key == str(seeded["rossi"].id)
    assert rossi.category == archive.ATTI_CATEGORY
    assert rossi.shipment_name == "Atti 2023 · atto 2023_0001"
    assert rossi.tracking == "201774450773"
    assert rossi.name == "ROSSI MARIO"
    assert rossi.years == [2018, 2019]
    assert rossi.reference["tax_code"] == "RSSMRA80A01H501U"
    assert rossi.reference["notification_state"] == "perfezionata"
    assert rossi.reference["notified_on"] == "2023-11-20"
    assert rossi.reference["distinta"] == "Distinta 03112023"
    assert rossi.reference["cards"] == ["201774450773 ROSSI.pdf", "PDF senza-file"]
    bianchi = rows["2023_0002"]
    assert bianchi.name == "BIANCHI ANNA"
    assert bianchi.tracking is None
    assert bianchi.years is None
    assert bianchi.reference["notification_state"] == "da_verificare"
    assert bianchi.reference["notified_on"] is None


def test_nas_files_become_rows_with_their_procedure(tmp_path) -> None:
    riordino = archive.riordino_rows(_riordino_csv(tmp_path))
    cartoline = {row.key: row for row in archive.cartoline_rows(_cartoline_csv(tmp_path))}

    assert [row.key for row in riordino] == ["619578043201", "619577136075"]
    first = riordino[0]
    assert first.category == archive.RIORDINO_CATEGORY
    assert first.procedure == archive.RIORDINO_PROCEDURE
    assert first.shipment_name == "Riordino Marrubiu 2024 · invio del 05/08/2024"
    assert first.sent_at == datetime(2024, 8, 5, 12, tzinfo=UTC)
    assert (first.name, first.address, first.city, first.zipcode) == (
        "Ibba Ferruccio",
        "Via Oristano 11",
        "URAS",
        "09099",
    )
    assert first.reference == {"receipt_file": "ric/RicevutaAccettazione (1).pdf"}
    assert (riordino[1].address, riordino[1].city, riordino[1].zipcode) == (None, None, None)

    # Riordino postcards and rows without a number are left to the receipts.
    assert sorted(cartoline) == [
        "137999534649",
        "201774450773",
        "619595216238",
        "619599000000",
        "619607123451",
    ]
    assert cartoline["619595216238"].procedure == archive.SOLLECITI_PROCEDURE
    assert cartoline["619595216238"].name == "BUSIA GIOVANNI"
    assert cartoline["619595216238"].sent_at is None
    assert cartoline["619595216238"].reference["scan_date"] == "2025-07-21"
    assert cartoline["619607123451"].procedure == archive.SOLLECITI_PROCEDURE
    assert cartoline["619607123451"].address is None
    assert cartoline["137999534649"].procedure == archive.UNKNOWN_PROCEDURE
    assert cartoline["619599000000"].name is None
    assert cartoline["619599000000"].reference["scan_date"] is None


def test_import_is_idempotent_and_never_duplicates_a_known_number(tmp_path) -> None:
    with TestingSession() as db:
        _seed_register(db)
        db.add(
            Mail(
                source_shipment_id="11017592",
                recipient_index=0,
                tracking_number="619595216238",
                recipient_name="BUSIA GIOVANNI",
            )
        )
        db.flush()
        rows = (
            archive.atti_rows(db)
            + archive.riordino_rows(_riordino_csv(tmp_path))
            + archive.cartoline_rows(_cartoline_csv(tmp_path))
        )
        first = archive.import_rows(db, rows + rows[:1]).as_dict()
        db.commit()
        again = archive.import_rows(db, rows).as_dict()
        stored = {mail.source_shipment_id: mail for mail in db.scalars(select(Mail))}

    assert first["created"] == {
        "registro_atti_2023": 2,
        "nas_riordino_2024": 2,
        "nas_cartoline": 3,
    }
    # Postcard of an act and of a Posta Online letter, plus a repeated row.
    assert first["skipped"] == {
        "registro_atti_2023:già_importata": 1,
        "nas_cartoline:numero_già_presente": 2,
    }
    assert sum(again["skipped"].values()) == len(rows) and again["created"] == {}
    card = stored["137999534649"]
    assert card.category == archive.CARTOLINE_CATEGORY
    assert card.match_status == "unmatched" and card.avviso_id is None
    assert card.recovery_status == "not_recoverable"
    assert card.raw_payload_json["archive"]["origin"] == archive.NAS_CARTOLINE
    assert card.raw_payload_json["archive"]["procedure"] == archive.UNKNOWN_PROCEDURE
    assert archive.is_archive(card) and not archive.is_archive(stored["11017592"])
    assert not archive.is_archive(None)


def test_list_search_scope_and_summary_cover_the_archive(tmp_path) -> None:
    with TestingSession() as db:
        _seed_register(db)
        db.add(Mail(source_shipment_id="P1", recipient_index=0, recipient_name="ANOMALIA POSTE"))
        db.add(
            Mail(
                source_shipment_id="P2",
                recipient_index=0,
                recipient_name="PAYLOAD POSTE",
                raw_payload_json={"note": "RSSMRA80A01H501U"},
            )
        )
        archive.import_rows(
            db,
            archive.atti_rows(db)
            + archive.riordino_rows(_riordino_csv(tmp_path))
            + archive.cartoline_rows(_cartoline_csv(tmp_path)),
        )
        db.commit()
    auth = headers()

    by_tax_code = client.get(URL, params={"q": "RSSMRA80A01H501U"}, headers=auth).json()
    assert [item["shipment_name"] for item in by_tax_code["items"]] == [
        "Atti 2023 · atto 2023_0001"
    ]
    by_procedure = client.get(URL, params={"q": "Solleciti ruoli 2022"}, headers=auth).json()
    assert by_procedure["total"] == 3
    anomalies = client.get(URL, params={"anomalies_only": True}, headers=auth).json()
    assert sorted(item["source_shipment_id"] for item in anomalies["items"]) == ["P1", "P2"]
    atti = client.get(URL, params={"category": "atti_2023"}, headers=auth).json()
    assert atti["total"] == 2
    cartoline = client.get(URL, params={"category": "archivio_cartoline"}, headers=auth).json()
    assert cartoline["total"] == 4

    summary = client.get(f"{URL}/summary", headers=auth).json()
    assert summary == {
        "total": 10,
        "associated": 0,
        "anomalies": 2,
        "riordino": 2,
        "atti_2023": 2,
        "archivio_cartoline": 4,
    }


def test_archive_rows_cannot_be_associated_reclassified_or_registered(tmp_path) -> None:
    with TestingSession() as db:
        archive.import_rows(db, archive.riordino_rows(_riordino_csv(tmp_path)))
        db.add(Mail(source_shipment_id="P1", recipient_index=0, recipient_name="POSTE"))
        db.commit()
        mail_id = db.scalar(select(Mail.id).where(Mail.source_shipment_id == "619578043201"))
        poste_count = len(snapshot_poste(db)[1])
        with pytest.raises(RegisterConflict, match="archivio"):
            _registered_mail(db, mail_id)
    auth = headers()

    association = client.patch(
        f"{URL}/{mail_id}/association", json={"avviso_id": None}, headers=auth
    )
    assert association.status_code == 409
    assert "archivio" in association.json()["detail"]
    category = client.post(
        f"{URL}/category",
        json={"mail_ids": [str(mail_id)], "category": None, "reason": "prova togliere"},
        headers=auth,
    )
    assert category.status_code == 409
    assert category.json()["detail"]["conflicts"] == {str(mail_id): "raccomandata d'archivio"}
    # The Poste snapshot of the register keeps only the Posta Online rows.
    assert poste_count == 1


def test_script_dry_run_rolls_back_and_apply_commits(tmp_path, monkeypatch, capsys) -> None:
    monkeypatch.setattr(script, "SessionLocal", TestingSession)
    with TestingSession() as db:
        _seed_register(db)
        db.commit()
    args = [
        "--atti-2023",
        "--riordino",
        str(_riordino_csv(tmp_path)),
        "--cartoline",
        str(_cartoline_csv(tmp_path)),
    ]

    assert script.main(args) == 0
    dry = json.loads(capsys.readouterr().out)
    with TestingSession() as db:
        assert db.scalar(select(Mail.id)) is None
    assert script.main([*args, "--apply"]) == 0
    applied = json.loads(capsys.readouterr().out)
    assert script.main(["--riordino", str(_riordino_csv(tmp_path))]) == 0
    only_riordino = json.loads(capsys.readouterr().out)

    assert dry["applied"] is False and applied["applied"] is True
    assert dry["created"] == applied["created"]
    assert applied["rows"] == 2 + 2 + 5
    assert only_riordino["skipped"] == {"nas_riordino_2024:già_importata": 2}
    with TestingSession() as db:
        assert len(db.scalars(select(Mail.id)).all()) == sum(applied["created"].values())
