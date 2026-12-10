from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest

from app.modules.presenze.services import whatsapp_session_alert as alert
from app.modules.presenze.services.whatsapp_session_alert import (
    SessionWatch,
    check_whatsapp_session,
)

T0 = datetime(2026, 12, 10, 13, 0, tzinfo=UTC)


@pytest.fixture
def status(monkeypatch: pytest.MonkeyPatch):
    current = {"value": ("working", None)}
    monkeypatch.setattr(alert, "load_whatsapp_config", lambda db: "config")
    monkeypatch.setattr(alert, "_session_status", lambda config: current["value"])
    monkeypatch.setattr(
        alert,
        "settings",
        SimpleNamespace(
            presenze_whatsapp_alert_email="",
            smtp_from_email="ced@example.it",
            frontend_public_url="http://gaia.lan/",
        ),
    )
    return current


class Outbox(list):
    def __call__(self, **mail) -> None:
        self.append(mail)


def test_one_alert_after_the_grace_period_then_one_restore_mail(status) -> None:
    watch, outbox = SessionWatch(), Outbox()
    status["value"] = ("failed", None)
    assert check_whatsapp_session(None, now=T0, send=outbox, watch=watch) is None
    assert (
        check_whatsapp_session(None, now=T0 + timedelta(minutes=5), send=outbox, watch=watch)
        is None
    )
    late = T0 + timedelta(minutes=10)
    assert check_whatsapp_session(None, now=late, send=outbox, watch=watch) == "alert"
    assert (
        check_whatsapp_session(None, now=late + timedelta(minutes=5), send=outbox, watch=watch)
        is None
    )
    status["value"] = ("working", None)
    assert (
        check_whatsapp_session(None, now=T0 + timedelta(hours=1), send=outbox, watch=watch)
        == "restored"
    )
    assert (
        check_whatsapp_session(None, now=T0 + timedelta(hours=2), send=outbox, watch=watch) is None
    )
    assert [mail["to_email"] for mail in outbox] == ["ced@example.it", "ced@example.it"]
    body = outbox[0]["text_body"]
    assert outbox[0]["subject"] == "[GAIA] WhatsApp scollegato: promemoria e avvisi sospesi"
    assert "FAILED (scollegata o rifiutata da WhatsApp)" in body
    assert "Non funziona dal 10/12/2026 alle 14:00." in body
    assert "http://gaia.lan/presenze/whatsapp" in body
    assert "Dettaglio" not in body
    assert outbox[1]["subject"] == "[GAIA] WhatsApp di nuovo collegato"
    assert "(non funzionava dal 10/12/2026 alle 14:00)" in outbox[1]["text_body"]


def test_short_restart_and_unused_whatsapp_send_nothing(status) -> None:
    watch, outbox = SessionWatch(), Outbox()
    status["value"] = ("starting", None)
    check_whatsapp_session(None, now=T0, send=outbox, watch=watch)
    status["value"] = ("working", None)
    assert (
        check_whatsapp_session(None, now=T0 + timedelta(minutes=5), send=outbox, watch=watch)
        is None
    )
    status["value"] = ("dry_run", "Nessun messaggio viene inviato")
    assert (
        check_whatsapp_session(None, now=T0 + timedelta(hours=1), send=outbox, watch=watch) is None
    )
    assert outbox == [] and watch == SessionWatch()


def test_unknown_status_is_shown_with_its_detail(status) -> None:
    watch, outbox = SessionWatch(down_since=T0), Outbox()
    status["value"] = ("invalid_response", "Risposta WAHA non valida")
    assert check_whatsapp_session(None, now=T0 + alert.GRACE, send=outbox, watch=watch) == "alert"
    assert "Stato della sessione: INVALID_RESPONSE" in outbox[0]["text_body"]
    assert "Dettaglio: Risposta WAHA non valida" in outbox[0]["text_body"]


def test_failed_delivery_is_retried_at_the_next_check(status) -> None:
    watch = SessionWatch(down_since=T0)
    status["value"] = ("unavailable", "timeout")

    def broken(**mail) -> None:
        raise RuntimeError("smtp down")

    later = T0 + timedelta(hours=1)
    assert check_whatsapp_session(None, now=later, send=broken, watch=watch) is None
    assert watch.alerted is False
    watch.alerted = True
    status["value"] = ("working", None)
    assert check_whatsapp_session(None, now=later, send=broken, watch=watch) is None
    assert watch.alerted is True


def test_alert_needs_a_recipient(status) -> None:
    status["value"] = ("failed", None)
    alert.settings.smtp_from_email = ""
    watch, outbox = SessionWatch(down_since=T0), Outbox()
    assert (
        check_whatsapp_session(None, now=T0 + timedelta(hours=1), send=outbox, watch=watch) is None
    )
    assert outbox == []
    alert.settings.presenze_whatsapp_alert_email = "ced@cbo.it"
    assert (
        check_whatsapp_session(None, now=T0 + timedelta(hours=1), send=outbox, watch=watch)
        == "alert"
    )
    assert outbox[0]["to_email"] == "ced@cbo.it"


def test_default_watch_and_clock_are_used_when_not_given(status) -> None:
    status["value"] = ("working", None)
    assert check_whatsapp_session(None) is None
    assert alert._watch == SessionWatch()
