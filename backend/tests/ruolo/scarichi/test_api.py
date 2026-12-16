from decimal import Decimal
from io import BytesIO
from pathlib import Path
from types import SimpleNamespace
from uuid import UUID, uuid4
from zipfile import ZipFile

import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.util import load_python_file
from sqlalchemy import select

from app.modules.ruolo.routes import scarichi_routes
from app.modules.ruolo.scarichi import document, notices
from app.modules.ruolo.scarichi.models import (
    TABLES,
    ScarichiArea,
    ScarichiAudit,
    ScarichiNotice,
    ScarichiPayer,
    ScarichiRunPayer,
)
from app.modules.utenze.models import AnagraficaCompany, AnagraficaPerson, AnagraficaSubject

from .conftest import PERSON, ROADS, ROWS, TOWN, metadata, workbook_bytes

WHY = {"reason": "prova"}


def _payer(**values):
    return {"name": "Ente", "reason": "prova", **values}


def _area(**values):
    base = {"tax_code": TOWN, "category": "Strada", "basin": "b02", "name": "N", "surface": "10"}
    return {**base, "reason": "prova", **values}


def _notice(*years, layout="separate", tax_code=TOWN):
    return {"tax_code": tax_code, "years": list(years), "layout": layout}


def test_import_calculation_and_approval_flow(api):
    call = api.call
    call("POST", "/years", json={"year": 2024})
    call("POST", "/years", 409, json={"year": 2024})
    staged = api.upload(2024)
    assert staged["areas"] == 4 and staged["surface"] == "12000"
    assert api.upload(2024)["id"] == staged["id"]
    assert "numeric_tax_code" in call("GET", f"/imports/{staged['id']}/anomalies.csv").text
    call("GET", f"/imports/{uuid4()}", 404)
    call("POST", f"/imports/{staged['id']}/rollback", 409, json=WHY)
    call("POST", f"/imports/{staged['id']}/confirm")
    assert call("POST", f"/imports/{staged['id']}/confirm")["status"] == "confirmed"
    detail = call("GET", "/years/2024")
    assert (detail["amount"], detail["unverified"], detail["payers"]) == ("2000", 10, 3)

    run = call("POST", "/runs", json={"years": [2024, 1999]})
    assert run["items"][1]["error"] == "Annualità 1999 non trovata"
    run = run["items"][0]["run"]
    assert run["reconciliation"]["differences"] == []
    assert run["reconciliation"]["expected_total"] == "2000.00"
    approve = f"/runs/{run['id']}/approve"
    assert "atto" in call("POST", approve, 409, json=WHY)["detail"]
    call("PATCH", "/years/2024", json={"act_reference": "Atto finto", **WHY})
    assert "verificare" in call("POST", approve, 409, json=WHY)["detail"]
    call("POST", "/years/2024/verify", json=WHY)
    call("PATCH", "/years/2024", json={"amount": "2100", **WHY})
    assert "ricalcolare" in call("POST", approve, 409, json=WHY)["detail"]
    call("PATCH", "/years/2024", json={"amount": "2000", **WHY})
    assert call("POST", approve, json=WHY)["status"] == "approved"
    call("POST", approve, 409, json=WHY)
    call("POST", f"/imports/{staged['id']}/rollback", 409, json=WHY)

    full = call("GET", f"/runs/{run['id']}")
    assert {p["tax_code"]: p["amount"] for p in full["payers"]} == {
        TOWN: "1080",
        ROADS: "800",
        PERSON: "120",
    }
    assert full["residual"] == "0.00" and full["coefficient"].startswith("0.02")
    lines = call("GET", f"/runs/{run['id']}/payers/{TOWN}")["lines"]
    assert len(lines) == 2 and lines[0]["sheet"] == "18"
    assert "Ente Strade" in call("GET", f"/runs/{run['id']}/export.csv").text
    history = call("GET", "/years/2024/audit")
    assert history["total"] == 9 and history["items"][0]["action"] == "approve"


