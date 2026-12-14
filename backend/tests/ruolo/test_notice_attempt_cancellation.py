"""Cancellation of a wrongly recorded shipment in the notice register."""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from alembic.util import load_python_file
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError, IntegrityError

from app.modules.ruolo.models import RuoloTributiRegisteredMail
from app.modules.ruolo.notice_register_models import (
    NoticeAttempt,
    NoticeAudit,
    NoticeDocument,
    NoticeEvidence,
    NoticeNotification,
    NoticePosition,
    active_attempt,
)
from app.modules.ruolo.notice_register_schemas import EvidenceInput, OperatorChange
from app.modules.ruolo.services import notice_attempt_cancellation as cancellation
from app.modules.ruolo.services import notice_attempts, notice_register
from app.modules.ruolo.services.notice_eligibility import NoticeEligibility
from app.modules.ruolo.services.registered_mail_association import (
    _clear_cumulative_register,
    _sync_cumulative_register,
)
from app.modules.ruolo.services.registered_mail_category import _conflicts
from app.scripts import cancel_notice_attempts as script

from .test_notice_import import api_engine as api_engine
from .test_notice_register_api import URL, _create, _detail, _headers, _request
from .test_notice_register_api import api as api

REASON = "Raccomandata dell'Ufficio Riordino fondiario, non un sollecito"
MIGRATIONS = Path(__file__).resolve().parents[2] / "alembic" / "versions"


def _change(version, actor=1, reason=REASON):
    return OperatorChange(actor_id=actor, reason=reason, expected_version=version)


def _mail(db, tracking="RIORDINO-1"):
    mail = RuoloTributiRegisteredMail(
        id=uuid4(),
        source_shipment_id=str(uuid4()),
        recipient_index=0,
        tracking_number=tracking,
        status_label="Servizio erogato",
        raw_payload_json={},
    )
    db.add(mail)
    db.flush()
    return mail


def _attempt(db, document_id, mail=None, **values):
    attempt = NoticeAttempt(
        id=uuid4(),
        document_id=document_id,
        source_system=values.pop("source_system", "posta_online"),
        source_key=str(uuid4()),
        channel="raccomandata",
        tracking_code=mail.tracking_number if mail else None,
        sent_at=datetime(2024, 7, 10, tzinfo=UTC),
        registered_mail_id=mail.id if mail else None,
        **values,
    )
    db.add(attempt)
    db.flush()
    return attempt


def _evidence(db, attempt, kind="cartolina_ar"):
    evidence = NoticeEvidence(
        id=uuid4(),
        document_id=attempt.document_id,
        attempt_id=attempt.id,
        source_system="manual",
        source_key=str(uuid4()),
        kind=kind,
        reference="Cartolina 42",
        original_json={},
    )
    db.add(evidence)
    db.flush()
    return evidence


def _seed(api, *, state="da_verificare", perfected_on_attempt=False, with_mail=True):
    doc = UUID(_create(api))
    with api.session() as db:
        mail = _mail(db) if with_mail else None
        attempt = _attempt(db, doc, mail)
        evidence = _evidence(db, attempt)
        notification = db.get(NoticeNotification, doc)
        notification.state = state
        if perfected_on_attempt:
            notification.notified_on = datetime(2024, 7, 20).date()
            notification.evidence_id = evidence.id
        elif state == "tentativo_senza_notifica":
            notification.evidence_id = evidence.id
        db.commit()
        return SimpleNamespace(
            doc=doc,
            attempt=attempt.id,
            evidence=evidence.id,
            mail=mail.id if mail else None,
        )


def _cancel(api, seed, version=1, **data):
    return api.client.post(
        f"{URL}/{seed.doc}/invii/{seed.attempt}/annulla",
        json=_request({"confirmed": True, **data}, version),
    )


