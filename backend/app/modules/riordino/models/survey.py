"""Indagine: the first block of a land reorganisation.

It collects the registry of everybody holding land in a district, the summons letter
to send them and the declaration each of them signs at the office. A survey keeps its
own copy of the registry: later cadastral updates do not change who was summoned.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    LargeBinary,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.modules.riordino.models.types import RIORDINO_JSON, RIORDINO_UUID

USERS = "application_users.id"


class RiordinoSurvey(Base):
    __tablename__ = "riordino_surveys"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    title: Mapped[str] = mapped_column(String(200))
    district_code: Mapped[str] = mapped_column(String(20), index=True)
    district_name: Mapped[str | None] = mapped_column(String(200))
    # Sheets named in the letter: [{"comune": "Uras", "fogli": ["8", "9"]}].
    letter_area: Mapped[list] = mapped_column(RIORDINO_JSON, default=list)
    letter_config: Mapped[dict] = mapped_column(RIORDINO_JSON, default=dict)
    declaration_config: Mapped[dict] = mapped_column(RIORDINO_JSON, default=dict)
    created_by: Mapped[int] = mapped_column(Integer, ForeignKey(USERS))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class RiordinoSurveyParcel(Base):
    __tablename__ = "riordino_survey_parcels"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    survey_id: Mapped[uuid.UUID] = mapped_column(
        RIORDINO_UUID, ForeignKey("riordino_surveys.id", ondelete="CASCADE"), index=True
    )
    cat_particella_id: Mapped[uuid.UUID | None] = mapped_column(
        RIORDINO_UUID, ForeignKey("cat_particelle.id", ondelete="SET NULL")
    )
    comune: Mapped[str] = mapped_column(String(100))
    sezione: Mapped[str | None] = mapped_column(String(10))
    foglio: Mapped[str] = mapped_column(String(10))
    particella: Mapped[str] = mapped_column(String(20))
    sub: Mapped[str | None] = mapped_column(String(20))
    maglia: Mapped[str | None] = mapped_column(String(64))
    lotto: Mapped[str | None] = mapped_column(String(64))
    riordino_code: Mapped[str | None] = mapped_column(String(64))
    area_sqm: Mapped[float | None] = mapped_column(Numeric(14, 2))
    in_letter_area: Mapped[bool] = mapped_column(Boolean, default=False)


class RiordinoSurveyContact(Base):
    __tablename__ = "riordino_survey_contacts"
    __table_args__ = (
        UniqueConstraint("survey_id", "tax_code", name="uq_riordino_survey_contact_tax_code"),
        CheckConstraint("kind IN ('PF','PG')", name="ck_riordino_survey_contact_kind"),
        CheckConstraint(
            "source IN ('catasto','puntofisco','manuale')",
            name="ck_riordino_survey_contact_source",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    survey_id: Mapped[uuid.UUID] = mapped_column(
        RIORDINO_UUID, ForeignKey("riordino_surveys.id", ondelete="CASCADE"), index=True
    )
    subject_id: Mapped[uuid.UUID | None] = mapped_column(
        RIORDINO_UUID, ForeignKey("ana_subjects.id", ondelete="SET NULL"), index=True
    )
    tax_code: Mapped[str] = mapped_column(String(32))
    # Codes the Catasto gives this person: they stay when the office corrects ``tax_code``,
    # and a company can have two. Without them a refresh would add the person again.
    catasto_codes: Mapped[list] = mapped_column(RIORDINO_JSON, default=list)
    kind: Mapped[str] = mapped_column(String(2))
    display_name: Mapped[str] = mapped_column(String(512))
    last_name: Mapped[str | None] = mapped_column(String(255))
    first_name: Mapped[str | None] = mapped_column(String(255))
    birth_date: Mapped[date | None] = mapped_column(Date)
    birth_place: Mapped[str | None] = mapped_column(String(255))
    address: Mapped[str | None] = mapped_column(String(255))
    city: Mapped[str | None] = mapped_column(String(255))
    cap: Mapped[str | None] = mapped_column(String(16))
    province: Mapped[str | None] = mapped_column(String(2))
    phone: Mapped[str | None] = mapped_column(String(64))
    email: Mapped[str | None] = mapped_column(String(255))
    deceased: Mapped[bool] = mapped_column(Boolean, default=False)
    source: Mapped[str] = mapped_column(String(20), default="catasto")
    selected_for_letter: Mapped[bool] = mapped_column(Boolean, default=False)
    notes: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class RiordinoSurveyContactParcel(Base):
    __tablename__ = "riordino_survey_contact_parcels"

    contact_id: Mapped[uuid.UUID] = mapped_column(
        RIORDINO_UUID,
        ForeignKey("riordino_survey_contacts.id", ondelete="CASCADE"),
        primary_key=True,
    )
    parcel_id: Mapped[uuid.UUID] = mapped_column(
        RIORDINO_UUID,
        ForeignKey("riordino_survey_parcels.id", ondelete="CASCADE"),
        primary_key=True,
        index=True,
    )


class RiordinoSurveyDeclaration(Base):
    """The declaration filled in at the office, at most one per contact."""

    __tablename__ = "riordino_survey_declarations"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    contact_id: Mapped[uuid.UUID] = mapped_column(
        RIORDINO_UUID,
        ForeignKey("riordino_survey_contacts.id", ondelete="RESTRICT"),
        unique=True,
    )
    parcels_text: Mapped[str] = mapped_column(Text, default="")
    provenance: Mapped[str] = mapped_column(Text, default="")
    possession_over_20_years: Mapped[bool] = mapped_column(Boolean, default=False)
    authorizes_merge: Mapped[bool] = mapped_column(Boolean, default=False)
    place: Mapped[str | None] = mapped_column(String(100))
    signed_on: Mapped[date | None] = mapped_column(Date)
    official_name: Mapped[str | None] = mapped_column(String(200))
    # Scan of the signed paper, identity document included.
    signed_pdf: Mapped[bytes | None] = mapped_column(LargeBinary, deferred=True)
    signed_filename: Mapped[str | None] = mapped_column(String(255))
    updated_by: Mapped[int] = mapped_column(Integer, ForeignKey(USERS))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
