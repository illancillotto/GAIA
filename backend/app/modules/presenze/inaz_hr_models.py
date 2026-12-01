from sqlalchemy import CheckConstraint, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class InazHrCredential(Base):
    __tablename__ = "presenze_inaz_hr_credential"
    __table_args__ = (CheckConstraint("id = 1", name="ck_presenze_inaz_hr_singleton"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False)
    username: Mapped[str] = mapped_column(String(256), nullable=False)
    password_encrypted: Mapped[str] = mapped_column(Text, nullable=False)
