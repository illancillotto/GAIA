"""Domain errors of «Crea avviso»; routes map ``status`` to the HTTP status code."""

from typing import Any


class CreaAvvisoError(Exception):
    status = 422

    def __init__(self, message: str, *, detail: Any = None):
        super().__init__(message)
        self.message = message
        self.detail = detail


class NotFound(CreaAvvisoError):
    status = 404


class Conflict(CreaAvvisoError):
    """A rule forbids the operation: same tax year, parcel already on the ruolo, stale draft."""

    status = 409


class Invalid(CreaAvvisoError):
    status = 422
