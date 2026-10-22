from decimal import Decimal

from sqlalchemy import event, select

from app.models.catasto_phase1 import CatDistretto, CatMeterReading, CatParticella
from app.modules.catasto.services import colture as colture_service
from app.modules.ruolo.models import RuoloAvviso, RuoloImportJob, RuoloParticella, RuoloPartita

# setup_database is the autouse fixture of the legacy phase1 module: importing it
# reuses the same seeded in-memory database (and engine) the tests were written against.
from tests.test_catasto_phase1 import TestingSessionLocal, engine, setup_database  # noqa: F401


def _seed_colture_overview_characterization_data() -> None:
    db = TestingSessionLocal()
    distretto_1 = db.execute(
        select(CatDistretto).where(CatDistretto.num_distretto == "1")
    ).scalar_one()
    distretto_291 = CatDistretto(num_distretto="291", nome_distretto=None)
    db.add(distretto_291)
    db.flush()
    ruolo_job = RuoloImportJob(anno_tributario=2025, status="completed")
    db.add(ruolo_job)
    db.flush()
    avviso = RuoloAvviso(
        import_job_id=ruolo_job.id, codice_cnc="CNC-COLTURE-CHAR", anno_tributario=2025
    )
    db.add(avviso)
    db.flush()
    partita = RuoloPartita(
        avviso_id=avviso.id, codice_partita="P-COLTURE-CHAR", comune_nome="Arborea"
    )
    db.add(partita)
    db.flush()
    particella_8 = CatParticella(
        cod_comune_capacitas=165,
        codice_catastale="A357",
        nome_comune="Arborea",
        foglio="9",
        particella="1",
        num_distretto="8",
        nome_distretto="Canaletta Otto",
        superficie_mq=Decimal("10000"),
        is_current=True,
    )
    db.add(particella_8)
    db.flush()
    db.add_all(
        [
            RuoloParticella(
                partita_id=partita.id,
                cat_particella_id=particella_8.id,
                anno_tributario=2025,
                foglio="9",
                particella="1",
                coltura="Mais",
                sup_irrigata_ha=Decimal("2.0000"),
                importo_irrig=Decimal("40"),
            ),
            RuoloParticella(
                partita_id=partita.id,
                anno_tributario=2025,
                distretto="11",
                foglio="3",
                particella="7",
                coltura="  carciofo  ",
                sup_irrigata_ha=Decimal("1.5000"),
            ),
            RuoloParticella(
                partita_id=partita.id,
                anno_tributario=2025,
                foglio="4",
                particella="8",
                coltura="Mais",
                sup_irrigata_ha=Decimal("0.5000"),
                importo_manut=Decimal("5"),
            ),
            RuoloParticella(
                partita_id=partita.id,
                cat_particella_id=particella_8.id,
                anno_tributario=2024,
                foglio="9",
                particella="1",
                coltura="Mais",
                sup_irrigata_ha=Decimal("1.0000"),
                importo_irrig=Decimal("20"),
            ),
            CatMeterReading(
                anno=2025,
                distretto_id=distretto_1.id,
                punto_consegna="PC-1",
                matricola="M1",
                coltura="Mais",
                consumo_mc=Decimal("100"),
                source="excel",
            ),
            CatMeterReading(
                anno=2025,
                distretto_id=distretto_291.id,
                punto_consegna="PC-291",
                coltura="Pomodoro",
                lettura_iniziale=Decimal("10"),
                lettura_finale=Decimal("40"),
                source="excel",
            ),
            CatMeterReading(
                anno=2025,
                punto_consegna="PC-ORFANO",
                coltura="Mais",
                consumo_mc=Decimal("7"),
                source="excel",
            ),
            CatMeterReading(
                anno=2025,
                distretto_id=distretto_1.id,
                punto_consegna="PC-VUOTO",
                coltura="Mais",
                source="excel",
            ),
            CatMeterReading(
                anno=2023,
                distretto_id=distretto_1.id,
                punto_consegna="PC-1",
                matricola="M1",
                coltura="Mais",
                consumo_mc=Decimal("9"),
                source="excel",
            ),
            CatMeterReading(
                anno=2025, punto_consegna="PC-NOCOLT", consumo_mc=Decimal("3"), source="excel"
            ),
        ]
    )
    db.commit()
    db.close()


def _colture_breakdown_rows(entries: list) -> list[tuple]:
    return [
        (
            entry.key,
            entry.label,
            entry.role_particelle_count,
            entry.meter_readings_count,
            entry.meter_points_count,
            entry.superficie_irrigata_ha,
            entry.importo_totale,
            entry.consumo_reale_mc,
        )
        for entry in entries
    ]


