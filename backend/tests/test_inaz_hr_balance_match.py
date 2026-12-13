import uuid
from datetime import date
from decimal import Decimal

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models.application_user import ApplicationUser
from app.modules.presenze.models import PresenzeEventSummary
from app.modules.presenze.services import inaz_hr_balance_match as bal

ADA = uuid.UUID("00000000-0000-0000-0000-000000000001")
BRUNO = uuid.UUID("00000000-0000-0000-0000-000000000002")


def test_amount_reads_days_hours_and_rejects_garbage():
    assert bal.amount("1,500") == Decimal("1.5")
    assert bal.amount("1.234,5") == Decimal("1234.5")
    assert bal.amount("24.0000") == Decimal(24)
    assert bal.amount("-01:30") == Decimal("-1.5")
    assert bal.amount("") is None
    assert bal.amount("x") is None
    assert bal.amount("1:2:3") is None
    assert bal.number(None) == 0
    assert bal.year_of("01/10/2026") == 2026
    assert bal.year_of("") is None


def spett(rapporto, anno, istituto, base, fruito, agg="0", alt="", dec="0"):
    return {
        "rapporto": rapporto,
        "anno": anno,
        "istituto": istituto,
        "spettanza_base": base,
        "spettanza_aggiuntiva": agg,
        "spettanza_altra": alt,
        "decurtazione": dec,
        "fruito": fruito,
    }


def var(rapporto, istituto, anno, segno, giorni="", minuti="0"):
    return {
        "rapporto": rapporto,
        "istituto": istituto,
        "inizio": anno,
        "segno": segno,
        "giorni": giorni,
        "minuti": minuti,
    }


def mov(rapporto, contatore, tipo, causale, giorno, quantita, unita="2"):
    return {
        "rapporto": rapporto,
        "contatore": contatore,
        "tipo": tipo,
        "causale": causale,
        "giorno": giorno,
        "quantita": quantita,
        "unita": unita,
    }


def inaz():
    return {
        "spettanze": [
            spett("10", "2024", "10001", "20", "15"),
            spett("10", "2025", "10001", "20", "18", dec="1"),
            spett("10", "2026", "10001", "24", "13", agg="1", alt="1"),
            spett("10", "2026", "10003", "0", "1"),
            spett("10", "2025", "10011", "38", "30"),
            spett("10", "2026", "10011", "38", "4"),
        ],
        "variazioni_spettanza": [
            var("10", "10001", "2025", "+", giorni="2"),
            var("10", "10003", "20260101", "+", giorni="4"),
            var("10", "10003", "2026", "-", minuti="480"),
        ],
        "contatori": [
            mov("10", "3", "C", "O", "2025-05-01", "600"),
            mov("10", "3", "F", "O", "2025-06-01", "300"),
            mov("10", "3", "C", "R", "2026-01-01 00:00:00", "300"),
            mov("10", "3", "C", "A", "2026-03-01", "120"),
            mov("10", "3", "F", "O", "2026-04-01", "60"),
            mov("10", "3", "R", "O", "2026-05-01", "30"),
            mov("10", "4", "C", "M", "2023-01-01", "3", unita="3"),
            mov("", "4", "C", "A", "2026-01-01", "9"),
        ],
        "conti": [
            {"id_contatore": "3", "codice": "BO", "descrizione": "Banca ore CBO"},
            {"id_contatore": "4", "codice": "FERC", "descrizione": "Ferie Congelate"},
        ],
    }


def test_institutes_carry_previous_years_and_variations():
    found = bal.institute_balances(inaz()["spettanze"], inaz()["variazioni_spettanza"], 2026)
    # 2024: 20 - 15 = 5; 2025: 20 - 1 + 2 - 18 = 3
    assert found[("10", "istituto:10001")] == {
        "residuo": Decimal(8),
        "spettante": Decimal(26),
        "fruito": Decimal(13),
        "saldo": Decimal(21),
    }
    assert found[("10", "istituto:10003")]["spettante"] == Decimal(-4)
    # permessi are reset at year end: the 8 hours left in 2025 are not carried
    assert found[("10", "istituto:10011")]["residuo"] == 0
    assert found[("10", "istituto:10011")]["saldo"] == Decimal(34)


def test_counters_split_carry_and_keep_cumulative_ones_whole():
    found = bal.counter_balances(inaz()["contatori"], inaz()["conti"], 2026)
    assert found[("10", "contatore:BO")] == {
        "residuo": Decimal(5),
        "spettante": Decimal(2),
        "fruito": Decimal(1),
        "saldo": Decimal(6),
    }
    assert found[("10", "contatore:FERC")]["saldo"] == Decimal(3)
    assert len(found) == 2


