"""Recipient qualifications shared by single copies, cumulative notices and Poste."""

from typing import Literal

NoticeRole = Literal["heir", "coobligor", "new_holder"]

_QUALIFICATIONS = {
    "heir": "in qualità di erede di {owner}",
    "coobligor": "in qualità di coobbligato di {owner}",
    "new_holder": "in qualità di nuovo intestatario in sostituzione di {owner}",
}


def recipient_qualification(role: NoticeRole, owner: str) -> str:
    return _QUALIFICATIONS[role].format(owner=owner)
