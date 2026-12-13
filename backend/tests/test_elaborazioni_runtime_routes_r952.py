"""Characterization of the ANPR summary route (slice R952).

The handler is called directly on a synthetic in-memory SQLite database, so each
row fixes the JSON payload (counters, order, nulls) and the number of executed
statements for one data scenario.
"""

from collections.abc import Callable, Generator
from datetime import UTC, date, datetime
from uuid import UUID

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.modules.elaborazioni import runtime_routes
from app.modules.ruolo.models import RuoloAvviso, RuoloImportJob
from app.modules.utenze.anpr.models import AnprCheckLog, AnprJobRun, AnprSyncConfig
from app.modules.utenze.models import AnagraficaPerson, AnagraficaSubject

TODAY = date(2026, 5, 15)
SUBJECT_A = UUID("00000000-0000-0000-0000-00000000000a")
SUBJECT_B = UUID("00000000-0000-0000-0000-00000000000b")
SUBJECT_C = UUID("00000000-0000-0000-0000-00000000000c")
SUBJECT_D = UUID("00000000-0000-0000-0000-00000000000d")
SUBJECT_E = UUID("00000000-0000-0000-0000-00000000000e")
SUBJECT_F = UUID("00000000-0000-0000-0000-00000000000f")
RUN_OLD = UUID("00000000-0000-0000-0000-000000000101")
RUN_NEW = UUID("00000000-0000-0000-0000-000000000102")


class FrozenDateTime(datetime):
    @classmethod
    def now(cls, tz=None):
        current = datetime(2026, 5, 15, 12, 0, tzinfo=UTC)
        return current if tz is None else current.astimezone(tz)


@pytest.fixture
def db(monkeypatch: pytest.MonkeyPatch) -> Generator[Session, None, None]:
    monkeypatch.setattr(runtime_routes.settings, "anpr_daily_call_hard_limit", 90)
    monkeypatch.setattr(runtime_routes.settings, "anpr_job_batch_size", 10)
    monkeypatch.setattr(runtime_routes.settings, "anpr_job_timezone", "Europe/Rome")
    monkeypatch.setattr(runtime_routes, "datetime", FrozenDateTime)
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine, autoflush=False, autocommit=False)()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def _person(
    subject_id: UUID,
    *,
    cognome: str,
    nome: str,
    codice_fiscale: str,
    stato_anpr: str | None,
    data_nascita: date | None = None,
    subject_type: str = "person",
) -> list[object]:
    return [
        AnagraficaSubject(id=subject_id, subject_type=subject_type, source_name_raw=codice_fiscale),
        AnagraficaPerson(
            subject_id=subject_id,
            cognome=cognome,
            nome=nome,
            codice_fiscale=codice_fiscale,
            data_nascita=data_nascita,
            stato_anpr=stato_anpr,
            last_anpr_check_at=datetime(2026, 5, 1, 9, 0) if stato_anpr else None,
            capacitas_deceduto=False if subject_id == SUBJECT_A else None,
        ),
    ]


def _log(
    subject_id: UUID,
    esito: str,
    created_at: datetime,
    detail: str | None,
    triggered_by: str = "job",
):
    return AnprCheckLog(
        subject_id=subject_id,
        call_type="C030",
        id_operazione_client=f"{subject_id}-{created_at.isoformat()}",
        esito=esito,
        error_detail=detail,
        triggered_by=triggered_by,
        created_at=created_at,
    )


def _avvisi(year_by_subject: list[tuple[int, UUID | None]]) -> list[object]:
    job = RuoloImportJob(id=UUID("00000000-0000-0000-0000-000000000201"), anno_tributario=2025)
    rows: list[object] = [job]
    for index, (year, subject_id) in enumerate(year_by_subject):
        rows.append(
            RuoloAvviso(
                import_job_id=job.id,
                codice_cnc=f"CNC{index}",
                anno_tributario=year,
                subject_id=subject_id,
            )
        )
    return rows


def _run(
    run_id: UUID,
    *,
    run_date: date,
    started_at: datetime,
    completed_at: datetime | None,
    **counters: int,
) -> AnprJobRun:
    return AnprJobRun(
        id=run_id,
        run_date=run_date,
        ruolo_year=counters.pop("ruolo_year"),
        triggered_by="job",
        status="completed",
        batch_size=10,
        hard_daily_limit=90,
        configured_daily_limit=70,
        started_at=started_at,
        completed_at=completed_at,
        **counters,
    )


def seed_nothing(_db: Session) -> None:
    return None


