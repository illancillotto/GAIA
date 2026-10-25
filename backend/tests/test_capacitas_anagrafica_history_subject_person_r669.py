"""R669: characterization of _ensure_subject_person when both subject and person are already resolved."""

from __future__ import annotations

from types import SimpleNamespace

import pytest

from app.modules.elaborazioni.capacitas.models import (
    CapacitasAnagraficaDetail,
    CapacitasStoricoAnagraficaRow,
)
from app.services import elaborazioni_capacitas_anagrafica_history as svc

CF = "PRCLSN82R27B354B"


class RecordingSession:
    def __init__(self) -> None:
        self.events: list[str] = []

    def __getattr__(self, name: str):
        def record(*args, **kwargs):
            self.events.append(name)
            raise AssertionError(f"unexpected session call: {name}")

        return record


@pytest.mark.parametrize(
    ("detail_cf", "row_cf"),
    [
        (None, None),
        (CF, None),
        (None, CF),
        (" prclsn82r27b354b ", "OTHERCF"),
        ("   ", None),
    ],
)
def test_resolved_pair_is_returned_without_session_access(
    detail_cf: str | None, row_cf: str | None
) -> None:
    subject = SimpleNamespace(id="subject")
    person = SimpleNamespace(subject_id="other-subject")
    db = RecordingSession()

    result = svc._ensure_subject_person(
        db,
        subject=subject,
        person=person,
        idxana="IDX-R669",
        latest_row=CapacitasStoricoAnagraficaRow(ID="H1", CodFisc=row_cf),
        latest_detail=CapacitasAnagraficaDetail(history_id="H1", codice_fiscale=detail_cf),
    )

    assert result[0] is subject
    assert result[1] is person
    assert db.events == []