def test_rollback_restores_an_empty_year_and_allows_a_new_confirmation(api):
    call = api.call
    call("POST", "/years", json={"year": 2030})
    call("PUT", f"/years/2030/payers/{TOWN}", json=_payer(hold_reason="riesame"))
    staged = api.upload(2030)
    confirm, rollback = (f"/imports/{staged['id']}/{verb}" for verb in ("confirm", "rollback"))
    call("POST", confirm)
    payers = {p["tax_code"]: p for p in call("GET", "/years/2030")["payer_rows"]}
    assert payers[TOWN]["name"] == "Ente" and payers[TOWN]["pec"] == "comune@example.test"
    other = api.upload(2030, workbook_bytes(ROWS[:1]))
    assert "già" in call("POST", f"/imports/{other['id']}/confirm", 409)["detail"]
    area = call("POST", "/years/2030/areas", json=_area())
    assert "1 superfici" in call("POST", rollback, 409, json=WHY)["detail"]
    with api.session() as db:
        db.delete(db.get(ScarichiArea, UUID(area["id"])))
        db.commit()
    assert call("POST", rollback, json=WHY)["status"] == "rolled_back"
    assert call("GET", "/years/2030")["areas"] == 0
    assert call("POST", confirm)["status"] == "confirmed"


def test_import_with_errors_or_too_large_is_refused(api, monkeypatch):
    api.call("POST", "/years", json={"year": 2024})
    broken = api.upload(2024, workbook_bytes([[*ROWS[0][:11], None, *ROWS[0][12:]]]))
    assert "1 errori" in api.call("POST", f"/imports/{broken['id']}/confirm", 409)["detail"]
    api.upload(2024, b"no", 409)
    monkeypatch.setattr(scarichi_routes, "MAX_UPLOAD", 1)
    api.upload(2024, b"no", 413)


def test_years_are_copied_both_ways_without_amounts_holds_or_verification(api):
    call = api.call
    api.approved(2024)
    call("PUT", f"/years/2024/payers/{TOWN}", json=_payer(hold_reason="riesame"))
    for year in (1998, 2031):
        call("POST", "/years", json={"year": year})
        parts = {"source_year": 2024, "parts": ["indexes", "areas", "payers"]}
        copied = call("POST", f"/years/{year}/copy", json=parts)
        assert (copied["amount"], copied["act_reference"], copied["held"]) == (None, None, 0)
        assert copied["areas"] == 4 and copied["unverified"] == 10
        call("POST", f"/years/{year}/copy", 409, json=parts)
        area = call("GET", f"/years/{year}/areas")["items"][0]
        assert (area["provenance"], area["source_year"]) == ("COPIED_FROM_YEAR", 2024)
    call("POST", "/years", json={"year": 2000})
    empty = {"source_year": 2000, "parts": ["areas"]}
    call("POST", "/years", json={"year": 2001})
    assert "non contiene" in call("POST", "/years/2001/copy", 409, json=empty)["detail"]
    result = call("POST", "/runs", json={"years": [1998]})["items"][0]
    assert "Importo da ripartire mancante" in result["error"]
    call("PATCH", "/years/1998", json={"amount": "500", **WHY})
    result = call("POST", "/runs", json={"years": [1998]})["items"][0]["run"]
    assert (result["allocated"], result["reconciliation"]) == ("500", None)
    assert [y["year"] for y in call("GET", "/years")["items"]] == [2031, 2024, 2001, 2000, 1998]


def test_revision_supersedes_without_touching_the_approved_run(api):
    call = api.call
    first = api.approved(2024)
    area = call("GET", "/years/2024/areas", params={"q": "podere"})
    assert area["total"] == 1
    area_id = area["items"][0]["id"]
    body = _area(tax_code=PERSON, category="Area Agricola", name="Podere", surface="12000")
    assert call("PUT", f"/years/2024/areas/{area_id}", json=body)["verified"] is False
    call("PUT", f"/years/2024/areas/{area_id}", json=body)
    call("POST", "/years", json={"year": 2025})
    call("PUT", f"/years/2025/payers/{PERSON}", json=_payer())
    call("PUT", f"/years/2025/areas/{area_id}", 409, json=body)
    second = api.approve(2024)
    assert second["version"] == 2 and len(second["reconciliation"]["differences"]) == 3
    old = call("GET", f"/runs/{first['id']}")
    assert old["status"] == "superseded" and old["allocated"] == "2000"
    compared = call("GET", f"/runs/{second['id']}/compare/{first['id']}")
    assert compared["flagged"] == 1
    flagged = next(row for row in compared["items"] if row["flagged"])
    assert flagged["tax_code"] == PERSON and flagged["surface_difference"] == "6000.0000"


