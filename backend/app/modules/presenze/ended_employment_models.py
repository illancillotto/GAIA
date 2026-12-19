"""Last day of the INAZ employments that ended, as read from the HR roster."""

from datetime import date, datetime
from uuid import UUID

from sqlalchemy import Date, DateTime, ForeignKey, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class PresenzeEndedEmployment(Base):
    __tablename__ = "presenze_ended_employments"

    collaborator_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("presenze_collaborators.id", ondelete="CASCADE"), primary_key=True
    )
    ended_on: Mapped[date] = mapped_column(Date, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
