"""Read-only IMAP. `ReadOnlyIMAP` is the only connection this module can open.

Every command goes through `_command`, which refuses anything outside a closed list: no
STORE, EXPUNGE, MOVE, COPY, APPEND, DELETE or SELECT (EXAMINE opens folders read-only), and
messages are fetched only with BODY.PEEK, so not even the "read" flag changes.
"""

import base64
import contextlib
import imaplib
import re
import ssl
from collections.abc import Iterator
from dataclasses import dataclass

from .errors import LoginRefused, PostaFailure

TIMEOUT = 60
UID_WINDOW = 5000
_COMMANDS = {"CAPABILITY", "LOGIN", "LIST", "EXAMINE", "LOGOUT"}
_FETCHES = {"(BODY.PEEK[])", "(RFC822.SIZE)"}
_LIST = re.compile(rb'\(([^)]*)\)\s+(?:"((?:\\.|[^"\\])*)"|NIL)\s+(.+)', re.S)
_SIZE = re.compile(rb"RFC822\.SIZE (\d+)")
_SENT = {"sent", "sent items", "sent messages", "inviata", "inviati", "posta inviata"}
_IGNORED = {"spam", "junk", "junk e-mail", "posta indesiderata", "drafts", "bozze"}


class ReadOnlyIMAP(imaplib.IMAP4_SSL):
    def _command(self, name, *args):
        if not is_read_only(name, args):
            raise RuntimeError(f"Comando IMAP non consentito: {name}")
        return super()._command(name, *args)


def is_read_only(name: str, args: tuple) -> bool:
    if name != "UID":
        return name in _COMMANDS
    if args[0] == "SEARCH":
        return True
    return args[0] == "FETCH" and args[2] in _FETCHES


@dataclass(frozen=True)
class Folder:
    wire: str
    label: str
    sent: bool


@contextlib.contextmanager
def connection(host: str, username: str, password: str) -> Iterator[ReadOnlyIMAP]:
    """Network problems become a PostaFailure; a wrong password becomes a LoginRefused."""
    try:
        client = ReadOnlyIMAP(host, 993, ssl_context=ssl.create_default_context(), timeout=TIMEOUT)
    except (OSError, imaplib.IMAP4.error) as exc:
        raise PostaFailure("Server di posta non raggiungibile") from exc
    try:
        _login(client, username, password)
        yield client
    except (OSError, imaplib.IMAP4.error) as exc:
        raise PostaFailure("Collegamento con il server di posta interrotto") from exc
    finally:
        with contextlib.suppress(OSError, imaplib.IMAP4.error):
            client.logout()


def _login(client, username, password):
    try:
        client.login(username, password)
    except imaplib.IMAP4.abort:
        raise
    except (imaplib.IMAP4.error, UnicodeEncodeError) as exc:
        raise LoginRefused("Utente o password non accettati dal server di posta") from exc


def _ok(reply, message):
    status, data = reply
    if status != "OK":
        raise PostaFailure(message)
    return data


def decode_name(wire: str) -> str:
    """IMAP folder names use a modified UTF-7."""

    def chunk(match):
        value = match.group(1)
        if not value:
            return "&"
        padded = value.replace(",", "/") + "=" * (-len(value) % 4)
        return base64.b64decode(padded).decode("utf-16-be", "replace")

    return re.sub(r"&([^-]*)-", chunk, wire)


def _folder(line) -> Folder | None:
    literal = isinstance(line, tuple)
    match = _LIST.fullmatch(line[0] if literal else line)
    if not match:
        raise PostaFailure("Elenco delle cartelle non leggibile")
    flags, separator, name = match.groups()
    if literal:
        wire = '"' + line[1].decode("latin-1").replace("\\", "\\\\").replace('"', '\\"') + '"'
    else:
        wire = name.decode("latin-1").strip()
    marks = set(flags.lower().split())
    label = decode_name(re.sub(r"\\(.)", r"\1", wire.strip('"')))
    leaf = label.rsplit(separator.decode("latin-1")[-1], 1)[-1] if separator else label
    leaf = leaf.lower()
    if marks & {b"\\noselect", b"\\junk", b"\\drafts"} or leaf in _IGNORED:
        return None
    return Folder(wire, label, b"\\sent" in marks or leaf in _SENT)


def folders(client) -> list[Folder]:
    lines = _ok(client.list(), "Elenco delle cartelle non disponibile")
    found = [_folder(line) for line in lines if line and line != b")"]
    return [folder for folder in found if folder]


def open_folder(client, wire: str) -> tuple[str, int]:
    """Open read-only; return UIDVALIDITY (it changes when UIDs are renumbered) and the count."""
    count = _ok(client.select(wire, readonly=True), "Cartella non apribile")[0]
    _, values = client.response("UIDVALIDITY")
    if not values or not values[0]:
        raise PostaFailure("Il server non identifica la cartella in modo stabile")
    return values[0].decode("ascii"), int(count or 0)


def _search(client, criteria: str) -> list[int]:
    data = _ok(client.uid("SEARCH", "UID", criteria), "Ricerca sul server non riuscita")
    return sorted(int(value) for value in (data[0] or b"").split())


def highest_uid(client) -> int:
    return max(_search(client, "*"), default=0)


def newer(client, high: int) -> list[int]:
    # "n:*" always includes the last message, even when it is older than n.
    return [uid for uid in _search(client, f"{high + 1}:*") if uid > high]


def older(client, low: int) -> tuple[list[int], int]:
    """One window of history, newest first, and where the following window starts."""
    start = max(1, low - UID_WINDOW)
    return _search(client, f"{start}:{low - 1}")[::-1], start


def measure(client) -> tuple[int, int]:
    data = _ok(client.uid("FETCH", "1:*", "(RFC822.SIZE)"), "Misura della cartella non riuscita")
    sizes = [int(match.group(1)) for line in data if line and (match := _SIZE.search(line))]
    return len(sizes), sum(sizes)


def size_of(client, uid: int) -> int | None:
    data = _ok(client.uid("FETCH", str(uid), "(RFC822.SIZE)"), "Dimensione non disponibile")
    match = _SIZE.search(data[0] or b"")
    return int(match.group(1)) if match else None


def fetch(client, uid: int) -> bytes:
    data = _ok(
        client.uid("FETCH", str(uid), "(BODY.PEEK[])"), "Messaggio non consegnato dal server"
    )
    raw = next((part[1] for part in data if isinstance(part, tuple)), b"")
    if not raw:
        raise PostaFailure("Messaggio vuoto o non consegnato dal server")
    return raw
