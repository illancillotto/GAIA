"""Attachments, recipients and notice numbering: every file and name is synthetic."""

import io
from uuid import UUID, uuid4
from zipfile import ZipFile

import pytest
from pypdf import PdfReader, PdfWriter
from sqlalchemy import select

from app.models.catasto_phase1 import CatComune
from app.modules.ruolo.notice_register_models import NoticeDocument
from app.modules.ruolo.routes import scarichi_invii_routes
from app.modules.ruolo.scarichi import attachments, document, recipients, reduction, register
from app.modules.ruolo.scarichi.models import ScarichiPayer, ScarichiYear
from app.modules.utenze.contact_models import AnagraficaElectronicContact as Contact
from app.modules.utenze.models import AnagraficaCompany, AnagraficaSubject

from .conftest import PERSON, ROADS, TOWN

WHY = {"reason": "prova"}
ALL_TEXTS = {name: "Testo finto" for name in document.NOTICE_TEXTS.values()}


def pdf(text: str = "", pages: int = 1) -> bytes:
    """A minimal PDF whose first page prints `text`; extra pages are blank."""
    stream = f"BT /F1 12 Tf 50 700 Td ({text}) Tj ET".encode() if text else b""
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R"
        b" /Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out, offsets = io.BytesIO(), []
    out.write(b"%PDF-1.4\n")
    for number, body in enumerate(objects, 1):
        offsets.append(out.tell())
        out.write(b"%d 0 obj\n" % number + body + b"\nendobj\n")
    xref = out.tell()
    out.write(b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1))
    for offset in offsets:
        out.write(b"%010d 00000 n \n" % offset)
    out.write(b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (6, xref))
    content = out.getvalue()
    if pages == 1:
        return content
    writer = PdfWriter()
    writer.append(PdfReader(io.BytesIO(content)))
    for _ in range(pages - 1):
        writer.add_blank_page(595, 842)
    result = io.BytesIO()
    writer.write(result)
    return result.getvalue()


def zipped(**members: bytes) -> bytes:
    out = io.BytesIO()
    with ZipFile(out, "w") as bundle:
        for name, content in members.items():
            bundle.writestr(name, content)
        bundle.writestr("cartella/", b"")
        bundle.writestr(".nascosto.pdf", pdf("x"))
    return out.getvalue()


def send(api, *files, expected=200, year=2024):
    upload = [("files", (name, content)) for name, content in files]
    return api.call("POST", f"/years/{year}/attachments", expected, files=upload)["items"]


def by_name(api, year=2024, **params):
    items = api.call("GET", f"/years/{year}/attachments", params=params)["items"]
    return {row["filename"]: row for row in items}