def _build_colture_overview_with_statements(anno: int | None) -> tuple:
    statements: list[str] = []

    def record(_conn, _cursor, statement, _params, _context, _executemany) -> None:
        statements.append(" ".join(statement.split()).split(" FROM ")[1].split(" ")[0])

    db = TestingSessionLocal()
    event.listen(engine, "before_cursor_execute", record)
    try:
        payload = colture_service.build_colture_overview(db, anno=anno)
    finally:
        event.remove(engine, "before_cursor_execute", record)
        db.close()
    return payload, statements


def test_catasto_colture_overview_characterizes_aggregates_labels_and_queries() -> None:
    _seed_colture_overview_characterization_data()

    payload, statements = _build_colture_overview_with_statements(None)

    assert statements == [
        "ruolo_particelle",
        "catasto_meter_readings",
        "ruolo_particelle",
        "catasto_meter_readings",
        "cat_distretti",
        "cat_distretti",
    ]
    assert payload.anno_riferimento == 2025
    assert payload.available_years == [2025, 2024, 2023]
    assert payload.available_groups == [
        "Angurie, Carciofi, Carote, Fragole, Frutteti, Patate, Peperoni, Soia, Vivai",
        "Bietole, Melanzane, Ortive, Pomodori",
        "Erbai, Medica, Mais, Sorgo",
    ]
    assert payload.available_distretti == [
        "1 · Sinis",
        "11 · 11",
        "291 · Distretto non indicato",
        "8 · Canaletta Otto",
        "PC-ORFANO",
        "— · Distretto non indicato",
    ]
    assert payload.available_indici == ["Alta pressione", "Canaletta", "Non classificato"]
    assert payload.available_comuni == ["Arborea", "Comune non dedotto", "Comune non indicato"]
    assert payload.total_colture == 3
    assert payload.total_role_particelle == 1
    assert payload.total_meter_readings == 3
    assert payload.total_superficie_irrigata_ha == Decimal("4.0000")
    assert payload.total_importo_totale == Decimal("45.00")
    assert payload.total_consumo_reale_mc == Decimal("137.000")
    assert [item.coltura for item in payload.items] == ["Mais", "Pomodoro", "carciofo"]

    mais, pomodoro, carciofo = payload.items
    assert (mais.gruppo_coltura, mais.quality_badge) == ("Erbai, Medica, Mais, Sorgo", "misto")
    assert (mais.role_particelle_count, mais.meter_readings_count, mais.meter_points_count) == (
        1,
        2,
        2,
    )
    assert (mais.distretti_count, mais.indici_count, mais.comuni_count) == (4, 3, 3)
    assert (mais.superficie_irrigata_ha, mais.importo_totale, mais.consumo_reale_mc) == (
        Decimal("2.5000"),
        Decimal("45.00"),
        Decimal("107.000"),
    )
    assert mais.euro_per_ha == Decimal("18")
    assert mais.euro_per_mc == Decimal("45.00") / Decimal("107.000")
    assert mais.mc_per_ha == Decimal("42.8")
    assert _colture_breakdown_rows(mais.distretti) == [
        ("8", "8 · Canaletta Otto", 1, 0, 0, Decimal("2.0000"), Decimal("40.00"), Decimal("0")),
        (
            "SENZA_DISTRETTO",
            "— · Distretto non indicato",
            0,
            0,
            0,
            Decimal("0.5000"),
            Decimal("5.00"),
            Decimal("0"),
        ),
        ("1", "1 · Sinis", 0, 1, 1, Decimal("0"), Decimal("0"), Decimal("100.000")),
        ("PC-ORFANO", "PC-ORFANO", 0, 1, 1, Decimal("0"), Decimal("0"), Decimal("7.000")),
    ]
    assert _colture_breakdown_rows(mais.indici) == [
        ("canaletta", "Canaletta", 1, 0, 0, Decimal("2.0000"), Decimal("40.00"), Decimal("0")),
        (
            "non_classificato",
            "Non classificato",
            0,
            1,
            1,
            Decimal("0.5000"),
            Decimal("5.00"),
            Decimal("7.000"),
        ),
        (
            "alta_pressione",
            "Alta pressione",
            0,
            1,
            1,
            Decimal("0"),
            Decimal("0"),
            Decimal("100.000"),
        ),
    ]
    assert _colture_breakdown_rows(mais.comuni) == [
        ("ARBOREA", "Arborea", 1, 0, 0, Decimal("2.0000"), Decimal("40.00"), Decimal("0")),
        (
            "COMUNE_NON_INDICATO",
            "Comune non indicato",
            0,
            0,
            0,
            Decimal("0.5000"),
            Decimal("5.00"),
            Decimal("0"),
        ),
        (
            "COMUNE_NON_DEDOTTO",
            "Comune non dedotto",
            0,
            2,
            2,
            Decimal("0"),
            Decimal("0"),
            Decimal("107.000"),
        ),
    ]
    mais_years = [
        ("2025", "2025", 1, 2, 2, Decimal("2.5000"), Decimal("45.00"), Decimal("107.000")),
        ("2024", "2024", 1, 0, 0, Decimal("1.0000"), Decimal("20.00"), Decimal("0")),
        ("2023", "2023", 0, 1, 1, Decimal("0"), Decimal("0"), Decimal("9.000")),
    ]
    assert _colture_breakdown_rows(mais.years) == mais_years
    assert [entry.anno for entry in mais.years] == [2025, 2024, 2023]

    assert (pomodoro.gruppo_coltura, pomodoro.quality_badge) == (
        "Bietole, Melanzane, Ortive, Pomodori",
        "reale",
    )
    assert (pomodoro.euro_per_ha, pomodoro.euro_per_mc, pomodoro.mc_per_ha) == (
        None,
        Decimal("0"),
        None,
    )
    assert _colture_breakdown_rows(pomodoro.distretti) == [
        (
            "291",
            "291 · Distretto non indicato",
            0,
            1,
            1,
            Decimal("0"),
            Decimal("0"),
            Decimal("30.000"),
        )
    ]
    assert [entry.key for entry in pomodoro.indici] == ["alta_pressione"]
    assert [entry.key for entry in pomodoro.comuni] == ["COMUNE_NON_DEDOTTO"]

    assert (carciofo.gruppo_coltura, carciofo.quality_badge) == (
        "Angurie, Carciofi, Carote, Fragole, Frutteti, Patate, Peperoni, Soia, Vivai",
        "stimato",
    )
    assert (carciofo.euro_per_ha, carciofo.euro_per_mc, carciofo.mc_per_ha) == (
        Decimal("0"),
        None,
        Decimal("0"),
    )
    assert _colture_breakdown_rows(carciofo.distretti) == [
        ("11", "11 · 11", 0, 0, 0, Decimal("1.5000"), Decimal("0"), Decimal("0"))
    ]
    assert [entry.key for entry in carciofo.indici] == ["canaletta"]
    assert [entry.key for entry in carciofo.comuni] == ["COMUNE_NON_INDICATO"]

    payload_2024, statements_2024 = _build_colture_overview_with_statements(2024)
    assert statements_2024 == statements
    assert payload_2024.anno_riferimento == 2024
    assert payload_2024.available_distretti == ["8 · Canaletta Otto"]
    assert payload_2024.available_indici == ["Canaletta"]
    assert payload_2024.available_comuni == ["Arborea"]
    assert [item.coltura for item in payload_2024.items] == ["Mais"]
    assert payload_2024.items[0].quality_badge == "stimato"
    assert _colture_breakdown_rows(payload_2024.items[0].distretti) == [
        ("8", "8 · Canaletta Otto", 1, 0, 0, Decimal("1.0000"), Decimal("20.00"), Decimal("0"))
    ]
    assert _colture_breakdown_rows(payload_2024.items[0].years) == mais_years

    payload_empty, _statements_empty = _build_colture_overview_with_statements(2030)
    assert payload_empty.anno_riferimento == 2030
    assert payload_empty.items == []
    assert payload_empty.available_distretti == []
    assert payload_empty.total_importo_totale == 0


