"""Import HTTP contracts. Preview snapshots are server-owned and immutable."""

from dataclasses import dataclass
from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import Field, model_validator

from app.modules.ruolo.notice_register_api_schemas import OrmView, Pagination
from app.modules.ruolo.notice_register_schemas import NonBlank, RegisterCommand
from app.modules.ruolo.services.notice_import_excel import PARSER_VERSION


@dataclass
class ImportSnapshot:
    source: str
    filename: str
    content: bytes
    rows: list[dict]
    summary: dict
    parser_version: str = PARSER_VERSION


class ImportConfirmation(RegisterCommand):
    confirmed: Literal[True]
    digest: NonBlank
    reason: NonBlank


class ImportRowFilters(Pagination):
    review: Literal["all", "open", "resolved"] = "all"
    anomaly: str | None = Field(default=None, pattern=r"^[A-Za-z0-9_:]{1,80}$")


class ConflictDecision(RegisterCommand):
    decision: Literal["keep_existing", "register_evidence"]
    document_id: UUID
    fingerprint: NonBlank
    confirmed: Literal[True]


class ReviewDecision(RegisterCommand):
    decision: Literal["associate", "discard"]
    act_number: str | None = Field(default=None, pattern=r"^2023_\d{4}$")
    fingerprint: NonBlank
    reason: NonBlank
    confirmed: Literal[True]

    @model_validator(mode="after")
    def act_required(self) -> "ReviewDecision":
        if self.decision == "associate" and self.act_number is None:
            raise ValueError("Numero di atto obbligatorio per abbinare")
        return self


class RematchInput(RegisterCommand):
    confirmed: Literal[True]
    reason: NonBlank


class ImportBatchView(OrmView):
    id: UUID
    source: str
    digest: str
    filename: str
    parser_version: str
    status: str
    summary: dict
    actor_id: int
    confirmed_by: int | None
    reason: str | None
    created_at: datetime
    confirmed_at: datetime | None


class ImportRowView(OrmView):
    id: UUID
    row_number: int
    source_key: str
    fingerprint: str
    payload: dict
    anomalies: list[str]
    outcome: str
    document_id: UUID | None
    resolution: dict | None
