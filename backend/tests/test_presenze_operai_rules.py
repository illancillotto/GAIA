from __future__ import annotations

import uuid
from datetime import date, time

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.modules.presenze.models import (
    PresenzeCollaborator,
    PresenzeCollaboratorScheduleAssignment,
    PresenzeDailyPunch,
    PresenzeDailyRecord,
    PresenzeOperaiRuleConfig,
    PresenzeScheduleRule,
    PresenzeScheduleTemplate,
)
from app.modules.presenze.router import _build_classification_map, _build_operational_quality_map
from app.modules.presenze.services.operai_rules import (
    DEFAULT_MPE_REVIEW_THRESHOLD_MINUTES,
    OperaiRuleConfig,
    covered_operai_absence_minutes,
    default_operai_rule_configs,
    ensure_operai_rule_configs,
    load_operai_rule_configs,
    normalize_operai_group,
    resolve_operai_rule,
    resolve_operai_schedule_code,
    saturday_ordinal_in_month,
    serialize_default_operai_rule_payloads,
)
from app.modules.presenze.services.operational_quality import build_non_operai_operational_quality

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)


def _db_session() -> Session:
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    return TestingSessionLocal()


def test_default_operai_rule_configs_cover_agrario_and_catasto_groups() -> None:
    configs = default_operai_rule_configs()

    assert len(configs) == 2
    assert configs[0].operai_group == "agrario"
    assert configs[0].saturday_week_ordinals == (1, 3)
    assert configs[0].saturday_expected_minutes == 390
    assert configs[0].mpe_review_threshold_minutes == DEFAULT_MPE_REVIEW_THRESHOLD_MINUTES
    assert configs[1].operai_group == "catasto_magazzino"
    assert configs[1].saturday_week_ordinals == ()
    assert configs[1].saturday_expected_minutes == 360
    assert configs[1].mpe_review_threshold_minutes == DEFAULT_MPE_REVIEW_THRESHOLD_MINUTES


def test_resolve_operai_rule_uses_group_specific_saturday_configuration() -> None:
    configs = default_operai_rule_configs()
    agrario = PresenzeCollaborator(id=uuid.uuid4(), employee_code="1", name="Agrario", contract_kind="operaio", operai_group="agrario")
    catasto = PresenzeCollaborator(id=uuid.uuid4(), employee_code="2", name="Catasto", contract_kind="operaio", operai_group="catasto_magazzino")

    first_saturday = PresenzeDailyRecord(id=uuid.uuid4(), collaborator_id=agrario.id, work_date=date(2026, 6, 6), schedule_code="OPESAB")
    first_saturday_catasto = PresenzeDailyRecord(id=uuid.uuid4(), collaborator_id=catasto.id, work_date=date(2026, 6, 6), schedule_code="OPESAB")

    agrario_rule = resolve_operai_rule(agrario, first_saturday, configs)
    catasto_rule = resolve_operai_rule(catasto, first_saturday_catasto, configs)

    assert saturday_ordinal_in_month(first_saturday.work_date) == 1
    assert saturday_ordinal_in_month(first_saturday_catasto.work_date) == 1
    assert agrario_rule is not None
    assert agrario_rule.expected_minutes == 390
    assert agrario_rule.saturday_is_scheduled is True
    assert catasto_rule is not None
    assert catasto_rule.expected_minutes == 360
    assert catasto_rule.saturday_is_scheduled is True


def test_resolve_operai_rule_marks_unscheduled_saturday_with_zero_expected_minutes() -> None:
    configs = default_operai_rule_configs()
    agrario = PresenzeCollaborator(id=uuid.uuid4(), employee_code="1", name="Agrario", contract_kind="operaio", operai_group="agrario")
    second_saturday = PresenzeDailyRecord(id=uuid.uuid4(), collaborator_id=agrario.id, work_date=date(2026, 6, 13), schedule_code="OPESAB")
    catasto = PresenzeCollaborator(id=uuid.uuid4(), employee_code="2", name="Catasto", contract_kind="operaio", operai_group="catasto_magazzino")
    second_saturday_catasto = PresenzeDailyRecord(id=uuid.uuid4(), collaborator_id=catasto.id, work_date=date(2026, 6, 13), schedule_code="OPESAB")

    resolved = resolve_operai_rule(agrario, second_saturday, configs)
    resolved_catasto = resolve_operai_rule(catasto, second_saturday_catasto, configs)

    assert resolved is not None
    assert resolved.expected_minutes == 0
    assert resolved.saturday_is_scheduled is False
    assert resolved_catasto is not None
    assert resolved_catasto.expected_minutes == 360
    assert resolved_catasto.saturday_is_scheduled is True


