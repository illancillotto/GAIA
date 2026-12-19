"""Accorpamenti nella verifica territoriale: lettura, filtro e testo delle visure.

Dati sintetici su SQLite isolato, con gli stessi scenari base della verifica territoriale.
"""

from __future__ import annotations

from datetime import date
from uuid import uuid4

import pytest
from sqlalchemy import select

from app.models.application_user import ApplicationUser
from app.modules.catasto.verifiche import accorpamenti
from app.modules.catasto.verifiche.collegamenti import documenti_leggibili
from app.modules.catasto.verifiche.models import CatAccorpamento
from app.modules.catasto.verifiche.visure_soppressione import Registro, Visura
from app.modules.ruolo.models import RuoloImportJob
from tests.test_catasto_verifiche_territoriali import (  # noqa: F401 - stesso ambiente di prova
    NO_CATASTO,
    READER,
    URL,
    _headers,
    _particella,
    _ruolo_row,
    _ruolo_snapshot,
    engine_factory,
    env,
)


def _legame(db, vecchia, grande, **extra) -> None:
    valori = {
        "certezza": "visura",
        "quota": 1,
        "superficie_mq": 900,
        "superficie_assorbente_mq": 3000,
        **extra,
    }
    db.add(CatAccorpamento(particella_id=vecchia.id, assorbente_id=grande.id, **valori))


def _a_ruolo(db, particella, *superfici: float, anno: int = 2025) -> None:
    job = db.scalar(select(RuoloImportJob).where(RuoloImportJob.anno_tributario == anno))
    for superficie in superfici:
        riga, _ = _ruolo_row(db, job, anno, particella.particella, cat_particella_id=particella.id)
        riga.sup_catastale_are = superficie


@pytest.fixture
def accorpate(env):  # noqa: F811 - fixture importata sopra
    db, client, data = env
    parti = {
        nome: _particella(db, numero, distretto, x)
        for nome, numero, distretto, x in (
            ("grande", "1274", "8", 8.7),
            ("intera", "7", "8", 8.71),
            ("divisa", "9", "8", 8.72),
            ("media", "50", "11", 8.73),
            ("media_vecchia", "51", "11", 8.74),
            ("coperta", "60", "8", 8.75),
            ("coperta_vecchia", "61", "8", 8.76),
            ("assente", "70", "8", 8.77),
            ("assente_vecchia", "71", "8", 8.78),
        )
    }
    _legame(
        db,
        parti["intera"],
        parti["grande"],
        soppressa_dal=date(2025, 11, 3),
        documento_id=data["document"].id,
    )
    _legame(db, parti["divisa"], parti["grande"], quota=0.5, superficie_mq=400)
    _legame(
        db,
        parti["media_vecchia"],
        parti["media"],
        certezza="probabile",
        superficie_assorbente_mq=1000,
    )
    _legame(db, parti["coperta_vecchia"], parti["coperta"], superficie_assorbente_mq=1000)
    _legame(db, parti["assente_vecchia"], parti["assente"], superficie_assorbente_mq=9000)
    # Due cointestatari ripetono la stessa superficie: conta una volta sola.
    _a_ruolo(db, parti["grande"], 61, 61)
    _a_ruolo(db, parti["intera"], 880)
    # Due quote della stessa particella, diverse: si sommano.
    _a_ruolo(db, parti["divisa"], 100, 300)
    _a_ruolo(db, parti["media_vecchia"], 500)
    _a_ruolo(db, parti["coperta"], 950)
    db.commit()
    return db, client, data, parti


def _elenco(client, **params) -> list[tuple[str, dict]]:
    response = client.get(URL, params={"accorpamenti": True, **params}, headers=_headers(READER))
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["total"] == len(body["items"]) and body["perimetro_richiesto"] is False
    return [(item["riferimento"]["particella"], item["accorpamento"]) for item in body["items"]]


