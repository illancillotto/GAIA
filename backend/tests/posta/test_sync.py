"""Copying mailboxes: history, new mail, interruptions and the final deletion."""

import runpy
import signal
import threading
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, update
from sqlalchemy.exc import DataError, OperationalError

from app.modules.posta import ingest, models, parser, storage, sync, trash, worker

from .samples import certified, mail, pdf_with, receipt


def count(world, model=models.PostaMessage):
    return world.db.scalar(select(func.count()).select_from(model))


def test_measure_then_wait_for_approval(world, mailbox, copy):
    mailbox.state, mailbox.approved_at = "misura", None
    world.db.commit()
    world.server.put("INBOX", 1, b"x" * 10)
    world.server.put("INBOX", 2, b"x" * 5)
    assert copy() == {}
    assert (mailbox.state, mailbox.measured_messages, mailbox.measured_bytes) == (
        "da_confermare",
        2,
        15,
    )


def test_history_and_new_mail_are_copied_once(world, mailbox, copy):
    raw = certified(mail(files=[("istanza.pdf", pdf_with("Sanluri"))]))
    world.server.put("INBOX", 5, raw)
    world.server.put("INBOX", 9000, receipt("accettazione", "<due@pec.it>"))
    world.server.put(
        "INBOX.Inviata", 1, mail(subject="Risposta", message_id="<due@pec.it>").as_bytes()
    )
    found = copy()
    assert set(found) == {"Richiesta", "ACCETTAZIONE: Avviso", "Risposta"}
    assert (found["Richiesta"].direction, found["Richiesta"].kind) == ("in", "pec")
    assert (found["Risposta"].direction, found["Risposta"].kind) == ("out", "pec")
    assert "sanluri" in found["Richiesta"].search_text
    assert mailbox.backfill_done and mailbox.last_sync_at and not mailbox.last_error
    assert storage.load(mailbox.id, found["Richiesta"].sha256) == raw

    # The same content again, in the sent folder, plus one really new message.
    world.server.put("INBOX.Inviata", 2, raw)
    world.server.put("INBOX", 9001, mail(subject="Nuova", sender="ente@pec.it").as_bytes())
    found = copy()
    assert len(found) == 4
    assert found["Nuova"].direction == "out"


def test_renumbered_folder_is_read_again_without_duplicates(world, copy):
    world.server.put("INBOX", 5, mail().as_bytes())
    copy()
    world.server.uidvalidity["INBOX"] = 8
    world.server.folders["INBOX"][1].clear()
    world.server.put("INBOX", 1, mail().as_bytes())
    world.server.put("INBOX", 2, mail(subject="Altra").as_bytes())
    assert len(copy()) == 2


def test_history_waits_for_the_evening_but_new_mail_does_not(world, mailbox, copy, monkeypatch):
    monkeypatch.setattr(sync, "in_backfill_hours", lambda _: False)
    world.server.put("INBOX", 1, mail(subject="Vecchia").as_bytes())
    assert copy() == {}
    assert not mailbox.backfill_done
    world.server.put("INBOX", 2, mail(subject="Nuova").as_bytes())
    assert set(copy()) == {"Nuova"}


def test_history_goes_on_in_batches_from_the_most_recent(world, mailbox, copy, monkeypatch):
    monkeypatch.setattr(sync, "HISTORY_BATCH", 2)
    for uid in (1, 2, 3):
        world.server.put("INBOX", uid, mail(subject=f"n{uid}").as_bytes())
    assert set(copy()) == {"n2", "n3"}
    assert mailbox.next_check_at.replace(tzinfo=UTC) <= datetime.now(UTC)
    assert set(copy()) == {"n1", "n2", "n3"}


@pytest.mark.parametrize(
    ("hours", "hour", "expected"),
    [
        ("19-7", 20, True),
        ("19-7", 3, True),
        ("19-7", 12, False),
        ("1-5", 2, True),
        ("1-5", 9, False),
    ],
)
def test_backfill_hours(monkeypatch, hours, hour, expected):
    monkeypatch.setenv("POSTA_BACKFILL_HOURS", hours)
    moment = datetime(2026, 12, 7, hour, tzinfo=sync.ROME)
    assert sync.in_backfill_hours(moment) is expected


def test_wrong_password_stops_before_the_provider_locks_the_mailbox(world, mailbox, copy):
    world.server.password = "cambiata"
    for _ in range(2):
        copy()
        assert mailbox.state == "attiva"
    copy()
    assert mailbox.state == "bloccata"
    assert "password" in mailbox.last_error


def test_one_broken_folder_does_not_stop_the_others(world, mailbox, copy):
    world.server.put("INBOX.Inviata", 1, mail(subject="Inviata").as_bytes())
    world.server.folders = {"Rotta": ("", {}), **world.server.folders}
    world.server.refuse = {"EXAMINE Rotta"}
    assert set(copy()) == {"Inviata"}
    assert mailbox.last_error == "Rotta: Cartella non apribile"
    assert not mailbox.backfill_done and mailbox.last_sync_at is None