def test_cancel_marks_the_row_audits_and_keeps_evidence(api):
    seed = _seed(api, state="tentativo_senza_notifica")
    response = _cancel(api, seed)
    assert response.status_code == 200, response.text
    assert response.json() == {
        "document_id": str(seed.doc),
        "version": 2,
        "resource_id": str(seed.attempt),
    }
    with api.session() as db:
        attempt = db.get(NoticeAttempt, seed.attempt)
        assert attempt.cancelled_at is not None and attempt.cancelled_by == 1
        assert attempt.cancellation_reason == "Verifica fascicolo cartaceo"
        assert attempt.registered_mail_id == seed.mail and attempt.tracking_code == "RIORDINO-1"
        assert db.get(NoticeEvidence, seed.evidence).attempt_id == seed.attempt
        notification = db.get(NoticeNotification, seed.doc)
        assert (notification.state, notification.evidence_id) == ("da_verificare", None)
        audit = db.scalar(
            select(NoticeAudit).where(NoticeAudit.document_id == seed.doc, NoticeAudit.version == 2)
        )
        assert (audit.action, audit.version, audit.actor_id) == ("cancel_attempt", 2, 1)
        assert audit.before_json["attempt"]["cancelled_at"] is None
        assert audit.before_json["notification"]["state"] == "tentativo_senza_notifica"
        assert audit.after_json["attempt"]["cancelled_by"] == 1
        assert audit.after_json["evidence_ids"] == [str(seed.evidence)]
    attempts = api.client.get(f"{URL}/{seed.doc}/invii").json()["items"]
    assert attempts[0]["cancelled_by"] == 1
    assert attempts[0]["cancelled_by_name"] == "register-1"
    assert attempts[0]["cancellation_reason"] == "Verifica fascicolo cartaceo"
    evidence = api.client.get(f"{URL}/{seed.doc}/evidenze").json()["items"]
    assert evidence[0]["attempt_cancelled"] is True
    assert _detail(api, seed.doc)["notification_state"] == "da_verificare"


def test_cancel_requires_reason_confirmation_and_manager(api):
    seed = _seed(api)
    blank = _request({"confirmed": True})
    blank["reason"] = "  "
    path = f"{URL}/{seed.doc}/invii/{seed.attempt}/annulla"
    assert api.client.post(path, json=blank).status_code == 422
    assert _cancel(api, seed, confirmed=False).status_code == 422
    viewer = api.client.post(path, json=_request({"confirmed": True}), headers=_headers(2))
    assert viewer.status_code == 403
    assert _cancel(api, seed).status_code == 200
    again = _cancel(api, seed, version=2)
    assert again.status_code == 422 and again.json()["detail"] == "Spedizione gia annullata"


def test_cancel_refusals_are_clear_and_atomic(api):
    seed = _seed(api, state="perfezionata", perfected_on_attempt=True)
    response = _cancel(api, seed)
    assert response.status_code == 422
    assert "rivedere prima la notifica" in response.json()["detail"]
    assert _cancel(api, seed, version=2).status_code == 409
    other = UUID(_create(api))
    missing = api.client.post(
        f"{URL}/{other}/invii/{seed.attempt}/annulla", json=_request({"confirmed": True})
    )
    assert missing.status_code == 404
    with api.session() as db:
        assert db.get(NoticeAttempt, seed.attempt).cancelled_at is None
        assert db.get(NoticeDocument, seed.doc).version == 1


def test_perfected_notification_on_other_evidence_is_kept(api):
    seed = _seed(api, with_mail=False)
    with api.session() as db:
        independent = NoticeEvidence(
            id=uuid4(),
            document_id=seed.doc,
            source_system="manual",
            source_key=str(uuid4()),
            kind="relata",
            reference="Relata del messo",
            original_json={},
        )
        db.add(independent)
        db.flush()
        notification = db.get(NoticeNotification, seed.doc)
        notification.state = "perfezionata"
        notification.notified_on = datetime(2024, 7, 20).date()
        notification.evidence_id = independent.id
        db.commit()
    assert _cancel(api, seed).status_code == 200
    with api.session() as db:
        assert db.get(NoticeNotification, seed.doc).state == "perfezionata"


