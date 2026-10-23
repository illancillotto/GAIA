from __future__ import annotations

import smtplib
from email.message import EmailMessage

import pytest
from fastapi import HTTPException

from app.core.config import settings
from app.services import email as email_service


def test_send_email_rejects_when_smtp_disabled(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "smtp_enabled", False)

    with pytest.raises(HTTPException) as exc:
        email_service.send_email(
            to_email="user@example.com",
            subject="Test",
            text_body="Body",
        )

    assert exc.value.status_code == 503
    assert "not enabled" in exc.value.detail


def test_send_email_rejects_incomplete_configuration(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "smtp_enabled", True)
    monkeypatch.setattr(settings, "smtp_username", "")
    monkeypatch.setattr(settings, "smtp_password", "secret")
    monkeypatch.setattr(settings, "smtp_from_email", "from@example.com")

    with pytest.raises(HTTPException) as exc:
        email_service.send_email(
            to_email="user@example.com",
            subject="Test",
            text_body="Body",
        )

    assert exc.value.status_code == 503
    assert "incomplete" in exc.value.detail


def test_send_email_uses_ssl_and_from_name(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "smtp_enabled", True)
    monkeypatch.setattr(settings, "smtp_username", "user")
    monkeypatch.setattr(settings, "smtp_password", "pass")
    monkeypatch.setattr(settings, "smtp_from_email", "from@example.com")
    monkeypatch.setattr(settings, "smtp_from_name", "GAIA")
    monkeypatch.setattr(settings, "smtp_use_ssl", True)
    monkeypatch.setattr(settings, "smtp_use_tls", False)
    monkeypatch.setattr(settings, "smtp_host", "smtp.example.com")
    monkeypatch.setattr(settings, "smtp_port", 465)

    sent: list[EmailMessage] = []

    class FakeSMTPSSL:
        def __init__(self, host: str, port: int, timeout: int) -> None:
            self.host = host
            self.port = port
            self.timeout = timeout

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, traceback) -> None:
            return None

        def login(self, username: str, password: str) -> None:
            assert username == "user"
            assert password == "pass"

        def send_message(self, message: EmailMessage) -> None:
            sent.append(message)

    monkeypatch.setattr(email_service.smtplib, "SMTP_SSL", FakeSMTPSSL)

    email_service.send_email(
        to_email="user@example.com",
        subject="Subject",
        text_body="Plain",
        html_body="<p>HTML</p>",
    )

    assert len(sent) == 1
    assert sent[0]["From"] == "GAIA <from@example.com>"
    assert sent[0]["To"] == "user@example.com"
    assert sent[0]["Subject"] == "Subject"


def test_send_email_uses_tls_when_ssl_disabled(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "smtp_enabled", True)
    monkeypatch.setattr(settings, "smtp_username", "user")
    monkeypatch.setattr(settings, "smtp_password", "pass")
    monkeypatch.setattr(settings, "smtp_from_email", "from@example.com")
    monkeypatch.setattr(settings, "smtp_from_name", "")
    monkeypatch.setattr(settings, "smtp_use_ssl", False)
    monkeypatch.setattr(settings, "smtp_use_tls", True)
    monkeypatch.setattr(settings, "smtp_host", "smtp.example.com")
    monkeypatch.setattr(settings, "smtp_port", 587)

    tls_started = {"value": False}

    class FakeSMTP:
        def __init__(self, host: str, port: int, timeout: int) -> None:
            self.host = host
            self.port = port

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, traceback) -> None:
            return None

        def starttls(self) -> None:
            tls_started["value"] = True

        def login(self, username: str, password: str) -> None:
            pass

        def send_message(self, message: EmailMessage) -> None:
            assert message["From"] == "from@example.com"

    monkeypatch.setattr(email_service.smtplib, "SMTP", FakeSMTP)

    email_service.send_email(
        to_email="user@example.com",
        subject="Subject",
        text_body="Plain",
    )

    assert tls_started["value"] is True


