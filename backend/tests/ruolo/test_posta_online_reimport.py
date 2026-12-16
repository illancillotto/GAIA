"""Re-importing a Poste Online shipment adds the missing recipients and keeps the stored ones."""

from __future__ import annotations

import json
from collections.abc import Generator

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.modules.ruolo import tributi_repositories as repo
from app.modules.ruolo.models import RuoloTributiRegisteredMail as Mail
from app.modules.ruolo.services import registered_mail_category as category

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSession = sessionmaker(bind=engine, autocommit=False, autoflush=False)
RIORDINO = category.RIORDINO_CATEGORY
SHIPMENT = "10802280"


@pytest.fixture
def db() -> Generator[Session, None, None]:
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with TestingSession() as session:
        yield session
    Base.metadata.drop_all(bind=engine)


def detail(*recipients: tuple[str, str | None]) -> str:
    rows = "".join(
        f"<tr><td>{index}</td><td>AR</td><td>{name}</td><td>Via Roma {index} 09170 Oristano</td>"
        f"<td>{f'Raccomandata N. {tracking}' if tracking else ''}</td></tr>"
        for index, (name, tracking) in enumerate(recipients, start=1)
    )
    return (
        "<table><tr><td>Nome spedizione</td><td>Riordino</td></tr></table>"
        "<table id='destinatario'><tr><th>N.</th><th>Servizio</th><th>Destinatario</th>"
        f"<th>Indirizzo</th><th>Info</th></tr>{rows}</table>"
    )


def run_import(db: Session, page: str, *, preserve: bool = True):
    content = json.dumps({"details": [{"idInvio": SHIPMENT, "html": page}]}).encode()
    job = repo.import_posta_online_registered_mails(
        db, filename="reimport.json", content=content, preserve_associations=preserve
    )
    db.commit()
    return job


def stored(db: Session) -> dict[str, Mail]:
    mails = db.scalars(select(Mail).where(Mail.source_shipment_id == SHIPMENT)).all()
    return {mail.recipient_name: mail for mail in mails}


FIRST = [("ANNA", "619000000001"), ("BRUNO", "619000000002")]
FULL = [*FIRST, ("CARLA", "619000000003"), ("DARIO", "619000000004")]


def test_missing_recipients_inherit_riordino_and_existing_rows_are_untouched(db):
    run_import(db, detail(*FIRST))
    for mail in stored(db).values():
        mail.category = RIORDINO
        mail.category_reason = "Spedizione Riordino"
        mail.category_updated_by = 7
        mail.recovery_status = "closed"
        mail.match_status = "matched"
    db.commit()
    before = {name: (m.id, m.recipient_index, m.category_reason) for name, m in stored(db).items()}

    job = run_import(db, detail(*FULL), preserve=False)

    mails = stored(db)
    assert job.records_imported == 4 and job.records_errors == 0
    assert len(mails) == 4
    for name, (mail_id, index, reason) in before.items():
        assert (mails[name].id, mails[name].recipient_index) == (mail_id, index)
        assert mails[name].category_reason == reason
        assert mails[name].recovery_status == "closed"
        assert mails[name].match_status == "matched"
    for name in ("CARLA", "DARIO"):
        mail = mails[name]
        assert mail.category == RIORDINO
        assert mail.category_reason == f"Ereditata dalle raccomandate della spedizione {SHIPMENT}"
        assert mail.category_updated_by is None and mail.category_updated_at is not None
        assert mail.avviso_id is None
        assert mail.anomaly_key == "association_not_evaluated"
        assert mail.raw_payload_json["candidate_avviso_ids"] == []
    assert [m.recipient_index for m in sorted(mails.values(), key=lambda m: m.recipient_index)] == [
        1,
        2,
        3,
        4,
    ]
    counts = category.summary_counts(db)
    assert counts["riordino"] == 4 and counts["anomalies"] == 0


def test_reimport_is_idempotent(db):
    run_import(db, detail(*FULL))
    ids = {name: mail.id for name, mail in stored(db).items()}
    run_import(db, detail(*FULL))
    assert {name: mail.id for name, mail in stored(db).items()} == ids


def test_tracking_identity_survives_a_different_row_order(db):
    run_import(db, detail(*FIRST))
    original = {name: (m.id, m.recipient_index) for name, m in stored(db).items()}

    run_import(db, detail(("CARLA", "619000000003"), *reversed(FIRST)))

    mails = stored(db)
    assert len(mails) == 3
    assert {name: (mails[name].id, mails[name].recipient_index) for name in original} == original
    assert mails["CARLA"].recipient_index == 3
    assert mails["CARLA"].tracking_number == "619000000003"
    assert mails["CARLA"].category is None


def test_mixed_categories_are_not_inherited(db):
    run_import(db, detail(*FIRST))
    stored(db)["ANNA"].category = RIORDINO
    db.commit()

    run_import(db, detail(*FULL))

    mails = stored(db)
    assert mails["CARLA"].category is None and mails["DARIO"].category is None
    assert mails["BRUNO"].category is None and mails["ANNA"].category == RIORDINO


def test_rows_without_tracking_keep_the_positional_identity(db):
    run_import(db, detail(("ANNA", None)))
    mail_id = stored(db)["ANNA"].id

    run_import(db, detail(("ANNA", "619000000001")))

    mails = stored(db)
    assert list(mails) == ["ANNA"]
    assert mails["ANNA"].id == mail_id and mails["ANNA"].tracking_number == "619000000001"


def test_inherited_category_requires_siblings():
    assert category.inherited_category([]) is None
    assert category.keeps_associations(None, False) is False
