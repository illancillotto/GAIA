"""«Modifica destinatario» on final scarichi notices: every name, code and file is invented."""

from datetime import date
from hashlib import sha256
from pathlib import Path
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.util import load_python_file
from sqlalchemy import select
from sqlalchemy.exc import OperationalError

from app.models.application_user import ApplicationUser
from app.models.posta_online import PostaOnlineRegisteredMailSyncJob
from app.modules.ruolo.notice_register_models import NoticeDocument
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem
from app.modules.ruolo.scarichi import downloads, recipient_copies
from app.modules.ruolo.scarichi.models import (
    ScarichiAttachment,
    ScarichiAudit,
    ScarichiNotice,
    ScarichiNoticeAttachment,
    ScarichiNoticePosition,
    ScarichiPayer,
)
from app.modules.ruolo.services import poste_dispatch_scarichi as poste
from app.modules.utenze.models import AnagraficaPerson

from .conftest import PERSON, ROADS
from .test_holders import HEIR_CF, WHY, draft, notice_row, subject
from .test_holders import office as office  # The fixture, requested by name.
from .test_poste import A4, _pdf

OTHER_CF = "BNCLRA70A41G113Y"


def final(api, tax_code=PERSON, files=True, protocol=True) -> str:
    """A final notice with a map and an area detail frozen with it."""
    notice_id = draft(api, tax_code)
    if files:
        with api.session() as db:
            for kind in ("map", "detail"):
                content = _pdf(A4, f"{kind}-{uuid4().hex}")
                db.add(
                    ScarichiAttachment(
                        year=2024, tax_code=tax_code, kind=kind, filename=f"{kind}.pdf",
                        content=content, sha256=sha256(content).hexdigest(), size=len(content),
                        pages=1, actor_id=1,
                    )
                )  # fmt: skip
            db.commit()
    api.call("POST", f"/notices/{notice_id}/finalize", json=WHY)
    if protocol:
        api.call("PUT", f"/notices/{notice_id}/protocol", json={"reference": "1/2026"})
    return notice_id


def body(subject_id, role="heir", **extra):
    return {"subject_id": subject_id, "role": role, **extra}


def preview(api, notice_id, subject_id, expected=200, **extra):
    path = f"/notices/{notice_id}/modifica/anteprima"
    return api.call("POST", path, expected, json=body(subject_id, **extra))


def save(api, notice_id, subject_id, expected=200, digest=None, **extra):
    """Previews, then saves with the fingerprint of the preview (or the one given)."""
    if digest is None:
        digest = preview(api, notice_id, subject_id, **extra).headers["X-Notice-SHA256"]
    path = f"/notices/{notice_id}/modifica"
    return api.call("POST", path, expected, json=body(subject_id, sha256=digest, **extra))


@pytest.fixture
def shipping(office, monkeypatch):
    """Notices drawn as A4 PDFs, one per content: Posta Online ships PDFs only."""
    html = recipient_copies.document.html
    monkeypatch.setattr(
        recipient_copies.document,
        "render",
        lambda *args: _pdf(A4, sha256(html(*args).encode()).hexdigest()),
    )
    return office


def item(db, notice_id, status) -> PosteDispatchItem:
    """A letter of the notice parked in the given state of a Poste lot."""
    lot = poste.create_lot(
        db, SimpleNamespace(notice_ids=[UUID(notice_id)], title=None, credential_id=1,
                            include_maps=True, addresses="primary"), actor_id=1,
    )  # fmt: skip
    row = db.scalar(select(PosteDispatchItem).where(PosteDispatchItem.lot_id == lot.id))
    row.status = status
    db.commit()
    return row