def test_covered_operai_absence_minutes_counts_only_allowed_causes() -> None:
    configs = default_operai_rule_configs()
    agrario = PresenzeCollaborator(id=uuid.uuid4(), employee_code="1", name="Agrario", contract_kind="operaio", operai_group="agrario")
    ferie_record = PresenzeDailyRecord(
        id=uuid.uuid4(),
        collaborator_id=agrario.id,
        work_date=date(2026, 6, 6),
        schedule_code="OPESAB",
        resolved_absence_cause="ferie",
        absence_minutes=390,
        justified_minutes=10,
    )
    malattia_record = PresenzeDailyRecord(
        id=uuid.uuid4(),
        collaborator_id=agrario.id,
        work_date=date(2026, 6, 6),
        schedule_code="OPESAB",
        resolved_absence_cause="malattia",
        absence_minutes=390,
    )

    ferie_rule = resolve_operai_rule(agrario, ferie_record, configs)
    malattia_rule = resolve_operai_rule(agrario, malattia_record, configs)

    assert covered_operai_absence_minutes(ferie_record, ferie_rule) == 390
    assert covered_operai_absence_minutes(malattia_record, malattia_rule) == 0


def test_operai_rule_helpers_cover_normalization_and_payload_serialization() -> None:
    payloads = serialize_default_operai_rule_payloads()

    assert normalize_operai_group(" AGRARIO ") == "agrario"
    assert normalize_operai_group(None) is None
    assert normalize_operai_group("   ") is None
    assert normalize_operai_group("non_valido") is None
    assert payloads[0]["weekday_schedule_codes"] == ["OPE0714", "OPE0736", "OPE0613", "OP_5.3_12.3"]
    assert payloads[1]["saturday_week_ordinals"] == []


def test_resolve_operai_schedule_code_reads_detail_when_explicit_schedule_is_missing() -> None:
    record = PresenzeDailyRecord(
        id=uuid.uuid4(),
        collaborator_id=uuid.uuid4(),
        work_date=date(2026, 6, 8),
        raw_payload_json={"detail_programmed_schedule": "OP_5.3_12.3 - Operai estate"},
    )

    assert resolve_operai_schedule_code(record) == "OP_5.3_12.3"


def test_operai_rule_configs_persist_defaults_and_reload_normalized_values() -> None:
    db = _db_session()
    try:
        created = ensure_operai_rule_configs(db)
        db.commit()

        assert [item.code for item in created] == [
            "OPERAI_AGRARIO_1E3SAB",
            "OPERAI_CATASTO_MAGAZZINO_ALTERNATI",
        ]

        created[0].weekday_schedule_codes = [" ope0714 ", "ope0736", "ope0613", "", "OP_5.3_12.3"]
        created[0].saturday_schedule_codes = [" opesab ", "OSAB5.3_12.3", ""]
        created[0].saturday_week_ordinals = [0, 3, 3, 6, 1]
        created[0].allowed_absence_causes = [" FERIE ", "permesso", "ferie", " "]
        created[0].operai_group = " AGRARIO "
        db.commit()

        loaded = load_operai_rule_configs(db)

        assert len(loaded) == 2
        assert loaded[0].weekday_schedule_codes == ("OPE0714", "OPE0736", "OPE0613", "OP_5.3_12.3")
        assert loaded[0].saturday_schedule_codes == ("OPESAB", "OSAB5.3_12.3")
        assert loaded[0].saturday_week_ordinals == (1, 3)
        assert loaded[0].allowed_absence_causes == ("ferie", "permesso")
        assert loaded[0].operai_group == "agrario"

        second_pass = ensure_operai_rule_configs(db)
        assert len(second_pass) == 2
    finally:
        db.close()


