"""A receipt read on the page: provider's data, text and fingerprints. Invented data."""

from email.message import EmailMessage
from types import SimpleNamespace

from sqlalchemy.exc import IntegrityError

from app.modules.communications import receipt_view, router

from .test_worker_receipts import pec_raw

XML = """<?xml version="1.0" encoding="UTF-8"?>
<postacert tipo="avvenuta-consegna" errore="nessuno"><intestazione>
<mittente>ufficio@pec.example.org</mittente><destinatari tipo="certificato">ente@pec.example.org</destinatari>
<risposte></risposte><oggetto>Avviso, annualit&#xe0; 2024</oggetto></intestazione>
<dati><gestore-emittente>GESTORE FINTO</gestore-emittente><data zona="+0100"><giorno>16/12/2026</giorno><ora>16:25:45</ora></data>
<identificativo>finto.1@pec.example.org</identificativo><msgid>&lt;a@b&gt;</msgid><ricevuta tipo="breve"/>
<consegna>ente@pec.example.org</consegna></dati></postacert>"""


def read(message):
    raw = message if isinstance(message, bytes) else message.as_bytes()
    return receipt_view.content(SimpleNamespace(original=raw))


def test_a_delivery_receipt_tells_its_data_text_and_fingerprints():
    sent = EmailMessage()
    sent.set_content("Testo della PEC")
    sent.add_attachment("ab" * 20, filename="avviso.pdf.hash")
    sent.add_attachment(b"%PDF", maintype="application", subtype="pdf", filename="intero.pdf")
    message = EmailMessage()
    message.set_content("Il messaggio \u00ef\u00bf\u00bd stato consegnato", charset="iso-8859-1")
    message.add_alternative("<p onclick='x()'>HTML mai mostrato</p>", subtype="html")
    message.add_attachment(
        XML.encode(), maintype="application", subtype="xml", filename="daticert.xml"
    )
    message.add_attachment(sent, filename="postacert.eml")
    assert read(message) == {
        "certificate": {
            "sender": "ufficio@pec.example.org",
            "recipient": "ente@pec.example.org",
            "subject": "Avviso, annualit\u00e0 2024",
            "provider": "GESTORE FINTO",
            "day": "16/12/2026",
            "time": "16:25:45",
            "identifier": "finto.1@pec.example.org",
            "error": None,
            "receipt_type": "breve",
        },
        "text": "Il messaggio \ufffd stato consegnato",
        "files": [
            {"name": "avviso.pdf", "fingerprint": "ab" * 20},
            {"name": "intero.pdf", "fingerprint": None},
        ],
    }


def test_an_acceptance_uses_the_addressee_and_a_poor_receipt_still_opens(monkeypatch):
    found = read(pec_raw("accettazione"))
    assert found["certificate"]["recipient"] == "recipient@example.org"
    assert (found["certificate"]["receipt_type"], found["files"]) == (None, [])
    odd = b"Content-Type: text/plain; charset=inesistente\r\n\r\nRapporto"
    assert read(odd) == {"certificate": None, "text": "Rapporto", "files": []}
    html = b"Content-Type: text/html\r\n\r\n<script>x()</script>"
    assert read(html) == {"certificate": None, "text": None, "files": []}
    monkeypatch.setattr(receipt_view, "MAX_BYTES", 3)
    assert read(odd) == {"certificate": None, "text": None, "files": []}


def test_a_concurrent_command_is_told_as_a_conflict():
    error = router._command_error(IntegrityError("insert", {}, Exception("unique")))
    assert (error.status_code, error.detail) == (409, "Risorsa già prenotata o comando concorrente")