def test_a_copy_replaces_the_original_with_the_same_debt_and_files(office):
    call = office.call
    original = final(office)
    heir = subject(office)
    source = call("GET", f"/notices/{original}/modifica")
    assert source["copies"] == [] and source["replaced_at"] is None
    assert (source["name"], source["category"]) == ("Rossi Mario", "privato")

    response = preview(office, original, heir)
    text = response.text
    assert response.headers["cache-control"] == "private, no-store"
    assert "Intestatario: Rossi Mario \u2013 CF RSSMRA80A01H501U" in text
    assert "in qualità di erede di Rossi Mario" in text and "erede@example.test" in text
    digest = response.headers["X-Notice-SHA256"]
    assert digest == sha256(response.content).hexdigest()
    with office.session() as db:
        assert db.get(ScarichiNotice, recipient_copies.copy_id("x", uuid4())) is None
        assert len(db.scalars(select(ScarichiNotice)).all()) == 1  # nothing stored

    saved = save(office, original, heir, digest=digest)
    assert saved["original_poste_pending"] is False
    again = save(office, original, heir, digest=digest)
    assert again["notice_id"] == saved["notice_id"]
    copy_id = saved["notice_id"]

    items = call("GET", "/notices")["items"]
    assert [row["id"] for row in items] == [original, copy_id]
    first, copy = items
    assert first["replaced_at"] and first["replaced_by"] == 1
    assert first["copies"] == [
        {"id": copy_id, "recipient_name": "Verdi Luigi", "recipient_tax_code": HEIR_CF,
         "recipient_role": "heir", "status": "final"},
    ]  # fmt: skip
    assert {row["code"] for row in first["review"]["checks"]} == {"replaced"}
    assert copy["copy_of_id"] == original and copy["status"] == "final"
    assert copy["notice_number"] == first["notice_number"] and copy["total"] == first["total"]
    assert copy["positions"] == first["positions"] and copy["protocol_reference"] is None
    assert [row["id"] for row in copy["attachments"]] == [row["id"] for row in first["attachments"]]
    assert copy["qualification"] == "in qualità di erede di Rossi Mario"
    assert copy["template_version"] == first["template_version"]
    assert {row["code"] for row in copy["review"]["checks"]} == {"holder"}
    # The page opened on a copy leads to its original.
    assert call("GET", f"/notices/{copy_id}/modifica")["notice_id"] == original

    call("PUT", f"/notices/{copy_id}/protocol", json={"reference": "2/2026"})
    with office.session() as db:
        notice = db.get(ScarichiNotice, UUID(copy_id))
        document = db.get(NoticeDocument, notice.register_document_id)
        assert document.document_number == notice.notice_number
        assert document.original_json["copy_of_id"] == original
        assert document.original_json["recipient"]["tax_code"] == HEIR_CF
        positions = db.scalars(
            select(ScarichiNoticePosition).where(ScarichiNoticePosition.notice_id == notice.id)
        ).all()
        assert [row.active_key for row in positions] == [None]
        audit = db.scalar(select(ScarichiAudit).where(ScarichiAudit.action == "recipient_copy"))
        assert audit.entity == f"notice:{copy_id}" and audit.after["copy_of"] == original
        assert HEIR_CF in downloads.archive_name(notice) and HEIR_CF in downloads.folder(notice)
        assert HEIR_CF not in downloads.folder(db.get(ScarichiNotice, UUID(original)))
    pdf = call("GET", f"/notices/{copy_id}/pdf")
    assert HEIR_CF in pdf.headers["content-disposition"]


def test_more_recipients_are_added_and_each_one_only_once(office):
    original = final(office)
    first = save(office, original, subject(office))["notice_id"]
    second = save(office, first, subject(office, tax_code=OTHER_CF), role="coobligor")
    rows = office.call("GET", f"/notices/{original}/modifica")["copies"]
    assert [row["recipient_role"] for row in rows] == ["heir", "coobligor"]
    # A code already copied (Utenze corrected since), or the taxpayer's own code.
    with office.session() as db:
        db.scalar(
            select(AnagraficaPerson).where(AnagraficaPerson.codice_fiscale == OTHER_CF)
        ).codice_fiscale = "RSSLCU70A01G113Z"
        db.commit()
    twin = subject(office, tax_code=OTHER_CF)
    assert "già una copia" in preview(office, original, twin, 409)["detail"]
    own = subject(office, tax_code=PERSON)
    assert "diverso dal contribuente" in preview(office, original, own, 409)["detail"]
    # The same recipient with another PDF, or a PDF changed since the preview.
    heir = office.call("GET", "/notices")["items"][1]["recipient_subject_id"]
    detail = save(office, original, heir, 409, role="new_holder")["detail"]
    assert "Esiste già una copia" in detail
    newcomer = subject(office, tax_code="GLLPLA70A01G113W")
    detail = save(office, original, newcomer, 409, digest="0" * 64)["detail"]
    assert "nuova anteprima" in detail
    office.call("POST", f"/notices/{original}/modifica", 422, json=body(newcomer, sha256="x"))
    assert second["notice_id"] != first


