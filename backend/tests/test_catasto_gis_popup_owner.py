from datetime import UTC, datetime
from unittest.mock import AsyncMock, Mock

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.core.database import Base
from app.models.catasto_phase1 import (
    CatCapacitasCertificato,
    CatCapacitasIntestatario,
    CatImportBatch,
    CatParticella,
    CatUtenzaIntestatario,
    CatUtenzaIrrigua,
)
from app.modules.catasto.routes import anagrafica
from app.modules.catasto.services.gis_popup_owner import (
    load_live_titolare,
    load_local_titolare,
)
from app.modules.elaborazioni.capacitas.models import CapacitasTerrenoCertificato

COLLECTED_AT = datetime(2026, 9, 19, tzinfo=UTC)
MARRUBIU = {
    "comune_label": "Marrubiu",
    "terreni": [{"foglio": "027", "particella": "0326", "sub": "0"}],
}


@pytest.fixture
def parcel_db():
    tables = [
        model.__table__
        for model in (
            CatImportBatch,
            CatParticella,
            CatUtenzaIrrigua,
            CatUtenzaIntestatario,
            CatCapacitasCertificato,
            CatCapacitasIntestatario,
        )
    ]
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine, tables=tables)
    with Session(engine) as db:
        parcel = CatParticella(
            cod_comune_capacitas=283, nome_comune="MARRUBIU", foglio="27", particella="326"
        )
        db.add(parcel)
        db.flush()
        yield db, parcel
    engine.dispose()


def add_utenza(db, parcel, name="Soggetto utenza"):
    batch = CatImportBatch(
        filename="test.csv", tipo="utenze", anno_campagna=2025, status="completed"
    )
    db.add(batch)
    db.flush()
    utenza = CatUtenzaIrrigua(
        import_batch_id=batch.id,
        particella_id=parcel.id,
        cco="PARTITA",
        anno_campagna=2025,
        denominazione=name,
    )
    db.add(utenza)
    db.flush()
    return utenza


def link_owner(
    db, utenza, certificate_payload, *, titles="Proprietà 1/1", name="Soggetto certificato"
):
    cert = CatCapacitasCertificato(
        cco="PARTITA", collected_at=COLLECTED_AT, parsed_json=certificate_payload
    )
    db.add(cert)
    db.flush()
    db.add_all(
        [
            CatUtenzaIntestatario(
                utenza_id=utenza.id,
                idxesa="OWNER",
                anno_riferimento=2025,
                denominazione=name,
                titoli=titles,
                collected_at=COLLECTED_AT,
            ),
            CatCapacitasIntestatario(
                certificato_id=cert.id, idxesa="OWNER", collected_at=COLLECTED_AT
            ),
        ]
    )
    db.flush()


@pytest.mark.parametrize(
    ("payload", "titles", "name", "expected_source"),
    [
        (MARRUBIU, "Proprietà 1/1", "Soggetto certificato", "intestatario"),
        (MARRUBIU, "Proprietà 0/0", "Soggetto certificato", "utenza"),
        (MARRUBIU, None, None, "utenza"),
        (
            {**MARRUBIU, "terreni": [None, {"foglio": "27", "particella": "347", "sub": "6339"}]},
            None,
            "Altro soggetto",
            "utenza",
        ),
        ({**MARRUBIU, "comune_label": "Arborea"}, None, "Altro soggetto", "utenza"),
        (
            {**MARRUBIU, "terreni": [{"foglio": "27", "particella": "326", "sub": "A"}]},
            None,
            "Altro soggetto",
            "utenza",
        ),
        ({**MARRUBIU, "terreni": None}, None, "Altro soggetto", "utenza"),
        ({**MARRUBIU, "comune_label": None}, None, "Altro soggetto", "utenza"),
        ([], None, "Altro soggetto", "utenza"),
    ],
)
def test_popup_displays_only_owners_with_a_matching_certificate(
    parcel_db, payload, titles, name, expected_source
):
    db, parcel = parcel_db
    utenza = add_utenza(db, parcel)
    link_owner(db, utenza, payload, titles=titles, name=name)

    result = load_local_titolare(db, parcel)

    assert result.source == expected_source
    if expected_source == "intestatario":
        assert (result.denominazione, result.cco, result.titoli) == (name, "PARTITA", titles)
    else:
        assert (result.denominazione, result.cco, result.titoli) == ("Soggetto utenza", None, None)


def test_popup_skips_a_foreign_certificate_before_using_a_valid_annual_owner(parcel_db):
    db, parcel = parcel_db
    utenza = add_utenza(db, parcel)
    link_owner(db, utenza, {**MARRUBIU, "terreni": [{"foglio": "27", "particella": "347"}]})
    # An earlier independent annual entry remains usable after the newer snapshot is rejected.
    db.add(
        CatUtenzaIntestatario(
            utenza_id=utenza.id,
            anno_riferimento=2024,
            denominazione="Annualità precedente",
            collected_at=datetime(2024, 12, 31, tzinfo=UTC),
        )
    )
    owner = load_local_titolare(db, parcel)
    assert (owner.denominazione, owner.source) == ("Annualità precedente", "intestatario")


@pytest.mark.parametrize(
    "mode", ["matching", "company", "mismatch", "empty", "unavailable", "no-context", "error"]
)
def test_live_popup_requires_the_certificate_to_cover_the_parcel(parcel_db, monkeypatch, mode):
    db, parcel = parcel_db
    if mode != "no-context":
        add_utenza(db, parcel, name=None)
    resolver = Mock()
    resolver.close = AsyncMock()
    resolver._resolve_cert_params.return_value = (
        None if mode == "no-context" else ("PARTITA", "283", "097", "32", "00000")
    )
    certificate = CapacitasTerrenoCertificato.model_validate(
        {
            **MARRUBIU,
            "intestatari": [
                {},
                {"denominazione": "Quota zero", "titoli": "Proprietà 0/0"},
            ]
            + (
                [
                    {
                        "denominazione": "Soggetto certificato",
                        "titoli": "Proprietà 1/1",
                        "codice_fiscale": " 01234567890 " if mode == "company" else None,
                    }
                ]
                if mode != "empty"
                else []
            ),
        }
    )
    if mode == "mismatch":
        certificate.terreni[0].particella = "347"
    resolver._fetch_certificato = AsyncMock(
        return_value=None if mode == "unavailable" else certificate,
        side_effect=RuntimeError("Test unavailable") if mode == "error" else None,
    )
    monkeypatch.setattr(anagrafica, "_CapacitasLiveResolver", Mock(return_value=resolver))
    monkeypatch.setattr(anagrafica, "_build_match", Mock())

    assert load_local_titolare(db, parcel) is None
    result = load_live_titolare(db, parcel)

    if mode in {"matching", "company"}:
        assert result.partita_iva == ("01234567890" if mode == "company" else None)
        assert (result.source, result.denominazione, result.cco) == (
            "capacitas",
            "Soggetto certificato",
            None,
        )
    else:
        assert result is None
    resolver.close.assert_awaited_once()
