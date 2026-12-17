"""Who can see, search, export and delete."""

import io
import zipfile
from uuid import uuid4

import pytest
from sqlalchemy import select

from app.modules.posta import exports, models, parser, storage

from .samples import certified, mail, pdf_with, receipt

ADMIN = "/posta/gestione/caselle"


@pytest.fixture
def archive(world, mailbox, copy):
    """Three conversations, a receipt pair and one private mailbox nobody was given."""
    put = world.server.put
    put("INBOX", 1, certified(mail(files=[("istanza.pdf", pdf_with("Foglio 12 Cabras"))])))
    put(
        "INBOX",
        2,
        mail(
            subject="Perché il canone?",
            sender="Anna Piras <anna@x.it>",
            message_id="<tre@x.it>",
            body="Ho già pagato a Cabras",
            html="<b>Ho pagato</b>",
            date="Wed, 09 Dec 2026 23:30:00 +0100",
        ).as_bytes(),
    )
    put(
        "INBOX.Inviata",
        1,
        mail(
            subject="=Avviso",
            sender="ente@pec.it",
            to="bianchi@pec.it",
            message_id="<out@pec.it>",
            date="Thu, 10 Dec 2026 09:00:00 +0100",
            body="",
            files=[("planimetria.dwg", b"dwg")],
        ).as_bytes(),
    )
    put("INBOX", 3, receipt("accettazione", "<out@pec.it>"))
    put("INBOX", 4, receipt("avvenuta-consegna", "<out@pec.it>", "Thu, 10 Dec 2026 09:02:00 +0100"))
    put("INBOX", 5, receipt("presa-in-carico", "<out@pec.it>", "Thu, 10 Dec 2026 09:03:00 +0100"))
    found = copy()
    private = models.PostaMailbox(
        name="Riservata",
        address="r@pec.it",
        kind="pec",
        imap_host="h.it",
        username="r",
        password_encrypted=b"",
    )
    world.db.add(private)
    world.db.flush()
    world.db.add(
        models.PostaMessage(
            mailbox_id=private.id,
            sha256="0" * 64,
            size=1,
            direction="in",
            kind="pec",
            subject="Segreta",
            search_text="segreta",
            sent_at=models.now(),
        )
    )
    world.db.commit()
    return found


def act_as(world, name):
    world.me["user"] = world.users[name]


def grant(world, mailbox, *people, can_delete=False):
    body = [{"user_id": world.users[p].id, "can_delete": can_delete} for p in people]
    act_as(world, "capo")
    assert world.client.put(f"{ADMIN}/{mailbox.id}/accessi", json=body).status_code == 204


def subjects(world, **filters):
    response = world.client.get("/posta/messaggi", params=filters)
    assert response.status_code == 200, response.text
    return [item["subject"] for item in response.json()["items"]]


def test_only_assigned_mailboxes_are_visible(world, mailbox, archive):
    act_as(world, "luca")
    assert world.client.get("/posta/caselle").status_code == 403
    act_as(world, "anna")
    assert world.client.get("/posta/caselle").json() == []
    assert subjects(world) == []
    identity = archive["Richiesta"].id
    for path in ("", "/html", "/originale", "/allegati/1"):
        assert world.client.get(f"/posta/messaggi/{identity}{path}").status_code == 404
    grant(world, mailbox, "anna", "luca")
    for person in ("anna", "luca"):
        act_as(world, person)
        (box,) = world.client.get("/posta/caselle").json()
        assert (box["address"], box["messages"], box["can_delete"]) == ("ente@pec.it", 6, False)
        assert "Segreta" not in subjects(world)
        assert (
            world.client.get("/posta/messaggi", params={"mailbox_id": str(uuid4())}).json()["items"]
            == []
        )
        assert world.client.get(ADMIN).status_code == 403
    act_as(world, "capo")
    assert "Segreta" in subjects(world)


def test_search_in_every_part_of_the_message(world, archive):
    assert subjects(world, q="PERCHE cabras") == ["Perché il canone?"]
    assert subjects(world, q="cabras") == ["Perché il canone?", "Richiesta"]
    assert subjects(world, q='"foglio 12"') == ["Richiesta"]
    assert subjects(world, q="istanza") == ["Richiesta"]
    assert subjects(world, q="100%") == []
    assert subjects(world, sender="piras") == ["Perché il canone?"]
    assert subjects(world, recipient="bianchi") == ["=Avviso"]
    assert subjects(world, subject="canone") == ["Perché il canone?"]
    assert subjects(world, filename="DWG") == ["=Avviso"]
    assert subjects(world, direction="out") == ["=Avviso"]
    assert subjects(world, from_date="2026-12-09", to_date="2026-12-09") == ["Perché il canone?"]
    assert "Perché il canone?" not in subjects(world, with_attachments=True)
    assert "ACCETTAZIONE: Avviso" in subjects(world, receipts=True)
    assert subjects(world, page=2) == []


