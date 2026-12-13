from decimal import Decimal
from types import SimpleNamespace

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.catasto_phase1 import CatDistretto, CatParticella
from app.modules.catasto.services import indici_overview as indici_overview_service
from app.modules.ruolo.models import RuoloAvviso, RuoloImportJob, RuoloParticella, RuoloPartita

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)


def setup_function() -> None:
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)


def teardown_function() -> None:
    Base.metadata.drop_all(bind=engine)


def _fake_preview_recorder(
    calls: list[tuple[str | None, Decimal | None]],
):
    def fake_preview(*, coltura, sup_irrigata_ha, nome_distretto, num_distretto, nome_comune):
        calls.append((coltura, sup_irrigata_ha))
        return SimpleNamespace(
            importo_stimato=(sup_irrigata_ha * Decimal("10"))
            if sup_irrigata_ha is not None
            else None,
            crop_group_label=f"G-{coltura}",
        )

    return fake_preview


def _seed_role_particelle(
    db,
    *,
    distretti: list[tuple[str, str]],
    role_specs: list[tuple],
) -> None:
    for num_distretto, nome_distretto in distretti:
        db.add(CatDistretto(num_distretto=num_distretto, nome_distretto=nome_distretto))
    db.flush()
    ruolo_job = RuoloImportJob(anno_tributario=2025, status="completed")
    db.add(ruolo_job)
    db.flush()
    avviso = RuoloAvviso(
        import_job_id=ruolo_job.id, codice_cnc="CNC-INDICI-ACC-001", anno_tributario=2025
    )
    db.add(avviso)
    db.flush()
    partita = RuoloPartita(
        avviso_id=avviso.id, codice_partita="P-INDICI-ACC-001", comune_nome="Arborea"
    )
    db.add(partita)
    db.flush()
    # (num_distretto, coltura, sup_irrigata_ha, sup_catastale_ha, manut, irrig, ist)
    for index, (
        num_distretto,
        coltura,
        sup_irrigata,
        sup_catastale,
        manut,
        irrig,
        ist,
    ) in enumerate(role_specs):
        particella = CatParticella(
            cod_comune_capacitas=165,
            codice_catastale="A357",
            nome_comune="Arborea",
            foglio="12",
            particella=str(400 + index),
            num_distretto=num_distretto,
            nome_distretto="Distretto",
            superficie_mq=Decimal("1000"),
            is_current=True,
        )
        db.add(particella)
        db.flush()
        db.add(
            RuoloParticella(
                partita_id=partita.id,
                cat_particella_id=particella.id,
                anno_tributario=2025,
                foglio=particella.foglio,
                particella=particella.particella,
                coltura=coltura,
                sup_irrigata_ha=sup_irrigata,
                sup_catastale_ha=sup_catastale,
                importo_manut=manut,
                importo_irrig=irrig,
                importo_ist=ist,
            )
        )
    db.commit()


