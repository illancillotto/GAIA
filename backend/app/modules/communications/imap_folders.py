"""IMAP mailbox discovery, exact sent copies and independent receipt folder cursors."""

import contextlib
import re
from dataclasses import dataclass

from .policy import sha256
from .transports import SafeFailure

_LIST = re.compile(rb'\(([^)]*)\)\s+(?:"([^"]*)"|NIL)\s+(.+)')
_SENT_NAMES = {b"sent", b"sent items", b"inviati", b"inviata", b"posta inviata"}
_RECEIPT_NAMES = {
    b"accettazione",
    b"accettazioni",
    b"consegna",
    b"consegne",
    b"ricevute",
    b"dsn",
    b"receipts",
}


@dataclass(frozen=True)
class Folder:
    wire: bytes
    leaf: bytes
    flags: frozenset


def _ok(reply, code):
    status, data = reply
    if status != "OK":
        raise SafeFailure(code)
    return data


def folders(client):
    result = []
    for line in _ok(client.list(), "imap_list_failed"):
        match = _LIST.fullmatch(line) if isinstance(line, bytes) else None
        if not match:
            continue
        flags, delimiter, wire = match.groups()
        flags = frozenset(flags.lower().split())
        if b"\\noselect" in flags:
            continue
        name = wire.strip(b'"').lower()
        leaf = name.rsplit(delimiter, 1)[-1] if delimiter else name
        result.append(Folder(wire, leaf, flags))
    return result


@contextlib.contextmanager
def connection(adapter, account):
    client = adapter.connect(account)
    try:
        yield client
    finally:
        with contextlib.suppress(Exception):
            client.logout()


def _sent_folder(client):
    available = folders(client)
    candidates = [f for f in available if b"\\sent" in f.flags]
    if not candidates:
        candidates = [f for f in available if f.leaf in _SENT_NAMES]
    if len(candidates) != 1:
        raise SafeFailure("imap_sent_folder_unavailable")
    return candidates[0].wire


def _search(client, *criteria):
    data = _ok(client.uid("search", None, *criteria), "imap_search_failed")
    return data[0].split()


def copy_sent(adapter, account, attempt):
    content = attempt.mime_content
    if sha256(content) != attempt.mime_sha256:
        raise SafeFailure("sent_snapshot_changed")
    with connection(adapter, account) as client:
        folder = _sent_folder(client)
        _ok(client.select(folder, readonly=True), "imap_sent_folder_unavailable")
        matches = _search(client, "HEADER", "Message-ID", attempt.technical_id)
        if matches:
            if not any(
                sha256(adapter._read(client, int(uid))) == attempt.mime_sha256 for uid in matches
            ):
                raise SafeFailure("imap_sent_copy_conflict")
        else:
            _ok(
                client.append(folder, r"(\Seen)", attempt.created_at, content), "imap_append_failed"
            )
    return folder.decode("ascii")


def receipt_folders(client):
    return [folder.wire for folder in folders(client) if folder.leaf in _RECEIPT_NAMES]


def folder_messages(adapter, client, folder, cursor, since):
    _ok(client.select(folder, readonly=True), "imap_receipt_folder_unavailable")
    _, values = client.response("UIDVALIDITY")
    if not values or not values[0] or not values[0].isdigit():
        raise SafeFailure("imap_uidvalidity_missing")
    validity = values[0].decode("ascii")
    start = cursor.get("uid", 0) + 1 if cursor.get("validity") == validity else 1
    ids = _search(client, "SINCE", since, "UID", f"{start}:*")
    for uid in sorted(int(value) for value in ids if int(value) >= start)[:50]:
        yield validity, uid, adapter._read(client, uid)
