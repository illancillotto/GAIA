from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.catasto_phase1 import CatParticella
from app.modules.catasto.services import indici_overview as indici_overview_service
from app.modules.ruolo.models import (
    RuoloAvviso,
    RuoloImportJob,
    RuoloParticella,
    RuoloPartita,
)

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)


def setup_function() -> None:
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)


def teardown_function() -> None:
    Base.metadata.drop_all(bind=engine)


def _seed_partita(db) -> RuoloPartita:
    job = RuoloImportJob(anno_tributario=2025, status="completed")
    db.add(job)
    db.flush()
    avviso = RuoloAvviso(import_job_id=job.id, codice_cnc="CNC-LATEST-001", anno_tributario=2025)
    db.add(avviso)
    db.flush()
    partita = RuoloPartita(
        avviso_id=avviso.id, codice_partita="P-LATEST-001", comune_nome="Arborea"
    )
    db.add(partita)
    db.flush()
    return partita


def _seed_particella(db, *, numero: str, num_distretto: str) -> CatParticella:
    particella = CatParticella(
        cod_comune_capacitas=165,
        codice_catastale="A357",
        nome_comune="Arborea",
        foglio="12",
        particella=numero,
        num_distretto=num_distretto,
        nome_distretto="Distretto",
        superficie_mq=Decimal("1000"),
        is_current=True,
    )
    db.add(particella)
    db.flush()
    return particella


def _add_role_row(db, partita, particella, **values) -> None:
    db.add(
        RuoloParticella(
            partita_id=partita.id,
            cat_particella_id=particella.id if particella is not None else None,
            foglio="12",
            particella="1",
            **values,
        )
    )


def _ts(day: int) -> datetime:
    return datetime(2025, 1, day, tzinfo=UTC)


def test_empty_particella_ids_return_empty_dict_without_query() -> None:
    assert indici_overview_service._load_latest_ruolo_rows(None, []) == {}


