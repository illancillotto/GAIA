"""One pass over a mailbox: new mail always, history only in the evening and after approval."""

import logging
from collections.abc import Callable
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from app.services.elaborazioni_credentials import decrypt_encrypted_secret

from . import imap, ingest, storage
from .errors import LoginRefused, PostaFailure
from .models import PostaFolder, PostaMailbox, PostaSkipped, now
from .settings import MAX_MESSAGE_BYTES, backfill_hours

CHECK_EVERY = timedelta(minutes=5)
HISTORY_BATCH = 300
MAX_LOGIN_FAILURES = 3
ROME = ZoneInfo("Europe/Rome")
logger = logging.getLogger(__name__)


class Stopped(Exception):
    """The mailbox was paused, or the worker is closing, between two messages."""


def in_backfill_hours(moment: datetime) -> bool:
    start, end = backfill_hours()
    hour = moment.astimezone(ROME).hour
    return start <= hour < end if start < end else hour >= start or hour < end


def run(db: Session, mailbox: PostaMailbox, alive: Callable[[], bool]) -> None:
    """Never raises for a mailbox problem: it is written on the mailbox and retried later."""
    identity = mailbox.id
    error, again = None, False
    try:
        again = _connected(db, mailbox, alive)
    except Stopped:
        db.rollback()
    except PostaFailure as exc:
        db.rollback()
        error = exc
    except Exception:
        logger.exception("Casella %s: errore imprevisto", identity)
        db.rollback()
        error = PostaFailure("Errore imprevisto di GAIA: avvisare il CED")
    mailbox = db.get(PostaMailbox, identity, populate_existing=True)
    _record(mailbox, error)
    mailbox.next_check_at = now() if again else now() + CHECK_EVERY
    db.commit()


def _record(mailbox: PostaMailbox, error: PostaFailure | None) -> None:
    mailbox.last_error = str(error)[:300] if error else None
    if not isinstance(error, LoginRefused):
        mailbox.login_failures = 0
        return
    mailbox.login_failures += 1
    if mailbox.login_failures >= MAX_LOGIN_FAILURES:
        mailbox.state = "bloccata"


def _connected(db: Session, mailbox: PostaMailbox, alive) -> bool:
    password = decrypt_encrypted_secret(mailbox.password_encrypted)
    with imap.connection(mailbox.imap_host, mailbox.username, password) as client:
        if mailbox.state == "misura":
            _measure(db, mailbox, client)
            return False
        storage.check_space()
        return _Pass(db, mailbox, client, alive).copy()


def _measure(db: Session, mailbox: PostaMailbox, client) -> None:
    messages = size = 0
    for folder in imap.folders(client):
        _, count = imap.open_folder(client, folder.wire)
        if count:
            found, weight = imap.measure(client)
            messages, size = messages + found, size + weight
    mailbox.measured_messages, mailbox.measured_bytes = messages, size
    mailbox.state = "da_confermare"
    db.commit()


class _Pass:
    def __init__(self, db, mailbox, client, alive):
        self.db, self.mailbox, self.client, self.alive = db, mailbox, client, alive
        self.history_left = HISTORY_BATCH if in_backfill_hours(now()) else 0

    def copy(self) -> bool:
        """True when more history can be downloaded right away."""
        failure = None
        folders = []
        for found in imap.folders(self.client):
            folder = self._folder(found)
            folders.append(folder)
            try:
                self._new(folder)
                self._history(folder)
            except PostaFailure as exc:
                # One broken folder must not stop the others.
                failure = PostaFailure(f"{folder.label}: {exc}")
        self.mailbox.backfill_done = all(
            folder.uidvalidity and folder.low_uid <= 1 for folder in folders
        )
        if failure:
            self.db.commit()
            raise failure
        self.mailbox.last_sync_at = now()
        self.db.commit()
        return in_backfill_hours(now()) and not self.mailbox.backfill_done

    def _folder(self, found: imap.Folder) -> PostaFolder:
        folder = self.db.scalar(
            select(PostaFolder).where(
                PostaFolder.mailbox_id == self.mailbox.id, PostaFolder.wire_name == found.wire
            )
        )
        if folder is None:
            folder = PostaFolder(
                mailbox_id=self.mailbox.id,
                wire_name=found.wire,
                label=found.label[:300],
                sent=found.sent,
                high_uid=0,
                low_uid=1,
            )
            self.db.add(folder)
        return folder

    def _new(self, folder: PostaFolder) -> None:
        validity, _ = imap.open_folder(self.client, folder.wire_name)
        if folder.uidvalidity != validity:
            # First visit, or renumbered by the provider: read it all again, known mail is skipped.
            folder.uidvalidity = validity
            folder.high_uid = imap.highest_uid(self.client)
            folder.low_uid = folder.high_uid + 1
            self.db.commit()
        for uid in imap.newer(self.client, folder.high_uid):
            self._one(folder, uid)
            folder.high_uid = uid
            self.db.commit()

    def _history(self, folder: PostaFolder) -> None:
        while self.history_left > 0 and folder.low_uid > 1:
            uids, start = imap.older(self.client, folder.low_uid)
            for uid in uids[: self.history_left]:
                self._one(folder, uid)
                folder.low_uid = uid
                self.db.commit()
            if len(uids) <= self.history_left:
                folder.low_uid = start
                self.db.commit()
            # An empty window also counts, so that sparse folders cannot hold the worker.
            self.history_left -= max(1, len(uids))

    def _one(self, folder: PostaFolder, uid: int) -> None:
        if not self.alive() or self.mailbox.state != "attiva":
            raise Stopped
        size = imap.size_of(self.client, uid)
        if size is None:  # Moved or removed by its owner in the meantime.
            return
        if size > MAX_MESSAGE_BYTES:
            self._skip(folder, uid, f"Messaggio troppo grande ({size // 1024**2} MB)")
            return
        try:
            raw = imap.fetch(self.client, uid)
        except PostaFailure as exc:
            self._skip(folder, uid, str(exc))
            return
        storage.check_space()
        try:
            with self.db.begin_nested():
                ingest.archive(self.db, self.mailbox, raw, label=folder.label, sent=folder.sent)
        except DBAPIError as exc:
            if exc.connection_invalidated:
                raise
            logger.exception("Messaggio %s non indicizzato", uid)
            self._skip(folder, uid, "Messaggio non indicizzabile")

    def _skip(self, folder: PostaFolder, uid: int, reason: str) -> None:
        known = select(PostaSkipped.id).where(
            PostaSkipped.folder_id == folder.id,
            PostaSkipped.uidvalidity == folder.uidvalidity,
            PostaSkipped.uid == uid,
        )
        if not self.db.scalar(known):
            self.db.add(
                PostaSkipped(
                    mailbox_id=self.mailbox.id,
                    folder_id=folder.id,
                    uidvalidity=folder.uidvalidity,
                    uid=uid,
                    reason=reason,
                )
            )
