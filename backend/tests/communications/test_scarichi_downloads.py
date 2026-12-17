"""ZIP downloads of Scarichi notices: the notice PDF and the files its PEC would carry.

Every value below is invented; nothing is sent and nothing is stored.
"""

import io
import re
import zipfile
from datetime import UTC, datetime
from types import SimpleNamespace
from uuid import UUID, uuid4

from sqlalchemy import select

from app.models.application_user import ApplicationUser
from app.models.section_permission import UserSectionPermission
from app.modules.communications import models
from app.modules.communications.policy import sha256
from app.modules.communications.receipt_details import PENDING_EVENT
from app.modules.ruolo.scarichi import downloads, package
from app.modules.ruolo.scarichi.models import ScarichiAttachment, ScarichiNotice

from . import test_scarichi_pec as base
from .test_scarichi_pec import TAX_CODE, TRIBUTI_ONLY, seed_notice
from .test_scarichi_pec_undelivered import sent

api = base.api  # The Scarichi fixture, requested by name.
VIEWER = 8
ALL = "/ruolo/scarichi/notices/documents.zip"


def _names(content):
    with zipfile.ZipFile(io.BytesIO(content)) as opened:
        return opened.namelist()


def _entries(content):
    with zipfile.ZipFile(io.BytesIO(content)) as opened:
        return {name: opened.read(name) for name in opened.namelist()}


def _draft(api):
    with api.session() as db:
        notice = seed_notice(db, status="draft", protocol=None, files=False)
        db.commit()
        return notice.id


def _viewer(api):
    """A user who can read the Scarichi pages but not approve: no PEC preview for him."""
    with api.session() as db:
        db.add(
            ApplicationUser(
                id=VIEWER,
                username="scarichi-lettore",
                email="scarichi-lettore@example.test",
                password_hash="unused",
                role="admin",
                module_ruolo=True,
                is_active=True,
            )
        )
        db.flush()
        db.add(UserSectionPermission(user_id=VIEWER, section_id=4, is_granted=False))
        db.commit()


def test_one_notice_zip_has_the_files_of_its_pec(api):
    response = api.call("GET", f"{api.notice_path}/documents.zip")
    with api.session() as db:
        notice = db.get(ScarichiNotice, api.notice_id)
        number, pdf = notice.notice_number, notice.pdf
    assert response.headers["content-type"] == "application/zip"
    assert response.headers["cache-control"] == "private, no-store"
    disposition = response.headers["content-disposition"]
    assert disposition == f'attachment; filename="avviso_{number}_{TAX_CODE}_Ente_Finto.zip"'
    entries = _entries(response.content)
    assert list(entries) == [
        f"avviso_scarichi_{number}.pdf",
        "01_Ente_Finto_dettaglio_aree.pdf",
        "02_Ente_Finto.pdf",
    ]
    assert entries[f"avviso_scarichi_{number}.pdf"] == pdf
    # The frozen files are the very ones of the ZIP of the PEC.
    pec = api.call("GET", f"{api.notice_path}/pec/preview/zip")
    assert {name: entries[name] for name in _names(pec.content)} == _entries(pec.content)
    # The same documents always give the same bytes.
    assert api.call("GET", f"{api.notice_path}/documents.zip").content == response.content


def test_a_draft_zip_uses_its_active_files_and_ignores_the_pec_budget(api, monkeypatch):
    notice_id = _draft(api)
    with api.session() as db:
        base._file(db, "other", "Nota aggiuntiva.pdf", 1)
        db.commit()
    monkeypatch.setattr(package, "PEC_BUDGET_BYTES", 10)
    path = f"/ruolo/scarichi/notices/{notice_id}"
    assert "oltre 70 MB" in api.call("GET", f"{path}/pec/preview", 409)["detail"]
    response = api.call("GET", f"{path}/documents.zip")
    assert f'filename="avviso_BOZZA_{TAX_CODE}_Ente_Finto.zip"' in response.headers["content-disposition"]
    assert _names(response.content) == [
        f"avviso_scarichi_BOZZA_{TAX_CODE}.pdf",
        "01_Ente_Finto.pdf",
        "02_Ente_Finto_dettaglio_aree.pdf",
        "03_Nota_aggiuntiva.pdf",
    ]