def test_filter_lists_partially_registered_parcels_by_missing_surface(accorpate):
    _, client, _, _ = accorpate
    # 3000 - (61 + 880 + 400 / 2) = 1859; 1000 - 500 = 500. Coperta e assente restano fuori.
    grande = ("1274", {"assorbite": 2, "superficie_mancante_mq": 1859})
    media = ("50", {"assorbite": 1, "superficie_mancante_mq": 500})
    assert _elenco(client) == [grande, media]
    assert _elenco(client, distretto="8") == [grande]
    assert _elenco(client, foglio="12", particella="50") == [media]
    assert _elenco(client, stato="verificata") == []
    summary = client.get(
        f"{URL}/riepilogo", params={"accorpamenti": True}, headers=_headers(READER)
    ).json()
    assert (summary["totale"], summary["perimetro_richiesto"]) == (2, False)
    layer = client.get(
        f"{URL}/layer", params={"accorpamenti": True}, headers=_headers(READER)
    ).json()
    assert len(layer["features"]) == 2


def test_ordinary_list_is_unchanged_and_has_no_merger_data(accorpate):
    _, client, _, _ = accorpate
    body = client.get(URL, params={"distretto": "8"}, headers=_headers(READER)).json()
    numeri = {item["riferimento"]["particella"] for item in body["items"]}
    # Le particelle a ruolo, accorpate o no, restano fuori dal perimetro ordinario.
    assert numeri == {"100", "61", "70", "71"}
    assert all(item["accorpamento"] is None for item in body["items"])


def _dettaglio(client, particella, anno: int = 2025) -> dict:
    response = client.get(
        f"{URL}/particelle/{particella.id}", params={"anno": anno}, headers=_headers(READER)
    )
    assert response.status_code == 200, response.text
    return response.json()


def test_detail_of_the_absorbing_parcel_compares_surfaces(accorpate):
    db, client, data, parti = accorpate
    before = _ruolo_snapshot(db)
    body = _dettaglio(client, parti["grande"])
    assert body["confluita_in"] is None
    box = body["accorpamento"]
    intera, divisa = box.pop("assorbite")
    assert box == {
        "superficie_attuale_mq": 3000,
        "superficie_ruolo_mq": 61,
        "totale_ruolo_mq": 1141,
        "superficie_mancante_mq": 1859,
        "da_controllare": True,
    }
    assert intera["riferimento"]["particella"] == "7"
    assert (intera["certezza"], intera["soppressa_dal"]) == ("visura", "2025-11-03")
    assert intera["documento_id"] == str(data["document"].id)
    assert (divisa["quota"], divisa["superficie_ruolo_mq"], divisa["documento_id"]) == (
        0.5,
        400,
        None,
    )
    assert _ruolo_snapshot(db) == before


def test_detail_without_ruolo_or_fully_covered_is_not_flagged(accorpate):
    _, client, _, parti = accorpate
    coperta = _dettaglio(client, parti["coperta"])["accorpamento"]
    assert (coperta["da_controllare"], coperta["superficie_mancante_mq"]) == (False, 50)
    assente = _dettaglio(client, parti["assente"])["accorpamento"]
    assert (assente["da_controllare"], assente["superficie_ruolo_mq"]) == (False, None)
    # In un altro anno il confronto usa le righe di quell'anno.
    altro_anno = _dettaglio(client, parti["grande"], anno=2024)["accorpamento"]
    assert (altro_anno["totale_ruolo_mq"], altro_anno["da_controllare"]) == (0, False)


def test_detail_of_the_suppressed_parcel_points_to_the_current_one(accorpate):
    _, client, data, parti = accorpate
    body = _dettaglio(client, parti["intera"])
    assert body["accorpamento"] is None
    confluita = body["confluita_in"]
    assert confluita["particella_id"] == str(parti["grande"].id)
    assert (confluita["riferimento"]["particella"], confluita["superficie_mq"]) == ("1274", 3000)
    assert confluita["documento_id"] == str(data["document"].id)
    normale = _dettaglio(client, data["target"])
    assert (normale["accorpamento"], normale["confluita_in"]) == (None, None)