def test_new_and_removed_payers_are_flagged_and_exclusions_are_reported(api):
    call = api.call
    first = api.approved(2024)
    area = call("GET", "/years/2024/areas", params={"q": PERSON})["items"][0]
    body = _area(
        tax_code=PERSON, category="Area Agricola", name="Podere", surface="6000",
        excluded_reason="duplicata",
    )  # fmt: skip
    call("PUT", f"/years/2024/areas/{area['id']}", json=body)
    second = api.approve(2024)
    assert any(item["code"] == "superfici_escluse" for item in second["anomalies"])
    for pair in ((first, second), (second, first)):
        rows = call("GET", f"/runs/{pair[0]['id']}/compare/{pair[1]['id']}")["items"]
        assert next(row for row in rows if row["tax_code"] == PERSON)["flagged"]


def test_simulation_stores_nothing_and_indexes_are_versioned(api):
    call = api.call
    api.approved(2024)
    simulated = call("POST", "/years/2024/simulate", json={"amount": "4000"})
    assert next(p for p in simulated["payers"] if p["tax_code"] == TOWN)["amount"] == "2160"
    assert len(call("GET", "/years/2024")["runs"]) == 1
    index = {"kind": "basin", "code": "b02", "value": "1", "source": "Atto B"}
    assert call("PUT", "/years/2024/indexes", json=index)["verified"] is False
    call("PUT", "/years/2024/indexes", json=index)
    assert call("PUT", "/years/2024/indexes", json={**index, "code": "b99"})["value"] == "1"
    call("POST", "/years", json={"year": 2026})
    assert "Nessuna superficie" in call("POST", "/years/2026/simulate", 409, json={})["detail"]
    assert "assente" in call("POST", "/years/2026/areas", 409, json=_area())["detail"]


def test_rounding_residual_is_reported_and_orphan_payers_block(api):
    call = api.call
    api.approved(2024)
    call("PATCH", "/years/2024", json={"amount": "100.01", **WHY})
    run = call("POST", "/runs", json={"years": [2024]})["items"][0]["run"]
    codes = {item["code"] for item in run["anomalies"]}
    assert ("residual" in codes) == (run["amount"] != run["allocated"])
    call("POST", "/years", json={"year": 2025})
    body = {"source_year": 2024, "parts": ["indexes", "areas"]}
    call("POST", "/years/2025/copy", json=body)
    call("PATCH", "/years/2025", json={"amount": "10", **WHY})
    assert (
        "Contribuenti assenti" in call("POST", "/runs", json={"years": [2025]})["items"][0]["error"]
    )


def test_closed_years_accept_only_reopening(api):
    call = api.call
    call("POST", "/years", json={"year": 2024})
    call("PATCH", "/years/2024", json={"closed": True, **WHY})
    assert "chiusa" in call("PATCH", "/years/2024", 409, json={"amount": "1", **WHY})["detail"]
    assert call("PATCH", "/years/2024", json={"closed": False, **WHY})["closed"] is False
    call("PATCH", "/years/2024", 409, json={"closed": None, **WHY})


def test_permissions_are_enforced_by_the_backend(api):
    api.call("POST", "/years", 403, user=3, json={"year": 2024})
    api.call("POST", "/years", user=2, json={"year": 2024})
    api.call("GET", "/years", user=3)
    api.call("PATCH", "/years/2024", 403, user=2, json=WHY)
    api.call("POST", f"/runs/{uuid4()}/approve", 403, user=2, json=WHY)


def test_exact_fiscal_codes_link_the_registry_and_ambiguity_does_not(api):
    with api.session() as db:
        subjects = [
            AnagraficaSubject(subject_type="company", source_name_raw=f"finto {i}")
            for i in range(4)
        ]
        db.add_all(subjects)
        db.flush()
        town, person, one, two = [subject.id for subject in subjects]
        db.add_all(
            [
                AnagraficaCompany(subject_id=town, ragione_sociale="A", partita_iva=TOWN),
                AnagraficaPerson(subject_id=person, nome="M", cognome="R", codice_fiscale=PERSON),
                AnagraficaCompany(subject_id=one, ragione_sociale="B", partita_iva=ROADS),
                AnagraficaCompany(
                    subject_id=two,
                    ragione_sociale="C",
                    partita_iva="00000000099",
                    codice_fiscale=ROADS,
                ),
            ]
        )
        db.commit()
        town_id = str(town)
    api.approved(2024)
    with api.session() as db:
        linked = dict(db.execute(select(ScarichiPayer.tax_code, ScarichiPayer.subject_id)).all())
    assert linked[ROADS] is None and linked[PERSON] and linked[TOWN]
    position = api.call("GET", f"/subjects/{town_id}")["items"]
    assert position[0]["total"] == "1080.00"
    assert position[0]["positions"][0]["year"] == 2024
    assert api.call("GET", f"/subjects/{uuid4()}")["items"] == []


