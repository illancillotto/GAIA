import asyncio
import json
import runpy
import sys
import uuid
from datetime import date
from types import SimpleNamespace

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models.application_user import ApplicationUser
from app.modules.presenze.models import PresenzeCollaborator, PresenzeDailyRecord
from app.modules.presenze.services import inaz_hr_day_compare as cmp
from app.modules.presenze.services import inaz_hr_day_rows as rows
from app.modules.presenze.services import inaz_hr_query_worker as worker
from app.modules.presenze.services.inaz_hr_requests import requests_by_day

ADA = uuid.UUID("00000000-0000-0000-0000-000000000001")
BRUNO = uuid.UUID("00000000-0000-0000-0000-000000000002")


def inaz_data():
    return {
        "rapporti": [rapporto("10", "0001", "O"), rapporto("11", "0002", "I")],
        "richieste": [
            request("501", "10", "STR", "RIC", "2026-11-02", dalle="1080", alle="1200"),
            request("502", "10", "FERIE", "FRU", "2026-10-30", "2026-11-03"),
            request("503", "10", "FERIE", "ANN", "2026-11-02"),
            request("504", "10", "FERIE", "FRU", "x"),
        ],
        "orari": [
            {"id_orario": "1", "codice": "IMP1", "descrizione": "Impiegati"},
            {"id_orario": "2", "codice": "RIP", "descrizione": ""},
        ],
        "causali": [
            {"codice": "ORETEO", "descrizione": "Ore teoriche"},
            {"codice": "ORD", "descrizione": "Ore Ordinarie"},
            {"codice": "STRd", "descrizione": "Straordinario Diurno"},
        ],
        "giornate": [
            {
                "rapporto": "10",
                "giorno": "2026-11-02",
                "stato": "1",
                "orario_programmato": "1",
                "orario_effettivo": "1",
            },
            {
                "rapporto": "10",
                "giorno": "2026-11-03",
                "stato": "1",
                "orario_programmato": "2",
                "orario_effettivo": "",
            },
            {
                "rapporto": "11",
                "giorno": "2026-11-02",
                "stato": "1",
                "orario_programmato": "1",
                "orario_effettivo": "1",
            },
        ],
        "movimenti": [
            {"rapporto": "10", "giorno": "2026-11-02", "causale": "ORETEO", "quantita": "385"},
            {"rapporto": "10", "giorno": "2026-11-02", "causale": "ORD", "quantita": "385"},
            {"rapporto": "10", "giorno": "2026-11-02", "causale": "STRd", "quantita": "130"},
            {"rapporto": "10", "giorno": "2026-11-02", "causale": "EXT", "quantita": "15"},
            {"rapporto": "10", "giorno": "2026-11-02", "causale": "ZERO", "quantita": "0"},
        ],
        "timbrature": [
            stamp("10", 480, "E", "", "TR"),
            stamp("10", 482, "E", "", "TR"),
            stamp("10", 840, "E", "U", "TR"),
            stamp("10", 870, "E", "", "SW"),
            stamp("10", 1080, "U", "", "SW"),
            stamp("10", 1090, "U", "", "SW"),
            stamp("10", "x", "E", "", "TR"),
        ],
        "timbrature_richieste": [],
        "anomalie": [
            {
                "rapporto": "10",
                "giorno": "2026-11-02",
                "codice": "TMBU",
                "dalle": "600",
                "alle": "",
                "nascosta_self_service": "NO",
            },
            {
                "rapporto": "10",
                "giorno": "2026-11-02",
                "codice": "OREM",
                "dalle": "",
                "alle": "",
                "nascosta_self_service": "NO",
            },
            {
                "rapporto": "10",
                "giorno": "2026-11-02",
                "codice": "STRNA",
                "dalle": "1080",
                "alle": "1200",
                "nascosta_self_service": "SI",
            },
        ],
    }


def rapporto(key, code, qualifica):
    return {
        "rapporto": key,
        "matricola": code,
        "periodi_qualifica": "1",
        "qualifiche_risolte": "1",
        "qualifica_min": qualifica,
        "qualifica_max": qualifica,
    }


def request(key, person, code, state, start, end=None, **more):
    return {
        "id_evento": key,
        "rapporto": person,
        "id_tipo_evento": "7",
        "codice": code,
        "descrizione": "Descrizione " + code,
        "stato": state,
        "inizio": start,
        "fine": end or start,
        "dalle": "",
        "alle": "",
        "approvazione": "ACC",
    } | more


