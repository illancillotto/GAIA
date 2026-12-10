import asyncio
import json
import re
import runpy
import sys
import uuid
from datetime import date, time
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models.application_user import ApplicationUser
from app.modules.presenze.models import (
    PresenzeCollaborator,
    PresenzeDailyPunch,
    PresenzeDailyRecord,
    PresenzeEventSummary,
)
from app.modules.presenze.services import inaz_hr_query_worker as worker
from app.modules.presenze.services import inaz_hr_reconciliation as rec

ADA = uuid.UUID("00000000-0000-0000-0000-000000000001")
BRUNO = uuid.UUID("00000000-0000-0000-0000-000000000002")
CARLA = uuid.UUID("00000000-0000-0000-0000-000000000003")
DINO = uuid.UUID("00000000-0000-0000-0000-000000000004")
ELSA = uuid.UUID("00000000-0000-0000-0000-000000000005")
ADA_DAY = uuid.UUID("00000000-0000-0000-0000-0000000000a1")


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
            PresenzeDailyPunch.__table__,
            ApplicationUser.__table__,
            PresenzeEventSummary.__table__,
        ],
    )
    return sessionmaker(bind=engine)


def person(pid, kint, code, active=True):
    return PresenzeCollaborator(
        id=pid, kint=kint, employee_code=code, company_code="01", name="X", is_active=active
    )


def day(pid, when, **values):
    base = {"stato": "Chiusa", "schedule_code": "OPE0613", "teo_minutes": 390}
    return PresenzeDailyRecord(collaborator_id=pid, work_date=when, **(base | values))


def seed(factory):
    with factory() as db:
        db.add_all(
            [
                person(ADA, "10", "0001"),
                person(BRUNO, None, "0002"),
                person(CARLA, "99", "0009"),
                person(DINO, "13", "0004"),
                person(ELSA, None, "0005", active=False),
            ]
        )
        db.flush()
        db.add_all(
            [
                day(
                    ADA,
                    date(2026, 10, 1),
                    id=ADA_DAY,
                    ordinary_minutes=390,
                    absence_minutes=0,
                    raw_payload_json={
                        "detail_anomalies": [
                            {
                                "anomaliagiornata": "OREM-Ore mancanti",
                                "dalle": "07:30",
                                "alle": "08:00",
                            }
                        ]
                    },
                ),
                day(ADA, date(2026, 10, 2), schedule_code="XX", absence_minutes=390),
                day(
                    BRUNO,
                    date(2026, 10, 1),
                    stato="Aperta",
                    straordinario_minutes=30,
                    absence_minutes=390,
                ),
                day(ADA, date(2026, 9, 30)),
                day(ADA, date(2026, 11, 1)),
                day(ELSA, date(2026, 10, 5)),
            ]
        )
        db.flush()
        db.add(
            PresenzeEventSummary(
                collaborator_id=ADA,
                period_start=date(2026, 10, 1),
                period_end=date(2026, 10, 31),
                event_code="10001",
                description="Ferie",
                raw_payload_json={
                    "values": {"spettante": "24,000", "fruito": "2,000", "saldo": "22,000"}
                },
            )
        )
        db.add(
            PresenzeDailyPunch(
                daily_record_id=ADA_DAY, sequence=1, entry_time=time(7, 30), exit_time=time(14, 0)
            )
        )
        db.commit()