@pytest.mark.parametrize("state", ["nessuna_evidenza", "da_verificare"])
def test_unrelated_assessment_is_not_reset(api, state):
    seed = _seed(api, state=state)
    assert _cancel(api, seed).status_code == 200
    with api.session() as db:
        assert db.get(NoticeNotification, seed.doc).state == state


def test_refusal_reasons(api):
    seed = _seed(api)
    with api.session() as db:
        assert cancellation.refusal(db, None) == "Tentativo non trovato"
        target = db.get(NoticeDocument, UUID(_create(api)))
        document = db.get(NoticeDocument, seed.doc)
        document.reconciled_into_id = target.id
        db.flush()
        assert "riconciliato" in cancellation.refusal(db, db.get(NoticeAttempt, seed.attempt))
        db.rollback()
    assert _cancel(api, seed).status_code == 200
    with api.session() as db:
        refusal = cancellation.refusal(db, db.get(NoticeAttempt, seed.attempt))
        assert refusal == "Spedizione gia annullata"


def test_cancelled_attempt_no_longer_counts_anywhere(api):
    seed = _seed(api)
    with api.session() as db:
        mail = db.get(RuoloTributiRegisteredMail, seed.mail)
        assert _conflicts(db, [mail], "riordino_fondiario") == {
            str(mail.id): "collegata a un sollecito nel Registro"
        }
        checker = NoticeEligibility(db)
        notification = db.get(NoticeNotification, seed.doc)
        document = db.get(NoticeDocument, seed.doc)
        assert "invii_non_chiariti" in checker._notification_reasons(document, notification)
    assert _cancel(api, seed).status_code == 200
    with api.session() as db:
        mail = db.get(RuoloTributiRegisteredMail, seed.mail)
        assert _conflicts(db, [mail], "riordino_fondiario") == {}
        document = db.get(NoticeDocument, seed.doc)
        notification = db.get(NoticeNotification, seed.doc)
        reasons = NoticeEligibility(db)._notification_reasons(document, notification)
        assert "invii_non_chiariti" not in reasons
        assert db.scalar(select(NoticeAttempt.id).where(active_attempt())) is None
        # The registered mail is free for a correct record; two active ones are not.
        replacement = _attempt(db, seed.doc, mail, source_system="manual")
        with pytest.raises(IntegrityError), db.begin_nested():
            _attempt(db, seed.doc, mail, source_system="manual")
        assert replacement.registered_mail_id == mail.id


def test_cancelled_attempt_accepts_no_new_evidence_nor_blocks_duplicates(api):
    seed = _seed(api)
    assert _cancel(api, seed).status_code == 200
    with api.session() as db:
        evidence = EvidenceInput(
            source_system="manual",
            source_key=str(uuid4()),
            kind="cartolina_ar",
            reference="Cartolina",
            original_json={},
            attempt_id=seed.attempt,
        )
        with pytest.raises(ValueError, match="spedizione annullata"):
            notice_register.record_evidence(db, seed.doc, evidence, _change(2))
        payload = SimpleNamespace(channel="posta", tracking_code="RIORDINO-1", sent_at=None)
        notice_attempts._reject_duplicate(db, seed.doc, payload)


def test_association_ignores_cancelled_attempts(api):
    seed = _seed(api)
    assert _cancel(api, seed).status_code == 200
    with api.session() as db:
        mail = db.get(RuoloTributiRegisteredMail, seed.mail)
        _clear_cumulative_register(db, mail=mail, updated_by=1)
        assert db.get(NoticeDocument, seed.doc).version == 2
        document = db.get(NoticeDocument, seed.doc)
        document.source_system = "posta_online"
        document.source_key = f"{mail.source_shipment_id}:{mail.recipient_index}"
        db.flush()
        with pytest.raises(ValueError, match="spedizione annullata"):
            _sync_cumulative_register(db, mail=mail, avvisi=[], updated_by=1)


