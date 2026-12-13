from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, date, datetime, time
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models.application_user import ApplicationUser
from app.modules.presenze import router
from app.modules.presenze.models import (
    PresenzeBankHoursAdjustment,
    PresenzeCollaborator,
    PresenzeCollaboratorScheduleAssignment,
    PresenzeDailyRecord,
    PresenzeEventSummary,
    PresenzeImportJob,
    PresenzeScheduleRule,
    PresenzeScheduleTemplate,
)
from app.modules.presenze.schemas import PresenzeBankHoursCompensationSummaryResponse


class _DbWithoutCollaborator:
    def get(self, *_args, **_kwargs):
        return None


class _ScalarRows:
    def __init__(self, rows):
        self.rows = rows

    def scalars(self):
        return self

    def all(self):
        return self.rows

    def scalar_one_or_none(self):
        return self.rows[0] if self.rows else None

    def scalar_one(self):
        return self.rows[0]


class _RecordingDb:
    def __init__(self, rows=()):
        self.rows = list(rows)
        self.added = []
        self.commits = 0

    def add(self, item):
        self.added.append(item)

    def flush(self):
        return None

    def commit(self):
        self.commits += 1

    def refresh(self, _item):
        return None

    def execute(self, _statement):
        return _ScalarRows(self.rows)

    def scalars(self, _statement):
        return _ScalarRows([])

    def get(self, _model, _identifier):
        return None


class _QueuedDb(_RecordingDb):
    def __init__(self, *row_sets):
        super().__init__()
        self.row_sets = list(row_sets)

    def execute(self, _statement):
        return _ScalarRows(self.row_sets.pop(0))


class _BranchDb(_QueuedDb):
    def __init__(self, *row_sets, stored=None):
        super().__init__(*row_sets)
        self.stored = stored
        self.deleted = []

    def get(self, _model, _identifier):
        return self.stored

    def delete(self, item):
        self.deleted.append(item)



def test_hr_routes_reject_viewers_before_accessing_payload_or_database() -> None:
    viewer = SimpleNamespace(role="viewer", is_super_admin=False)
    adjustment_id = uuid.uuid4()
    calls = [
        lambda: router.get_recovery_dashboard(None, viewer, None),
        lambda: router.list_recovery_adjustments(None, viewer, None),
        lambda: router.create_recovery_adjustment(None, None, viewer, None),
        lambda: router.update_recovery_adjustment(adjustment_id, None, None, viewer, None),
        lambda: router.review_recovery_adjustment(adjustment_id, None, None, viewer, None),
        lambda: router.delete_recovery_adjustment(adjustment_id, None, viewer, None),
        lambda: router.get_bank_hours_dashboard(None, viewer, None),
        lambda: router.get_bank_hours_collaborator_detail(adjustment_id, None, viewer, None),
        lambda: router.list_bank_hours_adjustments(None, viewer, None),
        lambda: router.create_bank_hours_adjustment(None, None, viewer, None),
        lambda: router.update_bank_hours_adjustment(adjustment_id, None, None, viewer, None),
        lambda: router.review_bank_hours_adjustment(adjustment_id, None, None, viewer, None),
        lambda: router.delete_bank_hours_adjustment(adjustment_id, None, viewer, None),
        lambda: router.get_bank_hours_guidance_policy(None, viewer, None),
        lambda: router.put_bank_hours_guidance_policy(None, None, viewer, None),
        lambda: router.get_bank_hours_guidance_policy_history(None, viewer, None),
    ]

    for call in calls:
        with pytest.raises(HTTPException) as exc_info:
            call()
        assert exc_info.value.status_code == 403


def test_adjustment_routes_return_not_found_for_unknown_ids() -> None:
    admin = SimpleNamespace(role="admin", is_super_admin=False, id=1)
    db = _DbWithoutCollaborator()
    adjustment_id = uuid.uuid4()
    calls = [
        lambda: router.update_recovery_adjustment(adjustment_id, None, db, admin, None),
        lambda: router.review_recovery_adjustment(adjustment_id, None, db, admin, None),
        lambda: router.delete_recovery_adjustment(adjustment_id, db, admin, None),
        lambda: router.update_bank_hours_adjustment(adjustment_id, None, db, admin, None),
        lambda: router.review_bank_hours_adjustment(adjustment_id, None, db, admin, None),
        lambda: router.delete_bank_hours_adjustment(adjustment_id, db, admin, None),
    ]

    for call in calls:
        with pytest.raises(HTTPException) as exc_info:
            call()
        assert exc_info.value.status_code == 404


def test_configuration_routes_return_not_found_for_unknown_ids() -> None:
    db = _DbWithoutCollaborator()
    calls = [
        lambda: router.update_presenze_holiday(999, None, db, None, None),
        lambda: router.delete_inaz_holiday(999, db, None, None),
        lambda: router.update_schedule_template(999, None, db, None, None),
        lambda: router.delete_schedule_template(999, db, None, None),
        lambda: router.create_schedule_rule(999, None, db, None, None),
        lambda: router.update_schedule_rule(999, None, db, None, None),
        lambda: router.delete_schedule_rule(999, db, None, None),
        lambda: router.create_collaborator_schedule_assignment(uuid.uuid4(), None, db, None, None),
        lambda: router.delete_schedule_assignment(999, db, None, None),
    ]

    for call in calls:
        with pytest.raises(HTTPException) as exc_info:
            call()
        assert exc_info.value.status_code == 404