@pytest.mark.parametrize("previous_threshold", [120, 180])
def test_ensure_operai_rule_configs_upgrades_legacy_default_mpe_threshold(previous_threshold: int) -> None:
    db = _db_session()
    try:
        created = ensure_operai_rule_configs(db)
        created[0].mpe_review_threshold_minutes = previous_threshold
        db.commit()

        second_pass = ensure_operai_rule_configs(db)
        db.commit()

        assert second_pass[0].mpe_review_threshold_minutes == DEFAULT_MPE_REVIEW_THRESHOLD_MINUTES
    finally:
        db.close()


def test_ensure_operai_rule_configs_leaves_custom_rules_unchanged() -> None:
    db = _db_session()
    try:
        db.add(
            PresenzeOperaiRuleConfig(
                code="OPERAI_CUSTOM",
                label="Regola custom",
                operai_group=None,
                weekday_schedule_codes=["OPE0714"],
                saturday_schedule_codes=["OPESAB"],
                saturday_week_ordinals=[1],
                weekday_expected_minutes=420,
                saturday_expected_minutes=420,
                missing_tolerance_minutes=5,
                mpe_review_threshold_minutes=120,
                allowed_absence_causes=["ferie"],
                is_active=True,
            )
        )
        db.commit()

        ensure_operai_rule_configs(db)
        db.commit()

        custom = db.query(PresenzeOperaiRuleConfig).filter(PresenzeOperaiRuleConfig.code == "OPERAI_CUSTOM").one()
        assert custom.mpe_review_threshold_minutes == 120
    finally:
        db.close()


def test_load_operai_rule_configs_falls_back_to_defaults_without_rows() -> None:
    db = _db_session()
    try:
        loaded = load_operai_rule_configs(db)
        assert loaded == default_operai_rule_configs()
    finally:
        db.close()


def test_resolve_operai_rule_covers_non_operai_missing_schedule_and_legacy_fallback() -> None:
    operaio = PresenzeCollaborator(id=uuid.uuid4(), employee_code="1", name="Operaio", contract_kind="operaio")
    impiegato = PresenzeCollaborator(id=uuid.uuid4(), employee_code="2", name="Impiegato", contract_kind="impiegato")

    missing_schedule = PresenzeDailyRecord(id=uuid.uuid4(), collaborator_id=operaio.id, work_date=date(2026, 6, 8))
    weekday = PresenzeDailyRecord(id=uuid.uuid4(), collaborator_id=operaio.id, work_date=date(2026, 6, 8), schedule_code="OPE0714")
    ope0613 = PresenzeDailyRecord(id=uuid.uuid4(), collaborator_id=operaio.id, work_date=date(2026, 6, 10), schedule_code="OPE0613")
    saturday = PresenzeDailyRecord(id=uuid.uuid4(), collaborator_id=operaio.id, work_date=date(2026, 6, 27), schedule_code="OSAB5.3_12.3")
    invalid_group = PresenzeCollaborator(
        id=uuid.uuid4(),
        employee_code="3",
        name="Operaio Altro",
        contract_kind="operaio",
        operai_group="gruppo_non_supportato",
    )

    assert resolve_operai_rule(None, weekday) is None
    assert resolve_operai_rule(impiegato, weekday) is None
    assert resolve_operai_rule(operaio, missing_schedule) is None

    weekday_fallback = resolve_operai_rule(operaio, weekday)
    ope0613_fallback = resolve_operai_rule(operaio, ope0613)
    saturday_fallback = resolve_operai_rule(invalid_group, saturday)

    assert weekday_fallback is not None
    assert weekday_fallback.rule.code == "OPERAI_LEGACY_FALLBACK"
    assert weekday_fallback.expected_minutes == 420
    assert weekday_fallback.saturday_is_scheduled is False
    assert ope0613_fallback is not None
    assert ope0613_fallback.rule.code == "OPERAI_LEGACY_FALLBACK"
    assert ope0613_fallback.expected_minutes == 420
    assert saturday_fallback is not None
    assert saturday_fallback.rule.code == "OPERAI_LEGACY_FALLBACK"
    assert saturday_fallback.expected_minutes == 420
    assert saturday_fallback.saturday_is_scheduled is True