def test_bulk_dry_run_writes_nothing_and_apply_is_all_or_nothing(api):
    first, second = _seed(api), _seed(api)
    perfected = _seed(api, state="perfezionata", perfected_on_attempt=True)
    ids = [first.attempt, second.attempt, first.attempt]
    with api.session() as db:
        report = cancellation.cancel_attempts(db, ids, reason=REASON, actor_id=1, apply=False)
        assert report == {
            "requested": 2,
            "cancellable": 2,
            "refused": {},
            "documents": 2,
            "applied": False,
        }
        assert db.scalar(select(NoticeAttempt.id).where(~active_attempt())) is None
        missing = uuid4()
        blocked = cancellation.cancel_attempts(
            db, [first.attempt, perfected.attempt, missing], reason=REASON, actor_id=1, apply=True
        )
        assert blocked["applied"] is False and blocked["cancellable"] == 1
        assert set(blocked["refused"]) == {str(perfected.attempt), str(missing)}
        assert db.scalar(select(NoticeAttempt.id).where(~active_attempt())) is None
        done = cancellation.cancel_attempts(db, ids, reason=REASON, actor_id=1, apply=True)
        assert done["applied"] is True
        db.commit()
    with api.session() as db:
        for seed in (first, second):
            attempt = db.get(NoticeAttempt, seed.attempt)
            assert attempt.cancellation_reason == REASON
            assert db.get(NoticeDocument, seed.doc).version == 2


def test_bulk_handles_several_attempts_of_one_document(api):
    seed = _seed(api)
    with api.session() as db:
        other = _attempt(db, seed.doc, _mail(db, "RIORDINO-2"))
        db.commit()
        report = cancellation.cancel_attempts(
            db, [seed.attempt, other.id], reason=REASON, actor_id=1, apply=True
        )
        assert report["applied"] and report["documents"] == 1
        assert db.get(NoticeDocument, seed.doc).version == 3


def test_script_dry_run_confirmation_and_apply(api, tmp_path, monkeypatch, capsys):
    seed = _seed(api)
    ids = tmp_path / "ids.txt"
    ids.write_text(f"# prova\n{seed.attempt}  # riordino\n\n", "utf-8")
    assert script.read_ids(ids) == [seed.attempt]
    monkeypatch.setattr(script, "SessionLocal", api.session)
    assert script.main([str(ids), "--reason", REASON, "--actor-id", "1"]) == 0
    assert "PROVA" in capsys.readouterr().out
    assert (
        script.main([str(ids), "--reason", REASON, "--actor-id", "1", "--apply", "--expected", "2"])
        == 1
    )
    assert "Attesi 2 annulli" in capsys.readouterr().out
    with pytest.raises(SystemExit):
        script.main([str(ids), "--reason", REASON, "--actor-id", "1", "--apply"])
    with api.session() as db:
        assert db.get(NoticeAttempt, seed.attempt).cancelled_at is None
    code = script.main(
        [str(ids), "--reason", REASON, "--actor-id", "1", "--apply", "--expected", "1"]
    )
    assert code == 0 and "APPLICATO" in capsys.readouterr().out
    with api.session() as db:
        assert db.get(NoticeAttempt, seed.attempt).cancellation_reason == REASON
    assert (
        script.main([str(ids), "--reason", REASON, "--actor-id", "1", "--apply", "--expected", "1"])
        == 1
    )
    assert "Spedizione gia annullata" in capsys.readouterr().out


def test_database_requires_a_complete_cancellation(api):
    seed = _seed(api)
    with api.session() as db:
        attempt = db.get(NoticeAttempt, seed.attempt)
        with pytest.raises(IntegrityError), db.begin_nested():
            attempt.cancelled_at = datetime.now(UTC)
            db.flush()