def inaz_data():
    move = {"unita": "H", "divisore": "", "forzatura": "0"}
    return {
        "rapporti": [
            {"rapporto": "10", "azienda": "01", "matricola": "0001"},
            {"rapporto": "11", "azienda": "01", "matricola": "0002"},
            {"rapporto": "12", "azienda": "01", "matricola": "0003"},
            {"rapporto": "13", "azienda": "01", "matricola": "0004"},
            {"rapporto": "14", "azienda": "01", "matricola": "0001"},
            {"rapporto": "15", "azienda": "01", "matricola": "0005"},
            {"rapporto": "16", "azienda": "01", "matricola": "0005"},
        ],
        "giornate": [
            g("10", "2026-10-01 00:00:00", "7", "7"),
            g("10", "02/10/2026", "7", "8"),
            g("11", "20261001", "7", "7", stato="1"),
            g("11", "20261001", "7", "7", stato="1"),
            g("13", "2026-10-03", "9", "9"),
            g("13", "boh", "9", "9"),
        ],
        "movimenti": [
            mv("10", "2026-10-01", "ORETEO", "390,0") | move,
            mv("10", "2026-10-01", "ORD", "390.0") | move,
            mv("10", "2026-10-02", "ORETEO", "390") | move,
            mv("11", "2026-10-01", "ORETEO", "390") | move,
            mv("11", "2026-10-01", "XNUM", "1.234,5") | move,
            mv("11", "2026-10-01", "STR", "x") | move,
            mv("11", "2026-10-01", "MIN", "30") | move | {"divisore": "2", "forzatura": "1"},
        ],
        "timbrature": [
            punch("1", "10", "2026-10-01 00:00:00", "450", "E"),
            punch("2", "10", "2026-10-01 00:00:00", "452", "E"),
            punch("3", "10", "2026-10-01 00:00:00", "840", "U"),
            punch("4", "15", "2026-10-01 00:00:00", "x", "E"),
        ],
        "anomalie": [
            anomaly("1", "10", "2026-10-01 00:00:00", "OREM", "450", "480", "NO"),
            anomaly("2", "10", "2026-10-01 00:00:00", "STRNA", "840", "900", "SI"),
        ],
        "spettanze": [
            {
                "id_riga": "1",
                "rapporto": "10",
                "anno": "2026",
                "mese": "10",
                "istituto": "10001",
                "spettanza_base": "24.0000",
                "spettanza_aggiuntiva": "0",
                "spettanza_altra": "0",
                "decurtazione": "0",
                "fruito": "2.0000",
            }
        ],
        "variazioni_spettanza": [],
        "contatori": [],
        "conti": [],
        "orari": [
            {"id_orario": "7", "codice": "OPE0613", "descrizione": "operai"},
            {"id_orario": "9", "codice": "IMP", "descrizione": "impiegati"},
        ],
        "causali": [
            {
                "id_causale": "1",
                "codice": "ORETEO",
                "descrizione": "ore teoriche",
                "codice_inaz": "",
            }
        ],
    }


def anomaly(row, rapporto, giorno, codice, dalle, alle, nascosta):
    return {
        "id_riga": row,
        "rapporto": rapporto,
        "giorno": giorno,
        "codice": codice,
        "dalle": dalle,
        "alle": alle,
        "nascosta_self_service": nascosta,
    }


def punch(row, rapporto, giorno, minuto, verso):
    return {
        "id_riga": row,
        "rapporto": rapporto,
        "giorno": giorno,
        "minuto": minuto,
        "verso": verso,
        "verso_assegnato": "",
        "tipo": "TR",
    }


def mv(rapporto, giorno, causale, quantita):
    return {"rapporto": rapporto, "giorno": giorno, "causale": causale, "quantita": quantita}


def g(rapporto, giorno, prg, eff, stato="2"):
    return {
        "rapporto": rapporto,
        "giorno": giorno,
        "stato": stato,
        "orario_programmato": prg,
        "orario_effettivo": eff,
    }


def test_parsers():
    assert rec.parse_day("2026-10-01 00:00:00.000") == "2026-10-01"
    assert rec.parse_day(None) is None
    assert rec.parse_number("1.234,5") == 1234.5
    assert rec.parse_number("7.5") == 7.5
    assert rec.parse_number("") is None


def test_reconcile_links_days_states_schedules_and_fields():
    factory = session_factory()
    seed(factory)
    with factory() as db:
        gaia = rec.load_gaia(db, "2026-10")
    assert len(gaia["giornaliere"]) == 4
    report = rec.reconcile("2026-10", inaz_data(), gaia)

    identity = report["identita"]
    assert identity["collegamenti"] == {"kint": 2, "matricola": 1, "assente": 1, "multipla": 1}
    assert identity["conflitti_kint_matricola"] == []
    assert identity["rapporti_senza_collaboratore"] == ["12", "14", "15", "16"]
    silent = {row["matricola"]: row for row in identity["attivi_senza_giornaliere"]}
    assert set(silent) == {"0009", "0004"}
    assert silent["0004"]["giornate_inaz"] is True
    assert silent["0009"]["rapporto"] is None

    days = report["giornate"]
    assert (days["giorni_entrambi"], days["solo_inaz"], days["solo_gaia"]) == (3, 2, 0)
    assert days["giornate_inaz_duplicate"] == 1
    assert days["giornaliere_gaia_non_collegate"] == 1
    assert days["stati"]["2"]["gaia_prevalente"] == "Chiusa"
    assert days["stati"]["1"] == {
        "gaia_prevalente": "Aperta",
        "quota": 1.0,
        "giorni": 1,
        "dettaglio": {"Aperta": 1},
    }
    assert days["orario"]["nessuno"] == 1
    assert days["orario"]["effettivo"] == 2
    assert days["orario_differenze_campione"][0]["gaia"] == "XX"

    teo = report["campi"]["teo_minutes"]
    assert teo["giorni_con_valore"] == 3
    assert teo["singole"][0] == {"causale": "ORETEO", "uguali": 3, "diversi": 0, "quota": 1.0}
    assert teo["somma"]["termini"] == [{"causale": "ORETEO", "segno": "+"}]
    absence = report["campi"]["absence_minutes"]["somma"]
    assert absence == {
        "termini": [{"causale": "ORETEO", "segno": "+"}, {"causale": "ORD", "segno": "-"}],
        "uguali": 2,
        "diversi": 0,
        "quota": 1.0,
    }
    extra = report["campi"]["straordinario_minutes"]
    assert [s["causale"] for s in extra["singole"]] == ["MIN", "STR", "XNUM"]
    assert extra["somma"]["termini"] == [{"causale": "MIN", "segno": "+"}]
    transfer = report["campi"]["trasferta_minutes"]
    assert transfer["giorni_con_valore"] == 0
    assert transfer["somma"] == {"termini": [], "uguali": 0, "diversi": 0, "quota": 0.0}

    causali = report["causali"]
    assert causali["ORETEO"]["descrizione"] == "ore teoriche"
    assert causali["MIN"] == {
        "descrizione": "",
        "righe": 1,
        "unita": {"H": 1},
        "divisore": {"2": 1},
        "forzatura": {"1": 1},
    }