def test_details_maps_and_archives_are_matched_to_payers(api):
    api.approved(2024)
    # The map arrives before its detail and is adopted when the detail comes.
    send(api, ("Comune_Finto.pdf", pdf("Mappa")))
    assert by_name(api)["Comune_Finto.pdf"]["tax_code"] is None
    results = send(
        api,
        ("Comune_Finto_Dettaglio_aree.pdf", pdf(f"Dettaglio aree {TOWN}")),
        ("Comune_Finto-2.pdf", pdf("Seconda mappa")),
        ("Ente_Strade.pdf", pdf("Mappa strade")),
        ("Ente_Strade_dettaglio_aree.pdf", pdf(f"Dettaglio aree {ROADS} e {TOWN}")),
        ("Ignoto_dettaglio_aree.pdf", pdf("Dettaglio aree senza codice")),
        ("Ente_Strade.zip", zipped(**{"Tratto 1-2.pdf": pdf("t"), "Planimetria.pdf": pdf("p")})),
        ("rotto.zip", b"non zip"),
        ("finto.pdf", b"testo"),
        ("rotto.pdf", b"%PDF-1.4 rotto"),
        ("vuoto.pdf", b""),
    )
    errors = {row["filename"]: row["error"] for row in results if row["error"]}
    assert "ZIP illeggibile" in errors["rotto.zip"]
    assert "non è un PDF" in errors["finto.pdf"] and "non è un PDF" in errors["vuoto.pdf"]
    assert "illeggibile" in errors["rotto.pdf"]
    rows = by_name(api)
    assert rows["Comune_Finto_Dettaglio_aree.pdf"]["match_method"] == "tax_code"
    assert rows["Comune_Finto.pdf"]["tax_code"] == TOWN
    assert rows["Comune_Finto-2.pdf"]["tax_code"] == TOWN
    assert "Più codici" in rows["Ente_Strade_dettaglio_aree.pdf"]["match_note"]
    assert "Nessun codice" in rows["Ignoto_dettaglio_aree.pdf"]["match_note"]
    assert rows["Ente_Strade.pdf"]["tax_code"] is None
    assert rows["Tratto 1-2.pdf"]["kind"] == "other"
    assert rows["Planimetria.pdf"]["kind"] == "map"
    assert ".nascosto.pdf" not in rows

    # Manual assignment of the ambiguous detail brings the archive and map along.
    detail = rows["Ente_Strade_dettaglio_aree.pdf"]["id"]
    assigned = api.call(
        "PUT", f"/attachments/{detail}", json={"tax_code": ROADS.lower(), "kind": "detail"}
    )
    assert assigned["match_method"] == "manual"
    rows = by_name(api)
    assert {rows[name]["tax_code"] for name in ("Ente_Strade.pdf", "Tratto 1-2.pdf")} == {ROADS}
    api.call("PUT", f"/attachments/{detail}", 409, json={"tax_code": "99999999999", "kind": "map"})
    api.call("PUT", f"/attachments/{uuid4()}", 404, json={"tax_code": None, "kind": "map"})
    unassigned = api.call("PUT", f"/attachments/{detail}", json={"tax_code": None, "kind": "other"})
    assert unassigned["tax_code"] is None and unassigned["match_method"] is None

    # Same content is stored once; a new version of a file supersedes the old one.
    send(api, ("Comune_Finto.pdf", pdf("Mappa")))
    send(api, ("Comune_Finto.pdf", pdf("Mappa aggiornata")))
    active = api.call("GET", "/years/2024/attachments")["items"]
    history = api.call("GET", "/years/2024/attachments", params={"include_superseded": True})[
        "items"
    ]
    assert [r["filename"] for r in active].count("Comune_Finto.pdf") == 1
    assert [r["filename"] for r in history].count("Comune_Finto.pdf") == 2
    pdf_response = api.call("GET", f"/attachments/{rows['Comune_Finto.pdf']['id']}/pdf")
    assert (
        pdf_response.content.startswith(b"%PDF")
        and "no-store" in pdf_response.headers["cache-control"]
    )
    withdrawn = api.call("DELETE", f"/attachments/{rows['Ignoto_dettaglio_aree.pdf']['id']}")
    assert withdrawn["superseded_by"] == withdrawn["id"]
    assert "Ignoto_dettaglio_aree.pdf" not in by_name(api)
    assert "Ignoto_dettaglio_aree.pdf" in by_name(api, include_superseded=True)
    api.call("GET", f"/attachments/{uuid4()}/pdf", 404)


def test_personal_tax_code_wrapped_in_its_cell_is_read():
    payers = {PERSON: None, TOWN: None}
    wrapped = f"Dettaglio aree\n{PERSON[:15].lower()}\n{PERSON[15:].lower()}\nOfficina"
    assert attachments._detail_match(wrapped, payers) == (PERSON, None)
    split_number = f"{TOWN[:6]}\n{TOWN[6:]}"  # digits of two cells are not a tax code
    assert attachments._detail_match(split_number, payers)[0] is None


def test_files_are_shared_by_every_year_and_can_come_back(api):
    api.approved(2023)
    api.approved(2024)
    detail = ("Comune_Finto_Dettaglio_aree.pdf", pdf(f"Dettaglio aree {TOWN}"))
    first = ("Comune_Finto.pdf", pdf("Mappa"))
    send(api, detail, first, year=2024)
    send(api, detail, first, year=2023)  # the same files are not stored twice
    assert by_name(api, 2023) == by_name(api, 2024) and len(by_name(api, 2023)) == 2
    for year in (2023, 2024):
        rows = api.call("GET", f"/years/{year}/recipients")["items"]
        town = next(row for row in rows if row["tax_code"] == TOWN)
        assert town["attachments"] == {"detail": 1, "map": 1, "other": 0}

    # A new map sent from another year replaces the old one; the old one can come back.
    send(api, ("Comune_Finto.pdf", pdf("Mappa nuova")), year=2023)
    newer = by_name(api)["Comune_Finto.pdf"]
    assert newer["year"] == 2023 and newer["tax_code"] == TOWN
    send(api, first)
    back = by_name(api)["Comune_Finto.pdf"]
    assert back["id"] != newer["id"] and back["tax_code"] == TOWN and len(by_name(api)) == 2

    # A closed year does not freeze the files of the others.
    with api.session() as db:
        db.get(ScarichiYear, 2024).closed = True
        db.commit()
    assert api.call("DELETE", f"/attachments/{back['id']}")["superseded_by"] == back["id"]


