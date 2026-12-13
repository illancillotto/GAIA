"""Recognize an explicit INAZ change-password prompt within the configured tenant."""

import re
from urllib.parse import urlsplit

PASSWORD_MESSAGE = (
    "INAZ richiede il cambio password. Cambiala nel portale INAZ, "
    "poi aggiorna l'account amministratore HR in GAIA."
)
PROMPT = re.compile(
    r"^(?:la\s+)?password\s+(?:è\s+)?scaduta(?:[.!:]|$)|"
    r"^(?:è\s+)?(?:necessario|obbligatorio)\s+(?:il\s+cambio(?:\s+della)?|cambiare\s+la)\s+password(?:[.!:]|$)",
    re.I,
)


class PasswordChangeRequired(PermissionError):
    """The portal explicitly requires the credential to be rotated."""


async def login_state(result, page, tenant):
    for frame in page.frames:
        location = urlsplit(frame.url)
        if (location.scheme, location.netloc) != (
            "https",
            "serviziweb.inaz.it",
        ) or not location.path.startswith(tenant + "/"):
            continue
        if await frame.get_by_text(PROMPT).first.is_visible():
            return "password_change_required"
    return result["authentication_state"]