def test_conflict_between_key_and_code_is_reported():
    gaia = {
        "collaboratori": [
            {"id": "a", "kint": "10", "matricola": "0002", "azienda": "01", "attivo": True}
        ],
        "giornaliere": [],
        "timbrature": [],
        "anomalie": [],
        "saldi": [],
    }
    report = rec.reconcile("2026-10", inaz_data(), gaia)
    assert report["identita"]["conflitti_kint_matricola"] == [
        {"collaboratore": "a", "kint": "10", "matricola": ["11"]}
    ]
    assert report["campi"]["teo_minutes"] == {
        "giorni_con_valore": 0,
        "singole": [],
        "somma": {"termini": [], "uguali": 0, "diversi": 0, "quota": 0.0},
    }
    assert "nessuna causale" in "\n".join(rec.summary_lines(report))


def test_collect_save_and_print(tmp_path, monkeypatch, capsys):
    data = inaz_data()
    calls = []

    async def read(service, name, bounds):
        calls.append(name)
        return data[name]

    monkeypatch.setattr(rec, "read_dataset", read)
    factory = session_factory()
    seed(factory)
    asyncio.run(rec.reconciler("2026-10", factory)(SimpleNamespace(private=tmp_path)))
    assert calls == [
        "rapporti",
        "giornate",
        "movimenti",
        "orari",
        "causali",
        "timbrature",
        "anomalie",
        "spettanze",
        "variazioni_spettanza",
        "contatori",
        "conti",
    ]
    saved = tmp_path / "hr-riconciliazione-2026-10.json"
    assert saved.stat().st_mode & 0o777 == 0o600
    assert json.loads(saved.read_text())["month"] == "2026-10"
    out = capsys.readouterr().out
    assert "teo_minutes giorni 3 = ORETEO 1.0" in out
    assert "absence_minutes giorni 2 = ORETEO - ORD 1.0" in out
    assert "timbrature quota 1.0 giorni {'uguali': 1}" in out
    assert "doppioni 1" in out
    assert "anomalie codici {'OREM:entrambi': 1}" in out
    assert "anomalie nascoste nel self-service {'STRNA': 1}" in out
    assert "saldi istituto:10001 residuo 1/1 spettante 1/1 fruito 1/1 saldo 1/1" in out
    assert re.search(r"(?<!\d)0001(?!\d)", out) is None


def test_cli(monkeypatch, capsys):
    run = []
    monkeypatch.setattr(worker, "run_monthly", lambda collect: run.append(collect))
    assert rec.cli(["--month", "2026-10"]) == 0
    assert len(run) == 1
    assert rec.cli(["--month", "2026-13"]) == 2
    assert "Mese INAZ non valido" in capsys.readouterr().err
    monkeypatch.setattr(sys, "argv", ["x", "--month", "2026-10"])
    with pytest.raises(SystemExit) as done:
        runpy.run_module(rec.__name__, run_name="__main__")
    assert done.value.code == 0
    assert len(run) == 2


def test_read_dataset_accepts_catalog_schema():
    from app.modules.presenze.services import inaz_hr_month as hr

    execute = AsyncMock(
        return_value={
            "columns": ["id_orarioclear", "codice", "descrizione"],
            "rows": [["1", "OPE", "x"]],
        }
    )
    service = SimpleNamespace(preview=lambda args: {"plan_id": args["sql"]}, execute=execute)
    rows = asyncio.run(hr.read_dataset(service, "orari", hr.month_bounds("2026-10")))
    assert rows == [{"id_orario": "1", "codice": "OPE", "descrizione": "x"}]
    assert "pr_orari" in execute.await_args.args[0]