def test_upload_limits_and_unreadable_maps(api, monkeypatch):
    api.approved(2024)
    monkeypatch.setattr(scarichi_invii_routes, "MAX_FILE", 10)
    api.call("POST", "/years/2024/attachments", 413, files=[("files", ("a.pdf", pdf()))])
    monkeypatch.undo()
    monkeypatch.setattr(attachments, "MAX_PAGES", 1)
    monkeypatch.setattr(attachments, "MAX_FILE_BYTES", 10**5)
    results = send(
        api,
        ("lungo.pdf", pdf("x", pages=2)),
        ("grande.zip", zipped(**{"g.pdf": b"%PDF-" + b"0" * (10**6 + 1)})),
    )
    errors = [row["error"] for row in results]
    assert "oltre 1 pagine" in errors[0] and "troppo grande" in errors[1]
    with pytest.raises(attachments.Conflict, match="oltre 100 MB"):
        attachments._pdf(b"%PDF-" + b"0" * (10**6 + 1), "pesante.pdf")
    writer = PdfWriter()
    writer.add_blank_page(10, 10)
    writer.encrypt("segreta")
    encrypted = io.BytesIO()
    writer.write(encrypted)
    with pytest.raises(attachments.Conflict, match="cifrato"):
        attachments._pdf(encrypted.getvalue(), "cifrato.pdf")

    class Page:
        def __init__(self, fails):
            self.fails = fails

        def extract_text(self):
            if self.fails:
                raise ValueError("troppi token")
            return "prima"

    reader = type("Reader", (), {"pages": [Page(False), Page(True), Page(False)]})()
    assert attachments._text(reader, "mappa.pdf") == "prima"
    assert attachments._group_for("comune", {"com": "A", "comu": "B"}) == "B"
    assert attachments._group_for("altro", {}) is None


def _final_notice(api, tax_code=TOWN):
    api.call("PUT", "/years/2024/clearance", json={"cleared": True, "note": "nota finta"})
    texts = {**ALL_TEXTS, "notice_text": "Testo finto {numero_avviso}", **WHY}
    texts["payment_text"] = "Pagamento finto"
    api.call("PATCH", "/years/2024", json=texts)
    notice = api.call(
        "POST", "/notices", json={"tax_code": tax_code, "years": [2024], "layout": "separate"}
    )["items"][0]
    return api.call("POST", f"/notices/{notice['id']}/finalize", json=WHY)


def test_finalized_notice_freezes_attachments_and_enters_the_register(api):
    api.approved(2024)
    send(
        api,
        ("Comune_Finto_Dettaglio_aree.pdf", pdf(f"Dettaglio aree {TOWN}")),
        ("Comune_Finto.pdf", pdf("Mappa")),
    )
    notice = _final_notice(api)
    assert notice["notice_number"].startswith("2") and notice["notice_number"].endswith("2400001")
    assert [row["kind"] for row in notice["attachments"]] == ["map", "detail"]
    text = api.call("GET", f"/notices/{notice['id']}/pdf").text
    assert (
        f"ACCERTAMENTO N. {notice['notice_number']}" in text
        and f"Testo finto {notice['notice_number']}" in text
    )
    frozen = notice["attachments"][0]["id"]
    assert (
        "congelato"
        in api.call("PUT", f"/attachments/{frozen}", 409, json={"tax_code": None, "kind": "map"})[
            "detail"
        ]
    )
    assert "congelato" in api.call("DELETE", f"/attachments/{frozen}", 409)["detail"]
    # A new map replaces the frozen one for the next notices, not for this one.
    before = [row["sha256"] for row in notice["attachments"]]
    send(api, ("Comune_Finto.pdf", pdf("Mappa nuova")))
    with api.session() as db:
        assert [row.sha256 for row in attachments.frozen(db, UUID(notice["id"]))] == before
        current = [row.sha256 for row in attachments.active_for(db, TOWN)]
    assert len(current) == 2 and current[0] != before[0] and current[1] == before[1]

    protocol = api.call("PUT", f"/notices/{notice['id']}/protocol", json={"reference": "7/2026"})
    assert protocol["register_document_id"]
    again = api.call("PUT", f"/notices/{notice['id']}/protocol", json={"reference": "8/2026"})
    assert again["register_document_id"] == protocol["register_document_id"]
    with api.session() as db:
        document = db.get(NoticeDocument, UUID(protocol["register_document_id"]))
        assert document.source_system == register.SOURCE_SYSTEM
        assert document.document_number == notice["notice_number"]


