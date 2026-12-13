import os
import subprocess
from pathlib import Path
from unittest.mock import patch
from uuid import UUID

import pytest

from app.modules.communications import eligibility_override, models, pdf_access, ruolo_source
from app.modules.communications.policy import Conflict
from app.modules.communications.worker import Worker

from .conftest import approved
from .test_worker_receipts import FakeSMTP, queued


def test_new_private_pdf_grants_only_traversal_and_read(tmp_path, monkeypatch):
    folder = tmp_path / "archivio"
    folder.mkdir(mode=0o700)
    pdf = folder / "avviso.pdf"
    pdf.write_bytes(b"%PDF")
    pdf.chmod(0o600)
    unrelated = folder / "altra-pratica"
    unrelated.touch(mode=0o600)

    def effective_access(command):
        path = command[-1]
        if path == tmp_path:
            return True
        rights = "--x" if path == folder else "r--"
        acl = subprocess.check_output(["getfacl", "-cpn", path], text=True)
        return f"user:10001:{rights}" in acl

    monkeypatch.setattr(pdf_access, "_probe", effective_access)
    pdf_access.ensure_worker_access(pdf, tmp_path)
    with patch.object(pdf_access, "_grant", side_effect=AssertionError("ACL riscritta")):
        pdf_access.ensure_worker_access(pdf, tmp_path)
    assert os.getxattr(folder, "system.posix_acl_access")
    assert "system.posix_acl_access" not in os.listxattr(unrelated)
    assert pdf.read_bytes() == b"%PDF"


def test_rejects_outside_archive_symlinks_hardlinks_and_non_pdf(tmp_path):
    root = tmp_path / "archive"
    root.mkdir()
    target = tmp_path / "other.pdf"
    target.touch(mode=0o600)
    for path in [target, root / ".." / "other.pdf", root / "not.pdf.txt"]:
        with pytest.raises(Conflict, match="fuori"):
            pdf_access.ensure_worker_access(path, root)
    link = root / "inside.pdf"
    link.symlink_to(target)
    with pytest.raises(pdf_access.PdfAccessError):
        pdf_access.ensure_worker_access(link, root)
    link.unlink()
    os.link(target, link)
    with pytest.raises(Conflict, match="collegamenti"):
        pdf_access.ensure_worker_access(link, root)
    assert "system.posix_acl_access" not in os.listxattr(target)


def test_refuses_to_unmask_unrelated_permissions(tmp_path, monkeypatch):
    pdf = tmp_path / "sample.pdf"
    pdf.touch(mode=0o600)
    subprocess.run(["setfacl", "-m", "u:10002:rw-,m::---", pdf], check=True)
    before = os.getxattr(pdf, "system.posix_acl_access")
    monkeypatch.setattr(pdf_access, "_probe", lambda args: args[-1] == tmp_path)
    with pytest.raises(Conflict, match="ACL preesistenti"):
        pdf_access.ensure_worker_access(pdf, tmp_path)
    assert os.getxattr(pdf, "system.posix_acl_access") == before


@pytest.mark.parametrize("failure", ["acl_unavailable", "acl_refused", "still_unreadable"])
def test_failed_provisioning_never_queues_the_approved_message(api, monkeypatch, failure):
    message = approved(api)
    with api.session() as db:
        pdf = Path(ruolo_source.source_item(db, api.source_id).generated_document_path)
    monkeypatch.setattr(
        eligibility_override.settings, "ruolo_reminder_storage_path", str(pdf.parent)
    )
    monkeypatch.setattr(eligibility_override.settings, "app_env", "production")
    monkeypatch.setattr(pdf_access, "_probe", lambda args: args[-1] == pdf.parent)
    if failure == "acl_unavailable":
        monkeypatch.setattr(subprocess, "check_output", lambda *a, **k: missing_tool())
    elif failure == "acl_refused":
        monkeypatch.setattr(subprocess, "run", lambda *a, **k: refused_tool())
    result = api.client.post(
        f"/communications/messages/{message['id']}/dispatch", json={"expected_version": 1}
    )
    assert result.status_code == 409
    assert ("Strumenti ACL" if failure == "acl_unavailable" else "permessi") in result.json()[
        "detail"
    ]
    assert api.client.get("/communications/register").json()["total"] == 0


