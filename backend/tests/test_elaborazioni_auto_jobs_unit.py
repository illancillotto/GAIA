from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime
from types import SimpleNamespace

import pytest

from app.services import elaborazioni_auto_jobs as auto_jobs


@dataclass
class FakeRow:
    enabled: bool
    updated_at: datetime | None = None
    updated_by_user_id: int | None = None


class FakeDb:
    def __init__(self, *, row: FakeRow | None = None, anpr_config=None) -> None:
        self.row = row
        self.anpr_config = anpr_config
        self.added: list[object] = []
        self.committed = False
        self.refreshed = False

    def scalar(self, statement):
        return self.row

    def add(self, value: object) -> None:
        self.added.append(value)
        if isinstance(value, FakeRow):
            self.row = value
        if hasattr(value, "job_enabled"):
            self.anpr_config = value

    def commit(self) -> None:
        self.committed = True

    def refresh(self, row: FakeRow) -> None:
        self.refreshed = True

    def get(self, model, primary_key):
        return self.anpr_config


def test_get_and_set_auto_job_toggle_state_cover_create_and_update() -> None:
    db = FakeDb(row=None)

    state = auto_jobs.get_auto_job_toggle_state(db, "job", default_enabled=True)
    assert state.enabled is True

    existing_row = FakeRow(enabled=False, updated_at=datetime.now(UTC), updated_by_user_id=11)
    existing_state = auto_jobs.get_auto_job_toggle_state(FakeDb(row=existing_row), "job", default_enabled=True)
    assert existing_state.enabled is False
    assert existing_state.updated_by_user_id == 11

    created = auto_jobs.set_auto_job_toggle_state(db, "job", enabled=False, updated_by_user_id=99)
    assert created.enabled is False
    assert db.committed is True
    assert db.refreshed is True
    assert len(db.added) == 1

    db_existing = FakeDb(row=FakeRow(enabled=False, updated_at=datetime.now(UTC), updated_by_user_id=1))
    updated = auto_jobs.set_auto_job_toggle_state(db_existing, "job", enabled=True, updated_by_user_id=7)
    assert updated.enabled is True
    assert db_existing.row is not None
    assert db_existing.row.updated_by_user_id == 7