def test_latest_year_rows_are_aggregated_per_particella() -> None:
    db = TestingSessionLocal()
    try:
        partita = _seed_partita(db)
        # num_distretto "8" e "08" restano distinti (nessuna normalizzazione qui).
        multi = _seed_particella(db, numero="1", num_distretto="8")
        single = _seed_particella(db, numero="2", num_distretto="08")
        empty = _seed_particella(db, numero="3", num_distretto="08")
        missing = _seed_particella(db, numero="4", num_distretto="08")
        # Anno precedente: ignorato perche' esiste il 2025.
        _add_role_row(
            db,
            partita,
            multi,
            anno_tributario=2024,
            coltura="Riso",
            sup_irrigata_ha=Decimal("9"),
            sup_catastale_ha=Decimal("9"),
            importo_manut=Decimal("99.00"),
            importo_irrig=Decimal("99.00"),
            importo_ist=Decimal("99.00"),
            created_at=_ts(20),
        )
        _add_role_row(
            db,
            partita,
            multi,
            anno_tributario=2025,
            coltura=" Mais ",
            sup_irrigata_ha=Decimal("1.2500"),
            sup_catastale_ha=Decimal("2.0000"),
            importo_manut=Decimal("10.10"),
            importo_irrig=None,
            importo_ist=Decimal("0.00"),
            created_at=_ts(1),
        )
        _add_role_row(
            db,
            partita,
            multi,
            anno_tributario=2025,
            coltura="mais",
            sup_irrigata_ha=Decimal("0.7500"),
            sup_catastale_ha=Decimal("3.0000"),
            importo_manut=Decimal("2.05"),
            importo_irrig=Decimal("4.00"),
            importo_ist=None,
            created_at=_ts(2),
        )
        _add_role_row(
            db,
            partita,
            multi,
            anno_tributario=2025,
            coltura="  ",
            sup_irrigata_ha=Decimal("0"),
            sup_catastale_ha=None,
            importo_manut=None,
            importo_irrig=Decimal("1.50"),
            importo_ist=Decimal("0.25"),
            created_at=_ts(3),
        )
        _add_role_row(
            db,
            partita,
            single,
            anno_tributario=2025,
            coltura="Grano",
            sup_irrigata_ha=Decimal("0.5"),
            sup_catastale_ha=Decimal("1"),
            importo_manut=Decimal("3.00"),
            importo_irrig=Decimal("0.50"),
            importo_ist=None,
            created_at=_ts(4),
        )
        _add_role_row(
            db,
            partita,
            single,
            anno_tributario=2025,
            coltura="Orzo",
            sup_irrigata_ha=None,
            sup_catastale_ha=None,
            importo_manut=None,
            importo_irrig=None,
            importo_ist=None,
            created_at=_ts(5),
        )
        _add_role_row(
            db,
            partita,
            empty,
            anno_tributario=2025,
            coltura=None,
            sup_irrigata_ha=None,
            sup_catastale_ha=Decimal("0"),
            importo_manut=None,
            importo_irrig=None,
            importo_ist=None,
            created_at=_ts(6),
        )
        _add_role_row(
            db,
            partita,
            None,
            anno_tributario=2025,
            coltura="Orfana",
            sup_irrigata_ha=Decimal("5"),
            sup_catastale_ha=Decimal("5"),
            importo_manut=Decimal("5.00"),
            importo_irrig=None,
            importo_ist=None,
            created_at=_ts(7),
        )
        db.commit()

        result = indici_overview_service._load_latest_ruolo_rows(
            db, [multi.id, single.id, empty.id, missing.id]
        )
    finally:
        db.close()

    assert set(result) == {multi.id, single.id, empty.id}

    multi_row = result[multi.id]
    assert multi_row.particella_id == multi.id
    assert multi_row.anno_tributario == 2025
    # Colture equivalenti a meno del case: resta la variante (strip) della riga meno recente.
    assert multi_row.coltura == "Mais"
    assert multi_row.sup_irrigata_ha == Decimal("2.0000")
    assert multi_row.sup_catastale_ha == Decimal("3.0000")
    assert str(multi_row.importo_manut) == "12.15"
    assert str(multi_row.importo_irrig) == "5.50"
    assert str(multi_row.importo_ist) == "0.25"
    assert multi_row.importo_ruolo == Decimal("17.90")

    single_row = result[single.id]
    # Colture diverse: vince la riga preferita (sup irrigata positiva).
    assert single_row.coltura == "Grano"
    assert single_row.sup_irrigata_ha == Decimal("0.5")
    assert single_row.sup_catastale_ha == Decimal("1")
    assert str(single_row.importo_manut) == "3.00"
    assert str(single_row.importo_irrig) == "0.50"
    assert str(single_row.importo_ist) == "0"

    empty_row = result[empty.id]
    assert empty_row.coltura is None
    # null resta null per le superfici, gli importi diventano zero Decimal.
    assert empty_row.sup_irrigata_ha is None
    assert empty_row.sup_catastale_ha is None
    for value in (empty_row.importo_manut, empty_row.importo_irrig, empty_row.importo_ist):
        assert isinstance(value, Decimal)
        assert str(value) == "0"


def test_preferred_row_breaks_ties_by_latest_created_at() -> None:
    db = TestingSessionLocal()
    try:
        partita = _seed_partita(db)
        particella = _seed_particella(db, numero="9", num_distretto="08")
        _add_role_row(
            db,
            partita,
            particella,
            anno_tributario=2025,
            coltura="Vecchia",
            sup_irrigata_ha=Decimal("1"),
            sup_catastale_ha=Decimal("1"),
            importo_manut=None,
            importo_irrig=None,
            importo_ist=None,
            created_at=_ts(1),
        )
        _add_role_row(
            db,
            partita,
            particella,
            anno_tributario=2025,
            coltura="Nuova",
            sup_irrigata_ha=Decimal("1"),
            sup_catastale_ha=Decimal("1"),
            importo_manut=None,
            importo_irrig=None,
            importo_ist=None,
            created_at=_ts(2),
        )
        db.commit()

        result = indici_overview_service._load_latest_ruolo_rows(db, [particella.id])
    finally:
        db.close()

    assert result[particella.id].coltura == "Nuova"
    assert result[particella.id].sup_irrigata_ha == Decimal("2")
