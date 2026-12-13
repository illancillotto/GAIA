from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, Integer, String, Text, func, update
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class InazHrCredential(Base):
    __tablename__ = "presenze_inaz_hr_credential"
    __table_args__ = (CheckConstraint("id = 1", name="ck_presenze_inaz_hr_singleton"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False)
    username: Mapped[str] = mapped_column(String(256), nullable=False)
    password_encrypted: Mapped[str] = mapped_column(Text, nullable=False)
    password_change_required_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


def mark_password_change(db, encrypted):
    db.execute(
        update(InazHrCredential)
        .where(
            InazHrCredential.id == 1,
            InazHrCredential.password_encrypted == encrypted,
            InazHrCredential.password_change_required_at.is_(None),
        )
        .values(password_change_required_at=func.now())
    )
    db.commit()
