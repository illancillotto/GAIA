from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import hash_password
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.repositories.application_user import get_application_user_by_username


def ensure_bootstrap_admin(db: Session) -> tuple[ApplicationUser, bool]:
    user = get_application_user_by_username(db, settings.bootstrap_admin_username)
    created = user is None
    if user is None:
        user = ApplicationUser(username=settings.bootstrap_admin_username)
    user.email = settings.bootstrap_admin_email
    user.password_hash = hash_password(settings.bootstrap_admin_password)
    user.role = ApplicationUserRole.SUPER_ADMIN.value
    user.is_active = True
    user.enable_all_modules()
    db.add(user)
    db.commit()
    db.refresh(user)
    return user, created
