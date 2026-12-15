"""Drainage contributions. Every table is year-parametric: no year is special."""

from datetime import datetime
from decimal import Decimal
from uuid import UUID, uuid4

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class ScarichiYear(Base):
    __tablename__ = "ruolo_scarichi_years"
    __table_args__ = (
        CheckConstraint("scope IN ('all', 'private')", name="ck_scarichi_year_scope"),
    )

    year: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False)
    closed: Mapped[bool] = mapped_column(Boolean, default=False)
    amount: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    amount_source: Mapped[str | None] = mapped_column(Text)
    act_reference: Mapped[str | None] = mapped_column(Text)
    # Texts written by the office: GAIA never supplies legal wording of its own.
    # One text per kind of recipient: notice_text is the one for the Comuni.
    notice_text: Mapped[str | None] = mapped_column(Text)
    notice_text_ente: Mapped[str | None] = mapped_column(Text)
    notice_text_privato: Mapped[str | None] = mapped_column(Text)
    payment_text: Mapped[str | None] = mapped_column(Text)
    # Administrative clearance, distinct from the technical approval of a run.
    notices_cleared: Mapped[bool] = mapped_column(Boolean, default=False)
    clearance_note: Mapped[str | None] = mapped_column(Text)
    # "private": the whole amount is allocated, but only private payers are charged.
    scope: Mapped[str] = mapped_column(String(10), default="all", server_default="all")


class ScarichiIndex(Base):
    __tablename__ = "ruolo_scarichi_indexes"

    year: Mapped[int] = mapped_column(ForeignKey("ruolo_scarichi_years.year"), primary_key=True)
    kind: Mapped[str] = mapped_column(String(16), primary_key=True)
    code: Mapped[str] = mapped_column(String(120), primary_key=True)
    value: Mapped[Decimal] = mapped_column(Numeric(12, 6))
    source: Mapped[str | None] = mapped_column(Text)
    verified: Mapped[bool] = mapped_column(Boolean, default=False)


class ScarichiPayer(Base):
    """Obliged party as known for one year; subject_id links the Utenze registry."""

    __tablename__ = "ruolo_scarichi_payers"
    __table_args__ = (
        CheckConstraint(
            "category IN ('comune', 'ente', 'privato')", name="ck_scarichi_payer_category"
        ),
    )

    year: Mapped[int] = mapped_column(ForeignKey("ruolo_scarichi_years.year"), primary_key=True)
    tax_code: Mapped[str] = mapped_column(String(16), primary_key=True)
    name: Mapped[str] = mapped_column(String(255))
    subject_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("ana_subjects.id", ondelete="SET NULL"), index=True
    )
    pec: Mapped[str | None] = mapped_column(String(255))
    address: Mapped[str | None] = mapped_column(String(255))
    city: Mapped[str | None] = mapped_column(String(120))
    cap: Mapped[str | None] = mapped_column(String(10))
    # Poste needs the province; the workbook does not carry it.
    province: Mapped[str | None] = mapped_column(String(2))
    # A second postal address, e.g. an office of the same payer: one more registered letter.
    second_name: Mapped[str | None] = mapped_column(String(255))
    second_address: Mapped[str | None] = mapped_column(String(255))
    second_city: Mapped[str | None] = mapped_column(String(120))
    second_cap: Mapped[str | None] = mapped_column(String(10))
    second_province: Mapped[str | None] = mapped_column(String(2))
    hold_reason: Mapped[str | None] = mapped_column(Text)
    requested_amount: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    requested_reference: Mapped[str | None] = mapped_column(Text)
    # Decided by an operator; None means not classified yet. private follows the
    # category (privato) and stays for the years charged to private payers only.
    category: Mapped[str | None] = mapped_column(String(10))
    private: Mapped[bool | None] = mapped_column(Boolean)