def test_is_enabled_helpers_delegate_to_toggle_state(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.settings.visure_nas_router_enabled", False)
    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.settings.wc_sync_daily_enabled", True)
    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.settings.wc_sync_operazioni_live_enabled", True)
    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.settings.elaborazioni_db_backup_enabled", True)

    seen: list[tuple[str, bool]] = []

    def fake_get_state(db, job_key: str, *, default_enabled: bool):
        seen.append((job_key, default_enabled))
        return auto_jobs.AutoJobToggleState(enabled=not default_enabled, updated_at=None, updated_by_user_id=None)

    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.get_auto_job_toggle_state", fake_get_state)

    assert auto_jobs.is_visure_nas_router_enabled(object()) is True
    assert auto_jobs.is_whitecompany_daily_sync_enabled(object()) is False
    assert auto_jobs.is_whitecompany_operazioni_live_sync_enabled(object()) is False
    assert auto_jobs.is_elaborazioni_db_backup_enabled(object()) is False
    assert seen == [
        (auto_jobs.VISURE_NAS_ROUTER_JOB_KEY, False),
        (auto_jobs.WHITECOMPANY_DAILY_SYNC_JOB_KEY, True),
        (auto_jobs.WHITECOMPANY_OPERAZIONI_LIVE_SYNC_JOB_KEY, True),
        (auto_jobs.ELABORAZIONI_DB_BACKUP_JOB_KEY, True),
    ]


def test_list_elaborazione_auto_job_controls_covers_missing_and_present_config(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.settings.visure_nas_router_enabled", True)
    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.settings.visure_nas_router_cron", "15 */2 * * *")
    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.settings.visure_nas_inbox_path", None)
    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.settings.wc_sync_daily_enabled", True)
    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.settings.wc_sync_daily_cron", "0 2 * * *")
    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.settings.wc_sync_daily_lookback_days", 0)
    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.settings.wc_sync_operazioni_live_enabled", True)
    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.settings.wc_sync_operazioni_live_interval_seconds", 3600)
    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.settings.wc_sync_operazioni_live_start_hour", 6)
    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.settings.wc_sync_operazioni_live_end_hour", 21)
    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.settings.wc_sync_operazioni_live_timezone", "Europe/Rome")
    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.settings.wc_sync_operazioni_live_lookback_days", 0)
    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.settings.anpr_daily_call_hard_limit", 90)
    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.settings.elaborazioni_db_backup_enabled", True)
    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.settings.elaborazioni_db_backup_cron", "5 2 * * *")
    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.settings.elaborazioni_db_backup_timezone", "Europe/Rome")
    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.settings.elaborazioni_db_backup_retention_count", 0)

    ruolo_config = SimpleNamespace(enabled=True, credential_id=None, updated_at=None, updated_by_user_id=None)
    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.get_ruolo_autosync_config", lambda db, user_id: ruolo_config)

    states = {
        auto_jobs.VISURE_NAS_ROUTER_JOB_KEY: auto_jobs.AutoJobToggleState(True, None, None),
        auto_jobs.WHITECOMPANY_DAILY_SYNC_JOB_KEY: auto_jobs.AutoJobToggleState(False, None, None),
        auto_jobs.WHITECOMPANY_OPERAZIONI_LIVE_SYNC_JOB_KEY: auto_jobs.AutoJobToggleState(True, None, None),
        auto_jobs.ELABORAZIONI_DB_BACKUP_JOB_KEY: auto_jobs.AutoJobToggleState(True, None, None),
    }
    monkeypatch.setattr(
        "app.services.elaborazioni_auto_jobs.get_auto_job_toggle_state",
        lambda db, job_key, default_enabled: states[job_key],
    )

    db = FakeDb(row=None, anpr_config=None)
    controls = auto_jobs.list_elaborazione_auto_job_controls(db, user_id=1)
    items = {item.key: item for item in controls}

    assert items[auto_jobs.ANPR_JOB_KEY].enabled is True
    assert "0 8-17 * * *" in (items[auto_jobs.ANPR_JOB_KEY].detail or "")
    assert "credenziale mancante" in (items[auto_jobs.RUOLO_VISURE_AUTOSYNC_JOB_KEY].detail or "")
    assert "lookback 1 giorni" in (items[auto_jobs.WHITECOMPANY_DAILY_SYNC_JOB_KEY].detail or "")
    assert "Ogni 60 minuti dalle 06:00 alle 21:00" in (items[auto_jobs.WHITECOMPANY_OPERAZIONI_LIVE_SYNC_JOB_KEY].detail or "")
    assert "retention 1 snapshot" in (items[auto_jobs.ELABORAZIONI_DB_BACKUP_JOB_KEY].detail or "")

    db.anpr_config = SimpleNamespace(
        job_enabled=False,
        job_cron="30 3 * * *",
        max_calls_per_day=10,
        updated_at=None,
        updated_by_user_id=5,
    )
    ruolo_config.credential_id = "cred-1"
    controls = auto_jobs.list_elaborazione_auto_job_controls(db, user_id=1)
    items = {item.key: item for item in controls}
    assert items[auto_jobs.ANPR_JOB_KEY].enabled is False
    assert "30 3 * * *" in (items[auto_jobs.ANPR_JOB_KEY].detail or "")
    assert items[auto_jobs.RUOLO_VISURE_AUTOSYNC_JOB_KEY].detail == "Scheduler ogni minuto"


def test_update_elaborazione_auto_job_control_covers_all_branches(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        "app.services.elaborazioni_auto_jobs.list_elaborazione_auto_job_controls",
        lambda db, user_id: [
            auto_jobs.ElaborazioneAutoJobControlResponse(
                key=key,
                label=key,
                description="desc",
                enabled=True,
            )
            for key in (
                auto_jobs.VISURE_NAS_ROUTER_JOB_KEY,
                auto_jobs.ANPR_JOB_KEY,
                auto_jobs.RUOLO_VISURE_AUTOSYNC_JOB_KEY,
                auto_jobs.WHITECOMPANY_DAILY_SYNC_JOB_KEY,
                auto_jobs.WHITECOMPANY_OPERAZIONI_LIVE_SYNC_JOB_KEY,
                auto_jobs.ELABORAZIONI_DB_BACKUP_JOB_KEY,
            )
        ],
    )

    set_calls: list[tuple[str, bool, int]] = []
    monkeypatch.setattr(
        "app.services.elaborazioni_auto_jobs.set_auto_job_toggle_state",
        lambda db, control_key, enabled, updated_by_user_id: set_calls.append((control_key, enabled, updated_by_user_id)),
    )

    update_ruolo_calls: list[tuple[int, bool, object]] = []
    monkeypatch.setattr(
        "app.services.elaborazioni_auto_jobs.get_ruolo_autosync_config",
        lambda db, user_id: SimpleNamespace(credential_id="123e4567-e89b-12d3-a456-426614174000"),
    )
    monkeypatch.setattr(
        "app.services.elaborazioni_auto_jobs.update_ruolo_autosync_config",
        lambda db, user_id, payload: update_ruolo_calls.append((user_id, payload.enabled, payload.credential_id)),
    )

    anpr_config = SimpleNamespace(job_enabled=True, updated_by_user_id=None)
    db = FakeDb(row=None, anpr_config=anpr_config)

    response = auto_jobs.update_elaborazione_auto_job_control(
        db,
        user_id=7,
        control_key=auto_jobs.ANPR_JOB_KEY,
        enabled=False,
    )
    assert response.key == auto_jobs.ANPR_JOB_KEY
    assert anpr_config.job_enabled is False

    db_missing = FakeDb(row=None, anpr_config=None)
    auto_jobs.update_elaborazione_auto_job_control(
        db_missing,
        user_id=8,
        control_key=auto_jobs.ANPR_JOB_KEY,
        enabled=True,
    )
    assert isinstance(db_missing.anpr_config, auto_jobs.AnprSyncConfig)

    auto_jobs.update_elaborazione_auto_job_control(
        db,
        user_id=9,
        control_key=auto_jobs.RUOLO_VISURE_AUTOSYNC_JOB_KEY,
        enabled=True,
    )
    assert str(update_ruolo_calls[0][2]) == "123e4567-e89b-12d3-a456-426614174000"

    for control_key in (
        auto_jobs.VISURE_NAS_ROUTER_JOB_KEY,
        auto_jobs.WHITECOMPANY_DAILY_SYNC_JOB_KEY,
        auto_jobs.WHITECOMPANY_OPERAZIONI_LIVE_SYNC_JOB_KEY,
        auto_jobs.ELABORAZIONI_DB_BACKUP_JOB_KEY,
    ):
        auto_jobs.update_elaborazione_auto_job_control(
            db,
            user_id=10,
            control_key=control_key,
            enabled=False,
        )

    assert set_calls == [
        (auto_jobs.VISURE_NAS_ROUTER_JOB_KEY, False, 10),
        (auto_jobs.WHITECOMPANY_DAILY_SYNC_JOB_KEY, False, 10),
        (auto_jobs.WHITECOMPANY_OPERAZIONI_LIVE_SYNC_JOB_KEY, False, 10),
        (auto_jobs.ELABORAZIONI_DB_BACKUP_JOB_KEY, False, 10),
    ]

    with pytest.raises(ValueError):
        auto_jobs.update_elaborazione_auto_job_control(
            db,
            user_id=1,
            control_key="unknown",
            enabled=True,
        )

    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.list_elaborazione_auto_job_controls", lambda db, user_id: [])
    with pytest.raises(ValueError):
        auto_jobs.update_elaborazione_auto_job_control(
            db,
            user_id=1,
            control_key=auto_jobs.VISURE_NAS_ROUTER_JOB_KEY,
            enabled=True,
        )


def test_update_elaborazione_auto_job_control_characterizes_dispatch_and_errors(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fixed_at = datetime(2026, 10, 22, 23, 30, tzinfo=UTC)
    list_calls: list[int] = []

    def fake_list(db, user_id):
        list_calls.append(user_id)
        return [
            auto_jobs.ElaborazioneAutoJobControlResponse(
                key=key,
                label=f"label-{key}",
                description="desc",
                enabled=False,
                updated_at=fixed_at,
            )
            for key in (auto_jobs.ANPR_JOB_KEY, auto_jobs.ELABORAZIONI_DB_BACKUP_JOB_KEY)
        ]

    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.list_elaborazione_auto_job_controls", fake_list)
    set_calls: list[tuple[str, bool, int]] = []
    monkeypatch.setattr(
        "app.services.elaborazioni_auto_jobs.set_auto_job_toggle_state",
        lambda db, control_key, enabled, updated_by_user_id: set_calls.append((control_key, enabled, updated_by_user_id)),
    )
    ruolo_payloads: list[tuple[int, object]] = []
    monkeypatch.setattr(
        "app.services.elaborazioni_auto_jobs.get_ruolo_autosync_config",
        lambda db, user_id: SimpleNamespace(credential_id=None),
    )
    monkeypatch.setattr(
        "app.services.elaborazioni_auto_jobs.update_ruolo_autosync_config",
        lambda db, user_id, payload: ruolo_payloads.append((user_id, payload)),
    )

    anpr_config = SimpleNamespace(job_enabled=False, updated_by_user_id=None)
    db = FakeDb(row=None, anpr_config=anpr_config)
    response = auto_jobs.update_elaborazione_auto_job_control(
        db, user_id=21, control_key=auto_jobs.ANPR_JOB_KEY, enabled=True
    )
    assert response.key == auto_jobs.ANPR_JOB_KEY
    assert response.label == f"label-{auto_jobs.ANPR_JOB_KEY}"
    assert response.updated_at == fixed_at
    assert anpr_config.job_enabled is True
    assert anpr_config.updated_by_user_id == 21
    assert db.added == []
    assert db.committed is True
    assert db.refreshed is True
    assert set_calls == []
    assert ruolo_payloads == []
    assert list_calls == [21]

    response = auto_jobs.update_elaborazione_auto_job_control(
        db, user_id=22, control_key=auto_jobs.ELABORAZIONI_DB_BACKUP_JOB_KEY, enabled=True
    )
    assert response.key == auto_jobs.ELABORAZIONI_DB_BACKUP_JOB_KEY
    assert set_calls == [(auto_jobs.ELABORAZIONI_DB_BACKUP_JOB_KEY, True, 22)]

    with pytest.raises(ValueError, match=r"^Unknown auto job control: ruolo_visure_autosync$"):
        auto_jobs.update_elaborazione_auto_job_control(
            db, user_id=23, control_key=auto_jobs.RUOLO_VISURE_AUTOSYNC_JOB_KEY, enabled=False
        )
    assert len(ruolo_payloads) == 1
    assert ruolo_payloads[0][0] == 23
    assert ruolo_payloads[0][1].enabled is False
    assert ruolo_payloads[0][1].credential_id is None
    assert list_calls == [21, 22, 23]

    with pytest.raises(ValueError, match=r"^Unknown auto job control: WHITECOMPANY_DAILY_SYNC$"):
        auto_jobs.update_elaborazione_auto_job_control(
            db, user_id=24, control_key="WHITECOMPANY_DAILY_SYNC", enabled=True
        )
    assert set_calls == [(auto_jobs.ELABORAZIONI_DB_BACKUP_JOB_KEY, True, 22)]
    assert list_calls == [21, 22, 23]


def test_list_elaborazione_auto_job_controls_characterizes_payload_and_lookup_order(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settings_values = {
        "visure_nas_router_enabled": False,
        "visure_nas_router_cron": "*/10 * * * *",
        "visure_nas_inbox_path": "/nas/inbox",
        "wc_sync_daily_enabled": True,
        "wc_sync_daily_cron": "0 1 * * *",
        "wc_sync_daily_lookback_days": 3,
        "wc_sync_operazioni_live_enabled": False,
        "wc_sync_operazioni_live_start_hour": 7,
        "wc_sync_operazioni_live_end_hour": 19,
        "wc_sync_operazioni_live_timezone": "Europe/Rome",
        "wc_sync_operazioni_live_lookback_days": 2,
        "anpr_daily_call_hard_limit": 90,
        "elaborazioni_db_backup_enabled": True,
        "elaborazioni_db_backup_cron": "30 2 * * *",
        "elaborazioni_db_backup_timezone": "UTC",
        "elaborazioni_db_backup_retention_count": 5,
    }
    for name, value in settings_values.items():
        monkeypatch.setattr(f"app.services.elaborazioni_auto_jobs.settings.{name}", value)

    fixed_at = datetime(2026, 10, 25, 9, 15, tzinfo=UTC)
    events: list[tuple[str, object, object]] = []

    class OrderedDb(FakeDb):
        def get(self, model, primary_key):
            events.append(("get", model, primary_key))
            return self.anpr_config

    def fake_ruolo_config(db, user_id):
        events.append(("ruolo", user_id, None))
        return SimpleNamespace(enabled=False, credential_id="cred", updated_at=fixed_at, updated_by_user_id=4)

    def fake_get_state(db, job_key: str, *, default_enabled: bool):
        events.append(("toggle", job_key, default_enabled))
        return auto_jobs.AutoJobToggleState(
            enabled=not default_enabled,
            updated_at=fixed_at,
            updated_by_user_id=len(events),
        )

    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.get_ruolo_autosync_config", fake_ruolo_config)
    monkeypatch.setattr("app.services.elaborazioni_auto_jobs.get_auto_job_toggle_state", fake_get_state)

    controls = auto_jobs.list_elaborazione_auto_job_controls(OrderedDb(anpr_config=None), user_id=12)

    assert events == [
        ("get", auto_jobs.AnprSyncConfig, 1),
        ("ruolo", 12, None),
        ("toggle", auto_jobs.VISURE_NAS_ROUTER_JOB_KEY, False),
        ("toggle", auto_jobs.WHITECOMPANY_DAILY_SYNC_JOB_KEY, True),
        ("toggle", auto_jobs.WHITECOMPANY_OPERAZIONI_LIVE_SYNC_JOB_KEY, False),
        ("toggle", auto_jobs.ELABORAZIONI_DB_BACKUP_JOB_KEY, True),
    ]
    payload = [item.model_dump() for item in controls]
    assert [list(item) for item in payload] == [
        [
            "key",
            "label",
            "description",
            "enabled",
            "detail",
            "management_href",
            "updated_at",
            "updated_by_user_id",
        ]
    ] * 6
    assert payload == [
        {
            "key": "visure_nas_router",
            "label": "Visure NAS",
            "description": (
                "Smista automaticamente le visure pubbliche dal NAS verso l\u2019archivio e le anomalie utenze."
            ),
            "enabled": True,
            "detail": "Cron */10 * * * * \u00b7 inbox /nas/inbox",
            "management_href": "/utenze/visure-routing-anomalies",
            "updated_at": fixed_at,
            "updated_by_user_id": 3,
        },
        {
            "key": "anpr_daily_sync",
            "label": "ANPR batch",
            "description": "Esegue in automatico le verifiche ANPR sui soggetti a ruolo nella finestra consentita.",
            "enabled": True,
            "detail": "Cron 0 8-17 * * * \u00b7 cap 90/giorno",
            "management_href": "/anagrafica/anpr-config",
            "updated_at": None,
            "updated_by_user_id": None,
        },
        {
            "key": "ruolo_visure_autosync",
            "label": "AutoSync Catasto",
            "description": (
                "Mantiene le code di soggetti e particelle e avvia micro-batch visure con priorita al ruolo."
            ),
            "enabled": False,
            "detail": "Scheduler ogni minuto",
            "management_href": "/elaborazioni/visure",
            "updated_at": fixed_at,
            "updated_by_user_id": 4,
        },
        {
            "key": "whitecompany_daily_sync",
            "label": "WhiteCompany daily",
            "description": (
                "Avvia la sync giornaliera WhiteCompany per le entity operative del modulo Elaborazioni/Operazioni."
            ),
            "enabled": False,
            "detail": "Cron 0 1 * * * \u00b7 lookback 3 giorni",
            "management_href": "/elaborazioni/bonifica",
            "updated_at": fixed_at,
            "updated_by_user_id": 4,
        },
        {
            "key": "whitecompany_operazioni_live_sync",
            "label": "WhiteCompany Operazioni live",
            "description": (
                "Mantiene aggiornate ogni ora segnalazioni, prese in carico automezzi, "
                "registro rifornimenti e richieste magazzino."
            ),
            "enabled": True,
            "detail": "Ogni 60 minuti dalle 07:00 alle 19:00 \u00b7 timezone Europe/Rome \u00b7 lookback 2 giorni",
            "management_href": "/elaborazioni/bonifica",
            "updated_at": fixed_at,
            "updated_by_user_id": 5,
        },
        {
            "key": "elaborazioni_db_backup",
            "label": "DB backup notturno",
            "description": (
                "Esegue uno snapshot del database GAIA sul NAS nella finestra notturna, mantenendo gli ultimi 5 backup."
            ),
            "enabled": False,
            "detail": "Cron 30 2 * * * \u00b7 timezone UTC \u00b7 retention 5 snapshot",
            "management_href": "/elaborazioni/settings",
            "updated_at": fixed_at,
            "updated_by_user_id": 6,
        },
    ]
