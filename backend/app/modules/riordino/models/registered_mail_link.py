"""Link between a Riordino registered mail and the recipient's registry subject."""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.modules.riordino.models.types import RIORDINO_UUID

LINK_SOURCE_TAX_CODE = "tax_code"
LINK_SOURCE_OPERATOR = "operator"


class RiordinoRegisteredMailLink(Base):
    __tablename__ = "riordino_registered_mail_links"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    registered_mail_id: Mapped[uuid.UUID] = mapped_column(
        RIORDINO_UUID,
        ForeignKey("ruolo_tributi_registered_mails.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    subject_id: Mapped[uuid.UUID] = mapped_column(
        RIORDINO_UUID, ForeignKey("ana_subjects.id"), nullable=False, index=True
    )
    link_source: Mapped[str] = mapped_column(String(20), nullable=False)
    created_by: Mapped[int] = mapped_column(
        Integer, ForeignKey("application_users.id"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