def stamp(rapporto, minute, verso, assigned, kind):
    return {
        "rapporto": rapporto,
        "giorno": "2026-11-02",
        "minuto": str(minute),
        "verso": verso,
        "verso_assegnato": assigned,
        "tipo": kind,
    }


def test_clock_formats_signed_minutes():
    assert rows.clock(385) == "06:25"
    assert rows.clock(-30.4) == "-00:30"


def request_item(key, code, state, day):
    return {
        "Kcausale": "E",
        "DescCausale": "Eventi",
        "KEvento": f"{code} - Descrizione {code}",
        "Data": day,
        "Stato": state,
        "kRappeventi": key,
        "kintEvento": "7",
        "Approvazione": "ACC",
    }


def test_build_rows_has_the_scraper_shape():
    built = rows.build_rows(inaz_data(), "2026-11")
    monday = built[("10", "2026-11-02")]
    assert monday == {
        "source": "inaz_sql",
        "work_date": "02/11/2026",
        "raw_weekday": "L",
        "schedule_code": "IMP1",
        "detail_programmed_schedule": "IMP1 - Impiegati",
        "detail_effective_schedule": "IMP1 - Impiegati",
        "teo": "06:25",
        "detail_day_summary": {
            "EXT": "00:15",
            "Ore Ordinarie": "06:25",
            "Ore teoriche": "06:25",
            "Straordinario Diurno": "02:10",
        },
        "detail_day_totals": {
            "CARTELLINO Gruppo Ore Teoriche": "06:25",
            "CARTELLINO Gruppo Ore Ordinarie": "06:25",
            "CARTELLINO Gruppo Ore Assenza": "00:00",
            "CARTELLINO Gruppo Ore Assenza Giustificate": "00:00",
            "CARTELLINO Gruppo Ore Maggior Presenza": "00:15",
            "CARTELLINO Gruppo Ore Straordinario": "02:10",
        },
        "punches": [
            {"entry": "08:00", "exit": "14:00"},
            {"entry": "14:30", "exit": "18:00"},
            {"entry": None, "exit": "18:10"},
        ],
        "detail_punch_rows": [
            {"Orario": "08:00", "Verso": "E", "TipoTimbratura": "TR"},
            {"Orario": "14:00", "Verso": "U", "TipoTimbratura": "TR"},
            {"Orario": "14:30", "Verso": "E", "TipoTimbratura": "SW"},
            {"Orario": "18:00", "Verso": "U", "TipoTimbratura": "SW"},
            {"Orario": "18:10", "Verso": "U", "TipoTimbratura": "SW"},
        ],
        "detail_anomalies": [
            {"anomaliagiornata": "OREM", "dalle": "00:00", "alle": "00:00"},
            {"anomaliagiornata": "TMBU", "dalle": "10:00", "alle": "00:00"},
        ],
        "detail_requests": [
            request_item("501", "STR", "RIC", "02/11/2026") | {"Dalle": "18:00", "Alle": "20:00"},
            request_item("502", "FERIE", "FRU", "02/11/2026"),
        ],
    }
    tuesday = built[("10", "2026-11-03")]
    assert tuesday["schedule_code"] is None
    assert tuesday["detail_programmed_schedule"] == "RIP"
    assert tuesday["detail_effective_schedule"] is None
    assert tuesday["detail_day_summary"] == {}
    assert tuesday["detail_requests"] == [request_item("502", "FERIE", "FRU", "03/11/2026")]
    assert tuesday["punches"] == [] and tuesday["detail_anomalies"] == []


def test_card_totals_group_causali_by_code_and_description():
    names = {"MAL": "Malattia", "ASS": "Assenza da Giustificare", "*GG": "Giorno Lavorato"}
    moves = {"MAL": 60, "ASS": 30, "*GG": 60, "MPR": 5, "EXT": 10, "STRd": 20, "STRn": 40}
    totals = rows.card_totals(moves, names)
    assert totals[rows.GROUP + "Assenza Giustificate"] == "01:00"
    assert totals[rows.GROUP + "Assenza"] == "00:30"
    assert totals[rows.GROUP + "Maggior Presenza"] == "00:15"
    assert totals[rows.GROUP + "Straordinario"] == "01:00"
    assert rows.card_groups("*GG", names) == []


def test_requests_stay_inside_the_month():
    data = [request("1", "10", "FERIE", "FRU", "2026-11-29", "2026-12-02")]
    assert [key[1] for key in requests_by_day(data, "2026-11")] == ["2026-11-29", "2026-11-30"]