def test_numbers_are_unique_and_retried(api, monkeypatch):
    numbered = type("Notice", (), {"notice_number": "già assegnato"})()
    register.assign_number(None, numbered, [2024])
    assert numbered.notice_number == "già assegnato"
    assert register.build_number(2026, [2024], 1) == "220262400001"
    assert register.build_number(2026, [2023, 2020, 2021], 12) == "22026202300012"
    api.approved(2024)
    first = _final_notice(api)
    real = register.build_number
    calls = []

    def clash(emission_year, years, progressive):
        calls.append(progressive)
        return (
            first["notice_number"] if len(calls) == 1 else real(emission_year, years, progressive)
        )

    monkeypatch.setattr(register, "build_number", clash)
    second = _final_notice(api, tax_code=ROADS)
    assert second["notice_number"] != first["notice_number"] and len(calls) == 2
    monkeypatch.setattr(register, "build_number", lambda *args: first["notice_number"])
    assert "univoco" in _expect_conflict(api, PERSON)
    monkeypatch.setattr(register, "MAX_PROGRESSIVE", 2)
    assert "esauriti" in _expect_conflict(api, PERSON)


def _expect_conflict(api, tax_code):
    notice = api.call(
        "POST", "/notices", json={"tax_code": tax_code, "years": [2024], "layout": "separate"}
    )["items"][0]
    return api.call("POST", f"/notices/{notice['id']}/finalize", 409, json=WHY)["detail"]