def test_catasto_colture_overview_skips_roles_without_crop_and_keeps_unknown_meter_group() -> None:
    db = TestingSessionLocal()
    ruolo_job = RuoloImportJob(anno_tributario=2025, status="completed")
    db.add(ruolo_job)
    db.flush()
    avviso = RuoloAvviso(
        import_job_id=ruolo_job.id, codice_cnc="CNC-COLTURE-NO-CROP", anno_tributario=2025
    )
    db.add(avviso)
    db.flush()
    partita = RuoloPartita(
        avviso_id=avviso.id, codice_partita="P-COLTURE-NO-CROP", comune_nome="Arborea"
    )
    db.add(partita)
    db.flush()
    db.add_all(
        [
            RuoloParticella(
                partita_id=partita.id,
                anno_tributario=2025,
                foglio="5",
                particella="55",
                coltura=None,
                sup_irrigata_ha=Decimal("3.0000"),
                importo_manut=Decimal("30"),
            ),
            CatMeterReading(
                anno=2025,
                punto_consegna="PC-IGNOTO",
                coltura="Coltura Ignota",
                consumo_mc=Decimal("4"),
                source="excel",
            ),
        ]
    )
    db.commit()
    db.close()

    db = TestingSessionLocal()
    try:
        payload = colture_service.build_colture_overview(db)
    finally:
        db.close()

    assert payload.anno_riferimento == 2025
    assert payload.available_groups == []
    assert [item.coltura for item in payload.items] == ["Coltura Ignota"]
    assert payload.items[0].gruppo_coltura is None
    assert payload.items[0].quality_badge == "reale"
    assert payload.total_role_particelle == 0
    assert payload.total_superficie_irrigata_ha == 0
    assert payload.total_consumo_reale_mc == Decimal("4.000")