def test_one_notice_zip_refuses_cancelled_missing_and_unreadable_notices(api):
    _viewer(api)
    api.call("GET", f"{api.notice_path}/documents.zip", user=VIEWER)
    api.call("GET", f"{api.notice_path}/pec/preview/zip", 403, user=VIEWER)
    api.call("GET", f"{api.notice_path}/documents.zip", 403, user=TRIBUTI_ONLY)
    api.call("GET", f"/ruolo/scarichi/notices/{uuid4()}/documents.zip", 404)
    with api.session() as db:
        next(iter(db.scalars(select(ScarichiAttachment)))).content = b"%PDF-altro"
        db.commit()
    assert "alterato" in api.call("GET", f"{api.notice_path}/documents.zip", 409)["detail"]
    with api.session() as db:
        db.get(ScarichiNotice, api.notice_id).status = "cancelled"
        db.commit()
    refused = api.call("GET", f"{api.notice_path}/documents.zip", 409)
    assert refused["detail"] == "Avviso annullato: nessun documento da scaricare"


def test_every_notice_zip_has_one_folder_per_notice_without_cancellations(api, monkeypatch):
    monkeypatch.setattr(downloads, "CHUNK_BYTES", 64)
    first, second = _draft(api), _draft(api)
    with api.session() as db:
        cancelled = seed_notice(db, status="cancelled", protocol=None, files=False).id
        number = db.get(ScarichiNotice, api.notice_id).notice_number
        db.commit()
    ids = [str(key) for key in (api.notice_id, first, cancelled, second, first)]
    _viewer(api)
    response = api.call("POST", ALL, json={"ids": ids}, user=VIEWER)
    assert response.headers["content-type"] == "application/zip"
    assert response.headers["cache-control"] == "private, no-store"
    assert int(response.headers["content-length"]) == len(response.content)
    disposition = response.headers["content-disposition"]
    assert re.fullmatch(r'attachment; filename="avvisi_scarichi_\d{8}\.zip"', disposition)
    final, draft = f"{number}_Ente_Finto_{TAX_CODE}", f"BOZZA_Ente_Finto_{TAX_CODE}"
    assert _names(response.content) == [
        f"{final}/avviso_scarichi_{number}.pdf",
        f"{final}/01_Ente_Finto_dettaglio_aree.pdf",
        f"{final}/02_Ente_Finto.pdf",
        f"{draft}/avviso_scarichi_BOZZA_{TAX_CODE}.pdf",
        f"{draft}/01_Ente_Finto.pdf",
        f"{draft}/02_Ente_Finto_dettaglio_aree.pdf",
        f"{draft}_2/avviso_scarichi_BOZZA_{TAX_CODE}.pdf",
        f"{draft}_2/01_Ente_Finto.pdf",
        f"{draft}_2/02_Ente_Finto_dettaglio_aree.pdf",
    ]
    single = _entries(api.call("GET", f"{api.notice_path}/documents.zip").content)
    together = _entries(response.content)
    assert {name: together[f"{final}/{name}"] for name in single} == single
    assert api.call("POST", ALL, json={"ids": ids}).content == response.content


def test_every_notice_zip_refuses_empty_cancelled_missing_or_altered_lists(api):
    api.call("POST", ALL, 422, json={"ids": []})
    api.call("POST", ALL, 403, json={"ids": [str(api.notice_id)]}, user=TRIBUTI_ONLY)
    api.call("POST", ALL, 404, json={"ids": [str(api.notice_id), str(uuid4())]})
    with api.session() as db:
        cancelled = seed_notice(db, status="cancelled", protocol=None, files=False).id
        db.commit()
    refused = api.call("POST", ALL, 409, json={"ids": [str(cancelled)]})
    assert refused["detail"] == "Nessun avviso da scaricare: quelli scelti sono annullati"
    with api.session() as db:
        notice = db.get(ScarichiNotice, api.notice_id)
        notice.pdf, number = b"%PDF-altro", notice.notice_number
        db.commit()
    altered = api.call("POST", ALL, 409, json={"ids": [str(api.notice_id)]})
    assert altered["detail"].startswith(f"{number}_Ente_Finto_{TAX_CODE}: PDF dell'avviso")