def test_recipients_are_linked_created_and_pec_differences_decided(api):
    api.approved(2024)
    call = api.call
    with api.session() as db:
        db.add(ScarichiPayer(year=2024, tax_code="XX1", name="Codice strano"))
        db.add(ScarichiPayer(year=2024, tax_code="BNCLGU70A01H501X", name="Nome Diverso"))
        db.commit()
    overview = call("GET", "/years/2024/recipients")
    assert overview["pec_status"] == {"unlinked": 5}
    preview = {
        row["tax_code"]: row
        for row in call("POST", "/years/2024/recipients/subjects", json={})["items"]
    }
    assert preview[TOWN]["action"] == preview[ROADS]["action"] == "create_company"
    assert (preview[PERSON]["surname"], preview[PERSON]["first_name"]) == ("Rossi", "Mario")
    assert preview["XX1"]["action"] == preview["BNCLGU70A01H501X"]["action"] == "manual"
    with api.session() as db:
        assert db.scalar(select(AnagraficaSubject.id)) is None
        existing = AnagraficaSubject(subject_type="company", source_name_raw="Ente finto")
        db.add(existing)
        db.flush()
        db.add(
            AnagraficaCompany(
                subject_id=existing.id,
                ragione_sociale="Ente",
                partita_iva=ROADS,
                email_pec="altra@example.test",
            )
        )
        db.commit()
    only = call("POST", "/years/2024/recipients/subjects", json={"tax_codes": [ROADS.lower()]})[
        "items"
    ]
    assert [row["action"] for row in only] == ["link"]
    done = call("POST", "/years/2024/recipients/subjects", json={"confirm": True})
    assert done["confirmed"] and all(
        row.get("subject_id") for row in done["items"] if row["action"] != "manual"
    )
    rows = {row["tax_code"]: row for row in call("GET", "/years/2024/recipients")["items"]}
    assert rows[TOWN]["pec_status"] == "same" and rows[PERSON]["pec_status"] == "missing"
    assert rows[ROADS]["pec_status"] == "different" and rows["XX1"]["pec_status"] == "unlinked"
    assert rows[TOWN]["attachments"] == {"detail": 0, "map": 0, "other": 0}
    assert rows[TOWN]["suggested_province"] is None and not rows[TOWN]["postal_ready"]

    pec = f"/years/2024/recipients/{ROADS}/pec"
    call("POST", pec, 403, user=2, json={"use": "excel", **WHY})
    assert call("POST", pec, json={"use": "excel", **WHY})["pec_status"] == "same"
    with api.session() as db:
        contacts = db.scalars(select(Contact).order_by(Contact.address)).all()
        assert [(c.address, c.state) for c in contacts] == [("strade@example.test", "active")]
        db.add(
            Contact(
                subject_id=contacts[0].subject_id,
                address="vecchia@example.test",
                channel="pec",
                state="active",
                source="prova",
                evidence_reference="prova",
            )
        )
        db.commit()
    assert call("POST", pec, json={"use": "excel", **WHY})["utenze_pec"] == "strade@example.test"
    with api.session() as db:
        assert (
            db.scalar(select(Contact.state).where(Contact.address == "vecchia@example.test"))
            == "revoked"
        )
        payer = db.get(ScarichiPayer, (2024, ROADS))
        payer.pec = "diversa@example.test"
        db.commit()
    assert call("POST", pec, json={"use": "utenze", **WHY})["pec"] == "strade@example.test"
    person = f"/years/2024/recipients/{PERSON}/pec"
    assert "Excel" in call("POST", person, 409, json={"use": "excel", **WHY})["detail"]
    assert "Utenze" in call("POST", person, 409, json={"use": "utenze", **WHY})["detail"]
    assert (
        "Collegare"
        in call("POST", "/years/2024/recipients/XX1/pec", 409, json={"use": "excel", **WHY})[
            "detail"
        ]
    )
    call("GET", "/years/1999/recipients", 404)


def test_person_split_needs_a_unique_match():
    assert recipients.split_person("Rossi Mario", "RSSMRA80A01H501U") == ("Rossi", "Mario")
    assert recipients.split_person("De Luca Anna Maria", "DLCNMR80A41H501X") == (
        "De Luca",
        "Anna Maria",
    )
    assert recipients.split_person("Bianchi Luigi", "RSSMRA80A01H501U") is None
    assert recipients._name_code("Gianfranco") == "GFR"
    assert recipients._surname_code("Fo") == "FOX"
    assert recipients._pec_status(None, None, True) == "missing"
    assert recipients._pec_status(None, "a@example.test", True) == "only_utenze"
    assert recipients._pec_status("a@example.test", None, True) == "only_excel"


def test_attachments_over_the_pec_budget_are_reduced_when_frozen(api, monkeypatch):
    api.approved(2024)
    send(
        api,
        ("Comune_Finto_Dettaglio_aree.pdf", pdf(f"Dettaglio aree {TOWN}")),
        ("Comune_Finto.pdf", pdf("Mappa", pages=3)),
    )
    monkeypatch.setattr(reduction, "PEC_BUDGET_BYTES", 1)

    def fake_shrink(content):
        # The detail does not get smaller; the map does.
        return content if b"Dettaglio" in content else b"%PDF-ridotto-" + content[:20]

    monkeypatch.setattr(reduction, "shrink", fake_shrink)
    notice = _final_notice(api)
    mappa, detail = notice["attachments"]
    assert "150 dpi" not in (detail["match_note"] or "")
    assert "150 dpi" in mappa["match_note"] and mappa["tax_code"] == TOWN
    assert mappa["pages"] == 3
    listed = api.call("GET", "/years/2024/attachments", params={"include_superseded": True})[
        "items"
    ]
    originals = [
        row for row in listed if row["filename"] == "Comune_Finto.pdf" and row["id"] != mappa["id"]
    ]
    assert [row["superseded_by"] for row in originals] == [mappa["id"]]
    audit = api.call("GET", "/years/2024/audit")["items"]
    assert any(row["action"] == "attachment_reduced" for row in audit)