def test_pairs_keep_lone_exits_and_open_entries():
    kept = [(60, "U", ""), (120, "E", ""), (180, "E", ""), (240, "U", ""), (300, "U", "")]
    assert rows.pairs(kept) == [
        {"entry": None, "exit": "01:00"},
        {"entry": "02:00", "exit": None},
        {"entry": "03:00", "exit": "04:00"},
        {"entry": None, "exit": "05:00"},
    ]


def punch_request(hour, verso, kind="INS"):
    return {
        "rapporto": "10",
        "giorno": "2026-11-02",
        "ora": hour,
        "verso": verso,
        "tipo": kind,
    }


def test_requested_punches_complete_the_day():
    data = inaz_data()
    data["timbrature"] = [
        stamp("10", 480, "E", "", "TR"),
        stamp("10", 600, "E", "U", "TR"),
        stamp("10", 1080, "U", "", "TR"),
    ]
    data["timbrature_richieste"] = [
        punch_request("14:00", "U"),
        punch_request("14:30", "e"),
        punch_request("10:00", "U", "CANC"),
        punch_request("18:00", "E", "CANC"),
        punch_request("", "E"),
        punch_request("x:10", "E"),
        punch_request("10:x", "E"),
    ]
    monday = rows.build_rows(data, "2026-11")[("10", "2026-11-02")]
    assert monday["punches"] == [
        {"entry": "08:00", "exit": "14:00"},
        {"entry": "14:30", "exit": "18:00"},
    ]
    assert [row["TipoTimbratura"] for row in monday["detail_punch_rows"]] == [
        "TR",
        "RIC",
        "RIC",
        "TR",
    ]


@pytest.mark.parametrize(
    ("stamps", "expected"),
    [
        (
            [(480, "E"), (840, "E"), (840, "U"), (1080, "U")],
            [("08:00", "14:00"), ("14:00", "18:00")],
        ),
        ([(480, "U"), (480, "E"), (840, "U")], [("08:00", "08:00"), (None, "14:00")]),
    ],
)
def test_same_minute_punches_close_the_open_pair_first(stamps, expected):
    kept = rows.card_punches([(minute, verso, "", "TR") for minute, verso in stamps])
    assert [(pair["entry"], pair["exit"]) for pair in rows.pairs(kept)] == expected


def session_factory():
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(
        engine,
        tables=[
            PresenzeCollaborator.__table__,
            PresenzeDailyRecord.__table__,
            ApplicationUser.__table__,
        ],
    )
    return sessionmaker(bind=engine)


def scraper_monday():
    return {
        "work_date": "02/11/2026",
        "schedule_code": "IMP1",
        "detail_day_summary": {
            "EXT": "00:15",
            "Ore Ordinarie": "06:25",
            "Ore teoriche": "06:25",
            "Straordinario Diurno": "02:10",
        },
        "detail_day_totals": {
            "CARTELLINO Gruppo Ore Teoriche": "06:25",
            "CARTELLINO Gruppo Ore Ordinarie": "06:25",
            "CARTELLINO Gruppo Ore Maggior Presenza": "00:15",
            "CARTELLINO Gruppo Ore Straordinario": "02:10",
        },
        "punches": [
            {"entry": "08:00", "exit": "14:00"},
            {"entry": "14:30", "exit": "18:00"},
            {"entry": "", "exit": "18:10"},
        ],
        "detail_anomalies": [
            {"anomaliagiornata": "OREM-Ore mancanti"},
            {"anomaliagiornata": "TMBU-Manca uscita"},
        ],
        "detail_requests": [
            {"Kcausale": "E", "KEvento": "FERIE - X", "Stato": "FRU", "kRappeventi": "502"},
            {"Kcausale": "E", "KEvento": "STR - X", "Stato": "RIC", "kRappeventi": "501"},
            {"Kcausale": "T", "KEvento": "Inserimento", "Stato": "ACC", "kRappeventi": "9"},
        ],
    }