def test_resolve_export_template_path_supports_existing_normalized_and_default(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    explicit = tmp_path / "Giornaliere" / "Giornaliere_2026_803_1.xlsm"
    explicit.parent.mkdir(parents=True)
    explicit.write_text("ok", encoding="utf-8")

    normalized = router.resolve_export_template_path(str(explicit))
    assert normalized == explicit

    typo_input = str(explicit).replace("/Giornaliere/", "/Giornalere/").replace("Giornaliere_", "Giornalere_")
    typo_resolved = router.resolve_export_template_path(typo_input)
    assert typo_resolved == explicit

    default_template = tmp_path / "default.xlsm"
    default_template.write_text("default", encoding="utf-8")
    monkeypatch.setattr(router, "DEFAULT_TEMPLATE_PATH", default_template)
    assert router.resolve_export_template_path(None) == default_template


def test_resolve_export_template_path_raises_when_missing(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    missing = tmp_path / "Giornalere" / "Giornalere_2026_803_1.xlsm"

    with pytest.raises(HTTPException, match="Template XLSM not found"):
        router.resolve_export_template_path(str(missing))

    monkeypatch.setattr(router, "DEFAULT_TEMPLATE_PATH", tmp_path / "missing-default.xlsm")
    with pytest.raises(HTTPException, match="Template XLSM not found"):
        router.resolve_export_template_path(None)


def test_bootstrap_preset_lookup_helpers_are_case_insensitive_on_template_code() -> None:
    preset = router._preset_by_key("impiegati_rientro")
    assert preset is not None
    assert preset.template_code == "IMP1_RIENTRO"

    by_code = router._preset_by_template_code(" imp1_rientro ")
    assert by_code is not None
    assert by_code.preset_key == "impiegati_rientro"

    assert router._preset_by_key("unknown") is None
    assert router._preset_by_template_code("unknown") is None


def test_every_bootstrap_preset_resolves_to_itself_by_template_code() -> None:
    # apply_schedule_bootstrap relies on this: preview presets come from BOOTSTRAP_TEMPLATE_PRESETS.
    assert router.BOOTSTRAP_TEMPLATE_PRESETS
    for preset in router.BOOTSTRAP_TEMPLATE_PRESETS:
        assert router._preset_by_template_code(preset.template_code) is preset


def test_operai_bootstrap_preset_includes_legacy_inaz_alias_codes() -> None:
    preset = router._preset_by_key("operai_0714_primo_terzo_sabato")
    assert preset is not None
    assert "OPE0613" in preset.source_schedule_codes
    assert "OP_5.3_12.3" in preset.source_schedule_codes
    assert "OSAB5.3_12.3" in preset.source_schedule_codes
    summer_weekday_rules = [
        rule
        for rule in preset.rules
        if rule.ordinary_label == "OP_5.3_12.3" and rule.recurrence_kind == "weekly"
    ]
    weekday_labels = [rule.label for rule in preset.rules if rule.weekday in range(5)]
    assert len(summer_weekday_rules) == 5
    assert "Lun-Ven 07:00-14:00" not in weekday_labels
    assert "Lun 07:00-14:00" in weekday_labels
    assert "Gio 05:30-12:30" in weekday_labels
    assert all(rule.start_time == time(5, 30) and rule.end_time == time(12, 30) for rule in summer_weekday_rules)
    assert all(rule.season_start_month == 6 and rule.season_start_day == 1 for rule in summer_weekday_rules)
    assert all(rule.season_end_month == 9 and rule.season_end_day == 30 for rule in summer_weekday_rules)


def test_schedule_profile_definitions_map_gaia_profiles_to_inaz_templates() -> None:
    by_code = {profile.profile_code: profile for profile in router.SCHEDULE_PROFILE_DEFINITIONS}

    assert "OPE0714_1E3SAB" in by_code["operai_gaia"].template_codes
    assert "OPE0613" in by_code["operai_gaia"].template_codes
    assert "OP_5.3_12.3" in by_code["operai_gaia"].template_codes
    assert "OSAB5.3_12.3" in by_code["operai_gaia"].template_codes
    assert by_code["operai_gaia"].rule_summaries
    assert by_code["impiegati_gaia"].template_codes == ("IMP1_STD", "IMP1_RIENTRO")


def test_suggest_bootstrap_preset_supports_operai_alias_weekday_code() -> None:
    preset, confidence, reason = router._suggest_bootstrap_preset(["OP_5.3_12.3"], {"OP_5.3_12.3": 3})
    assert preset is not None
    assert preset.preset_key == "operai_0714_primo_terzo_sabato"
    assert confidence == "high"
    assert reason is not None


def test_suggest_bootstrap_preset_supports_operai_ope0613_code() -> None:
    preset, confidence, reason = router._suggest_bootstrap_preset(["OPE0613"], {"OPE0613": 3})
    assert preset is not None
    assert preset.preset_key == "operai_0714_primo_terzo_sabato"
    assert confidence == "high"
    assert reason is not None


def test_suggest_bootstrap_preset_supports_gaia_operai_template_code() -> None:
    preset, confidence, reason = router._suggest_bootstrap_preset(["OPE0714_1E3SAB"], {"OPE0714_1E3SAB": 3})
    assert preset is not None
    assert preset.preset_key == "operai_0714_primo_terzo_sabato"
    assert confidence == "high"
    assert reason is not None


@pytest.mark.parametrize(
    ("codes", "counts", "preset_key", "confidence"),
    [
        (["RIENTRO IMP"], {"RIENTRO IMP": 3}, "impiegati_rientro", "high"),
        (["IMP1"], {"IMP1": 3}, "impiegati_flessibile", "high"),
        (["OPE0736"], {"OPE0736": 3}, "operai_0620_1356", "high"),
        (["OPESAB", "ALTRO"], {"OPESAB": 2, "ALTRO": 2}, "operai_0714_primo_terzo_sabato", "low"),
    ],
)
def test_suggest_bootstrap_preset_covers_supported_profiles(
    codes: list[str], counts: dict[str, int], preset_key: str, confidence: str
) -> None:
    preset, actual_confidence, reason = router._suggest_bootstrap_preset(codes, counts)
    assert preset is not None
    assert preset.preset_key == preset_key
    assert actual_confidence == confidence
    assert reason


@pytest.mark.parametrize(
    ("codes", "counts", "expected_key"),
    [
        (["OPE0613"], {"OPE0613": 1}, "operai_0714_primo_terzo_sabato"),
        (["OP_5.3_12.3"], {"OP_5.3_12.3": 1}, "operai_0714_primo_terzo_sabato"),
        (["IMP1"], {"IMP1": 1}, "impiegati_flessibile"),
        (["RIENTRO IMP"], {"RIENTRO IMP": 1}, "impiegati_rientro"),
        (["OPE0736"], {"OPE0736": 1}, "operai_0620_1356"),
    ],
)
def test_probable_bootstrap_preset_profiles(
    codes: list[str], counts: dict[str, int], expected_key: str
) -> None:
    suggestion = router._suggest_probable_bootstrap_preset(codes, counts)
    assert suggestion is not None
    assert suggestion[0] is not None
    assert suggestion[0].preset_key == expected_key


def test_probable_bootstrap_preset_handles_empty_and_unknown_codes() -> None:
    assert router._suggest_probable_bootstrap_preset([], {}) is None
    assert router._suggest_probable_bootstrap_preset(["UNKNOWN"], {"UNKNOWN": 1}) is None
    assert router._suggest_bootstrap_preset(["UNKNOWN"], {"UNKNOWN": 1}) == (None, "none", None)


def test_schedule_configuration_status_covers_current_and_legacy_profiles() -> None:
    collaborator = SimpleNamespace(contract_kind="operaio", operai_group="agrario", standard_daily_minutes=420)
    status, notes = router._resolve_schedule_configuration_status(
        collaborator,
        assigned_template_code="OPE0714_1E3SAB",
        suggested_template_code="OPE0714_1E3SAB",
    )
    assert status == "current"
    assert notes == ["Configurazione allineata alla logica GAIA corrente."]

    legacy_status, legacy_notes = router._resolve_schedule_configuration_status(
        collaborator,
        assigned_template_code="IMP1",
        suggested_template_code=None,
    )
    assert legacy_status == "legacy_review"
    assert "non esiste un preset" in legacy_notes[0]

    mismatch_status, mismatch_notes = router._resolve_schedule_configuration_status(
        collaborator,
        assigned_template_code="IMP1",
        suggested_template_code="RIENTRO IMP",
    )
    assert mismatch_status == "legacy_review"
    assert "dati suggeriscono" in mismatch_notes[0]


def test_small_router_helpers_cover_empty_fallback_and_validation_paths(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    assert router._build_collaborator_snapshot_map(None, []) == {}
    assert router._build_classification_map(None, []) == {}
    assert router._build_operational_quality_map(None, []) == {}
    assert router._build_monthly_night_bonus_map(None, []) == {}
    assert router._load_latest_template_codes_by_collaborator(None, []) == {}
    assert router._summarize_detail_values({}) == "—"

    request_record = SimpleNamespace(
        raw_payload_json={},
        request_type="permesso",
        request_description=None,
        request_status=None,
        request_authorized_by=None,
    )
    assert router._daily_record_has_requests(request_record) is True
    assert router._filter_anomaly_rows([request_record], only_anomalies=False, only_requests=True) == [request_record]

    no_request_record = SimpleNamespace(
        raw_payload_json={},
        request_type=None,
        request_description=None,
        request_status=None,
        request_authorized_by=None,
    )
    assert router._filter_anomaly_rows([no_request_record], only_anomalies=False, only_requests=True) == []

    weekday_record = SimpleNamespace(work_date=date(2026, 8, 24), raw_payload_json={"special": True})
    monkeypatch.setattr(router, "detail_indicates_special_day", lambda _payload: True)
    assert router._daily_record_is_special_day(weekday_record) is True
    weekday_record.raw_payload_json = None
    assert router._daily_record_is_special_day(weekday_record) is False

    assert len(router._resolve_recent_month_values(months=2, anchor_month=None)) == 2
    with pytest.raises(HTTPException, match="anchor_month must be"):
        router._resolve_recent_month_values(months=1, anchor_month="invalid")

    punches = [
        SimpleNamespace(entry_time=None, exit_time=time(10, 0)),
        SimpleNamespace(entry_time=time(22, 0), exit_time=time(2, 0)),
    ]
    assert router._complete_punch_minutes(punches) == 240

    positive_adjustment = SimpleNamespace(delta_minutes=30)
    router._validate_bank_hours_adjustment_balance(None, positive_adjustment)


def test_export_job_creation_persists_worker_start_failures(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    db = _RecordingDb()
    monkeypatch.setattr(router, "get_sync_artifact_dir", lambda _job_id: tmp_path)
    monkeypatch.setattr(router, "launch_xlsm_export_worker", lambda _job: (_ for _ in ()).throw(RuntimeError("xlsm boom")))

    with pytest.raises(HTTPException, match="xlsm boom") as xlsm_error:
        router._create_xlsm_export_job_record(
            db,
            requested_by_user_id=1,
            period_start=date(2026, 5, 1),
            collaborator_ids=None,
            employee_kind=None,
            template_path=None,
        )
    assert xlsm_error.value.status_code == 500
    assert db.added[-1].status == "failed"

    collaborator = SimpleNamespace(id=uuid.uuid4(), name="Collaboratore test")
    monkeypatch.setattr(
        router,
        "launch_straordinari_export_worker",
        lambda _job: (_ for _ in ()).throw(RuntimeError("straordinari boom")),
    )
    with pytest.raises(HTTPException, match="straordinari boom") as straordinari_error:
        router._create_straordinari_export_job_record(
            db,
            requested_by_user_id=1,
            collaborator=collaborator,
            period_start=date(2026, 5, 1),
            template_path=None,
            items=[],
        )
    assert straordinari_error.value.status_code == 500
    assert db.added[-1].status == "failed"


def test_resolve_straordinari_collaborator_covers_explicit_and_inferred_cases(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user = SimpleNamespace(id=7, role="viewer", is_super_admin=False)
    collaborator = SimpleNamespace(id=uuid.uuid4(), name="Unico")
    monkeypatch.setattr(router, "_can_access_collaborator", lambda *_args: True)

    explicit_db = _RecordingDb()
    explicit_db.get = lambda _model, _identifier: collaborator
    assert router._resolve_straordinari_collaborator(
        explicit_db, current_user=user, collaborator_id=collaborator.id
    ) is collaborator

    missing_db = _RecordingDb()
    with pytest.raises(HTTPException) as missing_explicit:
        router._resolve_straordinari_collaborator(
            missing_db, current_user=user, collaborator_id=uuid.uuid4()
        )
    assert missing_explicit.value.status_code == 404

    assert router._resolve_straordinari_collaborator(
        _RecordingDb([collaborator]), current_user=user, collaborator_id=None
    ) is collaborator
    with pytest.raises(HTTPException, match="Nessun collaboratore"):
        router._resolve_straordinari_collaborator(_RecordingDb(), current_user=user, collaborator_id=None)
    with pytest.raises(HTTPException, match="Seleziona il collaboratore"):
        router._resolve_straordinari_collaborator(
            _RecordingDb([collaborator, SimpleNamespace(id=uuid.uuid4(), name="Secondo")]),
            current_user=user,
            collaborator_id=None,
        )


@pytest.mark.parametrize("error", [FileNotFoundError("missing"), ValueError("invalid")])
def test_sync_xlsm_export_maps_generator_errors_to_not_found(
    monkeypatch: pytest.MonkeyPatch,
    error: Exception,
) -> None:
    monkeypatch.setattr(router, "generate_xlsm_export", lambda *_args, **_kwargs: (_ for _ in ()).throw(error))
    with pytest.raises(HTTPException) as exc_info:
        router.export_giornaliere_xlsm(
            None,
            None,
            None,
            period_start=date(2026, 5, 1),
            collaborator_id=None,
            employee_kind=None,
            template_path=None,
        )
    assert exc_info.value.status_code == 404


def test_sync_job_error_contracts(monkeypatch: pytest.MonkeyPatch) -> None:
    admin = SimpleNamespace(id=1, role="admin", is_super_admin=False)
    job_id = uuid.uuid4()
    payload = SimpleNamespace(credential_id=1, year=2026, month=5, collaborator_limit=None, employee_codes=[])

    def busy_guard(_db):
        raise HTTPException(status_code=409, detail="Another Presenze sync job is already pending or running")
    monkeypatch.setattr(router, "ensure_sync_start_available", busy_guard)
    with pytest.raises(HTTPException, match="Another Presenze sync"):
        router.create_sync_job(payload, None, admin, None)
    with pytest.raises(HTTPException, match="Another Presenze sync"):
        router.retry_sync_job(job_id, None, admin, None)
    with pytest.raises(HTTPException, match="Another Presenze sync"):
        router.retry_sync_job_selected(job_id, payload, None, admin, None)

    monkeypatch.setattr(router, "ensure_sync_start_available", lambda _db: None)
    monkeypatch.setattr(router, "get_credential", lambda *_args: None)
    with pytest.raises(HTTPException, match="Credenziale Presenze"):
        router.create_sync_job(payload, None, admin, None)

    missing_db = _RecordingDb()
    with pytest.raises(HTTPException, match="Sync job not found"):
        router.retry_sync_job(job_id, missing_db, admin, None)
    with pytest.raises(HTTPException, match="Sync job not found"):
        router.retry_sync_job_selected(job_id, payload, missing_db, admin, None)

    def db_for(job):
        db = _RecordingDb()
        db.get = lambda _model, _identifier: job
        return db

    pending = SimpleNamespace(status="pending", requested_by_user_id=admin.id)
    with pytest.raises(HTTPException, match="not retryable"):
        router.retry_sync_job(job_id, db_for(pending), admin, None)

    legacy = SimpleNamespace(status="completed", requested_by_user_id=admin.id, credential_id=None)
    with pytest.raises(HTTPException, match="configurazione legacy"):
        router.retry_sync_job(job_id, db_for(legacy), admin, None)
    with pytest.raises(HTTPException, match="configurazione legacy"):
        router.retry_sync_job_selected(job_id, payload, db_for(legacy), admin, None)

    exhausted = SimpleNamespace(
        status="failed",
        requested_by_user_id=admin.id,
        credential_id=1,
        params_json={},
        attempt_count=3,
        max_attempts=3,
    )
    with pytest.raises(HTTPException, match="max attempts"):
        router.retry_sync_job(job_id, db_for(exhausted), admin, None)

    empty_codes = SimpleNamespace(employee_codes=[])
    source = SimpleNamespace(requested_by_user_id=admin.id, credential_id=1)
    with pytest.raises(HTTPException, match="At least one employee code"):
        router.retry_sync_job_selected(job_id, empty_codes, db_for(source), admin, None)

    source.id = job_id
    monkeypatch.setattr(router, "_load_sync_job_summary", lambda _job_id: {})
    with pytest.raises(HTTPException, match="No failed collaborators"):
        router.retry_sync_job_selected(
            job_id, SimpleNamespace(employee_codes=["1854"]), db_for(source), admin, None
        )


@pytest.mark.parametrize(
    ("params", "expected_year", "expected_month", "expected_overrides"),
    [
        (None, 2025, 11, {"target_scope": None, "target_months": None}),
        ({"year": 0, "month": None}, 2025, 11, {"target_scope": None, "target_months": None}),
        (
            {"year": "2026", "month": 4, "target_scope": "range", "target_months": ["2026-03", "2026-04"]},
            2026,
            4,
            {"target_scope": "range", "target_months": ["2026-03", "2026-04"]},
        ),
    ],
)
def test_sync_job_retry_selected_builds_retry_job(
    monkeypatch: pytest.MonkeyPatch, params, expected_year, expected_month, expected_overrides
) -> None:
    owner = SimpleNamespace(id=5, role="viewer", is_super_admin=False)
    job_id = uuid.uuid4()
    source = SimpleNamespace(
        id=job_id, requested_by_user_id=owner.id, credential_id=9, params_json=params,
        period_start=date(2025, 10, 1), period_end=date(2025, 11, 30),
    )
    db = _RecordingDb()
    db.get = lambda *_args: source
    summary = {
        "error_items": [
            {"employee_code": " 121 "}, {"employee_code": 1396}, {"employee_code": None},
            {"employee_code": "   "}, {"name": "senza codice"}, "1854", None,
        ]
    }
    loaded, created = [], []
    monkeypatch.setattr(router, "ensure_sync_start_available", lambda _db: None)
    monkeypatch.setattr(router, "_load_sync_job_summary", lambda value: loaded.append(value) or summary)
    monkeypatch.setattr(
        router, "_create_sync_job_record", lambda *args, **kwargs: created.append((args, kwargs)) or "retry-job"
    )
    monkeypatch.setattr(router, "PresenzeSyncJobResponse", SimpleNamespace(model_validate=lambda item: item))

    payload = SimpleNamespace(employee_codes=[" 1396", "121", "121"])
    assert router.retry_sync_job_selected(job_id, payload, db, owner, None) == "retry-job"
    assert loaded == [str(job_id)]
    assert created == [
        (
            (db,),
            {
                "requested_by_user_id": owner.id,
                "credential_id": 9,
                "year": expected_year,
                "month": expected_month,
                "collaborator_limit": None,
                "employee_codes": ["1396", "121"],
                "period_start_override": date(2025, 10, 1),
                "period_end_override": date(2025, 11, 30),
                "params_overrides": expected_overrides,
                "trigger": "retry_selected",
            },
        )
    ]
    assert db.added == []
    assert db.commits == 0

    with pytest.raises(HTTPException) as invalid:
        router.retry_sync_job_selected(job_id, SimpleNamespace(employee_codes=["1854", "121", "77"]), db, owner, None)
    assert invalid.value.status_code == 409
    assert invalid.value.detail == "Selected employee codes are not retryable for this job: 1854, 77"
    assert len(created) == 1


@pytest.mark.parametrize(
    "summary",
    [{}, {"error_items": None}, {"error_items": {"employee_code": "121"}}, {"error_items": [None, {"employee_code": " "}]}],
)
def test_sync_job_retry_selected_requires_failed_codes(monkeypatch: pytest.MonkeyPatch, summary) -> None:
    owner = SimpleNamespace(id=5, role="viewer", is_super_admin=False)
    source = SimpleNamespace(id=uuid.uuid4(), requested_by_user_id=owner.id, credential_id=9, params_json={})
    db = _RecordingDb()
    db.get = lambda *_args: source
    monkeypatch.setattr(router, "ensure_sync_start_available", lambda _db: None)
    monkeypatch.setattr(router, "_load_sync_job_summary", lambda _value: summary)
    with pytest.raises(HTTPException) as failure:
        router.retry_sync_job_selected(source.id, SimpleNamespace(employee_codes=["121"]), db, owner, None)
    assert failure.value.status_code == 409
    assert failure.value.detail == "No failed collaborators available in the job summary"


def test_sync_job_retry_selected_hides_jobs_of_other_users(monkeypatch: pytest.MonkeyPatch) -> None:
    viewer = SimpleNamespace(id=5, role="viewer", is_super_admin=False)
    source = SimpleNamespace(id=uuid.uuid4(), requested_by_user_id=6, credential_id=None)
    db = _RecordingDb()
    db.get = lambda *_args: source
    monkeypatch.setattr(router, "ensure_sync_start_available", lambda _db: None)
    with pytest.raises(HTTPException) as failure:
        router.retry_sync_job_selected(source.id, SimpleNamespace(employee_codes=["121"]), db, viewer, None)
    assert (failure.value.status_code, failure.value.detail) == (404, "Sync job not found")


@pytest.mark.parametrize(
    ("params", "can_resume"),
    [
        (None, False),
        ({}, False),
        ({"checkpoint": None}, False),
        ({"checkpoint": {}}, False),
        ({"checkpoint": {"completed_employee_codes": []}}, False),
        ({"checkpoint": {"completed_employee_codes": "1854"}}, False),
        ({"checkpoint": {"completed_employee_codes": ("1854",)}}, False),
        ({"checkpoint": {"completed_employee_codes": ["1854"]}}, True),
        ({"checkpoint": {"completed_employee_codes": [None]}}, True),
        ({"checkpoint": [("completed_employee_codes", ["1854"])]}, True),
    ],
)
@pytest.mark.parametrize("attempt_count", [2, 3])
def test_sync_job_retry_checkpoint_shapes(
    monkeypatch: pytest.MonkeyPatch, params, can_resume: bool, attempt_count: int
) -> None:
    admin = SimpleNamespace(id=1, role="admin", is_super_admin=False)
    job = SimpleNamespace(
        status="failed", requested_by_user_id=admin.id, credential_id=1,
        params_json=params, attempt_count=attempt_count, max_attempts=3,
        error_detail="failed", started_at=object(), finished_at=object(), worker_pid=42,
    )
    db = _RecordingDb()
    db.get = lambda *_args: job
    prepared = []
    monkeypatch.setattr(router, "ensure_sync_start_available", lambda _db: None)
    monkeypatch.setattr(router, "prepare_sync_job_artifacts", lambda item: prepared.append(item))
    monkeypatch.setattr(router, "PresenzeSyncJobResponse", SimpleNamespace(model_validate=lambda item: item))

    if attempt_count >= 3 and not can_resume:
        with pytest.raises(HTTPException, match="max attempts") as failure:
            router.retry_sync_job(uuid.uuid4(), db, admin, None)
        assert failure.value.status_code == 409
        assert job.status == "failed"
        assert db.added == []
        assert db.commits == 0
        assert prepared == []
    else:
        assert router.retry_sync_job(uuid.uuid4(), db, admin, None) is job
        assert job.status == "pending"
        assert (job.error_detail, job.started_at, job.finished_at, job.worker_pid) == (None, None, None, None)
        assert db.added == [job]
        assert db.commits == 1
        assert prepared == [job]
    assert job.params_json is params


@pytest.mark.parametrize("checkpoint", [1, "invalid"])
def test_sync_job_retry_parses_checkpoint_before_attempt_limit(
    monkeypatch: pytest.MonkeyPatch, checkpoint
) -> None:
    admin = SimpleNamespace(id=1, role="admin", is_super_admin=False)
    job = SimpleNamespace(
        status="failed", requested_by_user_id=admin.id, credential_id=1,
        params_json={"checkpoint": checkpoint}, attempt_count=0, max_attempts=3,
    )
    db = _RecordingDb()
    db.get = lambda *_args: job
    monkeypatch.setattr(router, "ensure_sync_start_available", lambda _db: None)

    with pytest.raises((TypeError, ValueError)):
        router.retry_sync_job(uuid.uuid4(), db, admin, None)
    assert db.added == []
    assert db.commits == 0


def test_sync_job_record_rejects_missing_and_inactive_credentials() -> None:
    with pytest.raises(HTTPException) as missing:
        router._create_sync_job_record(
            _RecordingDb(),
            requested_by_user_id=1,
            credential_id=1,
            year=2026,
            month=5,
            collaborator_limit=None,
        )
    assert missing.value.status_code == 404

    inactive_db = _RecordingDb()
    inactive_db.get = lambda _model, _identifier: SimpleNamespace(active=False)
    with pytest.raises(HTTPException) as inactive:
        router._create_sync_job_record(
            inactive_db,
            requested_by_user_id=1,
            credential_id=1,
            year=2026,
            month=5,
            collaborator_limit=None,
        )
    assert inactive.value.status_code == 409


def test_cancel_sync_job_error_contracts(monkeypatch: pytest.MonkeyPatch) -> None:
    admin = SimpleNamespace(id=1, role="admin", is_super_admin=False)
    job_id = uuid.uuid4()
    with pytest.raises(HTTPException) as missing:
        router.cancel_sync_job(job_id, _RecordingDb(), admin, None)
    assert missing.value.status_code == 404

    def db_for(job):
        db = _RecordingDb()
        db.get = lambda _model, _identifier: job
        return db

    with pytest.raises(HTTPException, match="cannot be cancelled"):
        router.cancel_sync_job(
            job_id, db_for(SimpleNamespace(status="completed", requested_by_user_id=1)), admin, None
        )

    running = SimpleNamespace(status="running", requested_by_user_id=1, worker_pid=123)
    monkeypatch.setattr(router, "stop_sync_worker", lambda _job: (_ for _ in ()).throw(RuntimeError("stop failed")))
    with pytest.raises(HTTPException, match="stop failed") as stop_error:
        router.cancel_sync_job(job_id, db_for(running), admin, None)
    assert stop_error.value.status_code == 500


def test_job_artifact_routes_cover_missing_invalid_and_absent_files(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    admin = SimpleNamespace(id=1, role="admin", is_super_admin=False)
    job_id = uuid.uuid4()
    calls = [
        (router.download_sync_job_artifact, SimpleNamespace(id=job_id, requested_by_user_id=1, params_json={})),
        (
            router.download_xlsm_export_job_artifact,
            SimpleNamespace(id=job_id, requested_by_user_id=1, params_json={"mode": "export_xlsm"}),
        ),
        (
            router.download_straordinari_export_job_artifact,
            SimpleNamespace(
                id=job_id,
                requested_by_user_id=1,
                params_json={"mode": "export_straordinari_xlsx"},
            ),
        ),
    ]
    for function, job in calls:
        with pytest.raises(HTTPException) as missing_job:
            function(job_id, "invalid", _RecordingDb(), admin, None, None) if function is router.download_xlsm_export_job_artifact else function(job_id, "invalid", _RecordingDb(), admin, None)
        assert missing_job.value.status_code == 404

        db = _RecordingDb()
        db.get = lambda _model, _identifier, job=job: job
        monkeypatch.setattr(router, "resolve_sync_artifact_path", lambda *_args: (_ for _ in ()).throw(ValueError("bad artifact")))
        with pytest.raises(HTTPException, match="bad artifact"):
            function(job_id, "invalid", db, admin, None, None) if function is router.download_xlsm_export_job_artifact else function(job_id, "invalid", db, admin, None)

        monkeypatch.setattr(router, "resolve_sync_artifact_path", lambda *_args: tmp_path / "missing")
        with pytest.raises(HTTPException, match="artifact not found"):
            function(job_id, "summary", db, admin, None, None) if function is router.download_xlsm_export_job_artifact else function(job_id, "summary", db, admin, None)


def test_job_detail_and_delete_error_contracts(monkeypatch: pytest.MonkeyPatch) -> None:
    admin = SimpleNamespace(id=1, role="admin", is_super_admin=False)
    job_id = uuid.uuid4()
    monkeypatch.setattr(router, "reconcile_stale_sync_jobs", lambda _db: None)

    detail_calls = [
        lambda db: router.get_import_job(job_id, db, admin, None),
        lambda db: router.get_sync_job(job_id, db, admin, None),
        lambda db: router.get_xlsm_export_job(job_id, db, admin, None, None),
        lambda db: router.get_straordinari_export_job(job_id, db, admin, None),
    ]
    for call in detail_calls:
        with pytest.raises(HTTPException) as exc_info:
            call(_RecordingDb())
        assert exc_info.value.status_code == 404

    delete_calls = [
        (router.delete_sync_job, {}),
        (router.delete_xlsm_export_job, {"mode": "export_xlsm"}),
        (router.delete_straordinari_export_job, {"mode": "export_straordinari_xlsx"}),
    ]
    for function, params_json in delete_calls:
        with pytest.raises(HTTPException) as missing:
            function(job_id, _RecordingDb(), admin, None, None) if function is router.delete_xlsm_export_job else function(job_id, _RecordingDb(), admin, None)
        assert missing.value.status_code == 404

        pending = SimpleNamespace(
            id=job_id, status="pending", requested_by_user_id=1, params_json=params_json
        )
        db = _RecordingDb()
        db.get = lambda _model, _identifier, pending=pending: pending
        with pytest.raises(HTTPException) as non_terminal:
            function(job_id, db, admin, None, None) if function is router.delete_xlsm_export_job else function(job_id, db, admin, None)
        assert non_terminal.value.status_code == 409


def test_bootstrap_preview_treats_orphan_assignment_as_unassigned() -> None:
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    Base.metadata.create_all(
        bind=engine,
        tables=[
            ApplicationUser.__table__,
            PresenzeCollaborator.__table__,
            PresenzeScheduleTemplate.__table__,
            PresenzeScheduleRule.__table__,
            PresenzeCollaboratorScheduleAssignment.__table__,
            PresenzeImportJob.__table__,
            PresenzeDailyRecord.__table__,
        ],
    )

    with SessionLocal() as db:
        collaborator = PresenzeCollaborator(employee_code="117", company_code="53", name="DESCHINO GIANNI")
        db.add(collaborator)
        db.flush()
        valid_template = PresenzeScheduleTemplate(code="OPE0714_1E3SAB", label="Operai 07:00-14:00")
        db.add(valid_template)
        db.flush()
        db.add(
            PresenzeCollaboratorScheduleAssignment(
                collaborator_id=collaborator.id,
                template_id=valid_template.id + 1000,
                notes="Assegnazione legacy non risolvibile",
            )
        )
        db.add(PresenzeDailyRecord(collaborator_id=collaborator.id, work_date=date(2026, 7, 1), schedule_code="OPE0714"))
        db.commit()

        preview = router._build_schedule_bootstrap_preview(db)

    suggestion = preview.collaborator_suggestions[0]
    assert suggestion.assigned_template_code is None
    assert suggestion.already_assigned is False
    assert suggestion.suggested_template_code == "OPE0714_1E3SAB"
    assert suggestion.suggestion_confidence == "high"


def test_suggest_bootstrap_preset_supports_operai_alias_saturday_code() -> None:
    preset, confidence, reason = router._suggest_bootstrap_preset(["OSAB5.3_12.3"], {"OSAB5.3_12.3": 3})
    assert preset is not None
    assert preset.preset_key == "operai_0714_primo_terzo_sabato"
    assert confidence == "medium"
    assert reason is not None


def test_ensure_system_schedule_templates_creates_new_visible_templates_without_forcing_saturday_minutes() -> None:
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    Base.metadata.create_all(bind=engine, tables=[PresenzeScheduleTemplate.__table__, PresenzeScheduleRule.__table__])

    with SessionLocal() as db:
        templates = router.ensure_system_schedule_templates(db)
        codes = sorted(item.code for item in templates if item.code in {"OPE0613", "OP_5.3_12.3", "OSAB5.3_12.3"})
        assert codes == ["OPE0613", "OP_5.3_12.3", "OSAB5.3_12.3"]

        by_code = {
            item.code: item
            for item in db.execute(
                select(PresenzeScheduleTemplate).where(PresenzeScheduleTemplate.code.in_(["OPE0613", "OP_5.3_12.3", "OSAB5.3_12.3"]))
            ).scalars().all()
        }
        ope0613_rules = db.execute(
            select(PresenzeScheduleRule).where(PresenzeScheduleRule.template_id == by_code["OPE0613"].id)
        ).scalars().all()
        weekday_rules = db.execute(
            select(PresenzeScheduleRule).where(PresenzeScheduleRule.template_id == by_code["OP_5.3_12.3"].id)
        ).scalars().all()
        saturday_rules = db.execute(
            select(PresenzeScheduleRule).where(PresenzeScheduleRule.template_id == by_code["OSAB5.3_12.3"].id)
        ).scalars().all()

        assert len(ope0613_rules) == 5
        assert {rule.ordinary_label for rule in ope0613_rules} == {"OPE0613"}
        assert len(weekday_rules) == 5
        assert saturday_rules == []
        assert "operai_group" in (by_code["OSAB5.3_12.3"].notes or "")


def test_ensure_system_schedule_templates_realigns_existing_operai_bootstrap_template_rules() -> None:
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    Base.metadata.create_all(bind=engine, tables=[PresenzeScheduleTemplate.__table__, PresenzeScheduleRule.__table__])

    with SessionLocal() as db:
        template = PresenzeScheduleTemplate(
            code="OPE0714_1E3SAB",
            label="Operai 07:00-14:00 con 1° e 3° sabato",
            company_code="53",
            is_active=True,
        )
        db.add(template)
        db.flush()
        db.add(
            PresenzeScheduleRule(
                template_id=template.id,
                label="Legacy feriale",
                weekday=0,
                recurrence_kind="weekly",
                start_time=time(7, 0),
                end_time=time(14, 0),
                ordinary_label="OPE0714",
                sort_order=0,
            )
        )
        db.commit()

        router.ensure_system_schedule_templates(db)

        refreshed = db.execute(
            select(PresenzeScheduleTemplate).where(PresenzeScheduleTemplate.code == "OPE0714_1E3SAB")
        ).scalar_one()
        refreshed_rules = db.execute(
            select(PresenzeScheduleRule)
            .where(PresenzeScheduleRule.template_id == refreshed.id)
            .order_by(PresenzeScheduleRule.sort_order.asc(), PresenzeScheduleRule.id.asc())
        ).scalars().all()

        assert len(refreshed_rules) == 14
        assert "01/06-30/09" in (refreshed.notes or "")
        assert any(
            rule.ordinary_label == "OP_5.3_12.3"
            and rule.start_time == time(5, 30)
            and rule.end_time == time(12, 30)
            and rule.season_start_month == 6
            and rule.season_start_day == 1
            and rule.season_end_month == 9
            and rule.season_end_day == 30
            for rule in refreshed_rules
        )


@pytest.mark.parametrize("bucket_mask", range(16))
@pytest.mark.parametrize("zero_minutes", [False, True])
def test_bank_hours_liquidation_bucket_selection(bucket_mask: int, zero_minutes: bool) -> None:
    buckets = ("overtime_day", "overtime_night", "overtime_festive", "overtime_festive_night")
    config = SimpleNamespace(
        allow_derived_profile=False,
        min_suggested_minutes=0,
        **{
            f"include_{bucket}": bool(bucket_mask & (1 << index))
            for index, bucket in enumerate(buckets)
        },
    )
    summary = PresenzeBankHoursCompensationSummaryResponse(
        **{
            f"{bucket}_minutes_total": 0 if zero_minutes else 10 * (1 << index)
            for index, bucket in enumerate(buckets)
        }
    )

    guidance = router._build_bank_hours_liquidation_guidance(
        available_debit_minutes=200,
        standard_daily_minutes=420,
        contract_profile_source="explicit",
        compensation_summary=summary,
        guidance_config=config,
    )

    expected_minutes = 0 if zero_minutes else bucket_mask * 10
    assert guidance.included_overtime_buckets == [
        bucket for index, bucket in enumerate(buckets) if bucket_mask & (1 << index)
    ]
    assert guidance.candidate_minutes_from_overtime == expected_minutes
    assert guidance.liquidable_minutes == expected_minutes
    assert guidance.keep_in_bank_minutes == 200 - expected_minutes
    assert guidance.reason_code == ("no_overtime_candidate" if expected_minutes == 0 else "ok")


def test_build_bank_hours_liquidation_guidance_covers_no_balance_and_no_overtime_cases() -> None:
    config = SimpleNamespace(
        allow_derived_profile=False,
        include_overtime_day=True,
        include_overtime_night=False,
        include_overtime_festive=False,
        include_overtime_festive_night=False,
        min_suggested_minutes=60,
    )
    summary = PresenzeBankHoursCompensationSummaryResponse(overtime_day_minutes_total=120)

    no_balance = router._build_bank_hours_liquidation_guidance(
        available_debit_minutes=0,
        standard_daily_minutes=420,
        contract_profile_source="explicit",
        compensation_summary=summary,
        guidance_config=config,
    )
    assert no_balance.reason_code == "no_available_balance"
    assert no_balance.liquidable_minutes == 0
    assert "non ha saldo banca ore disponibile" in no_balance.notes[0]

    no_overtime = router._build_bank_hours_liquidation_guidance(
        available_debit_minutes=120,
        standard_daily_minutes=420,
        contract_profile_source="explicit",
        compensation_summary=PresenzeBankHoursCompensationSummaryResponse(),
        guidance_config=config,
    )
    assert no_overtime.reason_code == "no_overtime_candidate"
    assert no_overtime.keep_in_bank_minutes == 120
    assert no_overtime.candidate_minutes_from_overtime == 0


def test_build_bank_hours_liquidation_guidance_covers_missing_profile_threshold_and_partial_keep() -> None:
    config = SimpleNamespace(
        allow_derived_profile=False,
        include_overtime_day=True,
        include_overtime_night=True,
        include_overtime_festive=True,
        include_overtime_festive_night=True,
        min_suggested_minutes=60,
    )
    summary = PresenzeBankHoursCompensationSummaryResponse(
        overtime_day_minutes_total=20,
        overtime_night_minutes_total=10,
        overtime_festive_minutes_total=5,
        overtime_festive_night_minutes_total=5,
        ordinary_night_bonus_rate=15,
    )

    missing_profile = router._build_bank_hours_liquidation_guidance(
        available_debit_minutes=120,
        standard_daily_minutes=None,
        contract_profile_source="missing",
        compensation_summary=summary,
        guidance_config=config,
    )
    assert missing_profile.reason_code == "partial_review"
    assert missing_profile.review_minutes == 40
    assert missing_profile.keep_in_bank_minutes == 80
    assert missing_profile.requires_profile_review is True
    assert any("profilo contrattuale non e completo" in note for note in missing_profile.notes)
    assert any("15%" in note for note in missing_profile.notes)

    below_threshold = router._build_bank_hours_liquidation_guidance(
        available_debit_minutes=120,
        standard_daily_minutes=420,
        contract_profile_source="explicit",
        compensation_summary=summary,
        guidance_config=config,
    )
    assert below_threshold.reason_code == "partial_review"
    assert below_threshold.liquidable_minutes == 0
    assert below_threshold.review_minutes == 40
    assert below_threshold.suggested_days == 0.0
    assert any("soglia minima configurata" in note for note in below_threshold.notes)

    partial_keep = router._build_bank_hours_liquidation_guidance(
        available_debit_minutes=200,
        standard_daily_minutes=420,
        contract_profile_source="explicit",
        compensation_summary=PresenzeBankHoursCompensationSummaryResponse(
            overtime_day_minutes_total=120,
            ordinary_night_bonus_rate=10,
        ),
        guidance_config=SimpleNamespace(
            allow_derived_profile=True,
            include_overtime_day=True,
            include_overtime_night=False,
            include_overtime_festive=False,
            include_overtime_festive_night=False,
            min_suggested_minutes=0,
        ),
    )
    assert partial_keep.reason_code == "ok"
    assert partial_keep.liquidable_minutes == 120
    assert partial_keep.keep_in_bank_minutes == 80
    assert partial_keep.suggested_days == 0.29
    assert "overtime_day" in partial_keep.included_overtime_buckets
    assert any("quota del saldo resta in banca ore" in note for note in partial_keep.notes)


_GUIDANCE_NOTE_NO_BALANCE = (
    "Il collaboratore non ha saldo banca ore disponibile da liquidare nel periodo selezionato."
)
_GUIDANCE_NOTE_NO_OVERTIME = (
    "Nel periodo selezionato non risultano minuti di straordinario candidabili a liquidazione automatica."
)
_GUIDANCE_NOTE_DERIVED = (
    "Il profilo contrattuale e derivato dal template e la configurazione corrente richiede revisione HR "
    "prima di liquidare."
)
_GUIDANCE_NOTE_MISSING = (
    "Il profilo contrattuale non e completo: prima di liquidare conviene confermare operaio/impiegato "
    "e orario standard."
)
_GUIDANCE_NOTE_OK = (
    "La proposta usa il minore tra saldo banca ore disponibile e straordinario del periodo classificato "
    "dal motore CCNL."
)
_GUIDANCE_NOTE_THRESHOLD_60 = (
    "La proposta resta sotto la soglia minima configurata di 60 minuti e viene rimessa a revisione HR."
)
_GUIDANCE_NOTE_UNCOVERED = (
    "Una quota del saldo resta in banca ore perche non trova copertura nello straordinario del periodo "
    "selezionato."
)
_GUIDANCE_NOTE_PARTIAL_REVIEW = (
    "Una parte del saldo resta in banca ore, mentre la quota candidata richiede validazione HR."
)
_GUIDANCE_NOTE_NIGHT_12 = "Nel periodo e presente notturno con soglia Art. 82 valorizzata al 12%."


@pytest.mark.parametrize(
    (
        "available",
        "overtime",
        "source",
        "allow_derived",
        "night_rate",
        "expected",
    ),
    [
        (-5, 90, "missing", False, None, (0, 0, 0, True, "no_available_balance", [_GUIDANCE_NOTE_NO_BALANCE])),
        (0, 90, "explicit", False, 12, (0, 0, 0, False, "no_available_balance", [_GUIDANCE_NOTE_NO_BALANCE, _GUIDANCE_NOTE_NIGHT_12])),
        (120, 0, "missing", False, None, (0, 120, 0, True, "no_overtime_candidate", [_GUIDANCE_NOTE_NO_OVERTIME])),
        (120, 90, "missing", False, None, (0, 30, 90, True, "partial_review", [_GUIDANCE_NOTE_MISSING, _GUIDANCE_NOTE_PARTIAL_REVIEW])),
        (90, 90, "missing", True, None, (0, 0, 90, True, "missing_profile", [_GUIDANCE_NOTE_MISSING])),
        (30, 90, "missing", False, 12, (0, 0, 30, True, "missing_profile", [_GUIDANCE_NOTE_MISSING, _GUIDANCE_NOTE_NIGHT_12])),
        (120, 30, "derived", False, None, (0, 90, 30, True, "partial_review", [_GUIDANCE_NOTE_DERIVED, _GUIDANCE_NOTE_PARTIAL_REVIEW])),
        (20, 30, "derived", False, None, (0, 0, 20, True, "missing_profile", [_GUIDANCE_NOTE_DERIVED])),
        (120, 30, "derived", True, None, (0, 90, 30, False, "partial_review", [_GUIDANCE_NOTE_OK, _GUIDANCE_NOTE_THRESHOLD_60, _GUIDANCE_NOTE_UNCOVERED])),
        (120, 90, "explicit", False, 12, (90, 30, 0, False, "ok", [_GUIDANCE_NOTE_OK, _GUIDANCE_NOTE_UNCOVERED, _GUIDANCE_NOTE_NIGHT_12])),
        (90, 120, "explicit", False, None, (90, 0, 0, False, "ok", [_GUIDANCE_NOTE_OK])),
        (60, 60, "explicit", False, None, (60, 0, 0, False, "ok", [_GUIDANCE_NOTE_OK])),
        (59, 120, "explicit", False, None, (0, 0, 59, False, "partial_review", [_GUIDANCE_NOTE_OK, _GUIDANCE_NOTE_THRESHOLD_60])),
        (200, 59, "explicit", False, 12, (0, 141, 59, False, "partial_review", [_GUIDANCE_NOTE_OK, _GUIDANCE_NOTE_THRESHOLD_60, _GUIDANCE_NOTE_UNCOVERED, _GUIDANCE_NOTE_NIGHT_12])),
        (90, 90, "explicit", True, None, (90, 0, 0, False, "ok", [_GUIDANCE_NOTE_OK])),
        (90, 90, "derived", True, None, (90, 0, 0, False, "ok", [_GUIDANCE_NOTE_OK])),
        (90, 90, "unexpected", False, None, (90, 0, 0, False, "ok", [_GUIDANCE_NOTE_OK])),
        (0, 90, "derived", False, None, (0, 0, 0, True, "no_available_balance", [_GUIDANCE_NOTE_NO_BALANCE])),
        (120, 0, "derived", True, None, (0, 120, 0, False, "no_overtime_candidate", [_GUIDANCE_NOTE_NO_OVERTIME])),
        (120, 0, "derived", False, 12, (0, 120, 0, True, "no_overtime_candidate", [_GUIDANCE_NOTE_NO_OVERTIME, _GUIDANCE_NOTE_NIGHT_12])),
    ],
)
def test_bank_hours_liquidation_guidance_reason_minutes_and_note_order(
    available: int,
    overtime: int,
    source: str,
    allow_derived: bool,
    night_rate: int | None,
    expected: tuple[int, int, int, bool, str, list[str]],
) -> None:
    config = SimpleNamespace(
        allow_derived_profile=allow_derived,
        include_overtime_day=True,
        include_overtime_night=False,
        include_overtime_festive=False,
        include_overtime_festive_night=False,
        min_suggested_minutes=60,
    )
    summary = PresenzeBankHoursCompensationSummaryResponse(
        overtime_day_minutes_total=overtime,
        ordinary_night_bonus_rate=night_rate,
    )

    guidance = router._build_bank_hours_liquidation_guidance(
        available_debit_minutes=available,
        standard_daily_minutes=60,
        contract_profile_source=source,
        compensation_summary=summary,
        guidance_config=config,
    )

    liquidable, keep, review, requires_review, reason_code, notes = expected
    assert guidance.available_minutes == available
    assert guidance.candidate_minutes_from_overtime == overtime
    assert guidance.liquidable_minutes == liquidable
    assert guidance.suggested_minutes == liquidable
    assert guidance.suggested_days == round(liquidable / 60, 2)
    assert guidance.keep_in_bank_minutes == keep
    assert guidance.review_minutes == review
    assert guidance.requires_profile_review is requires_review
    assert guidance.reason_code == reason_code
    assert guidance.notes == notes
    assert guidance.min_suggested_minutes == 60
    assert guidance.allow_derived_profile is allow_derived
    assert guidance.included_overtime_buckets == ["overtime_day"]


def test_serialize_daily_record_exposes_detail_punch_rows() -> None:
    record_id = uuid.uuid4()
    collaborator_id = uuid.uuid4()
    payload = {
        "detail_punch_rows": [
            {"Ora": "06:55", "EU": "E", "Term": "FENO-Fenoso"},
            {"Ora": "10:30", "EU": "U", "Term": "FENO-Fenoso"},
            {"Ora": "10:45", "EU": "E", "Term": "FENO-Fenoso"},
            {"Ora": "12:30", "EU": "U", "Term": "FENO-Fenoso"},
        ],
        "detail_status": "Giornata anomala",
    }
    record = SimpleNamespace(
        id=record_id,
        collaborator_id=collaborator_id,
        owner_user_id=1,
        application_user_id=None,
        work_date=date(2026, 5, 16),
        schedule_code="OPESAB",
        teo_minutes=390,
        ordinary_minutes=330,
        absence_minutes=60,
        justified_minutes=0,
        maggiorazione_minutes=15,
        mpe_minutes=45,
        straordinario_minutes=75,
        km_value=None,
        trasferta_minutes=None,
        trasferta_montano=False,
        reperibilita_unit="none",
        reperibilita_quantity=None,
        override_straordinario_minutes=None,
        override_mpe_minutes=None,
        manual_note=None,
        request_type=None,
        request_description=None,
        request_status=None,
        request_authorized_by=None,
        resolved_absence_cause=None,
        validation_status="pending",
        validated_by_user_id=None,
        validated_at=None,
        validation_note=None,
        stato="Giornata anomala",
        evidenze="Ore mancanti",
        raw_weekday="V",
        raw_payload_json=payload,
        source_job_id=None,
        created_at=datetime(2026, 6, 1, 8, 0, tzinfo=UTC),
        updated_at=datetime(2026, 6, 1, 8, 0, tzinfo=UTC),
    )
    punches = [
        SimpleNamespace(
            id=uuid.uuid4(),
            daily_record_id=record_id,
            sequence=1,
            entry_time=time(6, 55),
            exit_time=time(12, 30),
            terminal_label=None,
        )
    ]
    classification = SimpleNamespace(
        night_minutes=0,
        festive_minutes=0,
        festive_night_minutes=0,
        ordinary_night_minutes=0,
        overtime_day_minutes=0,
        overtime_night_minutes=0,
        overtime_festive_minutes=0,
        overtime_festive_night_minutes=0,
        shift_festive_day_minutes=0,
        shift_night_minutes=0,
        shift_festive_night_minutes=0,
        special_day=False,
        holiday_kind=None,
        grants_recovery_day=False,
    )

    serialized = router._serialize_daily_record(
        _DbWithoutCollaborator(),
        record,
        punches=punches,
        classification=classification,
        monthly_night_bonus={
            "monthly_night_shift_count": 0,
            "ordinary_night_bonus_threshold_met": False,
            "ordinary_night_bonus_rate": None,
        },
    )

    assert [row.time for row in serialized.detail_punch_rows] == ["06:55", "10:30", "10:45", "12:30"]
    assert [row.direction for row in serialized.detail_punch_rows] == ["E", "U", "E", "U"]
    assert all(row.terminal_label == "FENO-Fenoso" for row in serialized.detail_punch_rows)
    assert serialized.punches[0].terminal_label == "FENO-Fenoso"


def test_serialize_daily_record_exposes_inaz_detail_punch_rows_with_orario_verso_shape() -> None:
    record_id = uuid.uuid4()
    collaborator_id = uuid.uuid4()
    payload = {
        "detail_punch_rows": [
            {"Orario": "07:25", "Verso": "E", "TipoTimbratura": "SW", "kterminali": "0", "RicOrario": "07:25"},
            {"Orario": "10:23", "Verso": "U", "TipoTimbratura": "TR", "kterminali": "CBON-Ingresso CBO", "RicOrario": "10:23"},
            {"Orario": "12:51", "Verso": "E", "TipoTimbratura": "TR", "kterminali": "CBON-Ingresso CBO", "RicOrario": "12:51"},
        ],
        "detail_status": "Giornata regolare",
    }
    record = SimpleNamespace(
        id=record_id,
        collaborator_id=collaborator_id,
        owner_user_id=1,
        application_user_id=None,
        work_date=date(2026, 6, 3),
        schedule_code="IMP1",
        teo_minutes=445,
        ordinary_minutes=237,
        absence_minutes=0,
        justified_minutes=148,
        maggiorazione_minutes=0,
        mpe_minutes=247,
        straordinario_minutes=0,
        km_value=None,
        trasferta_minutes=None,
        trasferta_montano=False,
        reperibilita_unit="none",
        reperibilita_quantity=None,
        override_straordinario_minutes=None,
        override_mpe_minutes=None,
        manual_note=None,
        request_type="Var. Timbrature",
        request_description="Inserimento - 07:25 E",
        request_status="ACC",
        request_authorized_by="SCANU MAURIZIO",
        resolved_absence_cause=None,
        validation_status="pending",
        validated_by_user_id=None,
        validated_at=None,
        validation_note=None,
        stato="Giornata regolare",
        evidenze=None,
        raw_weekday="M",
        raw_payload_json=payload,
        source_job_id=None,
        created_at=datetime(2026, 6, 3, 8, 0, tzinfo=UTC),
        updated_at=datetime(2026, 6, 3, 8, 0, tzinfo=UTC),
    )
    punches = [
        SimpleNamespace(
            id=uuid.uuid4(),
            daily_record_id=record_id,
            sequence=1,
            entry_time=time(7, 25),
            exit_time=time(10, 23),
            terminal_label=None,
        )
    ]
    classification = SimpleNamespace(
        night_minutes=0,
        festive_minutes=0,
        festive_night_minutes=0,
        ordinary_night_minutes=0,
        overtime_day_minutes=0,
        overtime_night_minutes=0,
        overtime_festive_minutes=0,
        overtime_festive_night_minutes=0,
        shift_festive_day_minutes=0,
        shift_night_minutes=0,
        shift_festive_night_minutes=0,
        special_day=False,
        holiday_kind=None,
        grants_recovery_day=False,
    )

    serialized = router._serialize_daily_record(
        _DbWithoutCollaborator(),
        record,
        punches=punches,
        classification=classification,
        monthly_night_bonus={
            "monthly_night_shift_count": 0,
            "ordinary_night_bonus_threshold_met": False,
            "ordinary_night_bonus_rate": None,
        },
    )

    assert [row.time for row in serialized.detail_punch_rows] == ["07:25", "10:23", "12:51"]
    assert [row.direction for row in serialized.detail_punch_rows] == ["E", "U", "E"]
    assert [row.terminal_label for row in serialized.detail_punch_rows] == ["0", "CBON-Ingresso CBO", "CBON-Ingresso CBO"]
    assert serialized.punches[0].terminal_label == "0"


def test_sync_summary_and_route_error_fallbacks(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    missing = tmp_path / "missing.json"
    monkeypatch.setattr(router, "resolve_sync_artifact_path", lambda *_args: missing)
    with pytest.raises(HTTPException, match="not available"):
        router._load_sync_job_summary("missing")

    invalid = tmp_path / "invalid.json"
    invalid.write_text("{", encoding="utf-8")
    monkeypatch.setattr(router, "resolve_sync_artifact_path", lambda *_args: invalid)
    with pytest.raises(HTTPException, match="not valid JSON"):
        router._load_sync_job_summary("invalid")

    unexpected = tmp_path / "unexpected.json"
    unexpected.write_text("[]", encoding="utf-8")
    monkeypatch.setattr(router, "resolve_sync_artifact_path", lambda *_args: unexpected)
    with pytest.raises(HTTPException, match="unexpected structure"):
        router._load_sync_job_summary("unexpected")

    user = SimpleNamespace(id=7, role="viewer", is_super_admin=False)
    assert router.list_import_jobs(_RecordingDb(), user, None).total == 0
    assert router.list_sync_jobs(_QueuedDb([], [], [0]), user, None, limit=None).total == 0
    assert router.list_xlsm_export_jobs(_RecordingDb(), user, None, None, limit=None).total == 0
    assert router.list_straordinari_export_jobs(_RecordingDb(), user, None, limit=None).total == 0


def test_configuration_and_credential_error_contracts(monkeypatch: pytest.MonkeyPatch) -> None:
    admin = SimpleNamespace(id=1, role="admin", is_super_admin=False)
    viewer = SimpleNamespace(id=2, role="viewer", is_super_admin=False)
    collaborator_id = uuid.uuid4()

    for call in (
        lambda: router.list_inaz_application_users(None, viewer, None),
        lambda: router.list_supervisor_assignments(None, viewer, None, supervisor_user_id=None),
        lambda: router.update_supervisor_assignment(collaborator_id, None, None, viewer, None),
    ):
        with pytest.raises(HTTPException) as exc_info:
            call()
        assert exc_info.value.status_code == 403

    monkeypatch.setattr(router, "update_credential", lambda *_args: None)
    with pytest.raises(HTTPException) as update_error:
        router.update_presenze_credential(99, None, admin, None, None)
    assert update_error.value.status_code == 404

    monkeypatch.setattr(router, "delete_credential", lambda *_args: False)
    with pytest.raises(HTTPException) as delete_error:
        router.delete_inaz_credential(99, admin, None, None)
    assert delete_error.value.status_code == 404

    async def failed_test(*_args):
        return SimpleNamespace(ok=False, error="connection failed")

    monkeypatch.setattr(router, "test_credential", failed_test)
    with pytest.raises(HTTPException) as test_error:
        asyncio.run(router.test_presenze_credential(99, admin, None, None))
    assert test_error.value.status_code == 502

    monkeypatch.setattr(router, "ensure_operai_rule_configs", lambda _db: None)
    with pytest.raises(HTTPException) as rule_error:
        router.update_operai_rule_config(99, SimpleNamespace(model_dump=lambda **_kwargs: {}), _RecordingDb(), admin, None)
    assert rule_error.value.status_code == 404


def test_import_refresh_and_export_error_contracts(monkeypatch: pytest.MonkeyPatch) -> None:
    admin = SimpleNamespace(id=1, role="admin", is_super_admin=False)

    class Upload:
        filename = "input.json"

        async def read(self):
            return b"{}"

    monkeypatch.setattr(router, "load_json_payload", lambda _content: {})
    monkeypatch.setattr(router, "parse_import_payload", lambda _payload: {})
    monkeypatch.setattr(router, "run_import_job", lambda *_args, **_kwargs: (_ for _ in ()).throw(RuntimeError("bad import")))
    with pytest.raises(HTTPException, match="bad import"):
        asyncio.run(router.import_json(_RecordingDb(), admin, None, Upload()))

    monkeypatch.setattr(router, "has_running_sync_job", lambda _db: True)
    with pytest.raises(HTTPException) as running:
        router.refresh_giornaliera_from_inaz(uuid.uuid4(), None, admin, None)
    assert running.value.status_code == 409

    monkeypatch.setattr(router, "has_running_sync_job", lambda _db: False)
    monkeypatch.setattr(router, "_get_daily_record_or_404", lambda *_args: SimpleNamespace(collaborator_id=uuid.uuid4()))
    monkeypatch.setattr(router, "_get_collaborator_or_404", lambda *_args: SimpleNamespace(employee_code=""))
    with pytest.raises(HTTPException, match="matricola INAZ"):
        router.refresh_giornaliera_from_inaz(uuid.uuid4(), None, admin, None)

    monkeypatch.setattr(router, "_resolve_straordinari_collaborator", lambda *_args, **_kwargs: SimpleNamespace(id=uuid.uuid4()))
    monkeypatch.setattr(router, "build_straordinari_export_items", lambda *_args, **_kwargs: (_ for _ in ()).throw(ValueError("invalid export")))
    payload = SimpleNamespace(collaborator_id=None, template_path=None, items=[])
    with pytest.raises(HTTPException, match="invalid export"):
        router.create_straordinari_export_job(payload, None, admin, None)


def test_refresh_credential_resolution_prefers_auto_sync_and_rejects_missing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user = SimpleNamespace(id=7)
    active = SimpleNamespace(id=3, active=True)
    monkeypatch.setattr(router, "get_auto_sync_config", lambda _db: SimpleNamespace(credential_id=3))
    monkeypatch.setattr(router, "get_credential", lambda *_args: active)
    assert router._resolve_refresh_credential_for_user(None, user) is active

    monkeypatch.setattr(router, "get_auto_sync_config", lambda _db: SimpleNamespace(credential_id=None))
    with pytest.raises(HTTPException, match="Nessuna credenziale"):
        router._resolve_refresh_credential_for_user(_RecordingDb(), user)


@pytest.mark.parametrize(
    ("filter_mask", "expected_names", "expected_totals"),
    [
        (0, ["Gamma", "Alpha", "Beta", "Empty"], (70, -15, 55, 20, 2, 1)),
        (1, ["Beta"], (-30, 5, -25, 0, 0, 1)),
        (2, ["Gamma", "Alpha"], (100, -20, 80, 20, 2, 0)),
        (3, [], (0, 0, 0, 0, 0, 0)),
        (4, ["Gamma", "Alpha", "Beta"], (70, -15, 55, 20, 2, 1)),
        (5, ["Beta"], (-30, 5, -25, 0, 0, 1)),
        (6, ["Gamma", "Alpha"], (100, -20, 80, 20, 2, 0)),
        (7, [], (0, 0, 0, 0, 0, 0)),
    ],
)
def test_bank_hours_dashboard_totals_follow_filtered_items(
    monkeypatch: pytest.MonkeyPatch, filter_mask: int, expected_names, expected_totals
) -> None:
    collaborators = [
        SimpleNamespace(
            id=uuid.uuid4(), employee_code=name, name=name, company_code="53", application_user_id=None
        )
        for name in ("Alpha", "Beta", "Gamma", "Empty")
    ]
    snapshots = {
        collaborator.id: [SimpleNamespace(
            period_start=date(2026, 5, 1), period_end=date(2026, 5, 31),
            residuo_prec_minutes=0, spettante_minutes=0, fruito_minutes=0, saldo_totale_minutes=balance,
        )]
        for collaborator, balance in zip(collaborators, (100, -30, 0), strict=False)
    }
    adjustments = {
        collaborators[0].id: [
            SimpleNamespace(approval_status="approved", adjustment_date=date(2026, 5, 20), delta_minutes=-20, kind="liquidation"),
            SimpleNamespace(approval_status="pending", adjustment_date=date(2026, 5, 19), delta_minutes=10, kind="correction"),
        ],
        collaborators[1].id: [
            SimpleNamespace(approval_status="approved", adjustment_date=date(2026, 5, 20), delta_minutes=5, kind="correction"),
        ],
        collaborators[2].id: [
            SimpleNamespace(approval_status="pending", adjustment_date=date(2026, 5, 20), delta_minutes=10, kind="correction"),
        ],
    }
    monkeypatch.setattr(router, "_load_latest_template_codes_by_collaborator", lambda *_args: {})
    monkeypatch.setattr(router, "_load_bank_hours_context", lambda *_args, **_kwargs: (snapshots, adjustments))
    monkeypatch.setattr(
        router, "_resolve_collaborator_contract_profile",
        lambda *_args, **_kwargs: (SimpleNamespace(contract_kind="operaio", standard_daily_minutes=420), "explicit"),
    )

    dashboard = router._build_bank_hours_dashboard(
        _QueuedDb(collaborators), date_from=date(2026, 5, 1), date_to=date(2026, 5, 31), q=None,
        negative_only=bool(filter_mask & 1), pending_adjustments_only=bool(filter_mask & 2),
        manual_adjustments_only=bool(filter_mask & 4),
    )

    assert [item.collaborator_name for item in dashboard.items] == expected_names
    assert dashboard.collaborators_total == len(expected_names)
    assert (
        dashboard.imported_balance_total_minutes, dashboard.approved_adjustment_total_minutes,
        dashboard.effective_balance_total_minutes, dashboard.liquidation_total_minutes,
        dashboard.pending_adjustments_total, dashboard.negative_balance_total,
    ) == expected_totals
    assert dashboard.date_from == date(2026, 5, 1)
    assert dashboard.date_to == date(2026, 5, 31)


def _bank_snapshot(start: date, end: date, *, prev: int | None, accrued: int | None, used: int | None, total: int | None):
    return SimpleNamespace(
        period_start=start, period_end=end, residuo_prec_minutes=prev,
        spettante_minutes=accrued, fruito_minutes=used, saldo_totale_minutes=total,
    )


@pytest.mark.parametrize(
    ("snapshots", "date_from", "expected"),
    [
        ([], None, (0, 0, 0, 0, None, None)),
        ([], date(2026, 5, 1), (0, 0, 0, 0, None, None)),
        (
            [_bank_snapshot(date(2026, 5, 1), date(2026, 5, 31), prev=None, accrued=None, used=None, total=None)],
            None,
            (0, 0, 0, 0, date(2026, 5, 1), date(2026, 5, 31)),
        ),
        (
            [
                _bank_snapshot(date(2026, 4, 1), date(2026, 4, 30), prev=5, accrued=30, used=10, total=25),
                _bank_snapshot(date(2026, 5, 1), date(2026, 5, 31), prev=25, accrued=40, used=15, total=50),
            ],
            None,
            (25, 70, 25, 50, date(2026, 5, 1), date(2026, 5, 31)),
        ),
        (
            [
                _bank_snapshot(date(2026, 4, 1), date(2026, 4, 30), prev=5, accrued=30, used=10, total=25),
                _bank_snapshot(date(2026, 5, 1), date(2026, 5, 31), prev=25, accrued=40, used=15, total=50),
            ],
            date(2026, 5, 1),
            (25, 40, 15, 50, date(2026, 5, 1), date(2026, 5, 31)),
        ),
        (
            [_bank_snapshot(date(2026, 4, 1), date(2026, 4, 30), prev=7, accrued=30, used=10, total=-12)],
            date(2026, 5, 1),
            (7, 0, 0, -12, date(2026, 4, 1), date(2026, 4, 30)),
        ),
    ],
)
def test_bank_hours_dashboard_latest_snapshot_fields(
    monkeypatch: pytest.MonkeyPatch, snapshots, date_from: date | None, expected
) -> None:
    collaborator = SimpleNamespace(
        id=uuid.uuid4(), employee_code="1854", name="Collaboratore", company_code="53", application_user_id=None
    )
    monkeypatch.setattr(router, "_load_latest_template_codes_by_collaborator", lambda *_args: {})
    monkeypatch.setattr(
        router, "_load_bank_hours_context", lambda *_args, **_kwargs: ({collaborator.id: snapshots}, {})
    )
    monkeypatch.setattr(
        router, "_resolve_collaborator_contract_profile",
        lambda *_args, **_kwargs: (SimpleNamespace(contract_kind="operaio", standard_daily_minutes=420), "explicit"),
    )

    dashboard = router._build_bank_hours_dashboard(
        _QueuedDb([collaborator]), date_from=date_from, date_to=None, q=None
    )

    [item] = dashboard.items
    assert (
        item.imported_prev_balance_minutes, item.imported_accrued_minutes, item.imported_used_minutes,
        item.imported_balance_minutes, item.latest_snapshot_period_start, item.latest_snapshot_period_end,
    ) == expected
    assert item.effective_balance_minutes == expected[3]
    assert item.available_debit_minutes == max(expected[3], 0)
    assert dashboard.imported_balance_total_minutes == expected[3]
    assert dashboard.negative_balance_total == int(expected[3] < 0)
    payload = item.model_dump()
    assert type(payload["imported_prev_balance_minutes"]) is int
    assert type(payload["imported_balance_minutes"]) is int
    keys = list(payload)
    assert keys.index("latest_snapshot_period_start") + 1 == keys.index("latest_snapshot_period_end")


def test_recovery_and_bank_hours_dashboard_filter_and_aggregate_paths(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    collaborator_id = uuid.uuid4()
    collaborator = SimpleNamespace(
        id=collaborator_id,
        employee_code="1854",
        name="Collaboratore",
        company_code="53",
        application_user_id=None,
    )
    record = SimpleNamespace(
        id=uuid.uuid4(),
        collaborator_id=collaborator_id,
        work_date=date(2026, 5, 17),
        validation_status="pending",
        raw_payload_json=None,
        resolved_absence_cause="riposo",
        request_description=None,
        evidenze=None,
        stato=None,
    )
    classification = SimpleNamespace(grants_recovery_day=True)
    adjustments = [
        SimpleNamespace(
            collaborator_id=collaborator_id,
            approval_status="approved",
            delta_days=-2,
            adjustment_date=date(2026, 5, 20),
        ),
        SimpleNamespace(
            collaborator_id=collaborator_id,
            approval_status="pending",
            delta_days=1,
            adjustment_date=date(2026, 5, 19),
        ),
    ]
    monkeypatch.setattr(router, "_build_classification_map", lambda *_args, **_kwargs: {record.id: classification})
    result = router._build_recovery_dashboard(
        _QueuedDb([collaborator], [record], adjustments),
        date_from=date(2026, 5, 1),
        date_to=date(2026, 5, 31),
        q="Collab",
    )
    assert result.matured_days_total == 1
    assert result.used_days_total == 1
    assert result.negative_balance_total == 1

    filtered = router._build_recovery_dashboard(
        _QueuedDb([collaborator], [], []),
        date_from=None,
        date_to=None,
        q="none",
        negative_only=True,
        pending_validation_only=True,
        pending_adjustments_only=True,
        manual_adjustments_only=True,
    )
    assert filtered.items == []

    profile = SimpleNamespace(contract_kind="operaio", standard_daily_minutes=420)
    monkeypatch.setattr(router, "_resolve_collaborator_contract_profile", lambda *_args, **_kwargs: (profile, "explicit"))
    monkeypatch.setattr(router, "_load_latest_template_codes_by_collaborator", lambda *_args: {})
    bank_adjustment = SimpleNamespace(
        approval_status="approved",
        adjustment_date=date(2026, 5, 20),
        delta_minutes=-5,
        kind="correction",
    )
    monkeypatch.setattr(
        router,
        "_load_bank_hours_context",
        lambda *_args, **_kwargs: ({}, {collaborator_id: [bank_adjustment]}),
    )
    bank_result = router._build_bank_hours_dashboard(
        _QueuedDb([collaborator]), date_from=None, date_to=None, q="Collab"
    )
    assert bank_result.negative_balance_total == 1

    monkeypatch.setattr(router, "_load_bank_hours_context", lambda *_args, **_kwargs: ({}, {}))
    bank_filtered = router._build_bank_hours_dashboard(
        _QueuedDb([collaborator]),
        date_from=None,
        date_to=None,
        q="none",
        negative_only=True,
        pending_adjustments_only=True,
        manual_adjustments_only=True,
    )
    assert bank_filtered.items == []


@pytest.mark.parametrize(
    ("bonus_rows", "expected_count", "expected_threshold", "expected_rate"),
    [
        ([None], 0, False, None),
        ([(None, False, None)], 0, False, None),
        ([(12, False, 10), (20, True, 15), (5, False, 10)], 20, True, 15),
        ([(20, True, 15), (None, False, None), None], 20, True, 15),
        ([(0, False, 0), (-1, False, -5)], 0, False, 0),
    ],
)
def test_bank_hours_compensation_monthly_bonus_aggregation(
    monkeypatch: pytest.MonkeyPatch,
    bonus_rows,
    expected_count: int,
    expected_threshold: bool,
    expected_rate: int | None,
) -> None:
    records = [
        SimpleNamespace(id=uuid.uuid4(), ordinary_minutes=60, straordinario_minutes=0, mpe_minutes=0)
        for _ in bonus_rows
    ]
    classification = SimpleNamespace(
        night_minutes=0,
        festive_minutes=0,
        festive_night_minutes=0,
        ordinary_night_minutes=0,
        overtime_day_minutes=0,
        overtime_night_minutes=0,
        overtime_festive_minutes=0,
        overtime_festive_night_minutes=0,
        shift_festive_day_minutes=0,
        shift_night_minutes=0,
        shift_festive_night_minutes=0,
    )
    bonuses = {
        record.id: dict(
            zip(
                ("monthly_night_shift_count", "ordinary_night_bonus_threshold_met", "ordinary_night_bonus_rate"),
                values,
                strict=True,
            )
        )
        for record, values in zip(records, bonus_rows, strict=True)
        if values is not None
    }
    monkeypatch.setattr(
        router, "_build_classification_map",
        lambda *_args, **_kwargs: {record.id: classification for record in records},
    )
    monkeypatch.setattr(router, "_build_monthly_night_bonus_map", lambda *_args, **_kwargs: bonuses)

    summary = router._build_bank_hours_compensation_summary(
        _QueuedDb(records, []), collaborator_id=uuid.uuid4(), date_from=None, date_to=None
    )

    assert summary.model_dump() == PresenzeBankHoursCompensationSummaryResponse(
        records_total=len(records),
        worked_days_total=len(bonus_rows),
        max_monthly_night_shift_count=expected_count,
        ordinary_night_bonus_threshold_met=expected_threshold,
        ordinary_night_bonus_rate=expected_rate,
    ).model_dump()


@pytest.mark.parametrize(
    ("ordinary", "extra", "mpe", "classified_extra", "punch_minutes", "expected_extra", "worked_days"),
    [
        (None, None, None, 30, 120, 30, 0),
        (60, 0, 0, 30, 120, 30, 1),
        (0, 20, 10, 10, 120, 120, 1),
        (0, 100, 50, 10, 120, 150, 1),
        (0, 10, 0, 180, 120, 180, 1),
        (0, -10, 0, 5, 120, 5, 0),
        (0, 10, -10, 5, 120, 5, 1),
        (0, 0, 20, 0, 0, 20, 1),
        (None, 30, None, 0, 120, 120, 1),
        (None, None, 15, 20, 0, 20, 1),
        (-5, 0, 0, 0, 120, 0, 0),
        (45, None, None, 0, 120, 0, 1),
        (-5, -1, 7, 0, 120, 120, 1),
    ],
)
def test_bank_hours_compensation_record_totals(
    monkeypatch: pytest.MonkeyPatch,
    ordinary: int | None,
    extra: int | None,
    mpe: int | None,
    classified_extra: int,
    punch_minutes: int,
    expected_extra: int,
    worked_days: int,
) -> None:
    record = SimpleNamespace(
        id=uuid.uuid4(), ordinary_minutes=ordinary, straordinario_minutes=extra, mpe_minutes=mpe
    )
    classification = SimpleNamespace(
        night_minutes=1,
        festive_minutes=2,
        festive_night_minutes=3,
        ordinary_night_minutes=4,
        overtime_day_minutes=classified_extra,
        overtime_night_minutes=5,
        overtime_festive_minutes=6,
        overtime_festive_night_minutes=7,
        shift_festive_day_minutes=8,
        shift_night_minutes=9,
        shift_festive_night_minutes=10,
    )
    punches = [
        SimpleNamespace(daily_record_id=record.id, entry_time=time(23), exit_time=time(1))
    ] if punch_minutes else []
    monkeypatch.setattr(router, "_build_classification_map", lambda *_args, **_kwargs: {record.id: classification})
    monkeypatch.setattr(router, "_build_monthly_night_bonus_map", lambda *_args, **_kwargs: {})

    summary = router._build_bank_hours_compensation_summary(
        _QueuedDb([record], punches), collaborator_id=uuid.uuid4(), date_from=None, date_to=None
    )

    assert summary.model_dump() == PresenzeBankHoursCompensationSummaryResponse(
        records_total=1,
        worked_days_total=worked_days,
        night_minutes_total=1,
        festive_minutes_total=2,
        festive_night_minutes_total=3,
        ordinary_night_minutes_total=4,
        overtime_day_minutes_total=expected_extra,
        overtime_night_minutes_total=5,
        overtime_festive_minutes_total=6,
        overtime_festive_night_minutes_total=7,
        shift_festive_day_minutes_total=8,
        shift_night_minutes_total=9,
        shift_festive_night_minutes_total=10,
        night_shift_days_total=1,
    ).model_dump()


def test_bank_hours_compensation_classifies_every_loaded_record(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.modules.presenze.router.helpers import daily_records as daily_record_helpers

    collaborator_id = uuid.uuid4()
    records = [
        SimpleNamespace(
            id=uuid.uuid4(),
            collaborator_id=collaborator_id,
            work_date=date(2026, 5, day),
            ordinary_minutes=ordinary,
            straordinario_minutes=extra,
            mpe_minutes=mpe,
        )
        for day, ordinary, extra, mpe in ((4, 420, None, None), (5, None, 30, 15), (6, None, None, None))
    ]
    classified_ids = []

    def classify(_collaborator, record, _punches, _context):
        classified_ids.append(record.id)
        return SimpleNamespace(
            night_minutes=1,
            festive_minutes=0,
            festive_night_minutes=0,
            ordinary_night_minutes=0,
            overtime_day_minutes=10,
            overtime_night_minutes=0,
            overtime_festive_minutes=0,
            overtime_festive_night_minutes=0,
            shift_festive_day_minutes=0,
            shift_night_minutes=0,
            shift_festive_night_minutes=0,
        )

    monkeypatch.setattr(daily_record_helpers, "build_schedule_context", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(daily_record_helpers, "classify_daily_record", classify)
    monkeypatch.setattr(router, "_build_monthly_night_bonus_map", lambda *_args, **_kwargs: {})

    summary = router._build_bank_hours_compensation_summary(
        _QueuedDb(records, [], []), collaborator_id=collaborator_id, date_from=None, date_to=None
    )

    assert classified_ids == [record.id for record in records]
    assert summary.model_dump() == PresenzeBankHoursCompensationSummaryResponse(
        records_total=3,
        worked_days_total=2,
        night_minutes_total=3,
        overtime_day_minutes_total=10 + 45 + 10,
    ).model_dump()


def test_bank_hours_compensation_and_balance_fallbacks(monkeypatch: pytest.MonkeyPatch) -> None:
    collaborator_id = uuid.uuid4()
    assert router._build_bank_hours_compensation_summary(
        _QueuedDb([]), collaborator_id=collaborator_id, date_from=None, date_to=None
    ).records_total == 0

    records = [
        SimpleNamespace(id=uuid.uuid4(), ordinary_minutes=0, straordinario_minutes=0, mpe_minutes=0),
        SimpleNamespace(id=uuid.uuid4(), ordinary_minutes=60, straordinario_minutes=0, mpe_minutes=0),
        SimpleNamespace(id=uuid.uuid4(), ordinary_minutes=60, straordinario_minutes=0, mpe_minutes=0),
    ]
    classification = SimpleNamespace(
        night_minutes=0,
        festive_minutes=0,
        festive_night_minutes=0,
        ordinary_night_minutes=0,
        overtime_day_minutes=0,
        overtime_night_minutes=0,
        overtime_festive_minutes=0,
        overtime_festive_night_minutes=0,
        shift_festive_day_minutes=0,
        shift_night_minutes=0,
        shift_festive_night_minutes=0,
    )
    monkeypatch.setattr(
        router,
        "_build_classification_map",
        lambda *_args, **_kwargs: {record.id: classification for record in records},
    )
    monkeypatch.setattr(
        router,
        "_build_monthly_night_bonus_map",
        lambda *_args, **_kwargs: {
            records[2].id: {
                "monthly_night_shift_count": 12,
                "ordinary_night_bonus_threshold_met": True,
                "ordinary_night_bonus_rate": 10,
            }
        },
    )
    summary = router._build_bank_hours_compensation_summary(
        _QueuedDb(records, []), collaborator_id=collaborator_id, date_from=None, date_to=None
    )
    assert summary.records_total == 3
    assert summary.ordinary_night_bonus_threshold_met is True

    excluded_id = uuid.uuid4()
    balance_db = _QueuedDb(
        [SimpleNamespace(description="Banca ore", saldo_totale_minutes=100)],
        [SimpleNamespace(id=excluded_id, delta_minutes=20), SimpleNamespace(id=uuid.uuid4(), delta_minutes=-5)],
    )
    assert router._resolve_bank_hours_available_minutes(
        balance_db,
        collaborator_id=collaborator_id,
        up_to_date=date(2026, 5, 31),
        exclude_adjustment_id=excluded_id,
    ) == 95


def test_bootstrap_apply_skips_unresolvable_suggestions(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    preview = SimpleNamespace(
        presets=[],
        collaborator_suggestions=[
            SimpleNamespace(suggested_template_code=None),
            SimpleNamespace(
                suggested_template_code="MISSING",
                suggestion_confidence="high",
                already_assigned=False,
            ),
        ],
    )
    monkeypatch.setattr(router, "_build_schedule_bootstrap_preview", lambda _db: preview)
    result = router.apply_schedule_bootstrap(
        SimpleNamespace(create_missing_templates=True, assign_unassigned_collaborators=True),
        _QueuedDb([]),
        None,
        None,
    )
    assert result.created_templates == 0
    assert result.created_assignments == 0
    assert result.skipped_existing_assignments == 1


def test_system_templates_backfill_missing_notes(monkeypatch: pytest.MonkeyPatch) -> None:
    template = SimpleNamespace(code="SYSTEM", notes=None)
    definition = SimpleNamespace(code="SYSTEM", notes="Managed by GAIA", rules=())
    monkeypatch.setattr(router, "SYSTEM_SCHEDULE_TEMPLATE_DEFINITIONS", (definition,))
    monkeypatch.setattr(router, "BOOTSTRAP_TEMPLATE_PRESETS", ())
    db = _QueuedDb([template], [template])

    assert router.ensure_system_schedule_templates(db) == [template]
    assert template.notes == "Managed by GAIA"
    assert db.added == [template]
    assert db.commits == 1


@pytest.mark.parametrize(
    ("definition_notes", "preset_notes", "expected_notes", "expected_template_adds"),
    [
        ("System notes", "Preset notes", "System notes", 1),
        ("", "Preset notes", "Preset notes", 2),
        ("", "", "", 1),
    ],
)
def test_system_templates_created_once_and_backfilled_by_matching_preset(
    monkeypatch: pytest.MonkeyPatch,
    definition_notes: str,
    preset_notes: str,
    expected_notes: str,
    expected_template_adds: int,
) -> None:
    # A freshly created system template already carries the definition notes, so the notes
    # backfill never adds it again; a matching preset still fills notes left empty.
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    Base.metadata.create_all(bind=engine, tables=[PresenzeScheduleTemplate.__table__, PresenzeScheduleRule.__table__])
    rule = router._BootstrapRuleDefinition("Feriale", 0, "weekly", time(7), time(14))
    definition = router._SystemScheduleTemplateDefinition(
        code="SYS_NEW", label="System", company_code="53", notes=definition_notes
    )
    preset = router._BootstrapTemplatePreset(
        preset_key="sys_new",
        template_code=" sys_new ",
        template_label="System",
        template_notes=preset_notes,
        source_schedule_codes=(),
        rules=(rule,),
    )
    monkeypatch.setattr(router, "SYSTEM_SCHEDULE_TEMPLATE_DEFINITIONS", (definition,))
    monkeypatch.setattr(router, "BOOTSTRAP_TEMPLATE_PRESETS", (preset,))

    with SessionLocal() as db:
        added: list[object] = []
        session_add = db.add

        def recording_add(item: object) -> None:
            added.append(item)
            session_add(item)

        monkeypatch.setattr(db, "add", recording_add)
        templates = router.ensure_system_schedule_templates(db)

        assert [(item.code, item.notes) for item in templates] == [("SYS_NEW", expected_notes)]
        assert sum(isinstance(item, PresenzeScheduleTemplate) for item in added) == expected_template_adds
        assert [item.label for item in added if isinstance(item, PresenzeScheduleRule)] == ["Feriale"]


def test_dashboard_summary_covers_travel_special_day_and_payload_schedule(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    collaborator_id = uuid.uuid4()
    record = SimpleNamespace(
        id=uuid.uuid4(),
        collaborator_id=collaborator_id,
        ordinary_minutes=60,
        absence_minutes=0,
        justified_minutes=0,
        override_straordinario_minutes=None,
        straordinario_minutes=0,
        override_mpe_minutes=None,
        mpe_minutes=0,
        km_value=5,
        trasferta_minutes=30,
        trasferta_montano=True,
        raw_payload_json={"detail_programmed_schedule": "IMP1 - Standard"},
        stato=None,
        resolved_absence_cause=None,
        schedule_code=None,
        request_description=None,
        evidenze=None,
    )
    classification = SimpleNamespace(special_day=True, grants_recovery_day=False)
    monkeypatch.setattr(router, "_build_classification_map", lambda *_args: {record.id: classification})
    monkeypatch.setattr(router, "_record_uses_recovery_day", lambda _record: False)
    result = router.get_dashboard_summary(
        _QueuedDb([1], [0], [1], [record]),
        SimpleNamespace(role="admin", is_super_admin=False),
        None,
        period_start=date(2026, 5, 1),
        period_end=date(2026, 5, 31),
    )
    assert result.trasferta_days_total == 1
    assert result.trasferta_montano_days_total == 1
    assert result.special_day_total == 1
    assert result.schedule_stats == [{"code": "IMP1", "count": 1}]


def test_anomaly_month_summary_empty_and_non_anomaly_paths(monkeypatch: pytest.MonkeyPatch) -> None:
    user = SimpleNamespace(role="admin", is_super_admin=False)
    monkeypatch.setattr(router, "_resolve_recent_month_values", lambda **_kwargs: [])
    assert router.get_anomalie_month_summary(None, user, None).items == []

    monkeypatch.setattr(router, "_resolve_recent_month_values", lambda **_kwargs: ["2026-05"])
    monkeypatch.setattr(
        router,
        "_apply_daily_record_filters",
        lambda _db, _user, *, stmt, count_stmt, **_kwargs: (stmt, count_stmt),
    )
    monkeypatch.setattr(router, "_daily_record_has_anomaly", lambda _record: False)
    result = router.get_anomalie_month_summary(
        _QueuedDb([SimpleNamespace(work_date=date(2026, 5, 12))]), user, None
    )
    assert result.items == []


def test_matrix_serializer_builds_default_classification_and_quality(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    classification = SimpleNamespace(
        night_minutes=0,
        festive_minutes=0,
        festive_night_minutes=0,
        ordinary_night_minutes=0,
        overtime_day_minutes=0,
        overtime_night_minutes=0,
        overtime_festive_minutes=0,
        overtime_festive_night_minutes=0,
        shift_festive_day_minutes=0,
        shift_night_minutes=0,
        shift_festive_night_minutes=0,
        special_day=False,
        holiday_kind=None,
        grants_recovery_day=False,
    )
    quality = SimpleNamespace(
        status="ok",
        formula_code="test",
        expected_minutes=0,
        worked_minutes=0,
        missing_minutes=0,
        mpe_minutes=0,
        notes=(),
    )
    monkeypatch.setattr(router, "_build_daily_record_classification", lambda *_args, **_kwargs: classification)
    monkeypatch.setattr(router, "build_daily_operational_quality", lambda *_args, **_kwargs: quality)
    monkeypatch.setattr(router, "_record_uses_recovery_day", lambda _record: False)
    monkeypatch.setattr(router, "_resolved_absence_cause_for_response", lambda *_args: None)
    monkeypatch.setattr(
        router,
        "PresenzeDailyRecordResponse",
        SimpleNamespace(model_validate=lambda value: value),
    )
    record = SimpleNamespace(
        work_date=date(2026, 10, 1),
        raw_payload_json=None,
        override_straordinario_minutes=None,
        straordinario_minutes=None,
        override_mpe_minutes=None,
        mpe_minutes=None,
        request_type=None,
        request_description=None,
        request_status=None,
        request_authorized_by=None,
        resolved_absence_cause=None,
        evidenze=None,
        stato=None,
    )

    serialized = router._serialize_daily_record_matrix(record)
    assert serialized["operational_status"] == "ok"
    assert serialized["night_minutes"] == 0


def test_catasto_saturday_coverage_loads_all_collaborators_in_two_queries() -> None:
    first_collaborator_id = uuid.uuid4()
    second_collaborator_id = uuid.uuid4()
    unworked_collaborator_id = uuid.uuid4()
    worked_record = SimpleNamespace(
        id=uuid.uuid4(),
        collaborator_id=first_collaborator_id,
        work_date=date(2026, 5, 2),
        resolved_absence_cause=None,
        justified_minutes=0,
        absence_minutes=0,
    )
    justified_record = SimpleNamespace(
        id=uuid.uuid4(),
        collaborator_id=second_collaborator_id,
        work_date=date(2026, 6, 6),
        resolved_absence_cause="Permesso",
        justified_minutes=420,
        absence_minutes=0,
    )
    unworked_record = SimpleNamespace(
        id=uuid.uuid4(),
        collaborator_id=unworked_collaborator_id,
        work_date=date(2026, 6, 6),
        resolved_absence_cause=None,
        justified_minutes=0,
        absence_minutes=420,
    )
    punch = SimpleNamespace(
        daily_record_id=worked_record.id,
        entry_time=time(7, 0),
        exit_time=time(14, 0),
    )
    collaborator = SimpleNamespace(
        contract_kind=router.PRESENZE_CONTRACT_KIND_OPERAIO,
        operai_group=router.PRESENZE_OPERAI_GROUP_CATASTO_MAGAZZINO,
    )
    db = _QueuedDb([worked_record, justified_record, unworked_record], [punch])

    counts = router._build_catasto_saturday_coverage_counts(
        db,
        [worked_record, justified_record, unworked_record],
        {
            first_collaborator_id: collaborator,
            second_collaborator_id: collaborator,
            unworked_collaborator_id: collaborator,
        },
    )

    assert counts == {
        (first_collaborator_id, 2026, 5): 1,
        (second_collaborator_id, 2026, 6): 1,
        (unworked_collaborator_id, 2026, 6): 0,
    }
    assert db.row_sets == []


def test_mapping_helpers_cover_missing_related_rows_and_expired_assignment(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    collaborator_id = uuid.uuid4()
    record = SimpleNamespace(id=uuid.uuid4(), collaborator_id=collaborator_id, work_date=date(2026, 5, 1))
    monkeypatch.setattr(router, "build_schedule_context", lambda *_args, **_kwargs: object())
    sentinel = object()
    monkeypatch.setattr(router, "classify_daily_record", lambda *_args: sentinel)
    assert router._build_classification_map(
        _QueuedDb([]), [record], punches_by_record_id={}
    )[record.id] is sentinel

    catasto_collaborator = SimpleNamespace(
        contract_kind=router.PRESENZE_CONTRACT_KIND_OPERAIO,
        operai_group=router.PRESENZE_OPERAI_GROUP_CATASTO_MAGAZZINO,
    )
    counts = router._build_catasto_saturday_coverage_counts(
        _QueuedDb([], []), [record], {collaborator_id: catasto_collaborator}
    )
    assert counts[(collaborator_id, 2026, 5)] == 0

    monthly_record = SimpleNamespace(id=uuid.uuid4(), collaborator_id=collaborator_id, work_date=date(2026, 5, 3))
    no_night = SimpleNamespace(ordinary_night_minutes=0, shift_night_minutes=0, shift_festive_night_minutes=0)
    monkeypatch.setattr(router, "_build_classification_map", lambda *_args, **_kwargs: {monthly_record.id: no_night})
    bonus = router._build_monthly_night_bonus_map(_QueuedDb([monthly_record], []), [monthly_record])
    assert bonus[monthly_record.id]["monthly_night_shift_count"] == 0

    assignment = SimpleNamespace(
        collaborator_id=collaborator_id,
        template_id=10,
        valid_from=date(2025, 1, 1),
        valid_to=date(2025, 12, 31),
    )
    template = SimpleNamespace(id=10, code="LEGACY")
    selected = router._load_latest_template_codes_by_collaborator(
        _QueuedDb([assignment], [template]),
        [collaborator_id],
        reference_date=date(2026, 5, 1),
    )
    assert selected[collaborator_id] == "LEGACY"

    assert router._load_bank_hours_context(
        None, [], date_to=None
    ) == ({}, {})


def test_bootstrap_preview_ignores_blank_schedule_codes(monkeypatch: pytest.MonkeyPatch) -> None:
    collaborator_id = uuid.uuid4()
    collaborator = SimpleNamespace(
        id=collaborator_id,
        employee_code="1",
        name="Blank schedule",
        company_code="53",
        contract_kind=None,
        operai_group=None,
        standard_daily_minutes=None,
    )
    monkeypatch.setattr(router, "_load_latest_template_codes_by_collaborator", lambda *_args: {})
    preview = router._build_schedule_bootstrap_preview(
        _QueuedDb([collaborator], [(collaborator_id, "  ")], [])
    )
    assert preview.collaborator_suggestions[0].schedule_codes == []


def test_bootstrap_preview_aggregates_detected_presets_and_orders_codes() -> None:
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    Base.metadata.create_all(
        bind=engine,
        tables=[
            ApplicationUser.__table__,
            PresenzeCollaborator.__table__,
            PresenzeScheduleTemplate.__table__,
            PresenzeScheduleRule.__table__,
            PresenzeCollaboratorScheduleAssignment.__table__,
            PresenzeImportJob.__table__,
            PresenzeDailyRecord.__table__,
        ],
    )

    with SessionLocal() as db:
        first = PresenzeCollaborator(employee_code="201", company_code="53", name="IMPIEGATO TIE")
        second = PresenzeCollaborator(employee_code="105", company_code="53", name="OPERAIO ALIAS")
        third = PresenzeCollaborator(employee_code="300", company_code="53", name="SENZA CODICI")
        db.add_all([first, second, third])
        db.flush()
        first_codes = ["OPESAB", " imp1 ", "IMP1", "opesab", None, ""]
        for day, code in enumerate(first_codes, start=1):
            db.add(PresenzeDailyRecord(collaborator_id=first.id, work_date=date(2026, 6, day), schedule_code=code))
        db.add(PresenzeDailyRecord(collaborator_id=second.id, work_date=date(2026, 6, 1), schedule_code="OPE0613"))
        db.add(PresenzeDailyRecord(collaborator_id=third.id, work_date=date(2026, 6, 1), schedule_code=None))
        db.commit()

        preview = router._build_schedule_bootstrap_preview(db)

    assert [
        (item.preset_key, item.detected_records_count, item.detected_collaborators_count, item.already_exists)
        for item in preview.presets
    ] == [
        ("operai_0714_primo_terzo_sabato", 3, 2, False),
        ("impiegati_flessibile", 2, 1, False),
        ("impiegati_rientro", 2, 1, False),
    ]
    assert [
        (
            item.employee_code,
            item.schedule_codes,
            item.dominant_schedule_code,
            item.suggested_template_code,
            item.suggestion_confidence,
            item.configuration_status,
        )
        for item in preview.collaborator_suggestions
    ] == [
        ("105", ["OPE0613"], "OPE0613", "OPE0714_1E3SAB", "high", "unassigned"),
        ("201", ["IMP1", "OPESAB"], "IMP1", "IMP1_STD", "high", "unassigned"),
        ("300", [], None, None, "none", "unassigned"),
    ]
    assert preview.detected_collaborators_total == 3
    assert preview.collaborators_with_suggestion_total == 2
    assert preview.collaborators_without_assignment_total == 3


def test_modular_router_facade_forwards_and_restores_legacy_attributes() -> None:
    original = router._normalize_employee_codes

    def replacement(_values):
        return ["patched"]

    router._normalize_employee_codes = replacement
    assert router._normalize_employee_codes is replacement
    delattr(router, "_normalize_employee_codes")
    assert router._normalize_employee_codes is original

    router.coverage_probe = 1
    assert router.coverage_probe == 1
    delattr(router, "coverage_probe")
    router.__coverage_probe__ = 2
    assert router.__coverage_probe__ == 2
    delattr(router, "__coverage_probe__")
    delattr(router, "never_set_probe")

    with pytest.raises(AttributeError):
        router.__getattr__("missing_legacy_symbol")


def test_modular_schedule_helper_legacy_branches(monkeypatch: pytest.MonkeyPatch) -> None:
    collaborator = SimpleNamespace(contract_kind=None, operai_group=None, standard_daily_minutes=0)
    status, notes = router._resolve_schedule_configuration_status(
        collaborator,
        assigned_template_code="OPE0613",
        suggested_template_code="OPE0613",
    )
    assert status == "legacy_review"
    assert len(notes) == 3

    definition = router._SystemScheduleTemplateDefinition(
        code="OPE0613",
        label="Operai",
        company_code="53",
        notes="Default",
        rules=(router._BootstrapRuleDefinition(None, 0, "weekly", time(7), time(14)),),
    )
    existing = SimpleNamespace(code="OPE0613", notes="Already configured")
    monkeypatch.setattr(router, "SYSTEM_SCHEDULE_TEMPLATE_DEFINITIONS", (definition,))
    monkeypatch.setattr(router, "BOOTSTRAP_TEMPLATE_PRESETS", ())
    monkeypatch.setattr(router, "_upsert_template_rules", lambda *_args: False)
    db = _QueuedDb([existing])
    assert router.ensure_system_schedule_templates(db) == [existing]
    assert db.commits == 0


def test_modular_daily_helper_empty_and_fallback_branches(monkeypatch: pytest.MonkeyPatch) -> None:
    user = SimpleNamespace(id=7)
    monkeypatch.setattr(router, "get_auto_sync_config", lambda _db: SimpleNamespace(credential_id=3))
    monkeypatch.setattr(router, "get_credential", lambda *_args: SimpleNamespace(active=False))
    with pytest.raises(HTTPException, match="Nessuna credenziale"):
        router._resolve_refresh_credential_for_user(_QueuedDb([]), user)

    monkeypatch.setattr(router, "build_schedule_context", lambda *_args, **_kwargs: object())
    monkeypatch.setattr(router, "classify_daily_record", lambda collaborator, *_args: collaborator)
    record = SimpleNamespace(collaborator_id=uuid.uuid4(), work_date=date(2026, 5, 1))
    assert router._build_daily_record_classification(None, record, punches=[]).id == record.collaborator_id
    assert router._build_daily_record_classification(_BranchDb(stored=None), record, punches=[]).id == record.collaborator_id
    stored = SimpleNamespace(id=record.collaborator_id)
    assert router._build_daily_record_classification(_BranchDb(stored=stored), record, punches=[]) is stored

    monthly_record = SimpleNamespace(id=uuid.uuid4(), collaborator_id=uuid.uuid4(), work_date=date(2026, 5, 1))
    monkeypatch.setattr(router, "_build_classification_map", lambda *_args, **_kwargs: {})
    bonus = router._build_monthly_night_bonus_map(_QueuedDb([]), [monthly_record])
    assert bonus[monthly_record.id]["monthly_night_shift_count"] == 0


def test_modular_bank_and_recovery_helper_alternative_branches(monkeypatch: pytest.MonkeyPatch) -> None:
    collaborator_id = uuid.uuid4()
    assert router._load_bank_hours_context(_QueuedDb([], []), [collaborator_id], date_to=None) == ({}, {})

    record = SimpleNamespace(id=uuid.uuid4(), ordinary_minutes=0, straordinario_minutes=0, mpe_minutes=0)
    classification = SimpleNamespace(
        night_minutes=0,
        festive_minutes=0,
        festive_night_minutes=0,
        ordinary_night_minutes=0,
        overtime_day_minutes=0,
        overtime_night_minutes=0,
        overtime_festive_minutes=0,
        overtime_festive_night_minutes=0,
        shift_festive_day_minutes=0,
        shift_night_minutes=0,
        shift_festive_night_minutes=0,
    )
    monkeypatch.setattr(router, "_build_classification_map", lambda *_args, **_kwargs: {record.id: classification})
    monkeypatch.setattr(router, "_build_monthly_night_bonus_map", lambda *_args, **_kwargs: {})
    summary = router._build_bank_hours_compensation_summary(
        _QueuedDb([record], []), collaborator_id=collaborator_id, date_from=None, date_to=None
    )
    assert summary.worked_days_total == 0

    config = SimpleNamespace(
        allow_derived_profile=False,
        include_overtime_day=False,
        include_overtime_night=False,
        include_overtime_festive=False,
        include_overtime_festive_night=False,
        min_suggested_minutes=0,
    )
    guidance = router._build_bank_hours_liquidation_guidance(
        available_debit_minutes=0,
        standard_daily_minutes=420,
        contract_profile_source="explicit",
        compensation_summary=PresenzeBankHoursCompensationSummaryResponse(),
        guidance_config=config,
    )
    assert guidance.included_overtime_buckets == []
    assert router._build_recovery_dashboard(_QueuedDb([]), date_from=None, date_to=None, q=None).items == []

    collaborator = SimpleNamespace(
        id=collaborator_id,
        employee_code="1",
        name="Recovery",
        company_code="53",
        application_user_id=None,
    )
    records = [
        SimpleNamespace(
            id=uuid.uuid4(),
            collaborator_id=collaborator_id,
            work_date=date(2026, 5, 1),
            validation_status="validated",
        )
        for _ in range(2)
    ]
    monkeypatch.setattr(
        router,
        "_build_classification_map",
        lambda *_args, **_kwargs: {
            record.id: SimpleNamespace(grants_recovery_day=True) for record in records
        },
    )
    monkeypatch.setattr(router, "_record_uses_recovery_day", lambda _record: True)
    result = router._build_recovery_dashboard(
        _QueuedDb([collaborator], records, []), date_from=None, date_to=None, q=None
    )
    assert result.matured_days_total == 2
    assert result.used_days_total == 2


def test_modular_route_optional_and_no_change_branches(monkeypatch: pytest.MonkeyPatch) -> None:
    admin = SimpleNamespace(role="admin", is_super_admin=False, id=1)
    monkeypatch.setattr(router, "_can_manage_supervisors", lambda _user: True)
    assert router.list_supervisor_assignments(_QueuedDb([]), admin, None, supervisor_user_id=None) == []
    monkeypatch.setattr(router, "_get_collaborator_or_404", lambda *_args: object())
    assert router.update_supervisor_assignment(
        uuid.uuid4(), SimpleNamespace(supervisor_user_id=None), _QueuedDb([]), admin, None
    ) is None
    monkeypatch.setattr(
        router,
        "PresenzeSupervisorAssignmentResponse",
        SimpleNamespace(model_validate=lambda value: value),
    )
    assignment = SimpleNamespace(collaborator_id=uuid.uuid4(), supervisor_user_id=99)
    serialized = router._serialize_supervisor_assignment(_BranchDb(stored=None), assignment)
    assert serialized["supervisor"] is None
    assert router.list_presenze_holidays(_QueuedDb([]), None, None, year=None) == []

    monkeypatch.setattr(router, "delete_credential", lambda *_args: True)
    assert router.delete_inaz_credential(1, admin, None, None) is None
    assert router.list_recovery_adjustments(
        _QueuedDb([]), admin, None, collaborator_id=None, approval_status=None
    ) == []
    assert router.list_bank_hours_adjustments(
        _QueuedDb([]), admin, None, collaborator_id=None, approval_status=None
    ) == []

    recovery_item = SimpleNamespace(id=uuid.uuid4())
    bank_item = SimpleNamespace(id=uuid.uuid4())
    monkeypatch.setattr(router, "_serialize_recovery_adjustment", lambda _db, item: item)
    monkeypatch.setattr(router, "_serialize_bank_hours_adjustment", lambda _db, item: item)
    assert router.update_recovery_adjustment(
        recovery_item.id, SimpleNamespace(model_dump=lambda **_kwargs: {}), _BranchDb(stored=recovery_item), admin, None
    ) is recovery_item
    assert router.update_bank_hours_adjustment(
        bank_item.id, SimpleNamespace(model_dump=lambda **_kwargs: {}), _BranchDb(stored=bank_item), admin, None
    ) is bank_item


def test_modular_daily_route_empty_and_out_of_period_branches(monkeypatch: pytest.MonkeyPatch) -> None:
    admin = SimpleNamespace(role="admin", is_super_admin=False)
    monkeypatch.setattr(
        router,
        "_apply_daily_record_filters",
        lambda _db, _user, *, stmt, count_stmt, **_kwargs: (stmt, count_stmt),
    )
    monkeypatch.setattr(router, "_resolve_recent_month_values", lambda **_kwargs: ["2026-05"])
    monkeypatch.setattr(router, "_daily_record_has_anomaly", lambda _record: True)
    result = router.get_anomalie_month_summary(
        _QueuedDb([SimpleNamespace(work_date=date(2026, 4, 1))]), admin, None
    )
    assert result.items == []

    monkeypatch.setattr(router, "load_operai_rule_configs", lambda _db: {})
    assert router.list_giornaliere_matrix(
        _QueuedDb([], [0]), admin, None, page=1, page_size=31
    ).items == []

    monkeypatch.setattr(router, "ensure_operai_rule_configs", lambda _db: None)
    monkeypatch.setattr(router, "PresenzeOperaiRuleConfigResponse", SimpleNamespace(model_validate=lambda item: item))
    item = SimpleNamespace(id=1)
    result = router.update_operai_rule_config(
        1,
        SimpleNamespace(model_dump=lambda **_kwargs: {"label": "Updated"}),
        _BranchDb(stored=item),
        None,
        None,
    )
    assert result.label == "Updated"


def test_modular_bootstrap_and_dashboard_disabled_paths(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        router,
        "_build_schedule_bootstrap_preview",
        lambda _db: SimpleNamespace(presets=[], collaborator_suggestions=[]),
    )
    result = router.apply_schedule_bootstrap(
        SimpleNamespace(create_missing_templates=False, assign_unassigned_collaborators=False),
        _QueuedDb([]),
        None,
        None,
    )
    assert result.created_templates == 0
    assert result.created_assignments == 0

    record = SimpleNamespace(
        id=uuid.uuid4(), collaborator_id=uuid.uuid4(), ordinary_minutes=0, absence_minutes=0,
        justified_minutes=0, override_straordinario_minutes=None, straordinario_minutes=0,
        override_mpe_minutes=None, mpe_minutes=0, km_value=0, trasferta_minutes=0,
        trasferta_montano=False, raw_payload_json=None, stato=None, resolved_absence_cause=None,
        schedule_code=None, request_description=None, evidenze=None,
    )
    monkeypatch.setattr(router, "_build_classification_map", lambda *_args: {})
    monkeypatch.setattr(router, "_record_uses_recovery_day", lambda _record: False)
    dashboard = router.get_dashboard_summary(
        _QueuedDb([1], [0], [1], [record]),
        SimpleNamespace(role="admin", is_super_admin=False),
        None,
        period_start=date(2026, 5, 1),
        period_end=date(2026, 5, 31),
    )
    assert dashboard.worked_days_total == 0
    assert dashboard.schedule_stats == []


def _bank_hours_balance_fixture(*, latest_balance: int | None = 300):
    collaborator = SimpleNamespace(
        id=uuid.uuid4(), employee_code="1854", name="Collaboratore", company_code="53", application_user_id=None
    )

    def snapshot(label: str, start: date, end: date, balance: int | None) -> SimpleNamespace:
        return SimpleNamespace(
            label=label, period_start=start, period_end=end, residuo_prec_minutes=1,
            spettante_minutes=2, fruito_minutes=3, saldo_totale_minutes=balance,
        )

    def adjustment(label: str, when: date, status: str, delta: int, kind: str = "correction") -> SimpleNamespace:
        return SimpleNamespace(label=label, adjustment_date=when, approval_status=status, delta_minutes=delta, kind=kind)

    snapshots = [
        snapshot("S1", date(2026, 4, 1), date(2026, 4, 30), 100),
        snapshot("S2", date(2026, 5, 1), date(2026, 5, 31), 200),
        snapshot("S3", date(2026, 6, 1), date(2026, 6, 30), latest_balance),
    ]
    adjustments = [
        adjustment("A1", date(2026, 6, 15), "approved", 30),
        adjustment("A2", date(2026, 5, 31), "approved", -20),
        adjustment("A3", date(2026, 5, 15), "pending", 999),
        adjustment("A4", date(2026, 5, 1), "approved", -50, "liquidation"),
        adjustment("A5", date(2026, 4, 10), "approved", 5),
    ]
    return collaborator, snapshots, adjustments


def _bank_hours_context_until(collaborator_id, snapshots, adjustments, date_to):
    """Mirror the date_to filter applied by the SQL queries of `_load_bank_hours_context`."""
    return (
        {collaborator_id: [item for item in snapshots if date_to is None or item.period_end <= date_to]},
        {collaborator_id: [item for item in adjustments if date_to is None or item.adjustment_date <= date_to]},
    )


def _patch_bank_hours_detail_dependencies(monkeypatch, snapshots_by_collaborator, adjustments_by_collaborator, *, standard_daily_minutes=420):
    from app.modules.presenze.router.helpers import bank_hours as bank_hours_helpers

    guidance_calls: list[dict] = []
    profile = SimpleNamespace(contract_kind="operaio", standard_daily_minutes=standard_daily_minutes)
    monkeypatch.setattr(bank_hours_helpers, "_load_latest_template_codes_by_collaborator", lambda *_args: {})
    monkeypatch.setattr(bank_hours_helpers, "_resolve_collaborator_contract_profile", lambda *_args, **_kwargs: (profile, "explicit"))
    monkeypatch.setattr(
        bank_hours_helpers, "_load_bank_hours_context",
        lambda *_args, **_kwargs: (snapshots_by_collaborator, adjustments_by_collaborator),
    )
    monkeypatch.setattr(bank_hours_helpers, "get_bank_hours_guidance_config", lambda _db: "guidance-config")
    monkeypatch.setattr(bank_hours_helpers, "_build_bank_hours_compensation_summary", lambda *_args, **_kwargs: "compensation")
    monkeypatch.setattr(bank_hours_helpers, "_serialize_collaborator", lambda _db, item: item)
    monkeypatch.setattr(bank_hours_helpers, "_serialize_bank_hours_snapshot", lambda item: item.label)
    monkeypatch.setattr(bank_hours_helpers, "_serialize_bank_hours_adjustments", lambda _db, items: [item.label for item in items])
    monkeypatch.setattr(
        bank_hours_helpers, "_build_bank_hours_liquidation_guidance",
        lambda **kwargs: guidance_calls.append(kwargs) or "guidance",
    )
    monkeypatch.setattr(bank_hours_helpers, "PresenzeBankHoursCollaboratorDetailResponse", lambda **kwargs: kwargs)
    return bank_hours_helpers, guidance_calls


def _bank_hours_rows_until(rows, date_to, attribute: str) -> list:
    """Mirror the SQL ``<= date_to`` filter applied by ``_load_bank_hours_context``."""
    return [row for row in rows if date_to is None or getattr(row, attribute) <= date_to]


@pytest.mark.parametrize(
    ("date_from", "date_to", "expected_snapshots", "expected_adjustments", "expected_imported", "expected_approved"),
    [
        (date(2026, 5, 1), date(2026, 5, 31), ["S2"], ["A2", "A3", "A4"], 200, -65),
        (date(2026, 5, 1), None, ["S3", "S2"], ["A1", "A2", "A3", "A4"], 300, -35),
        (None, date(2026, 5, 31), ["S2", "S1"], ["A2", "A3", "A4", "A5"], 200, -65),
        (None, None, ["S3", "S2", "S1"], ["A1", "A2", "A3", "A4", "A5"], 300, -35),
        (date(2026, 5, 2), date(2026, 5, 30), [], ["A3"], 100, -45),
        (date(2026, 7, 1), None, [], [], 300, -35),
    ],
)
def test_bank_hours_collaborator_detail_balance_follows_date_window(
    monkeypatch: pytest.MonkeyPatch, date_from, date_to, expected_snapshots, expected_adjustments,
    expected_imported, expected_approved,
) -> None:
    collaborator, snapshots, adjustments = _bank_hours_balance_fixture()
    helpers, guidance_calls = _patch_bank_hours_detail_dependencies(
        monkeypatch, *_bank_hours_context_until(collaborator.id, snapshots, adjustments, date_to)
    )

    detail = helpers._build_bank_hours_collaborator_detail(
        _QueuedDb(), collaborator, date_from=date_from, date_to=date_to
    )

    expected_effective = expected_imported + expected_approved
    assert detail["collaborator"] is collaborator
    assert detail["contract_profile_source"] == "explicit"
    assert (detail["date_from"], detail["date_to"]) == (date_from, date_to)
    assert detail["imported_balance_minutes"] == expected_imported
    assert detail["approved_adjustment_minutes"] == expected_approved
    assert detail["effective_balance_minutes"] == expected_effective
    assert detail["available_debit_minutes"] == expected_effective
    assert detail["available_debit_days"] == round(expected_effective / 420, 2)
    assert detail["snapshots"] == expected_snapshots
    assert detail["adjustments"] == expected_adjustments
    assert detail["compensation_summary"] == "compensation"
    assert detail["liquidation_guidance"] == "guidance"
    assert guidance_calls == [{
        "available_debit_minutes": expected_effective,
        "standard_daily_minutes": 420,
        "contract_profile_source": "explicit",
        "compensation_summary": "compensation",
        "guidance_config": "guidance-config",
    }]


@pytest.mark.parametrize(
    ("case", "standard_daily_minutes", "expected"),
    [
        ("no_movements", 420, (0, 0, 0, 0, 0.0, [], [])),
        ("null_latest_balance", 420, (0, -50, -50, 0, 0.0, ["S1"], ["A1"])),
        ("missing_daily_minutes", None, (250, 0, 250, 250, None, ["S1"], [])),
    ],
)
def test_bank_hours_collaborator_detail_balance_edge_cases(
    monkeypatch: pytest.MonkeyPatch, case, standard_daily_minutes, expected
) -> None:
    collaborator, _snapshots, _adjustments = _bank_hours_balance_fixture()
    snapshots_by_collaborator: dict = {}
    adjustments_by_collaborator: dict = {}
    if case == "null_latest_balance":
        snapshots_by_collaborator[collaborator.id] = [SimpleNamespace(
            label="S1", period_start=date(2026, 5, 1), period_end=date(2026, 5, 31), saldo_totale_minutes=None,
        )]
        adjustments_by_collaborator[collaborator.id] = [SimpleNamespace(
            label="A1", adjustment_date=date(2026, 5, 10), approval_status="approved", delta_minutes=-50, kind="liquidation",
        )]
    elif case == "missing_daily_minutes":
        snapshots_by_collaborator[collaborator.id] = [SimpleNamespace(
            label="S1", period_start=date(2026, 5, 1), period_end=date(2026, 5, 31), saldo_totale_minutes=250,
        )]
    helpers, guidance_calls = _patch_bank_hours_detail_dependencies(
        monkeypatch, snapshots_by_collaborator, adjustments_by_collaborator,
        standard_daily_minutes=standard_daily_minutes,
    )

    detail = helpers._build_bank_hours_collaborator_detail(
        _QueuedDb(), collaborator, date_from=date(2026, 5, 1), date_to=date(2026, 5, 31)
    )

    assert (
        detail["imported_balance_minutes"], detail["approved_adjustment_minutes"],
        detail["effective_balance_minutes"], detail["available_debit_minutes"],
        detail["available_debit_days"], detail["snapshots"], detail["adjustments"],
    ) == expected
    assert guidance_calls[0]["available_debit_minutes"] == expected[3]
    assert guidance_calls[0]["standard_daily_minutes"] == standard_daily_minutes


@pytest.mark.parametrize(
    ("date_from", "date_to", "expected_latest_start"),
    [
        (date(2026, 5, 1), date(2026, 5, 31), date(2026, 5, 1)),
        (date(2026, 5, 1), None, date(2026, 6, 1)),
        (None, date(2026, 5, 31), date(2026, 5, 1)),
        (None, None, date(2026, 6, 1)),
        (date(2026, 5, 2), date(2026, 5, 30), date(2026, 4, 1)),
    ],
)
@pytest.mark.parametrize("latest_balance", [300, None, -400])
def test_bank_hours_dashboard_and_detail_share_balance_projection(
    monkeypatch: pytest.MonkeyPatch, date_from, date_to, expected_latest_start, latest_balance
) -> None:
    collaborator, snapshots, adjustments = _bank_hours_balance_fixture(latest_balance=latest_balance)
    helpers, _guidance_calls = _patch_bank_hours_detail_dependencies(
        monkeypatch, *_bank_hours_context_until(collaborator.id, snapshots, adjustments, date_to)
    )

    dashboard = helpers._build_bank_hours_dashboard(
        _QueuedDb([collaborator]), date_from=date_from, date_to=date_to, q=None
    )
    detail = helpers._build_bank_hours_collaborator_detail(
        _QueuedDb(), collaborator, date_from=date_from, date_to=date_to
    )

    [item] = dashboard.items
    assert (
        item.imported_balance_minutes, item.approved_adjustment_minutes, item.effective_balance_minutes,
        item.available_debit_minutes, item.available_debit_days,
    ) == (
        detail["imported_balance_minutes"], detail["approved_adjustment_minutes"],
        detail["effective_balance_minutes"], detail["available_debit_minutes"], detail["available_debit_days"],
    )
    assert item.manual_adjustment_count == len(detail["adjustments"])
    assert item.latest_snapshot_period_start == expected_latest_start
    assert item.imported_prev_balance_minutes == 1
    assert item.imported_accrued_minutes == 2 * len(detail["snapshots"])
    assert item.imported_used_minutes == 3 * len(detail["snapshots"])
    assert item.liquidation_minutes_total == 50


@pytest.mark.parametrize(
    ("date_from", "date_to", "expected"),
    [
        (date(2026, 5, 1), date(2026, 5, 31), (-40, 1, 4, 40, date(2026, 5, 31), "pending")),
        (date(2026, 5, 1), None, (-50, 2, 6, 50, date(2026, 6, 15), "approved")),
        (None, date(2026, 5, 31), (-40, 2, 5, 40, date(2026, 5, 31), "pending")),
        (None, None, (-50, 3, 7, 50, date(2026, 6, 15), "approved")),
        (date(2026, 5, 2), date(2026, 5, 30), (-30, 0, 2, 30, date(2026, 5, 20), "rejected")),
        (date(2026, 7, 1), None, (-50, 0, 0, 50, None, None)),
    ],
)
def test_bank_hours_dashboard_adjustment_fields_follow_date_window(
    monkeypatch: pytest.MonkeyPatch, date_from, date_to, expected
) -> None:
    collaborator, snapshots, _adjustments = _bank_hours_balance_fixture()

    def adjustment(when: date, status: str, delta: int, kind: str = "correction") -> SimpleNamespace:
        return SimpleNamespace(adjustment_date=when, approval_status=status, delta_minutes=delta, kind=kind)

    adjustments = [
        adjustment(date(2026, 6, 15), "approved", -10, "liquidation"),
        adjustment(date(2026, 6, 10), "pending", 7),
        adjustment(date(2026, 5, 31), "pending", 5),
        adjustment(date(2026, 5, 31), "approved", -10, "liquidation"),
        adjustment(date(2026, 5, 20), "rejected", 100, "liquidation"),
        adjustment(date(2026, 5, 15), "approved", -30, "liquidation"),
        adjustment(date(2026, 4, 20), "pending", 3),
    ]
    snapshots = _bank_hours_rows_until(snapshots, date_to, "period_end")
    adjustments = _bank_hours_rows_until(adjustments, date_to, "adjustment_date")
    helpers, _guidance_calls = _patch_bank_hours_detail_dependencies(
        monkeypatch, {collaborator.id: snapshots}, {collaborator.id: adjustments}
    )

    dashboard = helpers._build_bank_hours_dashboard(
        _QueuedDb([collaborator]), date_from=date_from, date_to=date_to, q=None
    )

    [item] = dashboard.items
    assert (
        item.approved_adjustment_minutes, item.pending_adjustment_count, item.manual_adjustment_count,
        item.liquidation_minutes_total, item.last_adjustment_date, item.last_adjustment_status,
    ) == expected
    assert item.effective_balance_minutes == snapshots[-1].saldo_totale_minutes + expected[0]
    assert dashboard.approved_adjustment_total_minutes == expected[0]
    assert dashboard.pending_adjustments_total == expected[1]
    assert dashboard.liquidation_total_minutes == expected[3]


@pytest.mark.parametrize(
    ("date_from", "date_to", "expected_snapshot", "expected_scoped", "expected_adjustments"),
    [
        (date(2026, 5, 1), date(2026, 5, 31), (12, 200, date(2026, 5, 1), date(2026, 5, 31)), (2, 3), (-40, 1, 4, 40, date(2026, 5, 31), "pending")),
        (date(2026, 5, 1), None, (13, 300, date(2026, 6, 1), date(2026, 6, 30)), (4, 6), (-50, 2, 6, 50, date(2026, 6, 15), "approved")),
        (None, date(2026, 5, 31), (12, 200, date(2026, 5, 1), date(2026, 5, 31)), (4, 6), (-40, 2, 5, 40, date(2026, 5, 31), "pending")),
        (None, None, (13, 300, date(2026, 6, 1), date(2026, 6, 30)), (6, 9), (-50, 3, 7, 50, date(2026, 6, 15), "approved")),
        (date(2026, 5, 2), date(2026, 5, 30), (11, 100, date(2026, 4, 1), date(2026, 4, 30)), (0, 0), (-30, 0, 2, 30, date(2026, 5, 20), "rejected")),
        (date(2026, 7, 1), None, (13, 300, date(2026, 6, 1), date(2026, 6, 30)), (0, 0), (-50, 0, 0, 50, None, None)),
    ],
)
def test_bank_hours_dashboard_real_loader_scopes_rows_until_date_to(
    date_from, date_to, expected_snapshot, expected_scoped, expected_adjustments
) -> None:
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    Base.metadata.create_all(
        bind=engine,
        tables=[
            ApplicationUser.__table__,
            PresenzeCollaborator.__table__,
            PresenzeScheduleTemplate.__table__,
            PresenzeCollaboratorScheduleAssignment.__table__,
            PresenzeImportJob.__table__,
            PresenzeEventSummary.__table__,
            PresenzeBankHoursAdjustment.__table__,
        ],
    )

    with SessionLocal() as db:
        collaborator = PresenzeCollaborator(
            employee_code="1854", company_code="53", name="Collaboratore", contract_kind="operaio", standard_daily_minutes=420,
        )
        db.add(collaborator)
        db.flush()
        for prev, start, end, balance in (
            (11, date(2026, 4, 1), date(2026, 4, 30), 100),
            (12, date(2026, 5, 1), date(2026, 5, 31), 200),
            (13, date(2026, 6, 1), date(2026, 6, 30), 300),
        ):
            db.add(PresenzeEventSummary(
                collaborator_id=collaborator.id, period_start=start, period_end=end, description="Banca ore CBO",
                residuo_prec_minutes=prev, spettante_minutes=2, fruito_minutes=3, saldo_totale_minutes=balance,
            ))
        for offset, (when, status, delta, kind) in enumerate((
            (date(2026, 6, 15), "approved", -10, "liquidation"),
            (date(2026, 6, 10), "pending", 7, "correction"),
            (date(2026, 5, 31), "pending", 5, "correction"),
            (date(2026, 5, 31), "approved", -10, "liquidation"),
            (date(2026, 5, 20), "rejected", 100, "liquidation"),
            (date(2026, 5, 15), "approved", -30, "liquidation"),
            (date(2026, 4, 20), "pending", 3, "correction"),
        )):
            db.add(PresenzeBankHoursAdjustment(
                collaborator_id=collaborator.id, adjustment_date=when, approval_status=status, delta_minutes=delta,
                kind=kind, reason="sintetico", created_at=datetime(2026, 7, 1, 12, 0, 59 - offset, tzinfo=UTC),
            ))
        db.commit()

        dashboard = router._build_bank_hours_dashboard(db, date_from=date_from, date_to=date_to, q=None)

    [item] = dashboard.items
    imported_balance = expected_snapshot[1]
    approved, pending, _manual, liquidation, _last_date, _last_status = expected_adjustments
    effective = imported_balance + approved
    assert (
        item.imported_prev_balance_minutes, item.imported_balance_minutes,
        item.latest_snapshot_period_start, item.latest_snapshot_period_end,
    ) == expected_snapshot
    assert (item.imported_accrued_minutes, item.imported_used_minutes) == expected_scoped
    assert (
        item.approved_adjustment_minutes, item.pending_adjustment_count, item.manual_adjustment_count,
        item.liquidation_minutes_total, item.last_adjustment_date, item.last_adjustment_status,
    ) == expected_adjustments
    assert (item.effective_balance_minutes, item.available_debit_minutes, item.available_debit_days) == (
        effective, effective, round(effective / 420, 2),
    )
    assert (item.contract_kind, item.standard_daily_minutes, item.contract_profile_source) == ("operaio", 420, "explicit")
    assert (
        dashboard.collaborators_total, dashboard.imported_balance_total_minutes, dashboard.approved_adjustment_total_minutes,
        dashboard.effective_balance_total_minutes, dashboard.liquidation_total_minutes,
        dashboard.pending_adjustments_total, dashboard.negative_balance_total,
    ) == (1, imported_balance, approved, effective, liquidation, pending, 0)


class _StatementRecordingDb(_QueuedDb):
    def __init__(self, *row_sets):
        super().__init__(*row_sets)
        self.statements = []

    def execute(self, statement):
        compiled = statement.compile()
        self.statements.append((str(compiled), dict(compiled.params)))
        return super().execute(statement)


def test_recovery_dashboard_query_shape_totals_and_ordering(monkeypatch: pytest.MonkeyPatch) -> None:
    empty_db = _StatementRecordingDb([])
    empty = router._build_recovery_dashboard(empty_db, date_from=date(2026, 5, 1), date_to=None, q=" x ")
    assert len(empty_db.statements) == 1
    assert empty_db.statements[0][1] == {"name_1": "%x%", "employee_code_1": "%x%", "company_code_1": "%x%"}
    assert (empty.collaborators_total, empty.negative_balance_total, empty.items) == (0, 0, [])

    ids = [uuid.uuid4() for _ in range(3)]
    collaborators = [
        SimpleNamespace(id=ids[0], employee_code="1", name="Beta", company_code="53", application_user_id=7),
        SimpleNamespace(id=ids[1], employee_code="2", name="Alfa", company_code="53", application_user_id=None),
        SimpleNamespace(id=ids[2], employee_code="3", name="Gamma", company_code="53", application_user_id=None),
    ]
    records = [
        SimpleNamespace(id=uuid.uuid4(), collaborator_id=ids[0], work_date=date(2026, 5, 2), validation_status="validated"),
        SimpleNamespace(id=uuid.uuid4(), collaborator_id=ids[0], work_date=date(2026, 5, 3), validation_status="pending"),
    ]
    adjustments = [
        SimpleNamespace(collaborator_id=ids[1], approval_status="approved", delta_days=-3, adjustment_date=date(2026, 5, 9)),
        SimpleNamespace(collaborator_id=ids[2], approval_status="approved", delta_days=-1, adjustment_date=date(2026, 5, 8)),
    ]
    monkeypatch.setattr(
        router,
        "_build_classification_map",
        lambda *_args, **_kwargs: {records[0].id: SimpleNamespace(grants_recovery_day=True)},
    )
    monkeypatch.setattr(router, "_record_uses_recovery_day", lambda record: record is records[1])
    db = _StatementRecordingDb(collaborators, records, adjustments)
    result = router._build_recovery_dashboard(db, date_from=date(2026, 5, 1), date_to=date(2026, 5, 31), q=None)

    assert len(db.statements) == 3
    record_sql, record_params = db.statements[1]
    adjustment_sql, adjustment_params = db.statements[2]
    assert "presenze_daily_records.collaborator_id IN" in record_sql
    assert "presenze_daily_records.work_date >= :work_date_1 AND presenze_daily_records.work_date <= :work_date_2" in record_sql
    assert record_sql.endswith("ORDER BY presenze_daily_records.work_date ASC")
    assert (record_params["work_date_1"], record_params["work_date_2"]) == (date(2026, 5, 1), date(2026, 5, 31))
    assert record_params["collaborator_id_1"] == ids
    assert "adjustment_date >= :adjustment_date_1 AND presenze_recovery_adjustments.adjustment_date <= :adjustment_date_2" in adjustment_sql
    assert adjustment_sql.endswith("ORDER BY presenze_recovery_adjustments.adjustment_date DESC")
    assert (adjustment_params["adjustment_date_1"], adjustment_params["adjustment_date_2"]) == (
        date(2026, 5, 1),
        date(2026, 5, 31),
    )
    assert [item.collaborator_name for item in result.items] == ["Beta", "Alfa", "Gamma"]
    assert [item.balance_days for item in result.items] == [0, -3, -1]
    assert (result.items[0].matured_days, result.items[0].used_days, result.items[0].pending_validation_count) == (1, 1, 1)
    assert (result.items[0].last_matured_date, result.items[0].last_used_date) == (date(2026, 5, 2), date(2026, 5, 3))
    assert (result.items[1].matured_days, result.items[1].last_matured_date) == (0, None)
    assert (
        result.collaborators_total,
        result.matured_days_total,
        result.used_days_total,
        result.manual_delta_days_total,
        result.balance_days_total,
        result.pending_validation_total,
        result.negative_balance_total,
    ) == (3, 1, 1, -4, -4, 1, 2)