def test_resolve_operai_rule_uses_weekday_codes_from_active_configs() -> None:
    configs = default_operai_rule_configs()
    agrario = PresenzeCollaborator(
        id=uuid.uuid4(),
        employee_code="1",
        name="Agrario",
        contract_kind="operaio",
        operai_group="agrario",
    )
    weekday = PresenzeDailyRecord(
        id=uuid.uuid4(),
        collaborator_id=agrario.id,
        work_date=date(2026, 6, 8),
        schedule_code="OP_5.3_12.3",
    )
    other_schedule = PresenzeDailyRecord(
        id=uuid.uuid4(),
        collaborator_id=agrario.id,
        work_date=date(2026, 6, 8),
        schedule_code="ALTRO",
    )

    resolved = resolve_operai_rule(agrario, weekday, configs)
    resolved_ope0736 = resolve_operai_rule(
        agrario,
        PresenzeDailyRecord(
            id=uuid.uuid4(),
            collaborator_id=agrario.id,
            work_date=date(2026, 6, 10),
            schedule_code="OPE0736",
        ),
        configs,
    )
    resolved_ope0613 = resolve_operai_rule(
        agrario,
        PresenzeDailyRecord(
            id=uuid.uuid4(),
            collaborator_id=agrario.id,
            work_date=date(2026, 6, 10),
            schedule_code="OPE0613",
        ),
        configs,
    )

    assert resolved is not None
    assert resolved.rule.code == "OPERAI_AGRARIO_1E3SAB"
    assert resolved.expected_minutes == 420
    assert resolved.saturday_is_scheduled is False
    assert resolved_ope0736 is not None
    assert resolved_ope0736.rule.code == "OPERAI_AGRARIO_1E3SAB"
    assert resolved_ope0736.expected_minutes == 420
    assert resolved_ope0613 is not None
    assert resolved_ope0613.rule.code == "OPERAI_AGRARIO_1E3SAB"
    assert resolved_ope0613.expected_minutes == 420
    assert resolve_operai_rule(agrario, other_schedule, configs) is None


def test_covered_operai_absence_minutes_returns_zero_without_resolved_rule() -> None:
    record = PresenzeDailyRecord(
        id=uuid.uuid4(),
        collaborator_id=uuid.uuid4(),
        work_date=date(2026, 6, 8),
        schedule_code="OPE0714",
        resolved_absence_cause="ferie",
        absence_minutes=120,
    )

    assert covered_operai_absence_minutes(record, None) == 0


def test_operational_quality_map_uses_monthly_catasto_saturday_coverage() -> None:
    db = _db_session()
    try:
        collaborator = PresenzeCollaborator(
            id=uuid.uuid4(),
            employee_code="165",
            company_code="53",
            name="MURRU FABRIZIO",
            contract_kind="operaio",
            operai_group="catasto_magazzino",
        )
        db.add(collaborator)
        records = [
            PresenzeDailyRecord(
                id=uuid.uuid4(),
                collaborator_id=collaborator.id,
                work_date=work_date,
                schedule_code="OSAB5.3_12.3",
                raw_payload_json={"detail_anomalies": [{"anomaliagiornata": "OREM-Ore mancanti"}]},
            )
            for work_date in (date(2026, 6, 6), date(2026, 6, 13), date(2026, 6, 20), date(2026, 6, 27))
        ]
        db.add_all(records)
        db.add_all(
            [
                PresenzeDailyPunch(daily_record_id=records[1].id, sequence=1, entry_time=time(5, 15), exit_time=time(11, 35)),
                PresenzeDailyPunch(daily_record_id=records[3].id, sequence=1, entry_time=time(5, 18), exit_time=time(13, 4)),
            ]
        )
        db.commit()

        qualities = _build_operational_quality_map(db, records)

        assert qualities[records[0].id].expected_minutes == 0
        assert qualities[records[0].id].status == "ok"
        assert qualities[records[2].id].expected_minutes == 0
        assert qualities[records[2].id].status == "ok"
        assert qualities[records[1].id].expected_minutes == 360
        assert qualities[records[3].id].expected_minutes == 360
    finally:
        db.close()