def test_results_explain_where_the_words_are(world, archive):
    items = world.client.get("/posta/messaggi", params={"q": "cabras"}).json()["items"]
    assert items[0]["found_in"] is None
    assert items[1]["found_in"] == "istanza.pdf"
    assert {"text": "Cabras", "hit": True} in items[1]["preview"]
    items = world.client.get("/posta/messaggi", params={"q": "planimetria"}).json()["items"]
    assert items[0]["found_in"] == "planimetria.dwg"
    assert items[0]["outcome"] == "consegnata"
    items = world.client.get("/posta/messaggi", params={"q": "avviso bianchi"}).json()["items"]
    assert items[0]["preview"] == []


def test_detail_links_messages_and_receipts_and_records_the_reading(world, archive):
    sent = archive["=Avviso"]
    detail = world.client.get(f"/posta/messaggi/{sent.id}").json()
    assert [r["receipt_type"] for r in detail["receipts"]] == [
        "accettazione",
        "avvenuta-consegna",
        "presa-in-carico",
    ]
    assert detail["attachments"][0]["filename"] == "planimetria.dwg"
    back = world.client.get(f"/posta/messaggi/{detail['receipts'][0]['id']}").json()
    assert back["original_id"] == str(sent.id)
    (event,) = world.client.get(f"/posta/messaggi/{sent.id}/cronologia").json()
    assert (event["action"], event["actor_name"]) == ("aperto", "Capo")
    world.db.get(models.PostaMessage, sent.id).message_id = ""
    assert world.client.get(f"/posta/messaggi/{sent.id}").json()["receipts"] == []


def test_downloads_are_never_rendered_by_the_browser(world, archive, monkeypatch):
    base = f"/posta/messaggi/{archive['Richiesta'].id}"
    original = world.client.get(f"{base}/originale")
    assert b"postacert.eml" in original.content
    assert original.headers["content-disposition"].startswith("attachment")
    assert original.headers["x-content-type-options"] == "nosniff"
    attachment = world.client.get(f"{base}/allegati/1")
    assert attachment.headers["content-type"] == "application/pdf"
    assert world.client.get(f"{base}/allegati/2").status_code == 404
    drawing = world.client.get(f"/posta/messaggi/{archive['=Avviso'].id}/allegati/1")
    assert drawing.headers["content-type"] == "application/octet-stream"
    html = f"/posta/messaggi/{archive['Perché il canone?'].id}/html"
    assert "<b>" in world.client.get(html).json()["html"]
    monkeypatch.setattr(parser, "parse", lambda _: 1 / 0)
    assert world.client.get(html).json() == {"html": ""}
    storage.path_of(archive["Richiesta"].mailbox_id, archive["Richiesta"].sha256).unlink()
    assert world.client.get(f"{base}/originale").status_code == 409


def test_export(world, mailbox, archive, monkeypatch):
    response = world.client.post("/posta/esporta", json={"mailbox_id": str(mailbox.id)})
    bundle = zipfile.ZipFile(io.BytesIO(response.content))
    assert len(bundle.namelist()) == 4
    index = bundle.read("indice.csv").decode("utf-8-sig")
    assert "'=Avviso" in index and "09/12/2026 23:30" in index
    chosen = [str(archive["Richiesta"].id)]
    response = world.client.post("/posta/esporta", json={"ids": chosen})
    assert len(zipfile.ZipFile(io.BytesIO(response.content)).namelist()) == 2
    assert world.client.post("/posta/esporta", json={"q": "nulla"}).status_code == 404
    storage.path_of(mailbox.id, archive["Richiesta"].sha256).unlink()
    assert world.client.post("/posta/esporta", json={"ids": chosen}).status_code == 409
    monkeypatch.setattr(exports, "EXPORT_MAX_MESSAGES", 1)
    assert world.client.post("/posta/esporta", json={}).status_code == 422


