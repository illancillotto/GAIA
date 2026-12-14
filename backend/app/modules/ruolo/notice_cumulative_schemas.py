from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints

from app.modules.ruolo.notice_qualification import NoticeRole
from app.modules.ruolo.services.tributi_notice_registry import TD896_MAX_NOTICE_DIGITS


class RecipientInput(BaseModel):
    subject_id: UUID
    roles: dict[UUID, NoticeRole] = Field(min_length=1, max_length=10)


class DraftInput(BaseModel):
    sources: list[UUID] = Field(min_length=2, max_length=10)
    # False: maggiorazioni e interessi non entrano nel cumulativo (residuo dei soli tributi).
    include_surcharges: bool = True
    recipients: list[RecipientInput] = Field(min_length=1, max_length=12)
    notice_number: (
        Annotated[
            str,
            StringConstraints(
                strip_whitespace=True,
                pattern=r"^[0-9]*[1-9][0-9]*$",
                max_length=TD896_MAX_NOTICE_DIGITS,
            ),
        ]
        | None
    ) = None