def test_send_email_maps_smtp_errors(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "smtp_enabled", True)
    monkeypatch.setattr(settings, "smtp_username", "user")
    monkeypatch.setattr(settings, "smtp_password", "pass")
    monkeypatch.setattr(settings, "smtp_from_email", "from@example.com")
    monkeypatch.setattr(settings, "smtp_from_name", "")
    monkeypatch.setattr(settings, "smtp_use_ssl", True)
    monkeypatch.setattr(settings, "smtp_use_tls", False)
    monkeypatch.setattr(settings, "smtp_host", "smtp.example.com")
    monkeypatch.setattr(settings, "smtp_port", 465)

    class AuthErrorSMTP:
        def __init__(self, host: str, port: int, timeout: int) -> None:
            pass

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, traceback) -> None:
            return None

        def login(self, username: str, password: str) -> None:
            raise smtplib.SMTPAuthenticationError(535, b"auth failed")

        def send_message(self, message: EmailMessage) -> None:
            pass

    monkeypatch.setattr(email_service.smtplib, "SMTP_SSL", AuthErrorSMTP)

    with pytest.raises(HTTPException) as auth_exc:
        email_service.send_email(
            to_email="user@example.com",
            subject="Subject",
            text_body="Plain",
        )
    assert auth_exc.value.status_code == 502
    assert "authentication failed" in auth_exc.value.detail.lower()

    class GenericErrorSMTP:
        def __init__(self, host: str, port: int, timeout: int) -> None:
            pass

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, traceback) -> None:
            return None

        def login(self, username: str, password: str) -> None:
            pass

        def send_message(self, message: EmailMessage) -> None:
            raise smtplib.SMTPException("delivery failed")

    monkeypatch.setattr(email_service.smtplib, "SMTP_SSL", GenericErrorSMTP)

    with pytest.raises(HTTPException) as generic_exc:
        email_service.send_email(
            to_email="user@example.com",
            subject="Subject",
            text_body="Plain",
        )
    assert generic_exc.value.status_code == 502
    assert generic_exc.value.detail == "SMTP delivery failed"


def _configure_smtp(
    monkeypatch: pytest.MonkeyPatch, *, use_ssl: bool, use_tls: bool, port: int
) -> None:
    monkeypatch.setattr(settings, "smtp_enabled", True)
    monkeypatch.setattr(settings, "smtp_username", "user")
    monkeypatch.setattr(settings, "smtp_password", "pass")
    monkeypatch.setattr(settings, "smtp_from_email", "from@example.com")
    monkeypatch.setattr(settings, "smtp_from_name", "GAIA")
    monkeypatch.setattr(settings, "smtp_use_ssl", use_ssl)
    monkeypatch.setattr(settings, "smtp_use_tls", use_tls)
    monkeypatch.setattr(settings, "smtp_host", "smtp.example.com")
    monkeypatch.setattr(settings, "smtp_port", port)


def _recording_smtp(
    calls: list[tuple], label: str, *, fail_on: str | None = None, error: Exception | None = None
):
    class RecordingSMTP:
        def __init__(self, host: str, port: int, timeout: int) -> None:
            calls.append((label, host, port, timeout))

        def __enter__(self):
            calls.append(("enter",))
            return self

        def __exit__(self, exc_type, exc, traceback) -> None:
            calls.append(("exit", exc_type))
            return None

        def _record(self, name: str, *args) -> None:
            calls.append((name, *args))
            if fail_on == name:
                raise error

        def starttls(self) -> None:
            self._record("starttls")

        def login(self, username: str, password: str) -> None:
            self._record("login", username, password)

        def send_message(self, message: EmailMessage) -> None:
            self._record("send", message)

    return RecordingSMTP


def _forbidden_smtp(*args, **kwargs):
    raise AssertionError("unexpected SMTP transport")


def _patch_transports(monkeypatch: pytest.MonkeyPatch, *, ssl_cls, plain_cls) -> None:
    monkeypatch.setattr(email_service.smtplib, "SMTP_SSL", ssl_cls)
    monkeypatch.setattr(email_service.smtplib, "SMTP", plain_cls)


@pytest.mark.parametrize("use_tls", [False, True])
def test_send_email_ssl_never_calls_starttls(
    monkeypatch: pytest.MonkeyPatch, use_tls: bool
) -> None:
    _configure_smtp(monkeypatch, use_ssl=True, use_tls=use_tls, port=465)
    calls: list[tuple] = []
    _patch_transports(monkeypatch, ssl_cls=_recording_smtp(calls, "ssl"), plain_cls=_forbidden_smtp)

    result = email_service.send_email(
        to_email="user@example.com",
        subject="Oggetto",
        text_body="Testo è",
        html_body="<p>HTML</p>",
    )

    assert result is None
    message = calls[3][1]
    assert calls == [
        ("ssl", "smtp.example.com", 465, 20),
        ("enter",),
        ("login", "user", "pass"),
        ("send", message),
        ("exit", None),
    ]
    assert message["Subject"] == "Oggetto"
    assert message["From"] == "GAIA <from@example.com>"
    assert message["To"] == "user@example.com"
    assert message.get_content_type() == "multipart/alternative"
    parts = list(message.iter_parts())
    assert [part.get_content_type() for part in parts] == ["text/plain", "text/html"]
    assert parts[0].get_content() == "Testo è\n"
    assert parts[0].get_content_charset() == "utf-8"
    assert parts[1].get_content() == "<p>HTML</p>\n"