def missing_tool():
    raise FileNotFoundError


def refused_tool():
    raise subprocess.CalledProcessError(1, "setfacl")


def test_probe_drops_groups_and_reports_inability_to_switch_user(monkeypatch):
    with patch.object(subprocess, "run", return_value=subprocess.CompletedProcess([], 0)) as run:
        assert pdf_access._probe(["/usr/bin/test", "-x", "/tmp"])
    assert run.call_args.kwargs["user"] == run.call_args.kwargs["group"] == 10001
    assert run.call_args.kwargs["extra_groups"] == []
    with patch.object(subprocess, "run", side_effect=PermissionError):
        with pytest.raises(Conflict, match="Verifica dei permessi"):
            pdf_access._probe(["/usr/bin/test", "-x", "/tmp"])


@pytest.mark.parametrize(
    "failure,code",
    [
        (PermissionError, "pdf_access_denied"),
        (FileNotFoundError, "pdf_missing"),
        (OSError, "pdf_unavailable"),
    ],
)
def test_worker_reports_source_failure_after_queue_without_smtp(api, monkeypatch, failure, code):
    message, job = queued(api)
    with api.session() as db:
        path = Path(ruolo_source.source_item(db, api.source_id).generated_document_path)
    read = Path.read_bytes

    def inaccessible(self):
        if self == path:
            raise failure("private filesystem detail")
        return read(self)

    monkeypatch.setattr(Path, "read_bytes", inaccessible)
    monkeypatch.setenv("COMMUNICATIONS_TRANSPORT_ENABLED", "true")
    smtp = FakeSMTP()
    assert Worker(api.session, smtp=smtp, test_mode=True)._claim_and_run(api.account_ids[0])
    assert smtp.sent == []
    row = api.client.get("/communications/register").json()["items"][0]
    assert (row["error_code"], row["state"], row["smtp_attempts"]) == (code, "failed", 0)
    with api.session() as db:
        assert db.get(models.CommunicationJob, job).error_code == code
        assert db.get(models.CommunicationMessage, UUID(message["id"])).technical_id is None


def test_remote_source_and_worker_verification_keep_their_own_reader(api, monkeypatch):
    message = approved(api)
    monkeypatch.setattr(eligibility_override.settings, "app_env", "production")
    with api.session() as db:
        value = db.get(models.CommunicationMessage, UUID(message["id"]))
        with patch.object(os, "geteuid", return_value=10001):
            assert (
                eligibility_override.verify_delivery_source(db, value, 1)[1].id == value.document_id
            )
        content = Path(
            ruolo_source.source_item(db, api.source_id).generated_document_path
        ).read_bytes()
        monkeypatch.setattr(ruolo_source.repo, "is_remote_reminder_document_path", lambda _: True)
        monkeypatch.setattr(ruolo_source.repo, "read_remote_reminder_document", lambda _: content)
        assert eligibility_override.verify_delivery_source(db, value, 1)[1].id == value.document_id


def test_directory_traversal_alone_can_restore_access(tmp_path, monkeypatch):
    folder = tmp_path / "private"
    folder.mkdir(mode=0o700)
    pdf = folder / "sample.pdf"
    pdf.touch(mode=0o644)
    monkeypatch.setattr(
        pdf_access,
        "_probe",
        lambda args: args[-1] == tmp_path or "system.posix_acl_access" in os.listxattr(folder),
    )
    pdf_access.ensure_worker_access(pdf, tmp_path)
    assert "system.posix_acl_access" not in os.listxattr(pdf)