def test_notice_lifecycle_never_duplicates_a_debt(api):
    call = api.call
    api.approved(2023)
    api.approved(2024)
    drafts = call("POST", "/notices", json=_notice(2023, 2024))["items"]
    assert [d["existing"] for d in drafts] == [False, False]
    again = call("POST", "/notices", json=_notice(2023, 2024))["items"]
    assert [(d["id"], d["existing"]) for d in again] == [(d["id"], True) for d in drafts]
    call("POST", "/notices", 409, json=_notice(2023, 2024, layout="cumulative"))
    first = drafts[0]["id"]
    draft_text = call("GET", f"/notices/{first}/pdf").text
    assert "BOZZA" in draft_text and document.MISSING.split("'")[0] in draft_text

    finalize = f"/notices/{first}/finalize"
    assert "non autorizzata" in call("POST", finalize, 409, json=WHY)["detail"]
    call("PUT", "/years/2023/clearance", json={"cleared": True, "note": "nota finta"})
    assert "testo" in call("POST", finalize, 409, json=WHY)["detail"]
    texts = {"notice_text": "Testo <finto>", "payment_text": "Pagamento finto", **WHY}
    call("PATCH", "/years/2023", json=texts)
    call("PUT", f"/notices/{first}/protocol", 409, json={"reference": "1/2026"})
    assert call("POST", finalize, json=WHY)["status"] == "final"
    call("POST", finalize, 409, json=WHY)
    final_text = call("GET", f"/notices/{first}/pdf").text
    assert "BOZZA" not in final_text and "Testo &lt;finto&gt;" in final_text
    assert "Prot. n." not in final_text
    protocolled = call("PUT", f"/notices/{first}/protocol", json={"reference": "1 <del> 2026"})
    assert protocolled["template_version"] == document.version("separate")
    foot = '<div class="protocol">Prot. n. {}</div></section>'
    protocol_text = call("GET", f"/notices/{first}/pdf").text
    assert foot.format("1 &lt;del&gt; 2026") in protocol_text
    assert protocol_text.replace(foot.format("1 &lt;del&gt; 2026"), "</section>") == final_text
    same = call("PUT", f"/notices/{first}/protocol", json={"reference": "1 <del> 2026"})
    assert same["sha256"] == protocolled["sha256"]
    fixed = call("PUT", f"/notices/{first}/protocol", json={"reference": "1/2026"})
    assert fixed["sha256"] != protocolled["sha256"]
    assert foot.format("1/2026") in call("GET", f"/notices/{first}/pdf").text
    archive = call("POST", "/notices/archive", json={"ids": [first, first, drafts[1]["id"]]})
    names = sorted(ZipFile(BytesIO(archive.content)).namelist())
    assert names[0].startswith(f"scarichi_{TOWN}_Comune_Finto_2023_final_")
    assert names[1].startswith(f"scarichi_{TOWN}_Comune_Finto_2024_draft_")
    shown = call("GET", f"/notices/{first}/pdf").headers["content-disposition"]
    assert f"scarichi_{TOWN}_Comune_Finto_2023" in shown
    assert len(call("GET", "/notices")["items"]) == 2
    assert len(call("GET", "/notices", params={"year": 2023})["items"]) == 1
    matrix = call("GET", "/matrix")
    cell = next(r for r in matrix["items"] if r["tax_code"] == TOWN)["years"]["2023"]
    assert matrix["years"] == [2023, 2024]
    assert cell["notice"]["status"] == "final" and not cell["notice"]["outdated"]

    assert call("POST", f"/notices/{first}/cancel", json=WHY)["status"] == "cancelled"
    call("POST", f"/notices/{first}/cancel", 409, json=WHY)
    call("POST", f"/notices/{drafts[1]['id']}/cancel", json=WHY)
    joined = call("POST", "/notices", json=_notice(2024, 2023, layout="cumulative"))["items"]
    assert len(joined) == 1 and joined[0]["total"] == "2160"
    text = call("GET", f"/notices/{joined[0]['id']}/pdf").text
    assert "Dettaglio delle superfici" not in text and "<h3>Anno" not in text
    # one text per notice, the latest year's: 2024 has none yet, 2023's is not printed
    assert "Testo da definire" in text and "Testo &lt;finto&gt;" not in text