def test_overview_accumulates_role_amounts_and_estimates_per_breakdown(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    preview_calls: list[tuple[str | None, Decimal | None]] = []
    monkeypatch.setattr(
        indici_overview_service,
        "build_irrigation_tariff_preview",
        _fake_preview_recorder(preview_calls),
    )
    db = TestingSessionLocal()
    _seed_role_particelle(
        db,
        distretti=[("01", "Sinis Nord Est")],
        role_specs=[
            (
                "01",
                "Mais",
                Decimal("1.2500"),
                Decimal("2.0000"),
                Decimal("10.10"),
                Decimal("5.05"),
                Decimal("1.00"),
            ),
            ("01", "Mais", Decimal("1500.0000"), Decimal("0.3000"), Decimal("2.00"), None, None),
            ("01", "Grano", None, Decimal("1.0000"), Decimal("3.00"), Decimal("0.50"), None),
            ("01", None, Decimal("0.5000"), None, None, Decimal("4.00"), Decimal("0.25")),
        ],
    )

    try:
        overview = indici_overview_service.build_indici_overview(db, 2025)
    finally:
        db.close()

    # Il preview riceve la superficie solo se presente e plausibile; None altrimenti.
    assert preview_calls == [
        ("Mais", Decimal("1.2500")),
        ("Mais", None),
        ("Grano", None),
        (None, Decimal("0.5000")),
    ]
    payload = overview.model_dump(mode="json")
    alta = next(item for item in payload["items"] if item["indice_key"] == "alta_pressione")
    assert alta["ruolo_particelle_count"] == 4
    # La superficie assente non conta come invalida; quella implausibile si.
    assert alta["ruolo_metrics_valid_count"] == 3
    assert alta["ruolo_metrics_invalid_count"] == 1
    assert alta["ruolo_metrics_reliable"] is True
    assert alta["ruolo_metrics_warning"] is None
    expected_amounts = {
        "superficie_irrigata_ha": "1.7500",
        "importo_stimato": "17.5000",
        "importo_ruolo": "25.90",
        "importo_ruolo_manutenzione": "15.10",
        "importo_ruolo_irrigazione": "9.55",
        "importo_ruolo_istituzionale": "1.25",
    }
    for entry in (alta, alta["comuni"][0], alta["distretti_analytics"][0]):
        assert {name: entry[name] for name in expected_amounts} == expected_amounts
    assert [entry["key"] for entry in alta["comuni"]] == ["Arborea"]
    assert [entry["key"] for entry in alta["distretti_analytics"]] == ["01"]
    assert alta["colture"] == [
        {
            "coltura": "Mais",
            "gruppo_coltura": "G-Mais",
            "particelle_count": 2,
            "superficie_irrigata_ha": "1.2500",
            "importo_stimato": "12.5000",
            "importo_ruolo": "18.15",
        },
        {
            "coltura": "Grano",
            "gruppo_coltura": "G-Grano",
            "particelle_count": 1,
            "superficie_irrigata_ha": "0",
            "importo_stimato": "0",
            "importo_ruolo": "3.50",
        },
    ]
    assert payload["available_colture"] == ["Grano", "Mais"]


def test_overview_classifies_district_code_variants_via_normalizer(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    preview_calls: list[tuple[str | None, Decimal | None]] = []
    monkeypatch.setattr(
        indici_overview_service,
        "build_irrigation_tariff_preview",
        _fake_preview_recorder(preview_calls),
    )
    db = TestingSessionLocal()
    amount = Decimal("1.00")
    _seed_role_particelle(
        db,
        distretti=[("08", "Canaletta Otto"), ("29a", "Ventinove A")],
        role_specs=[
            ("8", "Mais", Decimal("1.0000"), Decimal("2.0000"), amount, None, None),
            ("08", "Mais", Decimal("2.0000"), Decimal("3.0000"), amount, None, None),
            ("11", "Mais", Decimal("0.5000"), Decimal("1.0000"), amount, None, None),
            ("18", "Mais", Decimal("0.2500"), Decimal("1.0000"), amount, None, None),
            ("291", "Grano", Decimal("1.0000"), Decimal("2.0000"), amount, None, None),
            ("292", "Grano", Decimal("1.0000"), Decimal("2.0000"), amount, None, None),
            ("293", "Grano", Decimal("1.0000"), Decimal("2.0000"), amount, None, None),
        ],
    )

    try:
        payload = indici_overview_service.build_indici_overview(db, 2025).model_dump(mode="json")
        stored_codes = sorted(row.num_distretto for row in db.query(CatParticella).all())
    finally:
        db.close()

    # Q3: la forma salvata di num_distretto non cambia.
    assert stored_codes == ["08", "11", "18", "291", "292", "293", "8"]
    items = {item["indice_key"]: item for item in payload["items"]}
    canaletta = items["canaletta"]
    assert canaletta["ruolo_particelle_count"] == 4
    assert {
        entry["key"]: (
            entry["particelle_count"],
            entry["superficie_irrigata_ha"],
            entry["importo_stimato"],
        )
        for entry in canaletta["distretti_analytics"]
    } == {
        "08": (2, "3.0000", "30.0000"),
        "11": (1, "0.5000", "5.0000"),
        "18": (1, "0.2500", "2.5000"),
    }
    alta = items["alta_pressione"]
    assert {
        entry["key"]: (entry["particelle_count"], entry["importo_stimato"])
        for entry in alta["distretti_analytics"]
    } == {
        "29a": (1, "10.0000"),
        "29b": (1, "10.0000"),
        "29c": (1, "10.0000"),
    }
    assert [distretto["num_distretto"] for distretto in canaletta["distretti"]] == ["08"]