def test_reduction_unavailable_blocks_the_final_notice(api, monkeypatch):
    api.approved(2024)
    send(api, ("Comune_Finto_Dettaglio_aree.pdf", pdf(f"Dettaglio aree {TOWN}")))
    monkeypatch.setattr(reduction, "PEC_BUDGET_BYTES", 1)

    def broken(content):
        raise reduction.ReductionUnavailable("Ghostscript non disponibile sul server")

    monkeypatch.setattr(reduction, "shrink", broken)
    api.call("PUT", "/years/2024/clearance", json={"cleared": True, "note": "nota finta"})
    texts = {**ALL_TEXTS, "payment_text": "Pagamento finto", **WHY}
    api.call("PATCH", "/years/2024", json=texts)
    assert "non riducibili" in _expect_conflict(api, TOWN)


def test_shrink_keeps_the_smaller_file(monkeypatch, tmp_path):
    original = pdf("Mappa", pages=2)
    monkeypatch.setattr(reduction.shutil, "which", lambda name: None)
    with pytest.raises(reduction.ReductionUnavailable):
        reduction.shrink(original)

    monkeypatch.setattr(reduction.shutil, "which", lambda name: "/usr/bin/gs")

    def failing(command, **kwargs):
        raise reduction.subprocess.CalledProcessError(1, command)

    monkeypatch.setattr(reduction.subprocess, "run", failing)
    with pytest.raises(reduction.ReductionUnavailable):
        reduction.shrink(original)

    def writes(payload):
        def run(command, **kwargs):
            target = next(arg for arg in command if arg.startswith("-sOutputFile="))
            if payload is not None:
                open(target.split("=", 1)[1], "wb").write(payload)

        return run

    monkeypatch.setattr(reduction.subprocess, "run", writes(b"%PDF-piccolo"))
    assert reduction.shrink(original) == b"%PDF-piccolo"
    monkeypatch.setattr(reduction.subprocess, "run", writes(original + b"in piu"))
    assert reduction.shrink(original) == original
    monkeypatch.setattr(reduction.subprocess, "run", writes(None))
    assert reduction.shrink(original) == original


@pytest.mark.skipif(reduction.shutil.which("gs") is None, reason="Ghostscript assente")
def test_shrink_runs_ghostscript_on_a_real_pdf():
    original = pdf("Mappa", pages=2)
    result = reduction.shrink(original)
    assert len(result) <= len(original)
    assert len(PdfReader(io.BytesIO(result)).pages) == 2


def test_province_is_suggested_from_the_town_and_set_by_an_editor(api):
    api.approved(2024)
    call = api.call
    with api.session() as db:
        db.add(CatComune(nome_comune="Finto", codice_catastale="Z998", cod_comune_capacitas=998,
                         sigla_provincia="OR"))  # fmt: skip
        db.add(CatComune(nome_comune="FINTO", codice_catastale="Z997", cod_comune_capacitas=997,
                         sigla_provincia="OR"))  # fmt: skip
        db.get(ScarichiPayer, (2024, ROADS)).city = "Altrove"
        db.get(ScarichiPayer, (2024, PERSON)).city = None
        db.commit()
    rows = {row["tax_code"]: row for row in call("GET", "/years/2024/recipients")["items"]}
    assert rows[TOWN]["suggested_province"] == "OR"
    assert rows[ROADS]["suggested_province"] is rows[PERSON]["suggested_province"] is None

    path = f"/years/2024/recipients/{TOWN}/province"
    call("PUT", path, 422, json={"province": "ORI", **WHY})
    call("PUT", path, 422, json={"province": "or", **WHY})
    call("PUT", path, 403, user=3, json={"province": "OR", **WHY})
    row = call("PUT", path, json={"province": "OR", **WHY})
    assert row["province"] == "OR" and row["postal_ready"] and row["suggested_province"] is None
    call("PUT", f"/years/2024/recipients/{ROADS}0/province", 404, json={"province": "OR", **WHY})
    history = call("GET", "/years/2024/audit")["items"]
    assert history[0]["entity"] == f"payer:{TOWN}" and history[0]["after"] == {"province": "OR"}