def test_office_texts_are_filled_for_each_recipient(api):
    call = api.call
    api.approved(2023)
    api.approved(2024)
    for wrong in ("{totle}", "{totale", "{}"):
        call("PATCH", "/years/2024", 422, json={"notice_text": wrong, **WHY})
    long_text = "x" * 5000 + " {nome} deve {totale} per {anni}"
    for year in (2023, 2024):
        texts = {"notice_text": long_text, "payment_text": "Causale {codice_fiscale}", **WHY}
        call("PATCH", f"/years/{year}", json=texts)
    draft = call("POST", "/notices", json=_notice(2023, 2024, layout="cumulative"))["items"][0]
    text = call("GET", f"/notices/{draft['id']}/pdf").text
    assert f"{draft['name']} deve 2.160,00 per 2023, 2024" in text
    assert f"Causale {TOWN}" in text
    notice = SimpleNamespace(name="{totale}", tax_code=TOWN, total=1, notice_number=None)
    assert document._filled("{nome}", notice, []) == "{totale}"


def test_each_kind_of_recipient_receives_its_own_text(api):
    call = api.call
    api.approved(2024)
    call("PUT", "/years/2024/clearance", json={"cleared": True, "note": "nota finta"})
    texts = {
        "notice_text": "Testo Comuni",
        "notice_text_privato": "Testo privati",
        "payment_text": "Pagamento finto",
        **WHY,
    }
    call("PATCH", "/years/2024", json=texts)
    with api.session() as db:
        db.get(ScarichiPayer, (2024, ROADS)).category = None
        db.commit()
    drafts = {
        code: call("POST", "/notices", json=_notice(2024, tax_code=code))["items"][0]["id"]
        for code in (TOWN, PERSON, ROADS)
    }
    shown = {code: call("GET", f"/notices/{id_}/pdf").text for code, id_ in drafts.items()}
    assert "Testo Comuni" in shown[TOWN] and "Testo privati" not in shown[TOWN]
    assert "Testo privati" in shown[PERSON] and "Testo Comuni" not in shown[PERSON]
    assert "Contribuente da classificare" in shown[ROADS]

    finalize = f"/notices/{drafts[ROADS]}/finalize"
    assert "Classificare" in call("POST", finalize, 409, json=WHY)["detail"]
    kind = {"items": [{"tax_code": ROADS, "category": "ente"}], **WHY}
    call("PUT", "/years/2024/classification", json=kind)
    assert "per gli altri enti" in call("POST", finalize, 409, json=WHY)["detail"]
    call("PATCH", "/years/2024", json={"notice_text_ente": "Testo enti", **WHY})
    assert call("POST", finalize, json=WHY)["status"] == "final"
    assert "Testo enti" in call("GET", f"/notices/{drafts[ROADS]}/pdf").text
    run = call("GET", "/years/2024")["runs"][0]["id"]
    payers = call("GET", f"/runs/{run}")["payers"]
    assert {row["tax_code"]: row["category"] for row in payers}[ROADS] == "ente"


def test_holds_previous_requests_and_missing_runs_block_notices(api):
    call = api.call
    api.approved(2024)
    call("PUT", f"/years/2024/payers/{TOWN}", json=_payer(hold_reason="riesame"))
    assert "sospesa" in call("POST", "/notices", 409, json=_notice(2024))["detail"]
    previous = {"requested_amount": "10", "requested_reference": "Nota finta"}
    call("PUT", f"/years/2024/payers/{ROADS}", json=_payer(**previous))
    request = _notice(2024, tax_code=ROADS)
    assert "già richiesto" in call("POST", "/notices", 409, json=request)["detail"]
    call("POST", "/years", json={"year": 2025})
    request = _notice(2025, tax_code=PERSON)
    assert "nessun riparto" in call("POST", "/notices", 409, json=request)["detail"]


