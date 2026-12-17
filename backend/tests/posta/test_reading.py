"""Parser, text and storage: what an operator reads and finds."""

from email.message import EmailMessage
from uuid import uuid4

import pytest

from app.modules.posta import parser, storage, text
from app.modules.posta.errors import PostaFailure
from app.modules.posta.schemas import safe_filename

from .samples import certified, mail, pdf_with, receipt


def test_certified_message_shows_the_enclosed_one():
    inner = mail(files=[("istanza.pdf", pdf_with("Particella 123"))])
    parsed = parser.parse(certified(inner))
    assert (parsed.kind, parsed.subject) == ("pec", "Richiesta")
    assert parsed.sender == "Mario Rossi <mario@esempio.it>"
    assert parsed.message_id == "<uno@esempio.it>"
    assert [a.filename for a in parsed.attachments] == ["istanza.pdf"]
    assert parser.searchable_text(parsed.attachments[0]) == "Particella 123"
    assert parsed.sent_at.isoformat() == "2026-12-07T10:05:00+01:00"


def test_envelope_with_the_message_as_plain_file_or_missing():
    outer = mail(X_Trasporto="errore", files=[("postacert.eml", b"Subject: Interno\r\n\r\nTesto")])
    parsed = parser.parse(outer.as_bytes())
    assert (parsed.kind, parsed.subject, parsed.body) == ("anomalia", "Interno", "Testo")
    alone = parser.parse(mail(subject="Busta", X_Trasporto="posta-certificata").as_bytes())
    assert alone.subject == "Busta"


def test_receipt_is_linked_to_the_message_it_confirms():
    parsed = parser.parse(receipt("avvenuta-consegna", "<uno@esempio.it>"))
    assert (parsed.kind, parsed.receipt_type) == ("ricevuta", "avvenuta-consegna")
    assert parsed.related_id == "<uno@esempio.it>"


def test_html_only_message_and_signature_logo():
    message = mail(
        body=None,
        html="<head><style>x</style><p>Gentile&nbsp;<b>Ente</b></p><script>a</script>Ciao",
    )
    message.make_mixed()
    logo = EmailMessage()
    logo.set_content(b"png", maintype="image", subtype="png", cid="<logo>")
    logo["Content-Disposition"] = "inline"
    message.attach(logo)
    parsed = parser.parse(message.as_bytes())
    assert parsed.body == "Gentile Ente\nCiao"
    assert "<p>" in parsed.html
    assert parsed.attachments == []


def test_attached_message_is_one_attachment():
    message = mail()
    message.add_attachment(mail(subject="Inoltrato", files=[("a.txt", b"x")]))
    parsed = parser.parse(message.as_bytes())
    assert [a.filename for a in parsed.attachments] == ["allegato-1.eml"]
    assert b"Inoltrato" in parsed.attachments[0].content


def test_unknown_charset_missing_dates_and_bare_addresses():
    raw = (
        b"From: ente@pec.it\r\nTo: <a@b.it>, <c@d.it>\r\nDate: domani\r\n"
        b"Content-Type: text/plain; charset=inventato\r\n\r\ncitt\xe0"
    )
    parsed = parser.parse(raw)
    assert (parsed.body, parsed.sent_at) == ("città", None)
    assert (parsed.sender, parsed.recipients) == ("ente@pec.it", "a@b.it, c@d.it")
    assert parser.parse(b"\r\n").sender_address == ""
    assert parser.parse(b"Date: 7 Dec 2026 10:00:00 -0000\r\n\r\n").sent_at.tzinfo


def test_malformed_headers_do_not_lose_the_message():
    class Broken:
        def get(self, _):
            raise ValueError

        def get_filename(self):
            raise ValueError

    assert parser._header(Broken(), "Subject") == ""
    assert parser._filename(Broken()) == ""


def test_text_inside_attachments_is_read_only_from_sound_pdfs(monkeypatch):
    def words(content):
        return parser.searchable_text(parser.Attachment("a", "x", content))

    assert words(b"testo") == ""
    assert words(b"%PDF-rotto") == ""
    monkeypatch.setattr(parser, "PDF_MAX_BYTES", 10)
    assert words(pdf_with("grande")) == ""


def test_search_terms_and_highlight():
    assert text.terms('Perché  "Via Roma" l\u2019avviso') == ["perche", "via roma", "l'avviso"]
    value = "Il canone di Cabras: perché non è dovuto"
    pieces = text.snippet(value, ["perche", "cabras"])
    assert [p["text"] for p in pieces if p["hit"]] == ["Cabras", "perché"]
    assert "".join(p["text"] for p in pieces) == value
    assert text.snippet(value, ["oristano"]) is None
    assert len(text.fold("ﬁne İ")) == len("ﬁne İ")
    assert text.clean("perche\u0301\x00\ud800") == "perché?"


def test_storage_detects_missing_and_altered_files(tmp_path, monkeypatch):
    monkeypatch.setenv("POSTA_ARCHIVE_PATH", str(tmp_path))
    box, sha = uuid4(), storage.digest(b"uno")
    with pytest.raises(PostaFailure, match="non disponibile"):
        storage.load(box, sha)
    storage.save(box, b"uno")
    assert storage.load(box, sha) == b"uno"
    storage.save(box, b"due")
    storage.path_of(box, storage.digest(b"due")).replace(storage.path_of(box, sha))
    with pytest.raises(PostaFailure, match="alterato"):
        storage.load(box, sha)
    monkeypatch.setenv("POSTA_MIN_FREE_GB", "99999999")
    with pytest.raises(PostaFailure, match="Spazio"):
        storage.check_space()


def test_safe_filenames():
    assert safe_filename("Re: a/b.pdf") == "Re_ a_b.pdf"
    assert safe_filename("...") == "senza-nome"
    assert safe_filename("x" * 200 + ".pdf") == "x" * 116 + ".pdf"
    assert len(safe_filename("Prot. 123 oggetto lungo " * 9)) == 120
