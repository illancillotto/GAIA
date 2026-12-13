import uuid
from datetime import date, time
from types import SimpleNamespace

import pytest

from app.modules.presenze.models import (
    PresenzeCollaborator,
    PresenzeDailyPunch,
    PresenzeDailyRecord,
)
from app.modules.presenze.services.operational_quality import (
    OperaiOperationalQuality,
    _with_operai_notes,
    build_non_operai_operational_quality,
)

ANOMALY_PAYLOAD = {"detail_anomalies": [{"anomaliagiornata": "OREM-Ore mancanti"}]}
ACCEPTED_NOTE = "Richiesta INAZ accolta dal caposettore"
RECONSTRUCTED_NOTE = "INAZ segnala un'anomalia tecnica, ma GAIA ricostruisce la giornata da timbrature e richiesta accolta"


def _collaborator() -> PresenzeCollaborator:
    return PresenzeCollaborator(
        id=uuid.uuid4(), employee_code="30", name="Impiegato", contract_kind="impiegato"
    )


def _record(*, request_status, teo_minutes, raw_payload_json=None) -> PresenzeDailyRecord:
    return PresenzeDailyRecord(
        id=uuid.uuid4(),
        collaborator_id=uuid.uuid4(),
        work_date=date(2026, 7, 3),
        schedule_code="IMP1",
        teo_minutes=teo_minutes,
        request_status=request_status,
        raw_payload_json=raw_payload_json,
    )


def _punches(record: PresenzeDailyRecord, *pairs) -> list[PresenzeDailyPunch]:
    return [
        PresenzeDailyPunch(
            daily_record_id=record.id, sequence=index, entry_time=entry, exit_time=exit_
        )
        for index, (entry, exit_) in enumerate(pairs, start=1)
    ]


def _classification(ordinary, extra, source):
    return SimpleNamespace(ordinary_minutes=ordinary, extra_minutes=extra, source=source)


FULL_DAY = (time(8, 0), time(15, 0))


