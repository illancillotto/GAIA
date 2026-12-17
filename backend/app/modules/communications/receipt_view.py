"""A receipt to read on the page: the provider's data and text, never its HTML.

Everything comes from the archived original and is shown as plain text. Reading a receipt
says nothing about its signature: «verified» is told apart.
"""

import xml.etree.ElementTree as ET
from email import policy
from email.parser import BytesParser

from .policy import MAX_BYTES
from .receipt_details import _xml

TEXT_MAX = 20_000
HASH_MAX = 200
# Aruba sends the replacement character already mangled by its own encoding.
_MANGLED = "\u00ef\u00bf\u00bd"
_FIELDS = {
    "sender": "mittente",
    "recipient": "consegna",
    "subject": "oggetto",
    "provider": "gestore-emittente",
    "day": "giorno",
    "time": "ora",
    "identifier": "identificativo",
    "error": "errore-esteso",
}


def content(receipt) -> dict:
    """The data of ``daticert.xml``, the provider's text and the files the receipt names."""
    empty = {"certificate": None, "text": None, "files": []}
    if len(receipt.original) > MAX_BYTES:
        return empty
    message = BytesParser(policy=policy.default).parsebytes(receipt.original)
    return {
        "certificate": _certificate(_xml(message)),
        "text": _body(message),
        "files": _files(message),
    }


def _certificate(raw: bytes) -> dict | None:
    try:
        root = ET.fromstring(raw)
    except ET.ParseError:
        return None
    values = {node.tag.rsplit("}", 1)[-1]: node for node in root.iter()}
    found = {key: _value(values.get(tag)) for key, tag in _FIELDS.items()}
    found["recipient"] = found["recipient"] or _value(values.get("destinatari"))
    receipt_type = values.get("ricevuta")
    return found | {"receipt_type": None if receipt_type is None else receipt_type.get("tipo")}


def _value(node) -> str | None:
    return None if node is None else (node.text or "").strip() or None


def _body(message) -> str | None:
    part = message.get_body(preferencelist=("plain",))
    return None if part is None else _text(part)[:TEXT_MAX].strip() or None


def _text(part) -> str:
    """The part as text, also when it declares a charset that does not exist."""
    raw = part.get_payload(decode=True) or b""
    try:
        text = raw.decode(part.get_content_charset("utf-8"), errors="replace")
    except LookupError:
        text = raw.decode("utf-8", errors="replace")
    return text.replace(_MANGLED, "\ufffd")


def _files(message) -> list[dict]:
    """The files of the sent message: a «breve» receipt carries only their fingerprints."""
    carried = (part for part in message.walk() if part.get_content_type() == "message/rfc822")
    return [
        _file(part)
        for sent in carried
        for part in sent.walk()
        if part is not sent and part.get_filename()
    ]


def _file(part) -> dict:
    name = part.get_filename()
    if not name.endswith(".hash"):
        return {"name": name, "fingerprint": None}
    return {"name": name.removesuffix(".hash"), "fingerprint": _text(part)[:HASH_MAX].strip()}
