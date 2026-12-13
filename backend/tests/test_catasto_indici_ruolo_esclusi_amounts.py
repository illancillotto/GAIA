from decimal import Decimal

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.catasto_phase1 import CatParticella
from app.modules.catasto.services.indici_overview import (
    build_ruolo_excluded_particelle,
    build_ruolo_reconciliation,
)
from app.modules.ruolo.models import RuoloAvviso, RuoloImportJob, RuoloParticella, RuoloPartita

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)

ANNO = 2041

# (particella, subalterno, linked num_distretto or None for no link, sup, manut, irrig, ist)
ROLE_ROWS = [
    ("10", None, None, None, None, None, None),
    ("10", None, None, Decimal("0.0000"), Decimal("0.00"), Decimal("0.00"), Decimal("0.00")),
    ("20", "3", "08", Decimal("0.5000"), Decimal("1.50"), None, Decimal("0.00")),
    ("30", None, "8", None, Decimal("2.00"), Decimal("3.25"), None),
    ("40", "1", "01", Decimal("0.2500"), Decimal("4.00"), Decimal("0.00"), Decimal("1.00")),
]


def setup_function() -> None:
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)


def teardown_function() -> None:
    Base.metadata.drop_all(bind=engine)


def _seed() -> None:
    db = TestingSessionLocal()
    try:
        job = RuoloImportJob(anno_tributario=ANNO, status="completed")
        db.add(job)
        db.flush()
        avviso = RuoloAvviso(
            import_job_id=job.id,
            codice_cnc=" CNC-A ",
            anno_tributario=ANNO,
            nominativo_raw="Ditta A",
        )
        db.add(avviso)
        db.flush()
        partita = RuoloPartita(avviso_id=avviso.id, codice_partita="P-A", comune_nome="Arborea")
        db.add(partita)
        db.flush()
        for particella, subalterno, distretto, sup, manut, irrig, ist in ROLE_ROWS:
            cat_id = None
            if distretto is not None:
                cat = CatParticella(
                    cod_comune_capacitas=165,
                    codice_catastale="A357",
                    nome_comune="Arborea",
                    foglio="5",
                    particella=particella,
                    subalterno=subalterno,
                    num_distretto=distretto,
                    is_current=distretto == "01",
                )
                db.add(cat)
                db.flush()
                cat_id = cat.id
            db.add(
                RuoloParticella(
                    partita_id=partita.id,
                    cat_particella_id=cat_id,
                    anno_tributario=ANNO,
                    foglio="5",
                    particella=particella,
                    subalterno=subalterno,
                    sup_irrigata_ha=sup,
                    importo_manut=manut,
                    importo_irrig=irrig,
                    importo_ist=ist,
                )
            )
        db.commit()
    finally:
        db.close()


@pytest.mark.parametrize(
    ("particella", "expected"),
    [
        (
            "10",
            {
                "reason_key": "non_collegata",
                "subalterno": None,
                "catasto_num_distretto": None,
                "righe_ruolo_count": 2,
                "superficie_irrigata_ha": "0",
                "importo_ruolo": "0",
                "importo_ruolo_manutenzione": "0",
                "importo_ruolo_irrigazione": "0",
                "importo_ruolo_istituzionale": "0",
            },
        ),
        (
            "20",
            {
                "reason_key": "catasto_non_corrente_o_assente",
                "subalterno": "3",
                "catasto_num_distretto": "08",
                "righe_ruolo_count": 1,
                "superficie_irrigata_ha": "0.5000",
                "importo_ruolo": "1.50",
                "importo_ruolo_manutenzione": "1.50",
                "importo_ruolo_irrigazione": "0",
                "importo_ruolo_istituzionale": "0",
            },
        ),
        (
            "30",
            {
                "reason_key": "catasto_non_corrente_o_assente",
                "subalterno": None,
                "catasto_num_distretto": "8",
                "righe_ruolo_count": 1,
                "superficie_irrigata_ha": "0",
                "importo_ruolo": "5.25",
                "importo_ruolo_manutenzione": "2.00",
                "importo_ruolo_irrigazione": "3.25",
                "importo_ruolo_istituzionale": "0",
            },
        ),
    ],
)
def test_excluded_particelle_zero_and_null_amounts_and_optional_labels(
    particella: str, expected: dict[str, object]
) -> None:
    _seed()
    db = TestingSessionLocal()
    try:
        payload = build_ruolo_excluded_particelle(db, ANNO)
    finally:
        db.close()

    assert payload.total == 3
    item = next(entry for entry in payload.items if entry.particella == particella)
    assert item.comune_nome == "Arborea"
    assert item.foglio == "5"
    assert item.avvisi == ["CNC-A"]
    assert item.nominativi == ["Ditta A"]
    assert item.partite == ["P-A"]
    for field_name, value in expected.items():
        actual = getattr(item, field_name)
        assert (str(actual) if isinstance(actual, Decimal) else actual) == value, field_name


def test_reconciliation_zero_and_null_amounts_keep_decimal_exponents() -> None:
    _seed()
    db = TestingSessionLocal()
    try:
        payload = build_ruolo_reconciliation(db, ANNO)
    finally:
        db.close()

    expected = {
        "righe_ruolo_totali_count": 5,
        "righe_ruolo_incluse_count": 1,
        "righe_ruolo_escluse_count": 4,
        "importo_ruolo_totale": "11.75",
        "importo_ruolo_incluso": "5.00",
        "importo_ruolo_escluso": "6.75",
        "importo_ruolo_escluso_manutenzione": "3.50",
        "importo_ruolo_escluso_irrigazione": "3.25",
        "importo_ruolo_escluso_istituzionale": "0",
        "superficie_irrigata_esclusa_ha": "0.5000",
    }
    for field_name, value in expected.items():
        actual = getattr(payload, field_name)
        assert (str(actual) if isinstance(actual, Decimal) else actual) == value, field_name
    reasons = {reason.key: reason for reason in payload.reasons}
    assert sorted(reasons) == ["catasto_non_corrente_o_assente", "non_collegata"]
    assert str(reasons["non_collegata"].importo_ruolo) == "0"
    assert str(reasons["non_collegata"].superficie_irrigata_ha) == "0"
    assert str(reasons["catasto_non_corrente_o_assente"].importo_ruolo) == "6.75"