def test_messages_that_cannot_be_copied_are_reported(world, mailbox, copy, monkeypatch):
    monkeypatch.setattr(sync, "MAX_MESSAGE_BYTES", 1000)
    world.server.put("INBOX", 1, b"x" * 2000)
    world.server.put("INBOX", 2, mail(subject="Rifiutata").as_bytes())
    world.server.refuse = {"UID FETCH 2 (BODY"}
    assert copy() == {}
    reasons = {row.uid: row.reason for row in world.db.query(models.PostaSkipped)}
    assert reasons[1].startswith("Messaggio troppo grande")
    assert "non consegnato" in reasons[2]
    world.db.execute(update(models.PostaFolder).values(uidvalidity=None))
    world.db.commit()
    copy()
    assert count(world, models.PostaSkipped) == 2


def test_message_removed_meanwhile_is_ignored(world, copy, monkeypatch):
    world.server.put("INBOX", 1, mail().as_bytes())
    monkeypatch.setattr(sync.imap, "size_of", lambda *_: None)
    assert copy() == {}
    assert count(world, models.PostaSkipped) == 0


def test_database_refusal_skips_one_message_but_lost_connection_retries(
    world, mailbox, copy, monkeypatch
):
    world.server.put("INBOX", 1, mail().as_bytes())

    def refuse(*_, **__):
        raise DataError("insert", {}, Exception("valore"))

    original = ingest.archive
    monkeypatch.setattr(ingest, "archive", refuse)
    copy()
    assert world.db.scalar(select(models.PostaSkipped.reason)) == "Messaggio non indicizzabile"

    def lost(*_, **__):
        raise OperationalError("insert", {}, Exception("giù"), connection_invalidated=True)

    monkeypatch.setattr(ingest, "archive", lost)
    world.server.put("INBOX", 2, mail(subject="Dopo").as_bytes())
    copy()
    assert mailbox.last_error.startswith("Errore imprevisto")
    monkeypatch.setattr(ingest, "archive", original)
    assert set(copy()) == {"Dopo"}


def test_unreadable_message_is_archived_anyway(world, copy, monkeypatch):
    def broken(_):
        raise ValueError

    monkeypatch.setattr(parser, "parse", broken)
    world.server.put("INBOX", 1, b"spazzatura")
    (message,) = copy().values()
    assert not message.readable
    assert storage.load(message.mailbox_id, message.sha256) == b"spazzatura"


def test_pause_is_respected_between_messages(world, mailbox):
    world.server.put("INBOX", 1, mail().as_bytes())
    sync.run(world.db, mailbox, lambda: False)
    assert count(world) == 0
    assert mailbox.last_error is None


def test_final_deletion_after_thirty_days_and_never_downloaded_again(world, mailbox, copy):
    world.server.put("INBOX", 1, mail(files=[("a.pdf", b"x")]).as_bytes())
    (message,) = copy().values()
    trash.discard(message, world.users["capo"].id, "Doppione")
    world.db.commit()
    assert trash.purge_expired(world.db) == 0
    message.purge_after = datetime.now(UTC) - timedelta(seconds=1)
    world.db.commit()
    path = storage.path_of(mailbox.id, message.sha256)
    assert path.exists()
    assert trash.purge_expired(world.db) == 1
    assert not path.exists()
    assert (message.subject, message.search_text, message.delete_reason) == ("", "", "Doppione")
    assert count(world, models.PostaAttachment) == 0
    world.server.uidvalidity["INBOX"] = 99
    copy()
    assert count(world) == 1
    assert trash.purge_expired(world.db) == 0


def test_worker_serves_due_mailboxes_and_survives_failures(world, mailbox, monkeypatch, caplog):
    world.server.put("INBOX", 1, mail().as_bytes())
    stop = threading.Event()
    process = worker.Worker(world.sessions, stop)
    process.tick()
    assert count(world) == 1

    world.db.execute(update(models.PostaMailbox).values(next_check_at=models.now()))
    world.db.commit()
    monkeypatch.setattr(sync, "run", lambda *_: 1 / 0)
    process.tick()
    assert "passaggio interrotto" in caplog.text

    monkeypatch.setattr(process, "alive", lambda: False)
    process.tick()

    def broken():
        stop.set()
        raise RuntimeError

    monkeypatch.setattr(process, "tick", broken)
    process.run()
    assert "ciclo non riuscito" in caplog.text


def test_worker_process_stops_on_signal(monkeypatch, world):
    handlers = {}
    monkeypatch.setattr(signal, "signal", lambda name, handler: handlers.setdefault(name, handler))
    monkeypatch.setattr("app.core.database.SessionLocal", world.sessions)
    monkeypatch.setattr(
        threading.Event, "wait", lambda self, timeout=None: handlers[signal.SIGTERM]()
    )
    runpy.run_module("app.modules.posta.worker", run_name="__main__")
    assert set(handlers) == {signal.SIGTERM, signal.SIGINT}
