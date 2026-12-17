import re
from datetime import datetime

from email_validator import EmailNotValidError, validate_email
from pydantic import BaseModel, ConfigDict, Field, field_validator

LOCAL_EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.local$", re.IGNORECASE)


def normalize_email(value: str) -> str:
    candidate = value.strip()
    try:
        return validate_email(candidate, check_deliverability=False).normalized
    except EmailNotValidError as exc:
        if LOCAL_EMAIL_PATTERN.fullmatch(candidate):
            return candidate.lower()
        raise ValueError("Invalid email address") from exc


class ApplicationUserCreate(BaseModel):
    username: str
    email: str
    full_name: str | None = None
    office_location: str | None = None
    phone_extension: str | None = None
    password: str | None = None
    role: str = "viewer"
    is_active: bool = True
    module_accessi: bool = True
    module_rete: bool = False
    module_inventario: bool = False
    module_dotazioni: bool = False
    module_posta: bool = False
    module_gis: bool = False
    module_catasto: bool = False
    module_utenze: bool = False
    module_operazioni: bool = False
    module_riordino: bool = False
    module_ruolo: bool = False
    module_presenze: bool = False
    module_organigramma: bool = False

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        return normalize_email(value)

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str | None) -> str | None:
        if value is not None and len(value) < 8:
            raise ValueError("Password must be at least 8 characters")
        return value


class ApplicationUserUpdate(BaseModel):
    email: str | None = None
    full_name: str | None = None
    office_location: str | None = None
    phone_extension: str | None = None
    password: str | None = None
    role: str | None = None
    is_active: bool | None = None
    module_accessi: bool | None = None
    module_rete: bool | None = None
    module_inventario: bool | None = None
    module_dotazioni: bool | None = None
    module_posta: bool | None = None
    module_gis: bool | None = None
    module_catasto: bool | None = None
    module_utenze: bool | None = None
    module_operazioni: bool | None = None
    module_riordino: bool | None = None
    module_ruolo: bool | None = None
    module_presenze: bool | None = None
    module_organigramma: bool | None = None

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return normalize_email(value)

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str | None) -> str | None:
        if value is not None and len(value) < 8:
            raise ValueError("Password must be at least 8 characters")
        return value


class ApplicationUserModulesUpdate(BaseModel):
    module_accessi: bool
    module_rete: bool
    module_inventario: bool
    module_gis: bool = False
    module_catasto: bool
    module_utenze: bool
    module_operazioni: bool
    module_riordino: bool
    module_ruolo: bool
    module_presenze: bool
    module_organigramma: bool = False


class ApplicationUserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    class GateMobileConsoleSummary(BaseModel):
        operator_id: str
        enabled: bool
        role: str | None = None

    id: int
    username: str
    email: str
    full_name: str | None = None
    office_location: str | None = None
    phone_extension: str | None = None
    role: str
    is_active: bool
    module_accessi: bool
    module_rete: bool
    module_inventario: bool
    module_dotazioni: bool = False
    module_posta: bool = False
    module_gis: bool
    module_catasto: bool
    module_utenze: bool
    module_operazioni: bool
    module_riordino: bool
    module_ruolo: bool
    module_presenze: bool
    module_organigramma: bool
    enabled_modules: list[str]
    created_at: datetime
    last_login_at: datetime | None = None
    last_login_ip: str | None = None
    login_count: int
    gate_mobile_console: GateMobileConsoleSummary | None = None
    updated_at: datetime


class ApplicationUserListResponse(BaseModel):
    items: list[ApplicationUserResponse]
    total: int = Field(ge=0)


class QgisDesktopAccessStatusResponse(BaseModel):
    enabled: bool
    username: str
    layer_count: int = Field(ge=0)


class QgisDesktopCredentialsResponse(QgisDesktopAccessStatusResponse):
    password: str = Field(min_length=1)