def test_folder_names_are_safe_and_short():
    notice = SimpleNamespace(notice_number=None, name="Società «Lunga» " * 20, tax_code="X/1", copy_of_id=None)
    name = downloads.folder(notice)
    assert name.startswith("BOZZA_Societa_Lunga_Societa") and len(name) <= downloads.FOLDER_MAX
    assert re.fullmatch(r"[A-Za-z0-9_]+", name) and not name.endswith("_")


# The page names the files with the same rule: frontend/tests/unit/ruolo-scarichi-filenames.test.ts.
HOLDERS = {
    "THARROS AGRICOLA S.R.L.": "THARROS_AGRICOLA_S_R_L",
    "So.ge.a.or. srl": "So_ge_a_or_srl",
    "Società Àgricola": "Societa_Agricola",
    "Consorzio «Lungo» di bonifica dell'Oristanese e dintorni": "Consorzio_Lungo_di_bonifica_dell_Oristan",
    "": "",
}


def test_holder_names_are_safe_ascii_cut_to_forty_characters():
    assert {name: downloads.holder(name) for name in HOLDERS} == HOLDERS
    assert downloads.holder(None) == ""
    assert downloads.holder("A" * 39 + " B") == "A" * 39
    drafted = SimpleNamespace(notice_number=None, name="Società Àgricola", tax_code="X/1", copy_of_id=None)
    assert downloads.archive_name(drafted) == "avviso_BOZZA_X_1_Societa_Agricola.zip"
    unnamed = SimpleNamespace(notice_number="12/2026", name="«»", tax_code="80000000011", copy_of_id=None)
    assert downloads.archive_name(unnamed) == "avviso_12_2026_80000000011.zip"


def test_chunks_close_the_file_also_when_the_client_leaves():
    output = io.BytesIO(b"x" * (downloads.CHUNK_BYTES + 1))
    blocks = downloads.chunks(output)
    assert len(next(blocks)) == downloads.CHUNK_BYTES
    blocks.close()
    assert output.closed


def _archive_receipts(api, message_id):
    """Two receipts still to verify and one already correlated, in order of arrival."""
    with api.session() as db:
        message = db.get(models.CommunicationMessage, UUID(message_id))
        for position, (kind, matched) in enumerate(
            (("accepted", False), ("delivered", False), ("provider_notice", True)), start=1
        ):
            record = models.CommunicationReceipt(
                message_id=message.id if matched else None,
                account_id=message.account_id,
                kind=kind if matched else "unverified_pec",
                classification="matched" if matched else "unmatched",
                original=f"originale {kind}".encode(),
                sha256=sha256(kind.encode()),
                created_at=datetime(2026, 12, 16, 10, position, tzinfo=UTC),
            )
            db.add(record)
            db.flush()
            if not matched:
                detail = {"receipt_id": str(record.id), "receipt_kind": kind, "acquired_at": "2026-12-16T10:00:00+00:00"}
                db.add(models.CommunicationEvent(aggregate_id=message.id, kind=PENDING_EVENT, detail=detail))
        db.commit()


def test_the_zip_of_a_sent_notice_carries_the_signed_receipts(api, monkeypatch):
    before = _names(api.call("GET", f"{api.notice_path}/documents.zip").content)
    value = sent(api, monkeypatch)
    assert _names(api.call("GET", f"{api.notice_path}/documents.zip").content) == before
    _archive_receipts(api, value["id"])
    address = re.sub(r"[^a-zA-Z0-9]+", "_", value["recipient"])
    entries = _entries(api.call("GET", f"{api.notice_path}/documents.zip").content)
    expected = {
        f"ricevute/01_accettazione_{address}_da_verificare.eml": b"originale accepted",
        f"ricevute/02_avvenuta_consegna_{address}_da_verificare.eml": b"originale delivered",
        f"ricevute/03_rapporto_del_gestore_{address}.eml": b"originale provider_notice",
    }
    assert list(entries) == [*before, *expected]
    assert {name: entries[name] for name in expected} == expected
    together = _entries(api.call("POST", ALL, json={"ids": [str(api.notice_id)]}).content)
    assert {name.partition("/")[2]: content for name, content in together.items()} == entries