def test_operational_quality_map_marks_impiegato_authorized_complete_punch_day_as_ok() -> None:
    db = _db_session()
    try:
        collaborator = PresenzeCollaborator(
            id=uuid.uuid4(),
            employee_code="2176",
            company_code="53",
            name="SCANU SIMONE",
            contract_kind="impiegato",
        )
        template = PresenzeScheduleTemplate(
            code="IMP1_STD",
            label="Impiegati standard",
            company_code="53",
            is_active=True,
        )
        db.add_all([collaborator, template])
        db.flush()
        db.add(
            PresenzeScheduleRule(
                template_id=template.id,
                label="Mercoledi 07:35-14:00",
                weekday=2,
                recurrence_kind="weekly",
                start_time=time(7, 35),
                end_time=time(14, 0),
                ordinary_label="IMP1",
                sort_order=0,
            )
        )
        db.add(
            PresenzeCollaboratorScheduleAssignment(
                collaborator_id=collaborator.id,
                template_id=template.id,
            )
        )
        record = PresenzeDailyRecord(
            id=uuid.uuid4(),
            collaborator_id=collaborator.id,
            work_date=date(2026, 7, 1),
            schedule_code="IMP1",
            ordinary_minutes=385,
            request_status="ACC",
            request_description="Inserimento - 06:30 E",
            raw_payload_json={
                "detail_status": "Giornata anomala",
                "detail_anomalies": [
                    {"anomaliagiornata": "OREM-Ore mancanti"},
                    {"anomaliagiornata": "TMBE-Manca timbratura di entrata"},
                ],
            },
        )
        db.add(record)
        db.add(
            PresenzeDailyPunch(
                daily_record_id=record.id,
                sequence=1,
                entry_time=time(6, 30),
                exit_time=time(18, 30),
            )
        )
        db.commit()

        classifications = _build_classification_map(db, [record])
        qualities = _build_operational_quality_map(db, [record], classifications=classifications)

        assert classifications[record.id].ordinary_minutes == 385
        assert qualities[record.id].status == "ok"
        assert qualities[record.id].worked_minutes == 720
        assert qualities[record.id].expected_minutes == 385
        assert qualities[record.id].mpe_minutes == 335
        assert "Richiesta INAZ accolta dal caposettore" in qualities[record.id].notes
    finally:
        db.close()


def test_build_non_operai_operational_quality_returns_unknown_for_missing_or_operaio_collaborator() -> None:
    record = PresenzeDailyRecord(
        id=uuid.uuid4(),
        collaborator_id=uuid.uuid4(),
        work_date=date(2026, 7, 1),
        schedule_code="IMP1",
    )
    operaio = PresenzeCollaborator(
        id=uuid.uuid4(),
        employee_code="10",
        name="Operaio",
        contract_kind="operaio",
    )

    assert build_non_operai_operational_quality(None, record, []).status == "unknown"
    assert build_non_operai_operational_quality(operaio, record, []).status == "unknown"


def test_build_non_operai_operational_quality_keeps_unknown_without_authorized_resolution() -> None:
    collaborator = PresenzeCollaborator(
        id=uuid.uuid4(),
        employee_code="20",
        name="Impiegato",
        contract_kind="impiegato",
    )
    record = PresenzeDailyRecord(
        id=uuid.uuid4(),
        collaborator_id=collaborator.id,
        work_date=date(2026, 7, 2),
        schedule_code="IMP1",
        raw_payload_json={"detail_anomalies": [{"anomaliagiornata": "TMBE-Manca timbratura di entrata"}]},
    )
    quality = build_non_operai_operational_quality(
        collaborator,
        record,
        [],
        classification=type("Classification", (), {"ordinary_minutes": 385, "extra_minutes": None, "source": "detail"})(),
    )

    assert quality.status == "unknown"
    assert quality.expected_minutes == 385