@pytest.mark.parametrize(
    ("request_status", "teo", "payload", "pairs", "classification", "expected"),
    [
        pytest.param(
            " acc ",
            385,
            ANOMALY_PAYLOAD,
            (FULL_DAY,),
            None,
            (
                "ok",
                385,
                420,
                35,
                (
                    ACCEPTED_NOTE,
                    "Timbrature complete ricostruite: 420 minuti",
                    "Extra ricostruiti da GAIA: 35 minuti",
                    RECONSTRUCTED_NOTE,
                ),
            ),
            id="accepted-normalized-anomaly-reconstructed",
        ),
        pytest.param(
            None,
            385,
            ANOMALY_PAYLOAD,
            (FULL_DAY,),
            _classification(None, 10, "detail"),
            (
                "unknown",
                385,
                420,
                10,
                (
                    "Classificazione GAIA: detail",
                    "Timbrature complete ricostruite: 420 minuti",
                    "Extra ricostruiti da GAIA: 10 minuti",
                ),
            ),
            id="missing-request-status-keeps-unknown",
        ),
        pytest.param(
            "ACC",
            None,
            ANOMALY_PAYLOAD,
            (FULL_DAY,),
            _classification(None, None, ""),
            (
                "unknown",
                None,
                420,
                0,
                (ACCEPTED_NOTE, "Timbrature complete ricostruite: 420 minuti"),
            ),
            id="accepted-without-ordinary-keeps-unknown",
        ),
        pytest.param(
            "ACC",
            385,
            ANOMALY_PAYLOAD,
            ((time(8, 0), None),),
            _classification(400, None, "detail"),
            ("unknown", 400, None, 0, ("Classificazione GAIA: detail", ACCEPTED_NOTE)),
            id="accepted-without-complete-punches-keeps-unknown",
        ),
        pytest.param(
            "ACC",
            385,
            None,
            (FULL_DAY,),
            _classification(500, None, None),
            (
                "unknown",
                500,
                420,
                0,
                (ACCEPTED_NOTE, "Timbrature complete ricostruite: 420 minuti"),
            ),
            id="accepted-without-anomaly-keeps-unknown",
        ),
        pytest.param(
            "RIF",
            385,
            ANOMALY_PAYLOAD,
            (FULL_DAY,),
            _classification(385, 0, "detail"),
            (
                "unknown",
                385,
                420,
                0,
                ("Classificazione GAIA: detail", "Timbrature complete ricostruite: 420 minuti"),
            ),
            id="rejected-request-keeps-unknown",
        ),
        pytest.param(
            None,
            385,
            None,
            (),
            None,
            ("unknown", 385, None, 0, ()),
            id="no-classification-no-punches-defaults-extra-to-zero",
        ),
        pytest.param(
            "ACC",
            480,
            ANOMALY_PAYLOAD,
            (FULL_DAY,),
            None,
            (
                "ok",
                480,
                420,
                0,
                (ACCEPTED_NOTE, "Timbrature complete ricostruite: 420 minuti", RECONSTRUCTED_NOTE),
            ),
            id="short-day-reconstructed-extra-clamped-to-zero",
        ),
        pytest.param(
            None,
            None,
            None,
            (FULL_DAY,),
            _classification(None, 25, "detail"),
            (
                "unknown",
                None,
                420,
                25,
                (
                    "Classificazione GAIA: detail",
                    "Timbrature complete ricostruite: 420 minuti",
                    "Extra ricostruiti da GAIA: 25 minuti",
                ),
            ),
            id="explicit-extra-kept-without-ordinary",
        ),
        pytest.param(
            None,
            385,
            None,
            (FULL_DAY,),
            _classification(385, 5, "detail"),
            (
                "unknown",
                385,
                420,
                5,
                (
                    "Classificazione GAIA: detail",
                    "Timbrature complete ricostruite: 420 minuti",
                    "Extra ricostruiti da GAIA: 5 minuti",
                ),
            ),
            id="explicit-extra-not-recomputed-from-punches",
        ),
        pytest.param(
            None,
            None,
            None,
            ((time(8, 0), None),),
            _classification(None, None, "detail"),
            ("unknown", None, None, 0, ("Classificazione GAIA: detail",)),
            id="nothing-reconstructable-defaults-extra-to-zero",
        ),
    ],
)
def test_build_non_operai_operational_quality_characterization(
    request_status, teo, payload, pairs, classification, expected
) -> None:
    record = _record(request_status=request_status, teo_minutes=teo, raw_payload_json=payload)

    quality = build_non_operai_operational_quality(
        _collaborator(), record, _punches(record, *pairs), classification=classification
    )

    status, expected_minutes, worked, mpe, notes = expected
    assert quality == OperaiOperationalQuality(
        status=status,
        formula_code=None,
        expected_minutes=expected_minutes,
        worked_minutes=worked,
        missing_minutes=0,
        mpe_minutes=mpe,
        notes=notes,
    )


@pytest.mark.parametrize(
    ("request_status", "expected_notes"),
    [
        (" acc ", ("base", ACCEPTED_NOTE)),
        ("ACC", ("base", ACCEPTED_NOTE)),
        (None, ("base",)),
        ("AUT", ("base",)),
    ],
)
def test_with_operai_notes_normalizes_accepted_request_status(
    request_status, expected_notes
) -> None:
    record = _record(request_status=request_status, teo_minutes=None)
    quality = OperaiOperationalQuality(
        status="ok",
        formula_code="F1",
        expected_minutes=420,
        worked_minutes=420,
        missing_minutes=0,
        mpe_minutes=0,
        notes=("base",),
    )
    rule = SimpleNamespace(
        rule=SimpleNamespace(mpe_review_threshold_minutes=60, missing_tolerance_minutes=5)
    )

    assert _with_operai_notes(record, quality, rule, 0).notes == expected_notes