def test_postgresql_keeps_a_cancelled_attempt_immutable(api):
    seed = _seed(api)
    with api.session() as db:
        if db.bind.dialect.name != "postgresql":
            pytest.skip("Trigger solo PostgreSQL")
        migration = load_python_file(
            str(MIGRATIONS), "20261214_1500_notice_attempt_cancellation.py"
        )
        db.execute(text(migration._IMMUTABLE))
        attempt = db.get(NoticeAttempt, seed.attempt)
        attempt.cancelled_at, attempt.cancelled_by = datetime.now(UTC), 1
        attempt.cancellation_reason = REASON
        attempt.tracking_code = "ANCORA-MODIFICABILE"
        db.flush()
        for field, value in (("cancellation_reason", "altro"), ("tracking_code", "X")):
            with pytest.raises(DBAPIError), db.begin_nested():
                setattr(attempt, field, value)
                db.flush()


def test_migration_guard_ignores_cancelled_postal_attempts():
    migration = load_python_file(str(MIGRATIONS), "20261214_1500_notice_attempt_cancellation.py")
    assert migration.down_revision == "20261214_1100"
    guard = migration.guard()
    assert "AND a.registered_mail_id IS NOT NULL AND a.cancelled_at IS NULL)" in guard
    original = migration._previous().guard()
    assert guard.replace(" AND a.cancelled_at IS NULL", "") == original


def test_migration_rejects_unknown_guard(monkeypatch):
    migration = load_python_file(str(MIGRATIONS), "20261214_1500_notice_attempt_cancellation.py")
    monkeypatch.setattr(
        migration, "_previous", lambda: SimpleNamespace(guard=lambda: "CREATE FUNCTION x")
    )
    with pytest.raises(RuntimeError):
        migration.guard()


def test_positions_are_untouched(api):
    doc = UUID(
        _create(
            api,
            positions=[{"tax_year": 2022, "source_namespace": "incass", "source_reference": "1"}],
        )
    )
    with api.session() as db:
        attempt = _attempt(db, doc, _mail(db, "RIORDINO-3")).id
        db.commit()
    response = api.client.post(
        f"{URL}/{doc}/invii/{attempt}/annulla", json=_request({"confirmed": True})
    )
    assert response.status_code == 200
    with api.session() as db:
        positions = db.scalars(select(NoticePosition).where(NoticePosition.document_id == doc))
        assert [item.source_reference for item in positions] == ["1"]


def test_script_runs_as_module(api, tmp_path, monkeypatch, capsys):
    import runpy
    import sys

    from app.core import database

    seed = _seed(api)
    ids = tmp_path / "ids.txt"
    ids.write_text(f"{seed.attempt}\n", "utf-8")
    monkeypatch.setattr(database, "SessionLocal", api.session)
    monkeypatch.setattr(sys, "argv", ["prog", str(ids), "--reason", REASON, "--actor-id", "1"])
    monkeypatch.delitem(sys.modules, "app.scripts.cancel_notice_attempts", raising=False)
    with pytest.raises(SystemExit) as exit_info:
        runpy.run_module("app.scripts.cancel_notice_attempts", run_name="__main__")
    assert exit_info.value.code == 0
    assert '"cancellable": 1' in capsys.readouterr().out


def test_script_alone_resolves_the_cancelled_by_foreign_key():
    # Fuori dai test l'app non è caricata: lo script da solo deve registrare application_users,
    # altrimenti il salvataggio dell'annullo fallisce con NoReferencedTableError (14/12/2026).
    import subprocess
    import sys
    from pathlib import Path

    code = (
        "import app.scripts.cancel_notice_attempts\n"
        "from app.core.database import Base\n"
        "column = Base.metadata.tables['ruolo_notice_attempts'].c.cancelled_by\n"
        "print(next(iter(column.foreign_keys)).column.table.name)\n"
    )
    backend = Path(__file__).resolve().parents[2]
    result = subprocess.run(
        [sys.executable, "-c", code], cwd=backend, capture_output=True, text=True, check=False
    )
    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == "application_users"
