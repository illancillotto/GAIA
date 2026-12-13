"""Documenti stampati della pratica: contenuto, filigrane, rifiuti e PDF."""

from __future__ import annotations

import re
import subprocess
from html import unescape
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest

from app.models.application_user import ApplicationUser
from app.modules.ruolo.pratiche import documenti_dati, documenti_modelli, documenti_pdf
from app.modules.ruolo.pratiche.models import RuoloEuribor, RuoloPratica
from app.modules.utenze.models import AnagraficaPerson

from .conftest import EDITOR, URL, VIEWER, avviso, headers, persona, ruolo

CF, ALTRO_CF = "RSSMRA80A01H501U", "VRDLGI70B02H501K"
NUMERO, SECONDO = "020220000000017", "020230000000015"


@pytest.fixture
def caso(pronta) -> SimpleNamespace:
    with pronta.factory() as db:
        soggetto = persona(db, CF, comune_residenza="Arborea")
        primo = avviso(db, soggetto, "2022", NUMERO)
        ruolo(db, NUMERO, 2022, t0648=120, t0985=30)
        secondo = avviso(db, soggetto, "2023", SECONDO)
        ruolo(db, SECONDO, 2023, t0648=150)
        db.get(ApplicationUser, EDITOR).full_name = "Operatore Prova"
        db.commit()
    return SimpleNamespace(
        client=pronta.client,
        factory=pronta.factory,
        soggetto=str(soggetto),
        avvisi=(str(primo), str(secondo)),
    )


def _crea(caso, *, righe: list[dict] | None = None, istanza: dict | None = None, **calcolo) -> dict:
    payload = {
        "subject_id": caso.soggetto,
        "istanza": istanza,
        "calcolo": {
            "data_calcolo": "2026-10-28",
            "righe": righe or [{"avviso_id": caso.avvisi[0], "notifica": "PEC del 10/01/2026"}],
        }
        | calcolo,
    }
    response = caso.client.post(URL, json=payload, headers=headers(EDITOR))
    assert response.status_code == 201, response.text
    return response.json()


def _testo(caso, pratica: dict, tipo: str) -> str:
    """Il testo del documento, senza stile né marcatori."""
    with caso.factory() as db:
        dati = documenti_dati.carica(db, UUID(pratica["id"]))
        html = getattr(documenti_modelli, tipo)(dati)
    corpo = re.sub(r"<style>.*?</style>", "", html, flags=re.S)
    return re.sub(r"\s+", " ", unescape(re.sub(r"<[^>]+>", " ", corpo)))


RATE = {"n_rate": 2, "data_prima_rata": "2026-11-30"}


def test_istanza_prints_request_amounts_and_plan(caso) -> None:
    pratica = _crea(caso, istanza={"telefono": "0783 1", "bollettino": "B-77"}, **RATE)
    testo = _testo(caso, pratica, "istanza")
    assert "n. 2 rate mensili" in testo
    assert "pari a € 2,50 per ciascuna rata" in testo
    assert NUMERO in testo
    assert "Prova Persona" in testo and "Arborea" in testo and "0783 1" in testo
    assert "B-77" in testo
    assert "Prima rata con scadenza il 30/11/2026" in testo
    assert f"Causale per questa pratica: {NUMERO}, {CF}" in testo
    assert "IT15L0760117400001007214826" in testo
    totale = pratica["totale"].replace(".", ",")
    assert f"(al 28/10/2026) € {totale}" in testo
    assert "Istruttore Operatore Prova" in testo


def test_brackets_come_from_the_parameters_of_the_pratica(caso) -> None:
    testo = _testo(caso, _crea(caso), "istanza")
    assert (
        "Fasce: da € 100,00 a € 300,00 n. 2 rate; da € 300,01 a € 500,00 n. 4 rate; "
        "da € 500,01 a € 1.000,00 n. 6 rate; da € 1.000,01 a € 5.000,00 n. 12 rate; "
        "oltre € 5.000,00 n. 18 rate." in testo
    )


def test_istanza_without_rates_or_applicant_leaves_blanks(caso) -> None:
    testo = _testo(caso, _crea(caso), "istanza")
    assert "n. ____ rate mensili" in testo
    assert "Piano di rateizzazione" not in testo
    assert "Arborea" not in testo


def test_rate_interest_excluded_and_no_first_due_date(caso) -> None:
    pratica = _crea(caso, n_rate=2, escludi_interessi_rate=True)
    istanza = _testo(caso, pratica, "istanza")
    assert "esclusi" in istanza and "Prima rata" not in istanza
    assert "senza interessi di rateizzazione" in _testo(caso, pratica, "riepilogo")


@pytest.mark.parametrize(
    ("istanza", "atteso"),
    [
        ({}, "X In proprio Per conto di"),
        ({"qualita": "proprietario"}, "X In proprio Per conto di"),
        (
            {"qualita": "erede", "codice_fiscale": ALTRO_CF, "nome": "Altra Persona"},
            f"In proprio X Per conto di Prova Persona - C.F. {CF} (in qualità di erede)",
        ),
        (
            {"codice_fiscale": ALTRO_CF, "nome": "Altra Persona"},
            f"In proprio X Per conto di Prova Persona - C.F. {CF}",
        ),
        ({"qualita": "per conto di"}, "In proprio X Per conto di Prova Persona"),
    ],
)
def test_ricevuta_says_who_collects_the_documents(caso, istanza, atteso) -> None:
    assert atteso in _testo(caso, _crea(caso, istanza=istanza), "ricevuta")