def test_superseded_run_marks_the_notice_and_blocks_finalization(api):
    call = api.call
    api.approved(2024)
    notice = call("POST", "/notices", json=_notice(2024, layout="attachments"))["items"][0]
    call("PATCH", "/years/2024", json={"amount": "3000", **WHY})
    api.approve(2024)
    row = next(r for r in call("GET", "/matrix")["items"] if r["tax_code"] == TOWN)
    assert row["years"]["2024"]["notice"]["outdated"] is True
    call("PUT", "/years/2024/clearance", json={"cleared": True, "note": "nota"})
    texts = {"notice_text": "T", "payment_text": "P", **WHY}
    call("PATCH", "/years/2024", json=texts)
    detail = call("POST", f"/notices/{notice['id']}/finalize", 409, json=WHY)["detail"]
    assert "superato" in detail


def test_concurrent_draft_is_rejected_by_the_database(api, monkeypatch):
    api.approved(2024)
    api.call("POST", "/notices", json=_notice(2024))
    monkeypatch.setattr(notices, "_active", lambda *_: None)
    detail = api.call("POST", "/notices", 409, json=_notice(2024))["detail"]
    assert "in preparazione" in detail
    assert len(api.call("GET", "/notices")["items"]) == 1


def test_migration_matches_the_models(engine):
    folder = str(Path(__file__).parents[3] / "alembic" / "versions")
    migration = load_python_file(folder, "20261207_1000_ruolo_scarichi.py")
    sending = load_python_file(folder, "20261209_1200_scarichi_invii.py")
    # Poste items reference the notices: their source column goes and comes back first.
    poste = load_python_file(folder, "20261209_1300_poste_scarichi_source.py")
    private = load_python_file(folder, "20261210_1000_scarichi_privati.py")
    kinds = load_python_file(folder, "20261210_1200_scarichi_categorie.py")
    second = load_python_file(folder, "20261210_1600_scarichi_secondo_indirizzo.py")
    tests = load_python_file(folder, "20261213_2300_scarichi_pec_test.py")
    extra = load_python_file(folder, "20261214_1000_scarichi_extra_pecs.py")
    holders = load_python_file(folder, "20261214_1600_scarichi_holders.py")
    copies = load_python_file(folder, "20261214_1700_scarichi_recipient_copies.py")
    boxes = load_python_file(folder, "20261215_1000_scarichi_recipient_boxes.py")
    with engine.begin() as connection:
        context = MigrationContext.configure(connection)
        with Operations.context(context):
            boxes.downgrade()
            copies.downgrade()
            holders.downgrade()
            extra.downgrade()
            tests.downgrade()
            second.downgrade()
            kinds.downgrade()
            private.downgrade()
            poste.downgrade()
            sending.downgrade()
            migration.downgrade()
            migration.upgrade()
            sending.upgrade()
            poste.upgrade()
            private.upgrade()
            kinds.upgrade()
            second.upgrade()
            tests.upgrade()
            extra.upgrade()
            holders.upgrade()
            copies.upgrade()
            boxes.upgrade()
        names = {table.name for table in TABLES}
        changes = compare_metadata(context, metadata())
        assert not [change for change in changes if any(name in str(change) for name in names)]


def test_pdf_is_produced_by_chromium(monkeypatch, tmp_path):
    produced = tmp_path / "avviso.pdf"
    produced.write_bytes(b"%PDF-finto")
    monkeypatch.setattr(document, "html", lambda *_: "<p>x</p>")
    monkeypatch.setattr(document, "_render_gaia_html_to_pdf", lambda *_, **__: produced)
    monkeypatch.setattr(document, "_find_chromium_binary", lambda: "/usr/bin/chromium")
    assert document.render(None, []) == b"%PDF-finto"
    monkeypatch.setattr(document, "_find_chromium_binary", lambda: None)
    with pytest.raises(ValueError, match="Chromium"):
        document.render(None, [])


def test_annex_marks_row_quotas_as_indicative():
    line = {
        "category": "Strada", "name": "SP", "municipality": None, "basin": "b01",
        "surface": "1234.5", "category_index": "1.5", "basin_index": "2", "amount": "10.126",
    }  # fmt: skip
    run = SimpleNamespace(version=1, amount=1234567, weighted_total=10)
    text = document._annex(SimpleNamespace(year=2020), run, ScarichiRunPayer(lines=[line]))
    assert "1.234.567,00" in text and "1,5" in text and "indicative" in text


