from __future__ import annotations

import math
import sys
import types
import uuid
from collections.abc import Generator
from datetime import date, datetime

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models.catasto import CatastoParcel
from app.models.catasto_phase1 import CatImportBatch, CatParticella
from app.modules.ruolo.models import RuoloAvviso, RuoloParticella, RuoloPartita

shapely_module = types.ModuleType("shapely")
shapely_geometry_module = types.ModuleType("shapely.geometry")
shapely_geometry_module.shape = lambda geometry: geometry
shapely_module.geometry = shapely_geometry_module
sys.modules.setdefault("shapely", shapely_module)
sys.modules.setdefault("shapely.geometry", shapely_geometry_module)

from app.modules.catasto.services import gis_service  # noqa: E402 - needs the shapely stub above

engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
CURRENT_YEAR = datetime.now().year


@pytest.fixture(autouse=True)
def setup_database() -> Generator[None, None, None]:
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)


@pytest.fixture
def db() -> Generator:
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()


def _add_particella(db, *, subalterno: str | None = None) -> CatParticella:
    batch_id = uuid.uuid4()
    db.add(
        CatImportBatch(
            id=batch_id,
            filename="batch.csv",
            tipo="utenze",
            anno_campagna=2025,
            status="completed",
        )
    )
    particella = CatParticella(
        id=uuid.uuid4(),
        cod_comune_capacitas=95,
        codice_catastale="A357",
        nome_comune="ARBOREA",
        foglio="5",
        particella="50",
        subalterno=subalterno,
        source_type="test",
        import_batch_id=batch_id,
        valid_from=date(2025, 1, 1),
        is_current=True,
        suppressed=False,
    )
    db.add(particella)
    db.flush()
    return particella


def _add_parcel(db, *, subalterno: str | None = None, foglio: str = "5") -> uuid.UUID:
    parcel_id = uuid.uuid4()
    db.add(
        CatastoParcel(
            id=parcel_id,
            comune_codice="A357",
            comune_nome="ARBOREA",
            foglio=foglio,
            particella="50",
            subalterno=subalterno,
            valid_from=2020,
        )
    )
    return parcel_id


def _add_partita(db, *, codice_partita: str, codice_cnc: str, anno: int) -> uuid.UUID:
    avviso_id = uuid.uuid4()
    partita_id = uuid.uuid4()
    db.add(
        RuoloAvviso(
            id=avviso_id,
            import_job_id=uuid.uuid4(),
            codice_cnc=codice_cnc,
            anno_tributario=anno,
            codice_fiscale_raw="03122560927",
        )
    )
    db.add(
        RuoloPartita(
            id=partita_id,
            avviso_id=avviso_id,
            codice_partita=codice_partita,
            comune_nome="ARBOREA",
        )
    )
    return partita_id


def _add_riga(
    db, *, partita_id: uuid.UUID, parcel_id: uuid.UUID, cat_particella_id, anno: int, **values
) -> None:
    db.add(
        RuoloParticella(
            id=uuid.uuid4(),
            partita_id=partita_id,
            anno_tributario=anno,
            foglio="5",
            particella="50",
            catasto_parcel_id=parcel_id,
            cat_particella_id=cat_particella_id,
            **values,
        )
    )


def _item_tuple(item) -> tuple:
    return (
        item.anno_tributario,
        item.domanda_irrigua,
        item.subalterno,
        item.coltura,
        item.sup_catastale_ha,
        item.sup_irrigata_ha,
        item.importo_manut_euro,
        item.importo_irrig_euro,
        item.importo_ist_euro,
        item.importo_totale_euro,
        item.codice_partita,
        item.codice_cnc,
    )


