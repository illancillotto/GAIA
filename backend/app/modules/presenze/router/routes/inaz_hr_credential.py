from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from pydantic import BaseModel, SecretStr
from sqlalchemy import delete, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.modules.presenze.inaz_hr_models import InazHrCredential, mark_password_change
from app.modules.presenze.router.common import RequirePresenzeModule, RequirePresenzeSuperAdmin
from app.modules.presenze.services.inaz_hr_login import verify_hr_login
from app.modules.presenze.services.inaz_hr_password import PASSWORD_MESSAGE
from app.services.catasto_credentials import get_credential_fernet


class CredentialRoute(APIRoute):
    """FastAPI validation errors may include the submitted password in input."""

    def get_route_handler(self):
        handler = super().get_route_handler()

        async def handle(request: Request) -> Response:
            try:
                return await handler(request)
            except RequestValidationError:
                raise HTTPException(422, "Formato credenziale INAZ non valido") from None

        return handle


router = APIRouter(
    route_class=CredentialRoute,
    prefix="/presenze/inaz-hr/credential",
    dependencies=[RequirePresenzeSuperAdmin, RequirePresenzeModule],
)
Database = Annotated[Session, Depends(get_db)]


class CredentialInput(BaseModel):
    username: str
    password: SecretStr


class CredentialStatus(BaseModel):
    username: str | None


@router.get("", response_model=CredentialStatus)
def read_credential(db: Database, response: Response) -> CredentialStatus:
    response.headers["Cache-Control"] = "no-store"
    row = db.get(InazHrCredential, 1)
    return CredentialStatus(username=row.username if row else None)


@router.put("", status_code=204)
def save_credential(data: CredentialInput, db: Database) -> Response:
    username = data.username.strip()
    password = data.password.get_secret_value()
    if not (1 <= len(username) <= 256 and 1 <= len(password) <= 4096):
        raise HTTPException(422, "Specificare utente e password INAZ validi")
    encrypted = get_credential_fernet().encrypt(password.encode()).decode()
    replace_credential(db, username, encrypted)
    return Response(status_code=204)


def replace_credential(db, username, encrypted):
    statement = insert(InazHrCredential).values(
        id=1, username=username, password_encrypted=encrypted
    )
    db.execute(
        statement.on_conflict_do_update(
            index_elements=[InazHrCredential.id],
            set_={
                "username": statement.excluded.username,
                "password_change_required_at": None,
                "password_encrypted": statement.excluded.password_encrypted,
            },
        )
    )
    db.commit()


@router.delete("", status_code=204)
def revoke_credential(db: Database) -> Response:
    db.execute(delete(InazHrCredential).where(InazHrCredential.id == 1))
    db.commit()
    return Response(status_code=204)


@router.post("/test", status_code=204)
async def verify_saved_credential(db: Database) -> Response:
    row = db.get(InazHrCredential, 1)
    if row is None:
        raise HTTPException(404, "Credenziale HR assente.")
    try:
        username = row.username
        outstanding = row.password_change_required_at
        encrypted = row.password_encrypted
        password = get_credential_fernet().decrypt(encrypted.encode()).decode()
        db.close()
        state = await verify_hr_login(username, password)
    except Exception:
        # Browser diagnostics can contain login form values.
        raise HTTPException(503, "Verifica accesso INAZ non disponibile.") from None
    apply_login_result(db, state, encrypted, outstanding)
    return Response(status_code=204)


def apply_login_result(db, state, encrypted, outstanding):
    if state == "password_change_required":
        mark_password_change(db, encrypted)
        raise HTTPException(428, PASSWORD_MESSAGE)
    if state == "interaction_required":
        raise HTTPException(409, "INAZ richiede una verifica interattiva.")
    if state != "authenticated":
        raise HTTPException(422, "Accesso a INAZ non confermato.")
    if outstanding is not None:
        db.execute(
            update(InazHrCredential)
            .where(
                InazHrCredential.id == 1,
                InazHrCredential.password_encrypted == encrypted,
                InazHrCredential.password_change_required_at == outstanding,
            )
            .values(password_change_required_at=None)
        )
        db.commit()