def test_letter_follows_the_office_layout():
    recipient = {"address": "Via Finta 1", "cap": "09170", "city": "FINTO", "pec": None}
    notice = SimpleNamespace(
        id="n", name="Ente {firma}", tax_code=TOWN, total=Decimal("30"), status="final",
        notice_number="2", template_version=document.version("separate"),
    )  # fmt: skip
    texts = {
        "notice_text": "Spett.le {nome},",
        "payment_text": "Paga {totale}\n{firma}\nIl Direttore",
    }
    pages = [
        (
            SimpleNamespace(year=year, act_reference=None, **texts),
            SimpleNamespace(version=1, amount=100, weighted_total=10),
            SimpleNamespace(surface=surface, amount=Decimal("15"), lines=[], recipient=recipient),
        )
        for year, surface in ((2023, 1000), (2024, 1200))
    ]
    text = document.html(notice, pages)
    assert (
        '<div class="recipient">Ente {firma}</div><div>Via Finta 1<br>09170 - FINTO</div>' in text
    )
    assert "AVVISO DI ACCERTAMENTO N. 2<br>Concessione scarichi anni 2023, 2024</div>" in text
    assert "<h2>Come pagare</h2><p>Paga 30,00</p>" in text and "Totale anni 2023, 2024" in text
    assert "<tr><td>2023</td><td>1.000</td><td>15,00</td></tr>" in text
    assert "<th>2023 (€)</th><th>2024 (€)</th><th>Tot (€)</th>" in text
    assert "<td>1.000 / 1.200</td>" in text and "<b>PEC</b><span>protocollo" in text
    assert "Comunicazioni per il Contribuente" in text and "Spett.le Ente {firma}," in text
    assert '<section class="page legal">' in text
    assert '<div class="title">Il Direttore</div><div class="rule">' in text
    assert "Dettaglio delle superfici, anno 2023" in text
    recipient["pec"] = "ente@pec.finto"
    single = document.html(SimpleNamespace(**{**vars(notice), "notice_number": None}), pages[:1])
    assert "<b>PEC</b><span>ente@pec.finto</span>" in single
    assert "ACCERTAMENTO<br>Concessione scarichi anno 2023</div>" in single
    assert "Totale anno 2023" in single
    without = document._paragraphs("Solo testo\n{firma}\n", notice, pages)
    assert "signature" not in without
    assert "Lunedi e giovedì 11.00 - 13.00" in text and "D.LGS n. 196/2003." in text
    assert "PAGAMENTO GIÀ EFFETTUATO" not in text
    assert "Canale WhatsApp del Consorzio" in text and "0 (0 aree)" in text
    area = {"category": "Strada", "surface": "10"}
    years = [
        (SimpleNamespace(year=2023), None, SimpleNamespace(lines=[area], surface=10)),
        (SimpleNamespace(year=2024), None, SimpleNamespace(lines=[area, area], surface=20)),
    ]
    years[1][2].lines.append({"category": "Area", "surface": "5"})
    surfaces = document._surfaces(years)
    assert "<tr><td>Area</td><td>—</td><td>5 (1 area)</td></tr>" in surfaces
    assert "<tr><td>Strada</td><td>10 (1 area)</td><td>20 (2 aree)</td></tr>" in surfaces
    assert '<tr class="total"><td>Totale</td><td>10 (1 area)</td><td>20 (3 aree)</td>' in surfaces
    lines = "Spett.le Ente,\n- richiamato l\u2019art. 1;\nModalità di pagamento. Bonifico.\nTanto premesso."
    formatted = document._paragraphs(lines, notice, pages)
    assert formatted == (
        '<p>Spett.le Ente,</p><p class="item">- richiamato l\u2019art. 1;</p>'
        "<p><b>Modalità di pagamento.</b> Bonifico.</p><p>Tanto premesso.</p>"
    )
    signed = document._paragraphs("Testo\n{firma}\nIl Direttore\n\nDott. Finto\n", notice, pages)
    assert '<div class="title">Il Direttore</div><div class="name">Dott. Finto</div>' in signed
    assert signed.endswith(
        '<div class="rule"></div><div class="note">Sottoscrizione originale sostituita da firma '
        "a stampa<br>ex art. 3 D. Lgs. n. 39 del 12.02.1993 - Giusta Det. DG n. 01/2022</div></div>"
    )
    missing = SimpleNamespace(year=2023, payment_text=None)
    assert document._how_to_pay(notice, [(missing, None, None)]) == document.MISSING.replace(
        "'", "&#x27;"
    )