class ScarichiImport(Base):
    __tablename__ = "ruolo_scarichi_imports"
    __table_args__ = (UniqueConstraint("year", "sha256"),)

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    year: Mapped[int] = mapped_column(ForeignKey("ruolo_scarichi_years.year"), index=True)
    filename: Mapped[str] = mapped_column(String(255))
    sha256: Mapped[str] = mapped_column(String(64))
    content: Mapped[bytes] = mapped_column(LargeBinary, deferred=True)
    status: Mapped[str] = mapped_column(String(16), default="staged")
    parsed: Mapped[dict] = mapped_column(JSON)
    actor_id: Mapped[int] = mapped_column(ForeignKey("application_users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ScarichiArea(Base):
    __tablename__ = "ruolo_scarichi_areas"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    # Stable identity of the same area across copied years.
    lineage_id: Mapped[UUID] = mapped_column(Uuid, default=uuid4, index=True)
    year: Mapped[int] = mapped_column(ForeignKey("ruolo_scarichi_years.year"), index=True)
    tax_code: Mapped[str] = mapped_column(String(16), index=True)
    category: Mapped[str] = mapped_column(String(120))
    basin: Mapped[str] = mapped_column(String(120))
    name: Mapped[str] = mapped_column(String(255))
    surface: Mapped[Decimal] = mapped_column(Numeric(16, 4))
    municipality: Mapped[str | None] = mapped_column(String(120))
    # Cadastral and drainage references: roads and towns often have no parcel.
    references: Mapped[dict] = mapped_column(JSON, default=dict)
    provenance: Mapped[str] = mapped_column(String(32))
    source_year: Mapped[int | None] = mapped_column(Integer)
    import_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("ruolo_scarichi_imports.id"), index=True
    )
    source_row: Mapped[int | None] = mapped_column(Integer)
    verified: Mapped[bool] = mapped_column(Boolean, default=False)
    excluded_reason: Mapped[str | None] = mapped_column(Text)


class ScarichiRun(Base):
    """Immutable calculation: indexes, areas and recipients are stored by value."""

    __tablename__ = "ruolo_scarichi_runs"
    __table_args__ = (UniqueConstraint("year", "version"),)

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    year: Mapped[int] = mapped_column(ForeignKey("ruolo_scarichi_years.year"), index=True)
    version: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(16), default="calculated")
    rules_version: Mapped[str] = mapped_column(String(32))
    input_hash: Mapped[str] = mapped_column(String(64))
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    weighted_total: Mapped[Decimal] = mapped_column(Numeric(28, 10))
    allocated: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    inputs: Mapped[dict] = mapped_column(JSON)
    anomalies: Mapped[list] = mapped_column(JSON)
    reconciliation: Mapped[dict | None] = mapped_column(JSON)
    note: Mapped[str | None] = mapped_column(Text)
    actor_id: Mapped[int] = mapped_column(ForeignKey("application_users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ScarichiRunPayer(Base):
    __tablename__ = "ruolo_scarichi_run_payers"

    run_id: Mapped[UUID] = mapped_column(ForeignKey("ruolo_scarichi_runs.id"), primary_key=True)
    tax_code: Mapped[str] = mapped_column(String(16), primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(255))
    surface: Mapped[Decimal] = mapped_column(Numeric(18, 4))
    weighted: Mapped[Decimal] = mapped_column(Numeric(28, 10))
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    recipient: Mapped[dict] = mapped_column(JSON)
    lines: Mapped[list] = mapped_column(JSON)


_ROLE_CHECK = "recipient_role IS NULL OR recipient_role IN ('heir', 'coobligor', 'new_holder')"
_ORIGINAL = text("copy_of_id IS NULL")
_COPY = text("copy_of_id IS NOT NULL")
_COPY_CHECK = (
    "copy_of_id IS NULL OR (recipient_role IS NOT NULL AND recipient_subject_id IS NOT NULL)"
)


class ScarichiNotice(Base):
    __tablename__ = "ruolo_scarichi_notices"
    __table_args__ = (
        UniqueConstraint("emission_year", "progressive", name="uq_scarichi_notice_progressive"),
        CheckConstraint(_ROLE_CHECK, name="ck_scarichi_notice_recipient_role"),
        CheckConstraint(_COPY_CHECK, name="ck_scarichi_notice_copy_recipient"),
        # A recipient copy repeats the number of its original: unique among originals.
        Index(
            "uq_scarichi_notice_number",
            "notice_number",
            unique=True,
            postgresql_where=_ORIGINAL,
            sqlite_where=_ORIGINAL,
        ),
        Index(
            "uq_scarichi_notice_copy_recipient",
            "copy_of_id",
            "recipient_subject_id",
            unique=True,
            postgresql_where=_COPY,
            sqlite_where=_COPY,
        ),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    # Assigned when the notice becomes final; drafts have no number.
    notice_number: Mapped[str | None] = mapped_column(String(40))
    emission_year: Mapped[int | None] = mapped_column(Integer)
    progressive: Mapped[int | None] = mapped_column(Integer)
    # Notice Register document created when the protocol is recorded.
    register_document_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("ruolo_notice_documents.id", name="fk_scarichi_notice_register_document"),
        index=True,
    )
    tax_code: Mapped[str] = mapped_column(String(16), index=True)
    name: Mapped[str] = mapped_column(String(255))
    total: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    status: Mapped[str] = mapped_column(String(16), default="draft")
    template_version: Mapped[str] = mapped_column(String(32))
    pdf: Mapped[bytes] = mapped_column(LargeBinary, deferred=True)
    sha256: Mapped[str] = mapped_column(String(64))
    protocol_reference: Mapped[str | None] = mapped_column(String(160))
    cancel_reason: Mapped[str | None] = mapped_column(Text)
    actor_id: Mapped[int] = mapped_column(ForeignKey("application_users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # The recipient printed instead of the taxpayer (heir, coobligor, new holder): copied
    # from the active holder whenever a draft is drawn, frozen with the final notice.
    # The debt stays the taxpayer's: number, positions, amounts and attachments.
    recipient_subject_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("ana_subjects.id", name="fk_scarichi_notice_recipient_subject")
    )
    recipient_role: Mapped[str | None] = mapped_column(String(16))
    recipient_name: Mapped[str | None] = mapped_column(String(255))
    recipient_tax_code: Mapped[str | None] = mapped_column(String(16))
    qualification: Mapped[str | None] = mapped_column(Text)
    # Postal fields of the Poste letter (name, name_extra, address, cap, city, province)
    # and the PEC printed on the notice.
    recipient: Mapped[dict | None] = mapped_column(JSON)
    # A copy of a final notice for another recipient (heir, coobligor, new holder): same
    # number, positions and frozen attachments, its own recipient, protocol and Register entry.
    copy_of_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("ruolo_scarichi_notices.id", name="fk_scarichi_notice_copy_of"), index=True
    )
    # The original replaced by its copies: it no longer leaves on any channel.
    replaced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    replaced_by: Mapped[int | None] = mapped_column(
        ForeignKey("application_users.id", name="fk_scarichi_notice_replaced_by")
    )


class ScarichiNoticePosition(Base):
    """active_key is "year:tax_code" while the notice lives: one debt, one notice."""

    __tablename__ = "ruolo_scarichi_notice_positions"

    notice_id: Mapped[UUID] = mapped_column(
        ForeignKey("ruolo_scarichi_notices.id"), primary_key=True
    )
    year: Mapped[int] = mapped_column(ForeignKey("ruolo_scarichi_years.year"), primary_key=True)
    run_id: Mapped[UUID] = mapped_column(ForeignKey("ruolo_scarichi_runs.id"))
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    active_key: Mapped[str | None] = mapped_column(String(32), unique=True)


class ScarichiAttachment(Base):
    """A map or area detail supplied by the office. Rows are immutable: a new upload
    of the same payer and kind supersedes the old one instead of overwriting it."""

    __tablename__ = "ruolo_scarichi_attachments"
    __table_args__ = (UniqueConstraint("year", "sha256", name="uq_scarichi_attachment_sha"),)

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    year: Mapped[int] = mapped_column(ForeignKey("ruolo_scarichi_years.year"), index=True)
    tax_code: Mapped[str | None] = mapped_column(String(16), index=True)
    kind: Mapped[str] = mapped_column(String(16))  # map | detail | other
    filename: Mapped[str] = mapped_column(String(255))
    # Name of the ZIP the file came from: files of one ZIP belong to one payer.
    source_archive: Mapped[str | None] = mapped_column(String(255))
    content: Mapped[bytes] = mapped_column(LargeBinary, deferred=True)
    sha256: Mapped[str] = mapped_column(String(64))
    size: Mapped[int] = mapped_column(Integer)
    pages: Mapped[int] = mapped_column(Integer)
    # How the payer was found: tax_code (read in the PDF), filename, manual.
    match_method: Mapped[str | None] = mapped_column(String(16))
    match_note: Mapped[str | None] = mapped_column(Text)
    superseded_by: Mapped[UUID | None] = mapped_column(ForeignKey("ruolo_scarichi_attachments.id"))
    actor_id: Mapped[int] = mapped_column(ForeignKey("application_users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ScarichiNoticeAttachment(Base):
    """Attachments frozen with the final notice: what is sent is what was approved."""

    __tablename__ = "ruolo_scarichi_notice_attachments"

    notice_id: Mapped[UUID] = mapped_column(
        ForeignKey("ruolo_scarichi_notices.id"), primary_key=True
    )
    attachment_id: Mapped[UUID] = mapped_column(
        ForeignKey("ruolo_scarichi_attachments.id"), primary_key=True
    )
    position: Mapped[int] = mapped_column(Integer)


class ScarichiAudit(Base):
    __tablename__ = "ruolo_scarichi_audit"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    year: Mapped[int | None] = mapped_column(Integer, index=True)
    action: Mapped[str] = mapped_column(String(40))
    entity: Mapped[str] = mapped_column(String(80))
    before: Mapped[dict | None] = mapped_column(JSON)
    after: Mapped[dict | None] = mapped_column(JSON)
    reason: Mapped[str | None] = mapped_column(Text)
    actor_id: Mapped[int] = mapped_column(ForeignKey("application_users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ScarichiPecTest(Base):
    """A real test PEC of a notice: never a notification, sent only to allowlisted addresses."""

    __tablename__ = "ruolo_scarichi_pec_tests"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    notice_id: Mapped[UUID] = mapped_column(ForeignKey("ruolo_scarichi_notices.id"), index=True)
    message_id: Mapped[UUID] = mapped_column(ForeignKey("communication_messages.id"), unique=True)
    account_id: Mapped[UUID] = mapped_column(Uuid)
    recipient: Mapped[str] = mapped_column(String(320))
    notice_status: Mapped[str] = mapped_column(String(20))
    idempotency_key: Mapped[str] = mapped_column(String(120), unique=True)
    request_digest: Mapped[str] = mapped_column(String(64))
    preview_fingerprint: Mapped[str] = mapped_column(String(64))
    snapshot_fingerprint: Mapped[str] = mapped_column(String(64))
    package_sha256: Mapped[str | None] = mapped_column(String(64))
    mime_size: Mapped[int] = mapped_column(Integer)
    actor_id: Mapped[int] = mapped_column(ForeignKey("application_users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ScarichiExtraPec(Base):
    """An additional PEC of a taxpayer, e.g. a liquidator: valid for every year, never in Utenze.

    The notice is notified by delivery to the main PEC; these receive the same message
    as additional evidence. A revoked row keeps the history of what was sent to it.
    """

    __tablename__ = "ruolo_scarichi_extra_pecs"
    __table_args__ = (
        CheckConstraint("state IN ('active', 'revoked')", name="ck_scarichi_extra_pec_state"),
        Index(
            "uq_scarichi_extra_pec_active",
            "tax_code",
            "address",
            unique=True,
            postgresql_where=text("state = 'active'"),
            sqlite_where=text("state = 'active'"),
        ),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    tax_code: Mapped[str] = mapped_column(String(16), index=True)
    # Lower case, validated as the recipients of the communications module.
    address: Mapped[str] = mapped_column(String(254))
    label: Mapped[str] = mapped_column(String(120))
    reference: Mapped[str] = mapped_column(Text)
    state: Mapped[str] = mapped_column(String(10), default="active", server_default="active")
    reason: Mapped[str] = mapped_column(Text)
    actor_id: Mapped[int] = mapped_column(ForeignKey("application_users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    revoked_by: Mapped[int | None] = mapped_column(ForeignKey("application_users.id"))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoke_reason: Mapped[str | None] = mapped_column(Text)


class ScarichiRecipientBox(Base):
    """The recipient box of a taxpayer's notices written by the office, line by line.

    For the cases the card cannot express (a liquidator, a body «per conoscenza»): the
    drafts print these lines instead of the name, address, codice fiscale and PEC drawn
    from the card. One active box per codice fiscale; a revoked row keeps the history.
    """

    __tablename__ = "ruolo_scarichi_recipient_boxes"
    __table_args__ = (
        CheckConstraint("state IN ('active', 'revoked')", name="ck_scarichi_recipient_box_state"),
        Index(
            "uq_scarichi_recipient_box_active",
            "tax_code",
            unique=True,
            postgresql_where=text("state = 'active'"),
            sqlite_where=text("state = 'active'"),
        ),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    tax_code: Mapped[str] = mapped_column(String(16), index=True)
    text: Mapped[str] = mapped_column(Text)
    state: Mapped[str] = mapped_column(String(10), default="active", server_default="active")
    reason: Mapped[str] = mapped_column(Text)
    actor_id: Mapped[int] = mapped_column(ForeignKey("application_users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    revoked_by: Mapped[int | None] = mapped_column(ForeignKey("application_users.id"))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoke_reason: Mapped[str | None] = mapped_column(Text)


class ScarichiHolder(Base):
    """Who receives the notices of a taxpayer instead of them: an heir, a coobligor, a new
    holder. One active row per codice fiscale; a revoked row keeps the history.

    The drafts of the taxpayer are addressed to the holder when they are drawn; the final
    notices keep the recipient they were finalized with.
    """

    __tablename__ = "ruolo_scarichi_holders"
    __table_args__ = (
        CheckConstraint("state IN ('active', 'revoked')", name="ck_scarichi_holder_state"),
        CheckConstraint(
            "role IN ('heir', 'coobligor', 'new_holder')", name="ck_scarichi_holder_role"
        ),
        Index(
            "uq_scarichi_holder_active",
            "tax_code",
            unique=True,
            postgresql_where=text("state = 'active'"),
            sqlite_where=text("state = 'active'"),
        ),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    tax_code: Mapped[str] = mapped_column(String(16), index=True)
    subject_id: Mapped[UUID] = mapped_column(
        ForeignKey("ana_subjects.id", ondelete="RESTRICT"), index=True
    )
    role: Mapped[str] = mapped_column(String(16))
    reason: Mapped[str] = mapped_column(Text)
    state: Mapped[str] = mapped_column(String(10), default="active", server_default="active")
    actor_id: Mapped[int] = mapped_column(ForeignKey("application_users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    revoked_by: Mapped[int | None] = mapped_column(ForeignKey("application_users.id"))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoke_reason: Mapped[str | None] = mapped_column(Text)


TABLES = [
    model.__table__
    for model in (
        ScarichiYear,
        ScarichiIndex,
        ScarichiPayer,
        ScarichiImport,
        ScarichiArea,
        ScarichiRun,
        ScarichiRunPayer,
        ScarichiNotice,
        ScarichiNoticePosition,
        ScarichiAttachment,
        ScarichiNoticeAttachment,
        ScarichiAudit,
        ScarichiPecTest,
        ScarichiExtraPec,
        ScarichiRecipientBox,
        ScarichiHolder,
    )
]