def gaia(person, codice, conto="", **values):
    row = {"collaboratore": str(person), "codice": codice, "conto": conto}
    return row | {field: values.get(field, "") for field in bal.FIELDS}


def test_compare_counts_fields_and_names_events_by_code_only():
    rows = [
        gaia(ADA, "10001", residuo="8,000", spettante="26,000", fruito="13,000", saldo="21,000"),
        gaia(ADA, "10003", spettante="4,000"),
        gaia(
            ADA,
            "",
            "banca ore cbo",
            residuo="05:00",
            spettante="02:00",
            fruito="01:00",
            saldo="06:00",
        ),
        gaia(ADA, "", "malattia"),
        gaia(ADA, "MA8"),
        gaia(BRUNO, "10001"),
        gaia(ADA, "", "ferie congelate", saldo="3,000"),
    ]
    links = {str(ADA): "10", "x": "11"}
    report = bal.compare_balances(rows, inaz(), links, 2026)
    assert report["voci"]["istituto:10001"] == {
        "fruito:uguali": 1,
        "residuo:uguali": 1,
        "saldo:uguali": 1,
        "spettante:uguali": 1,
    }
    assert report["voci"]["istituto:10003"]["spettante:diversi"] == 1
    assert report["voci"]["contatore:BO"]["saldo:uguali"] == 1
    assert report["voci"]["contatore:FERC"]["spettante:diversi"] == 1
    assert report["non_confrontati"] == {"MA8": 1, "non_collegato": 1, "senza_codice": 1}
    assert report["assenti_inaz"] == {}
    assert report["campione_diversi"][0] == {
        "rapporto": "10",
        "voce": "istituto:10003",
        "campo": "spettante",
        "gaia": "4.000",
        "inaz": "-4",
    }
    lines = list(bal.balance_lines(report))
    assert "saldi istituto:10001 residuo 1/1 spettante 1/1 fruito 1/1 saldo 1/1" in lines
    assert lines[-1] == "saldi non confrontati {'MA8': 1, 'non_collegato': 1, 'senza_codice': 1}"


def test_compare_reports_missing_inaz_rows_and_caps_sample(monkeypatch):
    monkeypatch.setattr(bal, "SAMPLE", 1)
    data = inaz()
    data["spettanze"].append(spett("11", "2026", "10099", "38", "0"))
    rows = [gaia(ADA, "10099"), gaia(ADA, "10003", saldo="9"), gaia(ADA, "10001")]
    report = bal.compare_balances(rows, data, {str(ADA): "10"}, 2026)
    assert report["assenti_inaz"] == {"istituto:10099": 1}
    assert report["voci"]["istituto:10099"]["saldo:uguali"] == 1
    assert len(report["campione_diversi"]) == 1


def test_load_gaia_balances_keeps_description_only_for_counters():
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(
        engine, tables=[ApplicationUser.__table__, PresenzeEventSummary.__table__]
    )
    factory = sessionmaker(bind=engine)
    october = dict(
        collaborator_id=ADA, period_start=date(2026, 10, 1), period_end=date(2026, 10, 31)
    )
    with factory() as db:
        db.add_all(
            [
                PresenzeEventSummary(
                    **october,
                    event_code="MA8",
                    description="Congedo [NOME FAMILIARE]",
                    raw_payload_json={"values": {"spettante": "10,000"}},
                ),
                PresenzeEventSummary(
                    **october,
                    event_code=None,
                    description="Banca  ore CBO",
                    raw_payload_json={"values": {"saldo": "01:39", "residuoprec": None}},
                ),
                PresenzeEventSummary(
                    **october, event_code="10001", description="Ferie", raw_payload_json=None
                ),
                PresenzeEventSummary(
                    collaborator_id=ADA,
                    period_start=date(2026, 10, 1),
                    period_end=date(2026, 11, 30),
                    event_code="10001",
                    description="Ferie",
                ),
            ]
        )
        db.commit()
        rows = bal.load_gaia_balances(db, date(2026, 10, 1), date(2026, 11, 1))
    assert len(rows) == 3
    by_code = {row["codice"]: row for row in rows}
    assert by_code["MA8"]["conto"] == ""
    assert "NOME" not in str(rows)
    assert by_code[""]["conto"] == "banca ore cbo"
    assert by_code[""]["saldo"] == "01:39"
    assert by_code[""]["residuo"] == ""
    assert by_code["10001"]["spettante"] == ""