def test_the_source_and_the_recipient_are_checked(office):
    heir = subject(office)
    office.call("GET", f"/notices/{uuid4()}/modifica", 404)
    notice_id = draft(office)
    assert "Solo un avviso definitivo" in preview(office, notice_id, heir, 409)["detail"]
    office.call("POST", f"/notices/{notice_id}/cancel", json=WHY)
    assert "annullato" in preview(office, notice_id, heir, 409)["detail"]

    original = final(office, files=False, protocol=False)
    inactive = subject(office, tax_code=OTHER_CF, status="inactive")
    assert "attivo in Utenze" in preview(office, original, inactive, 409)["detail"]
    assert "attivo in Utenze" in preview(office, original, str(uuid4()), 409)["detail"]
    nowhere = subject(office, tax_code="GLLPLA70A01G113W", pec=None, cap=None)
    assert "provincia" in preview(office, original, nowhere, 409)["detail"]
    with office.session() as db:
        db.get(ScarichiPayer, (2024, PERSON)).subject_id = UUID(heir)
        db.commit()
    assert "diverso dal contribuente" in preview(office, original, heir, 409)["detail"]
    # A Comune or another body needs an explicit confirmation.
    public = final(office, tax_code=ROADS, files=False, protocol=False)
    other = subject(office, tax_code="RSSLCU70A01G113Z")
    detail = preview(office, public, other, 409)["detail"]
    assert "altro ente" in detail and "confermare" in detail
    assert preview(office, public, other, confirm_category=True).content
    # Utenze is needed to choose the subject.
    with office.session() as db:
        db.get(ApplicationUser, 1).module_utenze = False
        db.commit()
    office.call("GET", f"/notices/{public}/modifica", 403)


def test_an_original_with_copies_is_cancelled_only_if_no_copy_has_left(shipping):
    office = shipping
    call = office.call
    original = final(office)
    first = save(office, original, subject(office))["notice_id"]
    second = save(office, original, subject(office, tax_code=OTHER_CF))["notice_id"]
    cancelled = call("POST", f"/notices/{second}/cancel", json=WHY)
    assert cancelled["status"] == "cancelled"
    statuses = {row["id"]: row["status"] for row in call("GET", "/notices")["items"]}
    assert statuses == {original: "final", first: "final", second: "cancelled"}
    # The cancelled copy cannot come back for the same recipient.
    heir = cancelled["recipient_subject_id"]
    assert "Esiste già una copia" in save(office, original, heir, 409)["detail"]

    call("PUT", f"/notices/{first}/protocol", json={"reference": "3/2026"})
    with office.session() as db:
        item(db, first, "address_pending")
    detail = call("POST", f"/notices/{original}/cancel", 409, json=WHY)["detail"]
    assert detail.startswith("Copia per Verdi Luigi:") and "lotto Poste" in detail
    with office.session() as db:
        row = db.scalar(select(PosteDispatchItem))
        row.status = "cancelled"
        db.commit()
    result = call("POST", f"/notices/{original}/cancel", json=WHY)
    assert result["status"] == "cancelled"
    assert {row["status"] for row in call("GET", "/notices")["items"]} == {"cancelled"}


def test_copies_ship_under_their_own_name_and_the_original_is_retired(shipping):
    office = shipping
    call = office.call
    original = final(office)
    with office.session() as db:
        db.get(ScarichiPayer, (2024, PERSON)).second_address = "Piazza Due 2"
        db.commit()
        pending = item(db, original, "draft_created").id
    saved = save(office, original, subject(office))
    assert saved["original_poste_pending"] is True
    copy_id = saved["notice_id"]
    call("PUT", f"/notices/{copy_id}/protocol", json={"reference": "4/2026"})
    lot = {"notice_ids": [copy_id]}
    assert "Attendi la rimozione" in call("POST", "/poste/lots", 409, json=lot)["detail"]
    with office.session() as db:
        row = db.get(PosteDispatchItem, pending)
        assert row.status == "cancel_requested"
        jobs = db.scalars(select(PostaOnlineRegisteredMailSyncJob)).all()
        assert [job.mode for job in jobs] == ["poste_dispatch_delete"]
        row.status = "cancelled"
        db.commit()
    detail = call("POST", "/poste/lots", 409, json={"notice_ids": [original]})["detail"]
    assert "sostituito dalle copie" in detail
    second = {"notice_ids": [copy_id], "addresses": "second"}
    assert "nessun secondo indirizzo" in call("POST", "/poste/lots", 409, json=second)["detail"]
    shipped = call("POST", "/poste/lots", 200, json={**lot, "addresses": "both"})
    [letter] = shipped["items"]
    with office.session() as db:
        notice = db.get(ScarichiNotice, UUID(copy_id))
        expected = poste.recipients.heir_shipment_name(
            notice.notice_number, poste.recipient(db, notice)
        )
        row = db.scalar(select(PosteDispatchItem).where(PosteDispatchItem.id == UUID(letter["id"])))
        assert row.shipment_name == row.active_key == expected.replace("GAIA ", "GAIA SCARICHI ")
        assert row.active_source_key == f"scarichi:{expected.removeprefix('GAIA ')}"
        assert poste.original_pending(db, notice) is False


