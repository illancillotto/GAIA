"""Request contracts of the drainage contribution API."""

import re
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints

from app.modules.communications.schemas import Body as MessageBody
from app.modules.communications.schemas import Short as MessageSubject
from app.modules.communications.schemas import address

Year = Annotated[int, Field(ge=1900, le=2200)]
Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]
Short = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
TaxCode = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, to_upper=True, pattern=r"^(\d{11}|[A-Za-z]{6}[A-Za-z0-9]{10})$"
    ),
]
Amount = Annotated[Decimal, Field(gt=0, max_digits=14, decimal_places=2)]
# {nome} and {codice_fiscale} are the taxpayer's; {destinatario} and {qualifica} name the
# holder of a notice addressed to an heir, a coobligor or a new holder.
NOTICE_PLACEHOLDERS = (
    "{nome}", "{codice_fiscale}", "{anni}", "{totale}", "{numero_avviso}", "{firma}",
    "{destinatario}", "{qualifica}",
)  # fmt: skip


MESSAGE_PLACEHOLDERS = (
    "{nome}", "{codice_fiscale}", "{anni}", "{totale}", "{numero_avviso}", "{protocollo}",
    "{destinatario}", "{qualifica}",
)  # fmt: skip


def _only(names: tuple[str, ...]):
    """A typo must fail on save, not reach a recipient."""

    def check(text: str) -> str:
        rest = text
        for name in names:
            rest = rest.replace(name, "")
        if re.search(r"[{}]", rest):
            raise ValueError("Segnaposto ammessi: " + ", ".join(names))
        return text

    return check


NoticeText = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=20000),
    AfterValidator(_only(NOTICE_PLACEHOLDERS)),
]


class Body(BaseModel):
    model_config = ConfigDict(extra="forbid")


class YearInput(Body):
    year: Year


class YearUpdate(Body):
    reason: Text
    closed: bool | None = None
    amount: Amount | None = None
    amount_source: Text | None = None
    act_reference: Text | None = None
    notice_text: NoticeText | None = None
    notice_text_ente: NoticeText | None = None
    notice_text_privato: NoticeText | None = None
    payment_text: NoticeText | None = None
    scope: Literal["all", "private"] | None = None


class ClearanceInput(Body):
    cleared: bool
    note: Text


class CopyInput(Body):
    source_year: Year
    parts: set[Literal["indexes", "areas", "payers"]] = Field(min_length=1)


class IndexInput(Body):
    kind: Literal["category", "basin"]
    code: Short
    value: Decimal = Field(gt=0, max_digits=12, decimal_places=6)
    source: Text


class AreaInput(Body):
    tax_code: TaxCode
    category: Short
    basin: Short
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]
    surface: Decimal = Field(gt=0, max_digits=16, decimal_places=4)
    municipality: Short | None = None
    provenance: Literal["MANUAL_ENTRY", "HISTORICAL_RECONSTRUCTION", "CORRECTION"] = "MANUAL_ENTRY"
    excluded_reason: Text | None = None
    reason: Text


class PayerInput(Body):
    reason: Text
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]
    pec: Short | None = None
    address: Annotated[str, StringConstraints(max_length=255)] | None = None
    city: Short | None = None
    cap: Annotated[str, StringConstraints(pattern=r"^\d{5}$")] | None = None
    province: Annotated[str, StringConstraints(pattern=r"^[A-Z]{2}$")] | None = None
    second_name: Annotated[str, StringConstraints(max_length=255)] | None = None
    second_address: Annotated[str, StringConstraints(max_length=255)] | None = None
    second_city: Short | None = None
    second_cap: Annotated[str, StringConstraints(pattern=r"^\d{5}$")] | None = None
    second_province: Annotated[str, StringConstraints(pattern=r"^[A-Z]{2}$")] | None = None
    hold_reason: Text | None = None
    requested_amount: Amount | None = None
    requested_reference: Text | None = None


class ReasonInput(Body):
    reason: Text


class Classification(Body):
    tax_code: TaxCode
    category: Literal["comune", "ente", "privato"]


class ClassificationInput(Body):
    reason: Text
    items: list[Classification] = Field(min_length=1, max_length=500)


class SimulationInput(Body):
    amount: Amount | None = None


class BatchInput(Body):
    years: list[Year] = Field(min_length=1, max_length=50)
    note: Text | None = None


class NoticeInput(Body):
    tax_code: TaxCode
    years: set[Year] = Field(min_length=1, max_length=20)
    layout: Literal["separate", "cumulative", "attachments"]


