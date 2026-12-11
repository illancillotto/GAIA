"""Ended INAZ employments of a person whose GAIA identity now follows a newer one."""

from datetime import date, datetime
from uuid import UUID

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Text, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class PresenzePreviousEmployment(Base):
    __tablename__ = "presenze_previous_employments"
    __table_args__ = (
        CheckConstraint("ended_on < successor_started_on", name="ck_previous_employment_dates"),
        CheckConstraint(
            "collaborator_id <> successor_collaborator_id", name="ck_previous_employment_distinct"
        ),
    )

    collaborator_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("presenze_collaborators.id", ondelete="RESTRICT"), primary_key=True
    )
    successor_collaborator_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("presenze_collaborators.id", ondelete="RESTRICT"),
        nullable=False,
        unique=True,
    )
    application_user_id: Mapped[int] = mapped_column(
        ForeignKey("application_users.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    ended_on: Mapped[date] = mapped_column(Date, nullable=False)
    successor_started_on: Mapped[date] = mapped_column(Date, nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    changed_by_user_id: Mapped[int] = mapped_column(
        ForeignKey("application_users.id", ondelete="RESTRICT"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