@pytest.mark.parametrize(
    ("status", "outcome"),
    [("address_pending", "cancelled"), ("draft_uncertain", None)],
)
def test_unsent_letters_of_the_original_are_cancelled_or_refuse(shipping, status, outcome):
    office = shipping
    original = final(office)
    with office.session() as db:
        pending = item(db, original, status).id
    heir = subject(office)
    if outcome is None:
        assert "esito" in save(office, original, heir, 409)["detail"]
        return
    assert save(office, original, heir)["original_poste_pending"] is False
    with office.session() as db:
        assert db.get(PosteDispatchItem, pending).status == outcome


def test_deceased_on_a_final_notice_suggests_the_recipient_change(office):
    original = final(office)
    taxpayer = subject(office, tax_code=PERSON, pec=None)
    with office.session() as db:
        db.get(AnagraficaPerson, UUID(taxpayer)).data_decesso = date(2025, 1, 1)
        db.get(ScarichiPayer, (2024, PERSON)).subject_id = UUID(taxpayer)
        db.commit()
    checks = {row["code"]: row for row in notice_row(office, original)["review"]["checks"]}
    assert "(Modifica destinatario)" in checks["deceased"]["message"]


def test_a_concurrent_copy_is_rejected_by_the_database(office, monkeypatch):
    original = final(office)
    heir = subject(office)
    save(office, original, heir)
    fixed = uuid4()
    monkeypatch.setattr(recipient_copies, "copy_id", lambda *_: fixed)
    assert "altro operatore" in save(office, original, heir, 409)["detail"]
    with office.session() as db:
        copies = db.scalars(select(ScarichiNotice).where(ScarichiNotice.copy_of_id.is_not(None)))
        assert len(copies.all()) == 1
        frozen = db.scalars(select(ScarichiNoticeAttachment)).all()
        assert len(frozen) == 4


def test_locked_rows_answer_409_and_other_database_errors_propagate(office, monkeypatch):
    original = final(office, files=False, protocol=False)
    heir = subject(office)

    def busy(code):
        def fail(*_args, **_kwargs):
            raise OperationalError("SELECT 1", {}, SimpleNamespace(sqlstate=code))

        return fail

    monkeypatch.setattr(recipient_copies, "save", busy("55P03"))
    assert "in corso" in save(office, original, heir, 409, digest="0" * 64)["detail"]
    monkeypatch.setattr(recipient_copies, "save", busy("XX000"))
    with pytest.raises(OperationalError):
        save(office, original, heir, digest="0" * 64)


def test_downgrade_is_refused_once_a_copy_exists(office, engine):
    original = final(office, files=False, protocol=False)
    save(office, original, subject(office))
    folder = str(Path(__file__).parents[3] / "alembic" / "versions")
    migration = load_python_file(folder, "20261214_1700_scarichi_recipient_copies.py")
    with engine.begin() as connection:
        with Operations.context(MigrationContext.configure(connection)):
            with pytest.raises(RuntimeError, match="downgrade rifiutato"):
                migration.downgrade()


def test_a_render_stamped_with_its_own_time_still_saves(office, monkeypatch):
    """Chromium writes the creation time and node ids into each PDF: no two renders match."""
    renders = iter(range(1000))
    monkeypatch.setattr(
        recipient_copies.document, "render", lambda *_: f"%PDF render {next(renders)}".encode()
    )
    original = final(office)
    heir = subject(office)
    first = preview(office, original, heir)
    second = preview(office, original, heir)
    assert first.content != second.content
    assert first.headers["X-Notice-SHA256"] == second.headers["X-Notice-SHA256"]
    saved = save(office, original, heir, digest=first.headers["X-Notice-SHA256"])
    again = save(office, original, heir, digest=second.headers["X-Notice-SHA256"])
    assert again["notice_id"] == saved["notice_id"]
    with office.session() as db:
        copy = db.get(ScarichiNotice, UUID(saved["notice_id"]))
        assert copy.pdf.startswith(b"%PDF render") and copy.sha256 == sha256(copy.pdf).hexdigest()
    stale = save(office, original, heir, 409, digest="0" * 64)
    assert stale["detail"] == "Esiste già una copia di questo avviso per il destinatario"


def test_changed_data_after_the_preview_refuse_the_copy(office):
    original = final(office)
    heir = subject(office)
    stale = save(office, original, heir, 409, digest="0" * 64)
    assert stale["detail"] == "Dati o PDF aggiornati: genera una nuova anteprima"