def test_document_is_hidden_from_who_cannot_read_it(accorpate):
    db, _, data, parti = accorpate
    estraneo = db.get(ApplicationUser, NO_CATASTO)
    assert documenti_leggibili(db, [data["document"].id], estraneo) == set()
    confluita = accorpamenti.confluita_in(db, parti["intera"].id, 2025, estraneo)
    assert confluita.documento_id is None and confluita.soppressa_dal == date(2025, 11, 3)


# --- Testo delle visure -------------------------------------------------------------------

PROPRIA = (
    "Catasto Terreni Foglio: 4 Particella: 1203\n"
    "Numero di mappa soppresso dal 03/11/2025\n"
    "La soppressione ha originato e/o variato i seguenti immobili\n"
    "Foglio:4 Particella:1274 ;\n"
    "Situazione dell'unità immobiliare dal 01/01/2000\n"
    "Foglio:4 Particella:9999 ;"
)
TERRALBA = (
    "Dati identificativi alla data di soppressione\nVariazione in soppressione del 10/12/2025"
)
ASSORBENTE = (
    "Catasto Terreni Foglio: 4 Particella: 1274\n"
    "Nella variazione sono stati soppressi i seguenti immobili:\n"
    "Foglio:4 Particella:1300 ; Foglio:4 Particella:1301 ;\n"
    "Sono stati inoltre variati i seguenti immobili:\nFoglio:4 Particella:1400 ;"
)


def _visura(particella: str, testo: str, giorno: date | None = date(2026, 8, 1)) -> Visura:
    return Visura(uuid4(), ("L122", "4", particella), giorno, testo)


def _cerca(registro: Registro, particella: str, assorbente: str = "1274", con_visura=()):
    return registro.cerca(("L122", "4", particella), ("4", assorbente), set(con_visura))


def test_own_visura_proves_suppression_date_and_destination():
    visura = _visura("1203", PROPRIA)
    prova = _cerca(Registro.da_visure([visura]), "1203")
    assert prova.documento_id == visura.documento_id
    assert (prova.dal, prova.confluite_in) == (date(2025, 11, 3), {("4", "1274")})


def test_alternative_suppression_layouts():
    registro = Registro.da_visure(
        [
            _visura("1", TERRALBA),
            _visura("2", "Numeri di mappa soppressi"),
            # La variazione da sola riguarda altri immobili, non la particella della visura.
            _visura("3", "Variazione in soppressione del 10/12/2025"),
        ]
    )
    assert _cerca(registro, "1").dal == date(2025, 12, 10)
    assert _cerca(registro, "2").dal is None
    assert _cerca(registro, "3") is None


def test_latest_own_visura_wins():
    vecchia = _visura("1203", PROPRIA.replace("03/11/2025", "01/01/2020"), None)
    nuova = _visura("1203", PROPRIA)
    for ordine in ([vecchia, nuova], [nuova, vecchia]):
        assert _cerca(Registro.da_visure(ordine), "1203").documento_id == nuova.documento_id


def test_parcels_named_in_another_visura():
    visura = _visura("1274", ASSORBENTE)
    registro = Registro.da_visure([visura])
    prova = _cerca(registro, "1300")
    assert (prova.documento_id, prova.confluite_in) == (visura.documento_id, {("4", "1274")})
    altrove = _cerca(registro, "1301", assorbente="77")
    assert altrove.documento_id == visura.documento_id and altrove.confluite_in == frozenset()
    # Variata non significa soppressa; la visura propria senza soppressione prevale.
    assert _cerca(registro, "1400") is None
    assert _cerca(registro, "1300", con_visura=[("L122", "4", "1300")]) is None
