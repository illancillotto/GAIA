"""Serve the channel rehearsal using GAIA's live authorization and an isolated database."""

from typing import Annotated

import httpx
from fastapi import Depends, FastAPI, HTTPException
from prove import app as notice_generator
from prove import guard
from sqlalchemy import select, text
from sqlalchemy.orm import Session
from trial_dispatch import router as trial_dispatch
from trial_settings import CHANNEL, LABEL, SENDER

import app.db.base  # register the ORM models used by the Ruolo source
from app.api.deps import get_current_user, oauth2_scheme
from app.core.database import get_db
from app.models.application_user import ApplicationUser
from app.models.section_permission import Section, UserSectionPermission
from app.modules.communications.router import router as communications

SECTIONS = ("ruolo.tributi.view", "ruolo.tributi.manage_status")
PRODUCTION = "http://gaia-backend:8000"


def production_identity(token: str) -> dict:
    """Only the production API validates the bearer and decides mailbox access."""
    with httpx.Client(
        base_url=PRODUCTION,
        headers={"Authorization": f"Bearer {token}"},
        timeout=8,
        trust_env=False,
        follow_redirects=False,
    ) as client:
        try:
            accounts = client.get("/communications/accounts")
            accounts.raise_for_status()
            if not any(a["channel"] == CHANNEL and a["sender"] == SENDER for a in accounts.json()):
                raise HTTPException(
                    403, f"Casella {LABEL} Tributi non autorizzata per questo operatore."
                )
            identity = client.get("/auth/me")
            identity.raise_for_status()
            return identity.json()
        except httpx.HTTPStatusError as exc:
            if exc.response.status_code in (401, 403):
                raise HTTPException(
                    exc.response.status_code, f"Accesso al collaudo {LABEL} non autorizzato."
                ) from None
            raise HTTPException(
                503, "Verifica della sessione GAIA temporaneamente indisponibile."
            ) from None
        except httpx.RequestError:
            raise HTTPException(
                503, "Verifica della sessione GAIA temporaneamente indisponibile."
            ) from None


def trial_operator(
    db: Annotated[Session, Depends(get_db)],
    token: Annotated[str, Depends(oauth2_scheme)],
) -> ApplicationUser:
    guard(db)
    identity = production_identity(token)
    production_id = int(identity["id"])
    username = f"gaia-ced-{production_id}"
    lookup = select(ApplicationUser).where(ApplicationUser.username == username)
    actor = db.scalar(lookup)
    if actor is None:
        db.execute(text("select pg_advisory_xact_lock(20211130, :id)"), {"id": production_id})
        actor = db.scalar(lookup)
        if actor is None:
            actor = ApplicationUser(
                username=username,
                full_name=identity["username"],
                email=f"{username}@example.invalid",
                password_hash="!",
                role="operator",
                module_ruolo=True,
                module_accessi=False,
                is_active=True,
            )
            db.add(actor)
            db.flush()
            sections = list(
                db.scalars(select(Section).where(Section.key.in_(SECTIONS), Section.is_active))
            )
            if len(sections) != len(SECTIONS):
                raise HTTPException(503, "Permessi del collaudo non inizializzati.")
            db.add_all(
                UserSectionPermission(user_id=actor.id, section_id=s.id, is_granted=True)
                for s in sections
            )
        db.commit()
    return actor


app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.dependency_overrides[get_current_user] = trial_operator
notice_generator.dependency_overrides[get_current_user] = trial_operator
app.include_router(trial_dispatch)
app.include_router(communications)
app.mount(f"/collaudo-{CHANNEL}", notice_generator)