def test_exact_summary_selects_latest_year_orders_rows_and_rounds_totals(db) -> None:
    particella = _add_particella(db)
    parcel_id = _add_parcel(db)
    partita_b = _add_partita(db, codice_partita="000000002/00000", codice_cnc="CNC-B", anno=2025)
    partita_a = _add_partita(db, codice_partita="000000001/00000", codice_cnc="CNC-A", anno=2025)
    common = {"parcel_id": parcel_id, "cat_particella_id": particella.id}
    _add_riga(
        db,
        partita_id=partita_b,
        anno=2025,
        subalterno="2",
        coltura="MAIS",
        domanda_irrigua="D1",
        sup_catastale_ha=0.1,
        sup_irrigata_ha=None,
        importo_manut=0.1,
        importo_irrig=None,
        importo_ist=0.2,
        **common,
    )
    _add_riga(
        db,
        partita_id=partita_a,
        anno=2025,
        subalterno="2",
        coltura="MAIS",
        sup_catastale_ha=0.2,
        sup_irrigata_ha=0.3333,
        importo_manut=0.2,
        importo_irrig=1.15,
        importo_ist=None,
        **common,
    )
    _add_riga(
        db,
        partita_id=partita_a,
        anno=2025,
        subalterno=None,
        coltura="ERBA",
        sup_catastale_ha=None,
        sup_irrigata_ha=None,
        importo_manut=None,
        importo_irrig=None,
        importo_ist=None,
        **common,
    )
    _add_riga(db, partita_id=partita_a, anno=2024, importo_manut=99.0, **common)
    _add_riga(db, partita_id=partita_a, anno=CURRENT_YEAR + 1, importo_manut=77.0, **common)
    db.commit()

    summary = gis_service._load_particella_ruolo_summary(db, particella)

    assert summary is not None
    assert summary.source_mode == "exact"
    assert summary.source_note is None
    assert summary.anno_tributario_latest == 2025
    assert summary.anno_tributario_richiesto == CURRENT_YEAR
    assert summary.n_righe == 3
    assert summary.n_subalterni == 1
    assert summary.sup_catastale_ha_totale == 0.3
    assert summary.sup_irrigata_ha_totale == 0.3333
    assert summary.importo_manut_euro_totale == 0.3
    assert summary.importo_irrig_euro_totale == 1.15
    assert summary.importo_ist_euro_totale == 0.2
    assert summary.importo_totale_euro == 1.65
    assert [_item_tuple(item) for item in summary.items] == [
        (2025, None, None, "ERBA", None, None, None, None, None, None, "000000001/00000", "CNC-A"),
        (2025, None, "2", "MAIS", 0.2, 0.3333, 0.2, 1.15, None, 1.35, "000000001/00000", "CNC-A"),
        (2025, "D1", "2", "MAIS", 0.1, None, 0.1, None, 0.2, 0.3, "000000002/00000", "CNC-B"),
    ]


def test_exact_summary_keeps_unrounded_float_accumulation_before_final_round(db) -> None:
    particella = _add_particella(db)
    parcel_id = _add_parcel(db)
    partita_id = _add_partita(db, codice_partita="000000001/00000", codice_cnc="CNC-A", anno=2025)
    for coltura in ("A", "B", "C"):
        _add_riga(
            db,
            partita_id=partita_id,
            parcel_id=parcel_id,
            cat_particella_id=particella.id,
            anno=2025,
            coltura=coltura,
            sup_catastale_ha=0.00005,
            importo_irrig=0.005,
        )
    db.commit()

    summary = gis_service._load_particella_ruolo_summary(db, particella)

    assert summary is not None
    assert [item.sup_catastale_ha for item in summary.items] == [0.0001, 0.0001, 0.0001]
    assert summary.sup_catastale_ha_totale == 0.0003
    assert summary.sup_irrigata_ha_totale is None
    assert summary.importo_manut_euro_totale is None
    assert summary.importo_irrig_euro_totale == 0.03
    assert summary.importo_ist_euro_totale is None
    assert summary.importo_totale_euro == 0.03


