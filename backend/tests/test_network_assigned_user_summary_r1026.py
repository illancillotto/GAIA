"""R1026 characterization of ``_serialize_assigned_user``.

Pins the summary fields copied from a transient ``ApplicationUser`` and the
``is_placeholder_profile`` rule: inactive users with an ``@users.local`` email
only. No database session and no network access are involved.
"""

import pytest

from app.models.application_user import ApplicationUser
from app.modules.network.router.helpers import devices

PLACEHOLDER_CASES: list[tuple[str, bool, str, bool]] = [
    ("inactive_local", False, "mrossi@users.local", True),
    ("active_local", True, "mrossi@users.local", False),
    ("inactive_other_domain", False, "mrossi@example.it", False),
    ("active_other_domain", True, "mrossi@example.it", False),
    ("inactive_local_uppercase", False, "mrossi@USERS.LOCAL", False),
    ("inactive_local_prefix_only", False, "mrossi@users.local.it", False),
]


@pytest.mark.parametrize(
    ("is_active", "email", "expected"),
    [(active, email, expected) for _id, active, email, expected in PLACEHOLDER_CASES],
    ids=[case[0] for case in PLACEHOLDER_CASES],
)
def test_serialize_assigned_user_placeholder_rule(
    is_active: bool, email: str, expected: bool
) -> None:
    user = ApplicationUser(id=7, username="mrossi", email=email, is_active=is_active)

    summary = devices._serialize_assigned_user(user)

    assert summary.is_placeholder_profile is expected
    assert summary.email == email
    assert summary.is_active is is_active


def test_serialize_assigned_user_copies_profile_fields() -> None:
    user = ApplicationUser(
        id=11,
        username="lbianchi",
        email="lbianchi@example.it",
        is_active=True,
        full_name="Luca Bianchi",
        office_location="Sede centrale",
        phone_extension="204",
    )

    summary = devices._serialize_assigned_user(user)

    assert summary.model_dump() == {
        "id": 11,
        "username": "lbianchi",
        "email": "lbianchi@example.it",
        "is_active": True,
        "full_name": "Luca Bianchi",
        "office_location": "Sede centrale",
        "phone_extension": "204",
        "is_placeholder_profile": False,
    }


def test_serialize_assigned_user_optional_fields_default_to_none() -> None:
    user = ApplicationUser(id=3, username="u3", email="u3@example.it", is_active=True)

    summary = devices._serialize_assigned_user(user)

    assert (summary.full_name, summary.office_location, summary.phone_extension) == (
        None,
        None,
        None,
    )