def test_drafts_are_redrawn_with_the_current_graphics_and_texts(api):
    api.approved(2023)
    api.approved(2024)
    drafts = api.call("POST", "/notices", json=_notice(2023, 2024))["items"]
    api.call("PUT", "/years/2023/clearance", json={"cleared": True, "note": "nota finta"})
    texts = {"notice_text": "Testo finto", "payment_text": "Pagamento finto", **WHY}
    api.call("PATCH", "/years/2023", json=texts)
    final = api.call("POST", f"/notices/{drafts[0]['id']}/finalize", json=WHY)
    with api.session() as db:
        for notice in db.scalars(select(ScarichiNotice)):
            notice.template_version = notice.template_version.replace("-10-", "-3-")
            notice.pdf = b"vecchio"
        db.commit()
    api.call("PATCH", "/years/2024", json={**texts, "notice_text": "Testo nuovo"})
    assert api.call("POST", "/notices/refresh-drafts") == {"refreshed": 1}
    assert api.call("GET", f"/notices/{final['id']}/pdf").content == b"vecchio"
    redrawn = api.call("GET", f"/notices/{drafts[1]['id']}/pdf").text
    assert "Testo nuovo" in redrawn and "Dettaglio delle superfici, anno 2024" in redrawn
    assert "tel. 0783 3150214." in redrawn and "3150212" not in redrawn
    again = api.call("POST", "/notices", json=_notice(2023, 2024))["items"]
    assert again[1] == {**again[1], "id": drafts[1]["id"], "existing": True}
    with api.session() as db:
        versions = dict(
            db.execute(select(ScarichiNotice.id, ScarichiNotice.template_version)).all()
        )
        actions = db.scalars(select(ScarichiAudit.action)).all()
    assert sorted(versions.values()) == ["scarichi-10-separate", "scarichi-3-separate"]
    assert "refresh_drafts" in actions


def test_guided_steps_preview_and_save_the_comunicazioni_texts(api):
    call = api.call
    api.approved(2024)
    draft = call("POST", "/notices", json=_notice(2024, layout="cumulative"))["items"][0]
    with api.session() as db:
        db.get(ScarichiPayer, (2024, ROADS)).category = None
        db.commit()
    proposed = {"notice_text": "Bozza Comuni {nome}", "payment_text": "Paga {totale}"}
    shown = call(
        "POST", "/wizard/preview", json={"years": [2024], "category": "comune", **proposed}
    )
    assert shown.headers["content-type"] == "application/pdf"
    town = call("GET", "/years/2024/audit")  # nothing was saved by the preview
    assert (
        "Bozza Comuni" not in str(town)
        and "Bozza Comuni" not in call("GET", f"/notices/{draft['id']}/pdf").text
    )
    assert "Bozza Comuni" in shown.text and draft["name"] in shown.text
    missing = {"years": [2024], "category": "ente", **proposed}
    assert "per gli altri enti" in call("POST", "/wizard/preview", 409, json=missing)["detail"]

    texts = {
        "notice_text": "Nuovo Comuni",
        "notice_text_ente": "Nuovo enti",
        "notice_text_privato": "Nuovo privati",
        "payment_text": "Paga {totale}",
    }
    assert call("POST", "/wizard/texts", json={"years": [2024], **texts}) == {
        "years": [2024],
        "refreshed": 1,
    }
    assert "Nuovo Comuni" in call("GET", f"/notices/{draft['id']}/pdf").text
    assert call("GET", "/years/2024")["notice_text_privato"] == "Nuovo privati"
    with api.session() as db:
        reasons = db.scalars(
            select(ScarichiAudit.reason).where(ScarichiAudit.action == "update")
        ).all()
    assert any("procedura guidata" in (reason or "") for reason in reasons)
    wrong = {"years": [2024], **texts, "notice_text": "{sconosciuto}"}
    call("POST", "/wizard/texts", 422, json=wrong)