def seed_error_subjects(db: Session) -> None:
    db.add(AnprSyncConfig(id=1, max_calls_per_day=200))
    db.add_all(
        _person(
            SUBJECT_A,
            cognome=" Rossi ",
            nome="Mario",
            codice_fiscale="CFA",
            stato_anpr="error",
            data_nascita=date(1960, 1, 1),
        )
        + _person(SUBJECT_B, cognome="", nome=" ", codice_fiscale="CFB", stato_anpr="error")
        + _person(
            SUBJECT_C,
            cognome="Bianchi",
            nome="Anna",
            codice_fiscale="CFC",
            stato_anpr="error",
            data_nascita=date(1950, 1, 1),
        )
        + _person(SUBJECT_D, cognome="Verdi", nome="Ugo", codice_fiscale="CFD", stato_anpr="error")
        + _person(SUBJECT_E, cognome="Neri", nome="Eva", codice_fiscale="CFE", stato_anpr="alive")
        + _person(
            SUBJECT_F,
            cognome="Srl",
            nome="Ditta",
            codice_fiscale="CFF",
            stato_anpr="error",
            subject_type="company",
        )
    )
    db.flush()
    db.add_all(
        _avvisi(
            [
                (2025, SUBJECT_A),
                (2025, SUBJECT_A),
                (2025, SUBJECT_B),
                (2025, SUBJECT_C),
                (2024, SUBJECT_D),
                (2025, SUBJECT_E),
                (2025, SUBJECT_F),
                (2026, None),
            ]
        )
    )
    db.add_all(
        [
            _log(SUBJECT_A, "error", datetime(2026, 5, 1, 8, 0), "first failure"),
            _log(SUBJECT_A, "error", datetime(2026, 5, 2, 8, 0), "latest failure"),
            _log(SUBJECT_A, "alive", datetime(2026, 5, 3, 8, 0), None),
            _log(SUBJECT_D, "error", datetime(2026, 5, 4, 8, 0), "not in ruolo year"),
        ]
    )


def seed_runs(db: Session) -> None:
    db.add_all(
        _person(SUBJECT_A, cognome="Rossi", nome="Mario", codice_fiscale="CFA", stato_anpr="alive")
        + _person(SUBJECT_B, cognome="Gialli", nome="Lia", codice_fiscale="CFB", stato_anpr="alive")
    )
    db.add_all(
        [
            _run(
                RUN_OLD,
                run_date=date(2026, 5, 14),
                started_at=datetime(2026, 5, 14, 8, 0),
                completed_at=None,
                ruolo_year=2024,
                subjects_selected=4,
                subjects_processed=3,
                deceased_found=1,
                errors=0,
                calls_used=5,
            ),
            _run(
                RUN_NEW,
                run_date=TODAY,
                started_at=datetime(2026, 5, 15, 8, 0),
                completed_at=datetime(2026, 5, 15, 8, 30),
                ruolo_year=2025,
                subjects_selected=10,
                subjects_processed=9,
                deceased_found=2,
                errors=1,
                calls_used=7,
            ),
            _log(SUBJECT_A, "alive", datetime(2026, 5, 15, 8, 10), None),
            _log(SUBJECT_B, "deceased", datetime(2026, 5, 15, 8, 20), None),
            _log(SUBJECT_B, "alive", datetime(2026, 5, 15, 9, 0), None),
            _log(SUBJECT_A, "alive", datetime(2026, 5, 14, 8, 0), None),
        ]
    )


EMPTY_TOTALS = {
    "total_runs": 0,
    "total_subjects_selected": 0,
    "total_subjects_processed": 0,
    "total_deceased_found": 0,
    "total_errors": 0,
    "total_calls_used": 0,
}


def _error_item(
    subject_id: UUID, display_name: str, codice_fiscale: str, **fields: object
) -> dict[str, object]:
    return {
        "subject_id": str(subject_id),
        "display_name": display_name,
        "codice_fiscale": codice_fiscale,
        "data_nascita": fields.get("data_nascita"),
        "stato_anpr": "error",
        "last_anpr_check_at": datetime(2026, 5, 1, 9, 0),
        "latest_error_at": fields.get("latest_error_at"),
        "latest_error_detail": fields.get("latest_error_detail"),
        "capacitas_deceduto": fields.get("capacitas_deceduto"),
        "capacitas_last_check_at": None,
    }


def _record(
    run_id: UUID,
    subject_id: UUID,
    display_name: str,
    cf: str,
    last_event_at: datetime,
    esito: str,
    calls: int,
):
    return {
        "id": f"{run_id}:{subject_id}",
        "subject_id": str(subject_id),
        "display_name": display_name,
        "codice_fiscale": cf,
        "data_nascita": None,
        "last_event_at": last_event_at,
        "final_esito": esito,
        "error_detail": None,
        "calls_made": calls,
        "call_types": ["C030"] * calls,
    }