@pytest.mark.parametrize(
    ("use_tls", "expected_steps"),
    [
        (False, ["login", "send"]),
        (True, ["starttls", "login", "send"]),
    ],
)
def test_send_email_plain_smtp_tls_order(
    monkeypatch: pytest.MonkeyPatch, use_tls: bool, expected_steps: list[str]
) -> None:
    _configure_smtp(monkeypatch, use_ssl=False, use_tls=use_tls, port=25)
    calls: list[tuple] = []
    _patch_transports(
        monkeypatch, ssl_cls=_forbidden_smtp, plain_cls=_recording_smtp(calls, "plain")
    )

    result = email_service.send_email(
        to_email="user@example.com",
        subject="Oggetto",
        text_body="Solo testo",
        html_body="",
    )

    assert result is None
    assert calls[0] == ("plain", "smtp.example.com", 25, 20)
    assert calls[1] == ("enter",)
    assert [call[0] for call in calls[2:-1]] == expected_steps
    assert calls[-1] == ("exit", None)
    assert ("login", "user", "pass") in calls
    message = calls[-2][1]
    assert message.get_content_type() == "text/plain"
    assert message.is_multipart() is False
    assert message.get_content() == "Solo testo\n"


@pytest.mark.parametrize(
    ("use_ssl", "fail_on", "error", "detail"),
    [
        (
            False,
            "login",
            smtplib.SMTPAuthenticationError(535, b"auth failed"),
            "SMTP authentication failed: verify Gmail app password and 2FA configuration",
        ),
        (False, "starttls", smtplib.SMTPException("tls failed"), "SMTP delivery failed"),
        (False, "send", smtplib.SMTPRecipientsRefused({}), "SMTP delivery failed"),
        (
            True,
            "login",
            smtplib.SMTPAuthenticationError(535, b"auth failed"),
            "SMTP authentication failed: verify Gmail app password and 2FA configuration",
        ),
        (True, "send", smtplib.SMTPException("send failed"), "SMTP delivery failed"),
    ],
)
def test_send_email_maps_errors_on_both_transports(
    monkeypatch: pytest.MonkeyPatch, use_ssl: bool, fail_on: str, error: Exception, detail: str
) -> None:
    _configure_smtp(monkeypatch, use_ssl=use_ssl, use_tls=True, port=587)
    calls: list[tuple] = []
    recording = _recording_smtp(calls, "smtp", fail_on=fail_on, error=error)
    if use_ssl:
        _patch_transports(monkeypatch, ssl_cls=recording, plain_cls=_forbidden_smtp)
    else:
        _patch_transports(monkeypatch, ssl_cls=_forbidden_smtp, plain_cls=recording)

    with pytest.raises(HTTPException) as exc:
        email_service.send_email(to_email="user@example.com", subject="S", text_body="T")

    assert exc.value.status_code == 502
    assert exc.value.detail == detail
    assert exc.value.__cause__ is error
    assert calls[-1] == ("exit", type(error))


def test_send_email_non_smtp_errors_propagate(monkeypatch: pytest.MonkeyPatch) -> None:
    _configure_smtp(monkeypatch, use_ssl=False, use_tls=False, port=25)
    calls: list[tuple] = []
    error = OSError("connection refused")
    _patch_transports(
        monkeypatch,
        ssl_cls=_forbidden_smtp,
        plain_cls=_recording_smtp(calls, "plain", fail_on="login", error=error),
    )

    with pytest.raises(OSError) as exc:
        email_service.send_email(to_email="user@example.com", subject="S", text_body="T")

    assert exc.value is error


@pytest.mark.parametrize(
    ("field", "detail"),
    [
        ("smtp_enabled", "Email delivery is not enabled"),
        ("smtp_username", "SMTP configuration is incomplete"),
        ("smtp_password", "SMTP configuration is incomplete"),
        ("smtp_from_email", "SMTP configuration is incomplete"),
    ],
)
def test_send_email_config_guards_never_open_transport(
    monkeypatch: pytest.MonkeyPatch, field: str, detail: str
) -> None:
    _configure_smtp(monkeypatch, use_ssl=False, use_tls=True, port=587)
    monkeypatch.setattr(settings, field, False if field == "smtp_enabled" else "")
    _patch_transports(monkeypatch, ssl_cls=_forbidden_smtp, plain_cls=_forbidden_smtp)

    with pytest.raises(HTTPException) as exc:
        email_service.send_email(to_email="user@example.com", subject="S", text_body="T")

    assert exc.value.status_code == 503
    assert exc.value.detail == detail
