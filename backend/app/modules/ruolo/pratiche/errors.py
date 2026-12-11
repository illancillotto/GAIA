"""Errori di dominio delle pratiche tributi; le route mappano `status` sul codice HTTP."""


class PraticheError(Exception):
    status = 422

    def __init__(self, message: str):
        super().__init__(message)
        self.message = message


class NonTrovato(PraticheError):
    status = 404


class Conflitto(PraticheError):
    status = 409


class NonValido(PraticheError):
    status = 422


class NonDisponibile(PraticheError):
    status = 503


class Vietato(PraticheError):
    status = 403