def seed(factory):
    with factory() as db:
        db.add_all(
            [
                PresenzeCollaborator(
                    id=ADA, kint="10", employee_code="0001", company_code="01", name="X"
                ),
                PresenzeCollaborator(
                    id=BRUNO, kint=None, employee_code="9999", company_code="01", name="Y"
                ),
            ]
        )
        db.flush()
        db.add_all(
            [
                PresenzeDailyRecord(
                    collaborator_id=ADA,
                    work_date=date(2026, 11, 2),
                    raw_payload_json=scraper_monday(),
                ),
                PresenzeDailyRecord(
                    collaborator_id=ADA,
                    work_date=date(2026, 11, 3),
                    raw_payload_json={
                        "schedule_code": "SAB",
                        "punches": [{"entry": "", "exit": None}],
                    },
                ),
                PresenzeDailyRecord(
                    collaborator_id=ADA, work_date=date(2026, 11, 4), raw_payload_json=None
                ),
                PresenzeDailyRecord(
                    collaborator_id=BRUNO, work_date=date(2026, 11, 2), raw_payload_json={}
                ),
                PresenzeDailyRecord(
                    collaborator_id=ADA, work_date=date(2026, 12, 1), raw_payload_json={}
                ),
            ]
        )
        db.commit()


def test_report_compares_fields_and_fits_card_groups(monkeypatch):
    factory = session_factory()
    seed(factory)
    with factory() as db:
        people, scraper = cmp.load_scraper(db, "2026-11")
    assert len(scraper) == 4
    monkeypatch.setattr(cmp, "SAMPLE", 1)
    sql_rows, report = cmp.report_month("2026-11", inaz_data(), people, scraper)
    assert len(sql_rows) == 3
    assert report["giorni"] == {
        "sql": 3,
        "scraper": 3,
        "entrambi": 2,
        "solo_sql": 1,
        "solo_scraper": 1,
    }
    fields = report["campi"]
    assert fields["teo"] == {"uguali": 2, "diversi": 0, "campione": []}
    assert fields["straordinario"]["uguali"] == 2
    assert fields["totale_straordinario"]["uguali"] == 2
    assert fields["riepilogo"]["uguali"] == 2
    assert fields["timbrature"]["uguali"] == 2
    assert fields["anomalie"]["uguali"] == 2
    assert fields["orario"] == {
        "uguali": 1,
        "diversi": 1,
        "campione": [{"rapporto": "10", "giorno": "2026-11-03", "sql": "RIP", "scraper": "SAB"}],
    }
    assert fields["richieste"]["uguali"] == 1
    assert report["causali_senza_gruppo"] == {}
    assert report["buoni"]["impiegati"] == 1
    groups = report["gruppi"]
    assert set(groups) == set(cmp.GROUPS)
    assert cmp.formula(groups["Maggior Presenza"]) == "EXT 1.0"
    assert cmp.formula(groups["Straordinario"]) == "STRd 1.0"
    assert groups["Assenza"]["giorni_con_valore"] == 0
    lines = "\n".join(cmp.summary_lines(report))
    assert "giorni SQL 3 scraper 3 entrambi 2 solo SQL 1 solo scraper 1" in lines
    assert "orario uguali 1 diversi 1" in lines
    assert "gruppo Assenza giorni 0 = nessuna causale" in lines
    assert "causali senza gruppo {}" in lines
    assert "buoni solo SQL 0" in lines


def test_collect_saves_private_files(tmp_path, monkeypatch, capsys):
    data = inaz_data()
    calls = []

    async def read(service, name, bounds):
        calls.append(name)
        return data[name]

    monkeypatch.setattr(cmp, "read_dataset", read)
    factory = session_factory()
    seed(factory)
    asyncio.run(cmp.comparer("2026-11", factory)(SimpleNamespace(private=tmp_path)))
    assert calls == list(cmp.DATASETS)
    built = tmp_path / "hr-giornaliere-sql-2026-11.json"
    report = tmp_path / "hr-giornaliere-confronto-2026-11.json"
    assert built.stat().st_mode & 0o777 == 0o600
    assert report.stat().st_mode & 0o777 == 0o600
    assert json.loads(built.read_text())["10|2026-11-02"]["teo"] == "06:25"
    assert json.loads(report.read_text())["month"] == "2026-11"
    out = capsys.readouterr().out
    assert "teo uguali 2 diversi 0" in out
    assert "0001" not in out


def test_cli(monkeypatch, capsys):
    run = []
    monkeypatch.setattr(worker, "run_monthly", lambda collect: run.append(collect))
    assert cmp.cli(["--month", "2026-11"]) == 0
    assert cmp.cli(["--month", "2026-13"]) == 2
    assert "Mese INAZ non valido" in capsys.readouterr().err
    monkeypatch.setattr(sys, "argv", ["x", "--month", "2026-11"])
    with pytest.raises(SystemExit) as done:
        runpy.run_module(cmp.__name__, run_name="__main__")
    assert done.value.code == 0
    assert len(run) == 2
