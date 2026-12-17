"""Synthetic messages with the structure used by Italian PEC providers."""

import io
from email import policy
from email.message import EmailMessage

from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

SMTP = policy.SMTP


def pdf_with(text):
    writer = PdfWriter()
    page = writer.add_blank_page(width=300, height=300)
    font = DictionaryObject(
        {
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/Type1"),
            NameObject("/BaseFont"): NameObject("/Helvetica"),
        }
    )
    page[NameObject("/Resources")] = DictionaryObject(
        {NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})}
    )
    stream = DecodedStreamObject()
    stream.set_data(f"BT /F1 12 Tf 20 200 Td ({text}) Tj ET".encode())
    page[NameObject("/Contents")] = stream
    output = io.BytesIO()
    writer.write(output)
    return output.getvalue()


def mail(
    subject="Richiesta",
    sender="Mario Rossi <mario@esempio.it>",
    to="Ente <ente@pec.it>",
    body="Buongiorno",
    html=None,
    files=(),
    message_id="<uno@esempio.it>",
    date="Mon, 07 Dec 2026 10:00:00 +0100",
    **headers,
):
    message = EmailMessage(policy=SMTP)
    message["From"], message["To"], message["Subject"] = sender, to, subject
    if date:
        message["Date"] = date
    if message_id:
        message["Message-ID"] = message_id
    for name, value in headers.items():
        message[name.replace("_", "-")] = value
    if body is not None:
        message.set_content(body)
    if html:
        if body is None:
            message.set_content(html, subtype="html")
        else:
            message.add_alternative(html, subtype="html")
    for name, content in files:
        message.add_attachment(
            content, maintype="application", subtype="octet-stream", filename=name
        )
    return message


def certified(inner, transport="posta-certificata"):
    outer = mail(
        subject=f"POSTA CERTIFICATA: {inner['Subject']}",
        sender='"Per conto di: mario@pec.it" <posta-certificata@pec.gestore.it>',
        body="Messaggio di posta certificata",
        message_id="<busta@gestore.it>",
        date="Mon, 07 Dec 2026 10:05:00 +0100",
        X_Trasporto=transport,
        files=[("daticert.xml", b"<postacert/>")],
    )
    outer.add_attachment(inner, filename="postacert.eml")
    return outer.as_bytes()


def receipt(kind, reference, date="Mon, 07 Dec 2026 11:00:00 +0100"):
    return mail(
        subject=f"{kind.upper()}: Avviso",
        sender="posta-certificata@pec.gestore.it",
        body=f"Ricevuta di {kind}",
        message_id=f"<{kind}@gestore.it>",
        date=date,
        X_Ricevuta=kind,
        X_Riferimento_Message_ID=reference,
        files=[("postacert.eml", b"Subject: copia\r\n\r\ncontenuto ripetuto")],
    ).as_bytes()
