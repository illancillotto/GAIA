"""Transports for the isolated email rehearsal, driven by the GAIA worker."""

import re
from email import policy
from email.parser import BytesParser
from pathlib import Path
from uuid import UUID

from sqlalchemy import select
from trial_settings import BATCH, CHANNEL, DATABASE, PREFIX, SENDER

import app.db.base  # noqa: F401 -- register related database models
from app.core.database import SessionLocal, engine
from app.modules.communications.models import CommunicationMessage
from app.modules.communications.receipt_parser import parse
from app.modules.communications.transports import IMAPAdapter, SafeFailure, SMTPAdapter
from app.modules.communications.worker import Worker
from app.modules.ruolo.models import RuoloTributiReminderBatch, RuoloTributiReminderBatchItem


def require_email_trial():
    if (CHANNEL, engine.url.host, engine.url.database) != ("email", "db", DATABASE):
        raise RuntimeError("Database di collaudo email richiesto")


def checked_pdf(db, message):
    number = message.notice_number
    item = db.get(RuoloTributiReminderBatchItem, message.source_entity_id)
    if not re.fullmatch(PREFIX + r"[0-9]{8}", number) or item is None:
        raise SafeFailure("outside_email_trial")
    batch = db.get(RuoloTributiReminderBatch, item.batch_id)
    path = Path("/facsimili", number + ".pdf")
    if (
        batch.title,
        item.years_json,
        item.payload_json["notice_number"],
        item.generated_document_path,
    ) != (BATCH, [2021], number, str(path)):
        raise SafeFailure("outside_email_trial")
    return path


class TrialSMTP(SMTPAdapter):
    def send(self, account, recipient, content):
        mail = BytesParser(policy=policy.default).parsebytes(content)
        with SessionLocal() as db:
            message = db.get(CommunicationMessage, UUID(mail["X-GAIA-Communication-ID"]))
            if (
                account.channel,
                account.sender,
                message.channel,
                message.sender,
                message.account_id,
                recipient,
                str(mail["To"]),
                str(mail["Subject"]),
                message.purpose,
            ) != (
                "email",
                SENDER,
                "email",
                SENDER,
                account.id,
                message.recipient,
                message.recipient,
                message.subject,
                "courtesy",
            ):
                raise SafeFailure("outside_email_trial")
            if (
                not message.subject.startswith("[COLLAUDO GAIA]")
                or "collaudo" not in message.body.lower()
            ):
                raise SafeFailure("test_label_required")
            path = checked_pdf(db, message)
            parts = list(mail.iter_attachments())
            if len(parts) != 1 or parts[0].get_payload(decode=True) != path.read_bytes():
                raise SafeFailure("test_pdf_mismatch")
        super().send(account, recipient, content)


class TrialIMAP(IMAPAdapter):
    def fetch(self, account, validity, last_uid):
        # DSNs may reference the original ID in headers or in an attached status report.
        with SessionLocal() as db:
            pending = db.execute(
                select(CommunicationMessage.technical_id, CommunicationMessage.recipient).where(
                    CommunicationMessage.account_id == account.id,
                    CommunicationMessage.state.in_(("submitted", "uncertain")),
                )
            ).all()
        if not pending:
            return
        client = self.connect(account)
        try:
            if client.select("INBOX", readonly=True)[0] != "OK":
                raise SafeFailure("imap_inbox_unavailable", retryable=True)
            for identifier, recipient in pending:
                status, hits = client.uid("search", None, "TEXT", f'"{identifier}"')
                if status != "OK":
                    raise SafeFailure("imap_search_failed", retryable=True)
                for uid in hits[0].split():
                    raw = self._read(client, int(uid))
                    parsed = parse(raw, "email")
                    if (parsed.correlated_id, parsed.recipient) == (identifier, recipient.lower()):
                        yield validity, int(uid), raw
        finally:
            client.logout()


def main():
    import time

    require_email_trial()
    worker = Worker(SessionLocal, smtp=TrialSMTP(), imap=TrialIMAP())
    while True:
        worker.tick()
        time.sleep(4)


if __name__ == "__main__":
    main()