def test_exact_summary_matches_legacy_parcel_by_subalterno(db) -> None:
    particella = _add_particella(db, subalterno="7")
    matching_parcel = _add_parcel(db, subalterno="7")
    other_parcel = _add_parcel(db, subalterno="8")
    partita_id = _add_partita(db, codice_partita="000000001/00000", codice_cnc="CNC-A", anno=2025)
    _add_riga(
        db,
        partita_id=partita_id,
        parcel_id=matching_parcel,
        cat_particella_id=None,
        anno=2025,
        subalterno="7",
    )
    _add_riga(
        db,
        partita_id=partita_id,
        parcel_id=other_parcel,
        cat_particella_id=None,
        anno=2025,
        subalterno="8",
    )
    db.commit()

    summary = gis_service._load_particella_ruolo_summary(db, particella)

    assert summary is not None
    assert summary.n_righe == 1
    assert summary.n_subalterni == 1
    assert summary.items[0].subalterno == "7"
    assert summary.sup_catastale_ha_totale is None
    assert summary.importo_totale_euro is None


def test_exact_summary_uses_fallback_when_year_has_no_joinable_rows(
    db, monkeypatch: pytest.MonkeyPatch
) -> None:
    particella = _add_particella(db)
    parcel_id = _add_parcel(db)
    _add_riga(
        db, partita_id=uuid.uuid4(), parcel_id=parcel_id, cat_particella_id=particella.id, anno=2025
    )
    db.commit()
    calls: list[tuple] = []
    sentinel = object()

    def fake_fallback(session, target, requested_year):
        calls.append((session, target, requested_year))
        return sentinel

    monkeypatch.setattr(gis_service, "_load_particella_ruolo_summary_fallback", fake_fallback)

    assert gis_service._load_particella_ruolo_summary(db, particella) is sentinel
    assert calls == [(db, particella, CURRENT_YEAR)]


def test_exact_summary_uses_fallback_when_no_year_matches(
    db, monkeypatch: pytest.MonkeyPatch
) -> None:
    particella = _add_particella(db)
    db.commit()
    calls: list[int] = []

    def fake_fallback(session, target, requested_year):
        calls.append(requested_year)

    monkeypatch.setattr(gis_service, "_load_particella_ruolo_summary_fallback", fake_fallback)

    assert gis_service._load_particella_ruolo_summary(db, particella) is None
    assert calls == [CURRENT_YEAR]


@pytest.mark.parametrize(
    ("importi", "expected_totale"),
    [
        ((None, None, None), None),
        ((0, None, None), 0.0),
        ((None, 0.2, None), 0.2),
        ((0.1, 0.2, 0.4), 0.7),
        ((10.1, 2.2, 0.3), 12.6),
    ],
)
def test_exact_and_fallback_row_totale_share_the_same_rule(
    db, monkeypatch: pytest.MonkeyPatch, importi: tuple, expected_totale: float | None
) -> None:
    manut, irrig, ist = importi
    particella = _add_particella(db)
    exact_partita_id = _add_partita(
        db, codice_partita="000000001/00000", codice_cnc="CNC-A", anno=2025
    )
    _add_riga(
        db,
        partita_id=exact_partita_id,
        parcel_id=_add_parcel(db),
        cat_particella_id=particella.id,
        anno=2025,
        importo_manut=manut,
        importo_irrig=irrig,
        importo_ist=ist,
    )
    fallback_partita_id = _add_partita(
        db, codice_partita="000000002/00000", codice_cnc="CNC-B", anno=2025
    )
    db.flush()
    fallback_partita = db.get(RuoloPartita, fallback_partita_id)
    fallback_partita.importo_0648 = manut
    fallback_partita.importo_0668 = irrig
    fallback_partita.importo_0985 = ist
    db.commit()
    monkeypatch.setattr(
        gis_service, "_load_particella_tax_identifiers", lambda session, uuid_: ["03122560927"]
    )

    exact = gis_service._load_particella_ruolo_summary(db, particella)
    fallback = gis_service._load_particella_ruolo_summary_fallback(db, particella, CURRENT_YEAR)

    assert exact is not None and exact.source_mode == "exact"
    assert fallback is not None and fallback.source_mode == "subject_comune_fallback"
    assert [item.importo_totale_euro for item in exact.items] == [expected_totale]
    assert [item.importo_totale_euro for item in fallback.items] == [expected_totale]
    assert exact.importo_totale_euro == fallback.importo_totale_euro == expected_totale