def _run_item(
    run_id: UUID,
    run_date: date,
    ruolo_year: int,
    started_at: datetime,
    completed_at,
    records,
    **counters,
):
    return {
        "id": str(run_id),
        "run_date": run_date,
        "ruolo_year": ruolo_year,
        "status": "completed",
        "daily_calls_before": 0,
        "daily_calls_after": 0,
        **counters,
        "started_at": started_at,
        "completed_at": completed_at,
        "records": records,
    }


CASES: list[tuple[str, Callable[[Session], None], int, dict[str, object]]] = [
    (
        "no_config_no_runs_no_ruolo",
        seed_nothing,
        6,
        {
            "calls_today": 0,
            "configured_daily_limit": 90,
            "hard_daily_limit": 90,
            "effective_daily_limit": 90,
            "batch_size": 10,
            "ruolo_year": None,
            **EMPTY_TOTALS,
            "total_error_subjects": 0,
            "error_subjects": [],
            "recent_runs": [],
        },
    ),
    (
        "config_above_hard_limit_and_error_subjects_of_materialized_year",
        seed_error_subjects,
        8,
        {
            "calls_today": 0,
            "configured_daily_limit": 200,
            "hard_daily_limit": 90,
            "effective_daily_limit": 90,
            "batch_size": 10,
            "ruolo_year": 2025,
            **EMPTY_TOTALS,
            "total_error_subjects": 3,
            "error_subjects": [
                _error_item(
                    SUBJECT_A,
                    "Rossi Mario",
                    "CFA",
                    data_nascita=date(1960, 1, 1),
                    latest_error_at=datetime(2026, 5, 2, 8, 0),
                    latest_error_detail="latest failure",
                    capacitas_deceduto=False,
                ),
                _error_item(SUBJECT_C, "Bianchi Anna", "CFC", data_nascita=date(1950, 1, 1)),
                _error_item(SUBJECT_B, "CFB", "CFB"),
            ],
            "recent_runs": [],
        },
    ),
    (
        "runs_drive_ruolo_year_totals_and_records",
        seed_runs,
        9,
        {
            "calls_today": 7,
            "configured_daily_limit": 90,
            "hard_daily_limit": 90,
            "effective_daily_limit": 90,
            "batch_size": 10,
            "ruolo_year": 2025,
            "total_runs": 2,
            "total_subjects_selected": 14,
            "total_subjects_processed": 12,
            "total_deceased_found": 3,
            "total_errors": 1,
            "total_calls_used": 12,
            "total_error_subjects": 0,
            "error_subjects": [],
            "recent_runs": [
                _run_item(
                    RUN_NEW,
                    TODAY,
                    2025,
                    datetime(2026, 5, 15, 8, 0),
                    datetime(2026, 5, 15, 8, 30),
                    [
                        _record(
                            RUN_NEW,
                            SUBJECT_B,
                            "Gialli Lia",
                            "CFB",
                            datetime(2026, 5, 15, 8, 20),
                            "deceased",
                            1,
                        ),
                        _record(
                            RUN_NEW,
                            SUBJECT_A,
                            "Rossi Mario",
                            "CFA",
                            datetime(2026, 5, 15, 8, 10),
                            "alive",
                            1,
                        ),
                    ],
                    subjects_selected=10,
                    subjects_processed=9,
                    deceased_found=2,
                    errors=1,
                    calls_used=7,
                ),
                _run_item(
                    RUN_OLD,
                    date(2026, 5, 14),
                    2024,
                    datetime(2026, 5, 14, 8, 0),
                    None,
                    [
                        _record(
                            RUN_OLD,
                            SUBJECT_A,
                            "Rossi Mario",
                            "CFA",
                            datetime(2026, 5, 14, 8, 0),
                            "alive",
                            1,
                        )
                    ],
                    subjects_selected=4,
                    subjects_processed=3,
                    deceased_found=1,
                    errors=0,
                    calls_used=5,
                ),
            ],
        },
    ),
]


@pytest.mark.parametrize(
    ("seed", "expected_statements", "expected"),
    [case[1:] for case in CASES],
    ids=[case[0] for case in CASES],
)
def test_anpr_summary_payload_and_statement_count(
    db: Session,
    seed: Callable[[Session], None],
    expected_statements: int,
    expected: dict[str, object],
) -> None:
    seed(db)
    db.commit()
    db.expire_all()
    statements: list[str] = []
    event.listen(db.get_bind(), "before_cursor_execute", lambda *args: statements.append(args[2]))

    response = runtime_routes.get_utenze_anpr_summary(object(), db)

    assert response.model_dump() == expected
    assert len(statements) == expected_statements
