from datetime import date
from decimal import Decimal
from unittest.mock import MagicMock
from uuid import uuid4

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.db.base import Base
from app.models.catasto_phase1 import CatDistretto, CatParticella
from app.modules.ruolo.models import RuoloAvviso
from app.modules.ruolo.notice_register_models import (
    NoticeDocument,
    NoticeNotification,
    NoticePosition,
)
from app.modules.utenze.models import AnagraficaSubject
from app.modules.wiki.mcps.production import read_summary
from app.modules.wiki.mcps.production_queries import catasto_summary, ruolo_summary, utenze_summary


def test_production_aggregates_select_only_requested_population():
    engine = create_engine("sqlite://")
    models = (
        AnagraficaSubject,
        CatDistretto,
        CatParticella,
        RuoloAvviso,
        NoticeDocument,
        NoticePosition,
        NoticeNotification,
    )
    Base.metadata.create_all(engine, tables=[model.__table__ for model in models])
    with Session(engine) as db:
        subject = AnagraficaSubject(source_name_raw="Private Name", status="active")
        db.add_all([subject, AnagraficaSubject(source_name_raw="Hidden Name", status="duplicate")])
        db.flush()
        db.add_all([CatDistretto(num_distretto="1"), CatDistretto(num_distretto="2", attivo=False)])
        db.add_all(
            [
                CatParticella(cod_comune_capacitas=1, foglio="2", particella="3", superficie_mq=25),
                CatParticella(cod_comune_capacitas=1, foglio="2", particella="4"),
                CatParticella(cod_comune_capacitas=1, foglio="2", particella="5", suppressed=True),
                CatParticella(cod_comune_capacitas=1, foglio="2", particella="6", is_current=False),
            ]
        )
        job = uuid4()
        notices = [
            RuoloAvviso(
                import_job_id=job,
                codice_cnc=str(i),
                anno_tributario=year,
                subject_id=subject.id if linked else None,
                importo_totale_euro=amount,
            )
            for i, (year, linked, amount) in enumerate(
                [
                    (2021, True, 25),
                    (2021, True, 30),
                    (2021, False, None),
                    (2022, True, 100),
                ]
            )
        ]
        db.add_all(notices)
        db.flush()
        for i, (notice, state) in enumerate(
            [
                (notices[0], "perfezionata"),
                (notices[0], "tentativo_senza_notifica"),
                (notices[1], "da_verificare"),
            ]
        ):
            document = NoticeDocument(
                source_system="test", source_key=str(i), document_number=str(i), original_json={}
            )
            db.add(document)
            db.flush()
            db.add(
                NoticePosition(
                    document_id=document.id,
                    avviso_id=notice.id,
                    tax_year=2021,
                    source_namespace="test",
                    source_reference=str(i),
                )
            )
            db.add(
                NoticeNotification(
                    document_id=document.id,
                    state=state,
                    notified_on=date(2021, 1, 1) if i == 0 else None,
                    evidence_id=uuid4() if i == 0 else None,
                )
            )
        db.flush()
        assert utenze_summary(db) == {
            "soggetti_totali": 2,
            "soggetti_attivi": 1,
            "soggetti_inattivi": 0,
            "soggetti_duplicati": 1,
        }
        assert catasto_summary(db) == {
            "particelle_correnti": 2,
            "particelle_con_superficie": 1,
            "superficie_registrata_mq": Decimal("25.00"),
            "distretti_attivi": 1,
        }
        assert ruolo_summary(db, 2021) == {
            "anno_tributario": 2021,
            "avvisi_importati": 3,
            "avvisi_con_importo": 2,
            "importo_importato_eur": Decimal("55.00"),
            "avvisi_collegati_al_registro": 2,
            "avvisi_con_notifica_perfezionata_nel_registro": 1,
            "avvisi_senza_notifica_perfezionata_nel_registro": 2,
            "soggetti_collegati_con_avvisi_senza_notifica_perfezionata_nel_registro": 1,
            "avvisi_senza_notifica_perfezionata_e_senza_soggetto_collegato": 1,
        }
        assert ruolo_summary(db, 2020)["importo_importato_eur"] is None
    engine.dispose()


def test_production_transaction_is_read_only_and_preserves_decimal_precision():
    session_factory = MagicMock()
    session = session_factory.return_value.__enter__.return_value

    def query(db, tax_year):
        assert db is session and tax_year == 2021
        return {"total": Decimal("123.45"), "count": 2, "unknown": None}

    assert read_summary(session_factory, query, {"tax_year": 2021}) == {
        "total": "123.45",
        "count": 2,
        "unknown": None,
    }
    statements = [str(call.args[0]) for call in session.execute.call_args_list]
    assert statements == [
        "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY",
        "SET LOCAL statement_timeout = '8s'",
    ]
