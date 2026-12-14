"""Read-only list of the 2023 act letters shown next to the Posta Online archive."""

from __future__ import annotations

from datetime import UTC, date, datetime
from uuid import uuid4

from app.modules.ruolo.notice_register_models import (
    NoticeAttempt,
    NoticeDocument,
    NoticeEvidence,
    NoticeNotification,
)
from app.modules.ruolo.services.notice_import_atti import ATTI_SOURCE

from .test_notice_register_api import _headers
from .test_notice_register_api import api as api
from .test_notice_register_api import api_engine as api_engine

URL = "/ruolo/tributi/raccomandate/atti-2023"


def _document(db, number, *, recipients=None, tax_code=None):
    document = NoticeDocument(
        id=uuid4(),
        source_system=ATTI_SOURCE,
        source_key=number,
        document_number=number,
        tax_code=tax_code,
        original_json={"recipients": recipients or []},
    )
    db.add(document)
    db.flush()
    return document


def _evidence(db, document, *, source, key, kind, attempt=None, payload=None, reference="rif"):
    evidence = NoticeEvidence(
        id=uuid4(),
        document_id=document.id,
        attempt_id=attempt.id if attempt else None,
        source_system=source,
        source_key=key,
        kind=kind,
        reference=reference,
        original_json=payload or {},
    )
    db.add(evidence)
    db.flush()
    return evidence


def _letter(db, document, tracking, *, name, day, sheet="Distinta 06112023"):
    key = f"{document.document_number}:{tracking}"
    attempt = NoticeAttempt(
        id=uuid4(),
        document_id=document.id,
        source_system="atti_2023_invii",
        source_key=key,
        channel="raccomandata",
        tracking_code=tracking,
        sent_at=datetime(2023, 11, day, 12, tzinfo=UTC) if day else None,
    )
    db.add(attempt)
    db.flush()
    if name is not False:
        _evidence(
            db,
            document,
            source="atti_2023_invii",
            key=key,
            kind="spedizione_da_distinta",
            attempt=attempt,
            payload={"name": name, "sheet": sheet},
        )
    return attempt


def _file(db, document, name, kind, attempt=None, *, with_file=True):
    payload = {"file": {"kind": kind, "name": name, "size": 10}} if with_file else {}
    return _evidence(
        db,
        document,
        source="atti_2023_file",
        key=f"{kind}:{name}",
        kind=kind,
        attempt=attempt,
        payload=payload,
        reference=f"PDF {name}",
    )


def _seed(api):
    with api.session() as db:
        first = _document(db, "2023_0001", tax_code="RSSMRA80A01H501U")
        second = _document(db, "2023_0002", recipients=[{"name": None}, {"name": "BIANCHI ANNA"}])
        third = _document(db, "2023_0003")
        rossi = _letter(db, first, "201774450773", name="ROSSI MARIO", day=6)
        bianchi = _letter(db, second, "201774450784", name=False, day=8)
        nobody = _letter(db, third, None, name=None, day=None)
        act = _file(db, first, "1.pdf", "atto_pdf")
        card = _file(db, first, "201774450773 ROSSI.pdf", "cartolina_ar", rossi)
        _file(db, second, "2.pdf", "atto_pdf", with_file=False)
        # Not an act letter: a Posta Online attempt never appears here.
        db.add(
            NoticeAttempt(
                id=uuid4(),
                document_id=third.id,
                source_system="poste_online",
                source_key="other",
                channel="raccomandata",
            )
        )
        db.add(
            NoticeNotification(
                document_id=first.id,
                state="perfezionata",
                notified_on=date(2023, 11, 20),
                evidence_id=card.id,
            )
        )
        db.commit()
        return {
            "rossi": rossi.id,
            "bianchi": bianchi.id,
            "nobody": nobody.id,
            "act": act.id,
            "card": card.id,
            "first": first.id,
        }


def test_lists_act_letters_with_files_and_notification(api):
    ids = _seed(api)

    response = api.client.get(URL)

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["total"] == 3 and body["page"] == 1 and body["page_size"] == 25
    first, second, third = body["items"]
    assert first["attempt_id"] == str(ids["bianchi"])
    assert first["recipient_name"] == "BIANCHI ANNA"
    assert first["notification_state"] == "da_verificare"
    assert first["act_files"][0]["name"] == "PDF 2.pdf"
    assert first["card_files"] == []
    assert second["origin"] == "atti_2023"
    assert second["attempt_id"] == str(ids["rossi"])
    assert second["act_number"] == "2023_0001"
    assert second["tax_code"] == "RSSMRA80A01H501U"
    assert second["recipient_name"] == "ROSSI MARIO"
    assert second["tracking_code"] == "201774450773"
    assert second["distinta"] == "Distinta 06112023"
    assert second["notification_state"] == "perfezionata"
    assert second["notified_on"] == "2023-11-20"
    assert second["act_files"] == [
        {"evidence_id": str(ids["act"]), "document_id": str(ids["first"]), "name": "1.pdf"}
    ]
    assert second["card_files"][0]["evidence_id"] == str(ids["card"])
    assert third["attempt_id"] == str(ids["nobody"])
    assert third["recipient_name"] is None and third["sent_at"] is None


def test_search_and_pagination(api):
    _seed(api)

    by_name = api.client.get(URL, params={"q": "rossi"}).json()
    by_act = api.client.get(URL, params={"q": "2023_0002"}).json()
    by_code = api.client.get(URL, params={"q": "4450773"}).json()
    nothing = api.client.get(URL, params={"q": "zzzz"}).json()
    second_page = api.client.get(URL, params={"page": 2, "page_size": 2}).json()

    assert [item["act_number"] for item in by_name["items"]] == ["2023_0001"]
    assert [item["act_number"] for item in by_act["items"]] == ["2023_0002"]
    assert [item["act_number"] for item in by_code["items"]] == ["2023_0001"]
    assert nothing == {"items": [], "total": 0, "page": 1, "page_size": 25}
    assert second_page["total"] == 3 and len(second_page["items"]) == 1
    assert api.client.get(URL, params={"q": "ro"}).status_code == 422


def test_summary_is_separate_from_posta_online(api):
    _seed(api)

    response = api.client.get(f"{URL}/summary")

    assert response.status_code == 200
    assert response.json() == {"total": 3, "with_card": 1, "notified": 1}


def test_requires_register_view(api):
    response = api.client.get(URL, headers=_headers(5))

    assert response.status_code == 403