def test_deleting_needs_permission_and_a_reason(world, mailbox, archive):
    message = archive["Richiesta"]
    base = f"/posta/messaggi/{message.id}"
    reason = {"reason": "Arrivata per errore"}
    grant(world, mailbox, "anna")
    act_as(world, "anna")
    assert world.client.post(f"{base}/elimina", json=reason).status_code == 403
    grant(world, mailbox, "luca", can_delete=True)
    act_as(world, "luca")
    assert world.client.post(f"{base}/elimina", json={"reason": " "}).status_code == 422
    assert world.client.post(f"{base}/ripristina").status_code == 409
    assert world.client.post(f"{base}/elimina", json=reason).status_code == 204
    assert world.client.post(f"{base}/elimina", json=reason).status_code == 409
    assert "Richiesta" not in subjects(world)
    assert subjects(world, trash=True) == ["Richiesta"]
    detail = world.client.get(base).json()
    assert detail["delete_reason"] == "Arrivata per errore"
    assert (message.purge_after - message.deleted_at).days == 30
    grant(world, mailbox, "anna")
    act_as(world, "anna")
    assert world.client.get(base).status_code == 404
    assert subjects(world, trash=True) == []
    act_as(world, "capo")
    assert world.client.post(f"{base}/ripristina").status_code == 204
    assert "Richiesta" in subjects(world)


NEW = {
    "name": "Tributi",
    "address": "Tributi@PEC.it",
    "kind": "pec",
    "imap_host": "imaps.pec.aruba.it",
    "password": "segreta",
}


def test_adding_a_mailbox_checks_the_login_first(world):
    wrong = world.client.post(ADMIN, json={**NEW, "password": "no"})
    assert (wrong.status_code, wrong.json()["detail"][:6]) == (422, "Utente")
    assert world.client.post(ADMIN, json={**NEW, "imap_host": "host/x"}).status_code == 422
    assert world.client.post(ADMIN, json=NEW).status_code == 204
    assert world.client.post(ADMIN, json=NEW).status_code == 409
    (box,) = world.client.get(ADMIN).json()
    assert (box["address"], box["username"], box["state"]) == (
        "tributi@pec.it",
        "tributi@pec.it",
        "misura",
    )
    assert "password" not in str(box)
    stored = world.db.scalar(select(models.PostaMailbox.password_encrypted))
    assert b"segreta" not in stored


def test_start_pause_and_new_password(world, mailbox):
    path = f"{ADMIN}/{mailbox.id}"
    assert world.client.post(f"{path}/avvia").status_code == 409
    assert world.client.post(f"{path}/pausa").status_code == 204
    assert world.client.post(f"{path}/pausa").status_code == 409
    assert world.client.post(f"{path}/avvia").status_code == 204
    mailbox.state, mailbox.approved_at = "da_confermare", None
    world.db.commit()
    assert world.client.post(f"{path}/avvia").status_code == 204
    assert mailbox.approved_at and mailbox.state == "attiva"

    world.server.password = "nuova"
    mailbox.state = "bloccata"
    world.db.commit()
    assert world.client.patch(path, json={"name": "Altro nome"}).status_code == 204
    assert mailbox.state == "bloccata"
    assert world.client.patch(path, json={"password": "nuova"}).status_code == 204
    assert (mailbox.state, mailbox.name) == ("attiva", "Altro nome")
    assert world.client.post(f"{ADMIN}/{uuid4()}/avvia").status_code == 404


def test_moving_to_another_server_reads_everything_again(world, mailbox, copy):
    world.server.put("INBOX", 1, mail().as_bytes())
    copy()
    path = f"{ADMIN}/{mailbox.id}"
    assert world.client.patch(path, json={"imap_host": "nuovo.it"}).status_code == 204
    assert set(world.db.scalars(select(models.PostaFolder.uidvalidity))) == {None}
    assert len(copy()) == 1


def test_people_and_grants(world, mailbox):
    people = world.client.get("/posta/gestione/persone").json()
    assert [p["name"] for p in people] == ["Anna", "luca"]
    grant(world, mailbox, "luca", can_delete=True)
    path = f"{ADMIN}/{mailbox.id}/accessi"
    assert world.client.get(path).json() == [
        {"user_id": world.users["luca"].id, "can_delete": True}
    ]
    assert world.users["luca"].module_posta
    assert world.client.put(path, json=[{"user_id": 999}]).status_code == 422
    assert world.client.get(ADMIN).json()[0]["people"] == 1


def test_skipped_messages_are_shown_to_administrators(world, mailbox, copy):
    world.server.put("INBOX", 1, b"x")
    world.server.refuse = {"UID FETCH 1 (BODY"}
    copy()
    (box,) = world.client.get(ADMIN).json()
    assert (box["skipped_total"], box["skipped"][0]["folder"]) == (1, "INBOX")