def test_build_non_operai_operational_quality_uses_teo_minutes_when_detail_hides_ordinary() -> None:
    collaborator = PresenzeCollaborator(
        id=uuid.uuid4(),
        employee_code="2176",
        name="SCANU SIMONE",
        contract_kind="impiegato",
    )
    record = PresenzeDailyRecord(
        id=uuid.uuid4(),
        collaborator_id=collaborator.id,
        work_date=date(2026, 7, 1),
        schedule_code="IMP1",
        teo_minutes=385,
        request_status="ACC",
        raw_payload_json={"detail_anomalies": [{"anomaliagiornata": "OREM-Ore mancanti"}]},
    )
    quality = build_non_operai_operational_quality(
        collaborator,
        record,
        [PresenzeDailyPunch(daily_record_id=record.id, sequence=1, entry_time=time(6, 30), exit_time=time(18, 30))],
        classification=type("Classification", (), {"ordinary_minutes": None, "extra_minutes": None, "source": "detail"})(),
    )

    assert quality.status == "ok"
    assert quality.expected_minutes == 385
    assert quality.mpe_minutes == 335


def _custom_rule(
    code: str, group: str | None, weekday: tuple[str, ...], saturday: tuple[str, ...] = ()
) -> OperaiRuleConfig:
    return OperaiRuleConfig(
        code=code,
        label=code,
        operai_group=group,
        weekday_schedule_codes=weekday,
        saturday_schedule_codes=saturday,
        saturday_week_ordinals=(1, 2, 3, 4, 5),
        weekday_expected_minutes=420,
        saturday_expected_minutes=360,
        missing_tolerance_minutes=5,
        mpe_review_threshold_minutes=DEFAULT_MPE_REVIEW_THRESHOLD_MINUTES,
        allowed_absence_causes=("ferie",),
    )


@pytest.mark.parametrize(
    ("group", "schedule_code", "work_date", "expected_rule"),
    [
        ("agrario", "X1", date(2026, 6, 8), "AGRARIO"),
        ("agrario", "X2", date(2026, 6, 8), "ANY"),
        ("catasto_magazzino", "X2", date(2026, 6, 8), "CATASTO"),
        ("catasto_magazzino", "X1", date(2026, 6, 8), "ANY"),
        (None, "X1", date(2026, 6, 8), "ANY"),
        (None, "X2", date(2026, 6, 8), "ANY"),
        ("agrario", "XS", date(2026, 6, 8), None),
        ("agrario", "XS", date(2026, 6, 6), "AGRARIO"),
        (None, "XS", date(2026, 6, 6), None),
        ("catasto_magazzino", "OPSABE", date(2026, 6, 6), "CATASTO"),
        ("catasto_magazzino", "OPSABE", date(2026, 6, 8), None),
        ("agrario", "ZZZ", date(2026, 6, 6), None),
    ],
)
def test_resolve_operai_rule_matches_first_config_allowed_for_group(
    group: str | None, schedule_code: str, work_date: date, expected_rule: str | None
) -> None:
    configs = (
        _custom_rule("CATASTO", "catasto_magazzino", ("X2",), ("OPESAB",)),
        _custom_rule("AGRARIO", "agrario", ("X1",), ("XS",)),
        _custom_rule("ANY", None, ("X1", "X2")),
    )
    collaborator = PresenzeCollaborator(
        id=uuid.uuid4(),
        employee_code="9",
        name="Custom",
        contract_kind="operaio",
        operai_group=group,
    )
    record = PresenzeDailyRecord(
        id=uuid.uuid4(),
        collaborator_id=collaborator.id,
        work_date=work_date,
        schedule_code=schedule_code,
    )

    resolved = resolve_operai_rule(collaborator, record, configs)

    assert (resolved.rule.code if resolved is not None else None) == expected_rule