class NoticePlanInput(Body):
    years: set[Year] = Field(min_length=1, max_length=20)
    layout: Literal["separate", "cumulative", "attachments"]


class WizardTexts(Body):
    """The texts of the Comunicazioni page, the same for every year of the campaign."""

    years: set[Year] = Field(min_length=1, max_length=20)
    notice_text: NoticeText
    notice_text_ente: NoticeText
    notice_text_privato: NoticeText
    payment_text: NoticeText


class WizardPreview(Body):
    years: set[Year] = Field(min_length=1, max_length=20)
    category: Literal["comune", "ente", "privato"]
    notice_text: NoticeText
    payment_text: NoticeText


class ProtocolInput(Body):
    reference: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)
    ]


class ArchiveInput(Body):
    ids: list[UUID] = Field(min_length=1, max_length=300)


class SubjectsInput(Body):
    """Without confirm the request only previews what would be created or linked."""

    tax_codes: list[Annotated[str, StringConstraints(min_length=11, max_length=16)]] | None = None
    confirm: bool = False


class ProvinceInput(Body):
    province: Annotated[str, StringConstraints(pattern=r"^[A-Z]{2}$")]
    reason: Text


class PecDecisionInput(Body):
    use: Literal["excel", "utenze"]
    reason: Text


class AttachmentInput(Body):
    tax_code: Annotated[str, StringConstraints(min_length=11, max_length=16)] | None = None
    kind: Literal["detail", "map", "other"]


class PecMessage(Body):
    """The common PEC message, with the placeholders filled in for every notice."""

    subject: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, min_length=1, max_length=200, pattern=r"^[^\r\n]+$"
        ),
        AfterValidator(_only(MESSAGE_PLACEHOLDERS)),
    ]
    body: Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=1, max_length=10000),
        AfterValidator(_only(MESSAGE_PLACEHOLDERS)),
    ]


class PecInput(Body):
    """Draft of a notice PEC, or of a courtesy email, in the communications outbox."""

    channel: Literal["pec", "email"] = "pec"
    account_id: UUID | None = None
    template_id: UUID | None = None
    recipient: Annotated[str, AfterValidator(address)] | None = None
    subject: MessageSubject | None = None
    body: MessageBody | None = None
    # A PEC to one of the taxpayer's additional addresses, named in `recipient`.
    additional: bool = False


class ExtraPecInput(Body):
    """An additional PEC of a taxpayer: who it is, on which document, and why."""

    address: Annotated[str, AfterValidator(address)]
    label: Short
    reference: Text
    reason: Text


def box_lines(value: str) -> str:
    """At most 20 lines of 120 characters, trailing spaces and outer blank lines dropped."""
    lines = [line.rstrip() for line in value.replace("\r\n", "\n").split("\n")]
    while lines and not lines[0]:
        lines.pop(0)
    while lines and not lines[-1]:
        lines.pop()
    if not lines:
        raise ValueError("Scrivi almeno una riga")
    if len(lines) > 20 or max(len(line) for line in lines) > 120:
        raise ValueError("Al massimo 20 righe di 120 caratteri")
    return "\n".join(lines)


class RecipientBoxInput(Body):
    """The lines of the recipient box of a taxpayer, and why."""

    text: Annotated[str, AfterValidator(box_lines)]
    reason: Text


class HolderInput(Body):
    """The Utenze subject who receives the taxpayer's notices, as what, and why."""

    subject_id: UUID
    role: Literal["heir", "coobligor", "new_holder"]
    reason: Text
    # A Comune or another public body: the approver confirms it on purpose.
    confirm_category: bool = False


class RecipientCopyInput(Body):
    """«Modifica destinatario» of a final notice: the Utenze subject and its qualification."""

    subject_id: UUID
    role: Literal["heir", "coobligor", "new_holder"]
    # A Comune or another public body: the approver confirms it on purpose.
    confirm_category: bool = False


class RecipientCopyApproval(RecipientCopyInput):
    """The fingerprint of the previewed PDF: a changed copy is never saved unseen."""

    sha256: Annotated[str, StringConstraints(pattern=r"^[a-f0-9]{64}$")]


class PecTestInput(Body):
    """A real test PEC of the previewed message, to one address that is no taxpayer's."""

    account_id: UUID
    recipient: Annotated[str, AfterValidator(address)]
    expected_preview_fingerprint: Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]
    idempotency_key: Annotated[str, Field(min_length=8, max_length=120, pattern=r"^[\w.:-]+$")]