def test_ricevuta_lists_notices_with_their_notification(caso) -> None:
    testo = _testo(caso, _crea(caso, istanza={"bollettino": "B-77"}, **RATE), "ricevuta")
    assert f"{NUMERO} 2022 PEC del 10/01/2026" in testo
    assert "Bollettino di pagamento n. B-77" in testo
    assert "piano di rateizzazione in n. 2 rate mensili" in testo
    senza = _testo(caso, _crea(caso), "ricevuta")
    assert "____________" in senza and "piano di rateizzazione" not in senza


def test_riepilogo_shows_the_whole_calculation(caso) -> None:
    righe = [
        {"avviso_id": caso.avvisi[0], "data_inizio": "2025-01-01"},
        {"avviso_id": caso.avvisi[1], "interessi": False},
    ]
    pratica = _crea(
        caso,
        righe=righe,
        acconto_importo="20",
        acconto_data="2026-06-30",
        euribor_manuale="0.02",
        **RATE,
    )
    testo = _testo(caso, pratica, "riepilogo")
    assert "Euribor 3M 2,000% (manuale)" in testo
    assert "01/01/2025 - 28/10/2026 *" in testo
    assert "* periodo degli interessi indicato sul ruolo" in testo
    assert "Acconto di € 20,00 del 30/06/2026" in testo
    assert "% INCASS:" in testo
    assert "30/12/2026" in testo


def test_unselected_rows_are_left_out_and_engine_notes_are_printed(caso) -> None:
    righe = [
        {"avviso_id": caso.avvisi[0], "selezionata": False},
        {"avviso_id": caso.avvisi[1]},
    ]
    testo = _testo(caso, _crea(caso, righe=righe, data_calcolo="2030-01-01"), "riepilogo")
    assert SECONDO in testo and NUMERO not in testo
    assert "Avvisi: Euribor alla data di calcolo" in testo
    assert "Rateizzazione" not in testo


def test_missing_euribor_and_unknown_operator(caso) -> None:
    with caso.factory() as db:
        db.query(RuoloEuribor).delete()
        db.commit()
    pratica = _crea(caso)
    with caso.factory() as db:
        db.get(RuoloPratica, UUID(pratica["id"])).updated_by = None
        db.commit()
    assert "Euribor 3M n.d." in _testo(caso, pratica, "riepilogo")


def test_watermark_follows_the_state_and_confirmed_data_stay_frozen(caso) -> None:
    pratica = _crea(caso, istanza={})
    assert "BOZZA" in _testo(caso, pratica, "istanza")
    url = f"{URL}/{pratica['id']}"
    caso.client.post(f"{url}/conferma", json={"versione": 1}, headers=headers(EDITOR))
    with caso.factory() as db:
        db.get(AnagraficaPerson, UUID(caso.soggetto)).comune_residenza = "Cabras"
        db.commit()
    testo = _testo(caso, pratica, "istanza")
    assert "BOZZA" not in testo
    assert "Arborea" in testo and "Cabras" not in testo
    caso.client.post(f"{url}/annulla", json={"versione": 2, "motivo": "errore"})
    assert "ANNULLATA" in _testo(caso, pratica, "istanza")


def test_names_are_escaped(caso) -> None:
    pratica = _crea(caso, istanza={"nome": "<script>x</script>", "codice_fiscale": CF})
    with caso.factory() as db:
        html = documenti_modelli.istanza(documenti_dati.carica(db, UUID(pratica["id"])))
    assert "<script>" not in html


def test_pdf_download(caso, monkeypatch, tmp_path) -> None:
    stampato = tmp_path / "documento.pdf"
    stampato.write_bytes(b"%PDF-prova")
    monkeypatch.setattr(documenti_pdf, "_find_chromium_binary", lambda: "/usr/bin/chromium")
    monkeypatch.setattr(documenti_pdf, "_render_gaia_html_to_pdf", lambda *_, **__: stampato)
    url = f"{URL}/{_crea(caso)['id']}/documenti"
    response = caso.client.get(f"{url}/ricevuta", headers=headers(VIEWER))
    assert (response.status_code, response.content) == (200, b"%PDF-prova")
    assert response.headers["content-type"] == "application/pdf"
    assert (
        'filename="Ricevuta_consegna_Prova_Persona_2026-10-28.pdf"'
        in (response.headers["content-disposition"])
    )
    assert response.headers["cache-control"] == "private, no-store"
    assert caso.client.get(f"{url}/altro").status_code == 422
    assert caso.client.get(f"{URL}/{uuid4()}/documenti/istanza").status_code == 404


def test_pdf_failures_are_reported(caso, monkeypatch) -> None:
    def scaduto(*_, **__):
        raise subprocess.TimeoutExpired("chromium", 90)

    url = f"{URL}/{_crea(caso)['id']}/documenti/istanza"
    monkeypatch.setattr(documenti_pdf, "_render_gaia_html_to_pdf", scaduto)
    monkeypatch.setattr(documenti_pdf, "_find_chromium_binary", lambda: "/usr/bin/chromium")
    assert caso.client.get(url).status_code == 503
    monkeypatch.setattr(documenti_pdf, "_find_chromium_binary", lambda: None)
    assert "Chromium" in caso.client.get(url).json()["detail"]


def test_file_name_without_latin_letters() -> None:
    assert documenti_pdf._per_file("Società d'Àrborea") == "Societa_d_Arborea"
    assert documenti_pdf._per_file("—") == "pratica"


def test_imported_pratiche_cannot_be_reprinted(caso) -> None:
    pratica = _crea(caso)
    with caso.factory() as db:
        db.get(RuoloPratica, UUID(pratica["id"])).origine = "registro_app"
        db.commit()
    response = caso.client.get(f"{URL}/{pratica['id']}/documenti/istanza")
    assert response.status_code == 409
    assert "registro dell'app" in response.json()["detail"]
