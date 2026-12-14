from __future__ import annotations

import asyncio

import pytest

from app.models.capacitas import CapacitasCredential
from app.modules.elaborazioni import incass_autosync_scheduler
from app.modules.elaborazioni.capacitas.apps import pause
from app.modules.elaborazioni.capacitas.session import CapacitasSessionManager
from app.services import elaborazioni_capacitas


@pytest.fixture
def paused(monkeypatch: pytest.MonkeyPatch):
    def set_paused(value: str) -> None:
        monkeypatch.setattr("app.core.config.settings.capacitas_paused_apps", value)

    return set_paused


def test_paused_apps_parses_keys_and_aliases(paused) -> None:
    paused(" cass , inbollettini,, ")
    assert pause.paused_capacitas_apps() == frozenset({"incass", "inbollettini"})
    assert pause.is_capacitas_app_paused("incass")
    assert not pause.is_capacitas_app_paused("involture")
    assert pause.paused_capacitas_apps("") == frozenset()


def test_paused_apps_rejects_unknown_portal(paused) -> None:
    paused("incas")
    with pytest.raises(ValueError, match="non configurata"):
        pause.paused_capacitas_apps()


def test_ensure_active_raises_recognizable_error(paused) -> None:
    paused("incass")
    pause.ensure_capacitas_app_active("involture")
    with pytest.raises(pause.CapacitasAppPausedError) as error:
        pause.ensure_capacitas_app_active("incass")
    assert str(error.value) == "Portale Capacitas in pausa: inCASS (CAPACITAS_PAUSED_APPS)"
    assert pause.is_paused_app_error(str(error.value))
    assert not pause.is_paused_app_error("Capacitas login fallito")


def test_activate_app_refuses_paused_portal_before_any_request(paused) -> None:
    paused("incass")
    manager = CapacitasSessionManager("utente", "segreto")
    manager._session = object()  # type: ignore[assignment]
    manager._http = object()  # type: ignore[assignment]
    with pytest.raises(pause.CapacitasAppPausedError):
        asyncio.run(manager.activate_app("incass"))


def test_paused_portal_error_does_not_count_on_credential(paused) -> None:
    class FakeDb:
        def get(self, *_args):
            raise AssertionError("la credenziale non deve essere toccata")

    elaborazioni_capacitas.mark_credential_error(
        FakeDb(),
        1,
        pause.paused_app_message("incass"),  # type: ignore[arg-type]
    )


def test_real_error_still_counts_on_credential() -> None:
    credential = CapacitasCredential(consecutive_failures=0, active=True)

    class FakeDb:
        committed = False

        def get(self, *_args):
            return credential

        def commit(self):
            self.committed = True

    db = FakeDb()
    elaborazioni_capacitas.mark_credential_error(db, 1, "Capacitas login fallito")  # type: ignore[arg-type]
    assert credential.consecutive_failures == 1
    assert db.committed


def test_incass_autosync_skips_when_incass_paused(paused, monkeypatch: pytest.MonkeyPatch) -> None:
    class FakeDb:
        def scalar(self, _statement):
            raise AssertionError("DB should not be queried while inCASS is paused")

    monkeypatch.setattr("app.core.config.settings.capacitas_incass_autosync_enabled", True)
    paused("incass")
    assert incass_autosync_scheduler.run_incass_autosync_harvest(FakeDb()) == 0  # type: ignore[arg-type]


def test_active_capacitas_app_returns_definition_when_not_paused(paused) -> None:
    paused("inbollettini")
    assert pause.active_capacitas_app("visure").key == "involture"


def test_job_wait_reason(paused) -> None:
    paused("incass")
    message = elaborazioni_capacitas.capacitas_job_wait_reason("incass", True)
    assert message == pause.paused_app_message("incass")
    assert elaborazioni_capacitas.capacitas_job_wait_reason("domande_irrigue", True) is None
    assert (
        elaborazioni_capacitas.capacitas_job_wait_reason("domande_irrigue", False)
        == elaborazioni_capacitas.CREDENTIAL_WAIT_MESSAGE
    )
    paused("")
    assert elaborazioni_capacitas.capacitas_job_wait_reason("incass", True) is None