def _exact_and_fallback(db, monkeypatch: pytest.MonkeyPatch, rows: list[tuple]) -> tuple:
    particella = _add_particella(db)
    exact_partita_id = _add_partita(
        db, codice_partita="000000001/00000", codice_cnc="CNC-A", anno=2025
    )
    parcel_id = _add_parcel(db)
    for index, (manut, irrig, ist) in enumerate(rows):
        _add_riga(
            db,
            partita_id=exact_partita_id,
            parcel_id=parcel_id,
            cat_particella_id=particella.id,
            anno=2025,
            coltura=f"C{index}",
            importo_manut=manut,
            importo_irrig=irrig,
            importo_ist=ist,
        )
        fallback_partita_id = _add_partita(
            db, codice_partita=f"00000000{index + 2}/00000", codice_cnc=f"CNC-{index}", anno=2025
        )
        db.flush()
        fallback_partita = db.get(RuoloPartita, fallback_partita_id)
        fallback_partita.importo_0648 = manut
        fallback_partita.importo_0668 = irrig
        fallback_partita.importo_0985 = ist
    db.commit()
    monkeypatch.setattr(
        gis_service, "_load_particella_tax_identifiers", lambda session, uuid_: ["03122560927"]
    )
    exact = gis_service._load_particella_ruolo_summary(db, particella)
    fallback = gis_service._load_particella_ruolo_summary_fallback(db, particella, CURRENT_YEAR)
    assert exact is not None and exact.source_mode == "exact"
    assert fallback is not None and fallback.source_mode == "subject_comune_fallback"
    return exact, fallback


@pytest.mark.parametrize(
    ("importi", "expected_totale", "expected_sign"),
    [
        ((-0.0, None, None), 0.0, 1.0),
        ((-0.0, -0.0, -0.0), 0.0, 1.0),
        ((None, None, -0.0), 0.0, 1.0),
        ((0.0, 0.0, None), 0.0, 1.0),
        ((-1.25, 1.25, None), 0.0, 1.0),
        ((0.1, 0.2, None), 0.3, 1.0),
        ((None, 0.1, 0.2), 0.3, 1.0),
        ((-0.1, None, -0.2), -0.3, -1.0),
        ((1000000.01, 0.01, 0.01), 1000000.03, 1.0),
    ],
)
def test_row_totale_edge_cases_are_identical_in_exact_and_fallback(
    db,
    monkeypatch: pytest.MonkeyPatch,
    importi: tuple,
    expected_totale: float,
    expected_sign: float,
) -> None:
    exact, fallback = _exact_and_fallback(db, monkeypatch, [importi])

    for summary in (exact, fallback):
        (item,) = summary.items
        assert item.importo_totale_euro == expected_totale
        assert isinstance(item.importo_totale_euro, float)
        assert math.copysign(1.0, item.importo_totale_euro) == expected_sign
        assert summary.importo_totale_euro == expected_totale


def test_summary_importo_totals_are_explicitly_set_in_exact_and_fallback(
    db, monkeypatch: pytest.MonkeyPatch
) -> None:
    exact, fallback = _exact_and_fallback(
        db, monkeypatch, [(0.1, None, None), (0.2, None, 0.05), (None, None, None)]
    )

    importo_keys = {
        "importo_manut_euro_totale",
        "importo_irrig_euro_totale",
        "importo_ist_euro_totale",
        "importo_totale_euro",
    }
    assert importo_keys <= exact.model_fields_set
    assert importo_keys <= fallback.model_fields_set
    assert {"sup_catastale_ha_totale", "sup_irrigata_ha_totale"} <= exact.model_fields_set
    assert "sup_catastale_ha_totale" not in fallback.model_fields_set
    for summary in (exact, fallback):
        assert [item.importo_totale_euro for item in summary.items] == [0.1, 0.25, None]
        assert summary.importo_manut_euro_totale == 0.3
        assert summary.importo_irrig_euro_totale is None
        assert summary.importo_ist_euro_totale == 0.05
        assert summary.importo_totale_euro == 0.35
