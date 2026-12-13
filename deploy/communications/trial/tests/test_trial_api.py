from types import SimpleNamespace
from unittest.mock import MagicMock

import httpx
import pytest
import trial_api as api
from fastapi import HTTPException
from trial_settings import CHANNEL, DATABASE, SENDER


@pytest.mark.parametrize(
    "accounts,profile,status",
    [
        ([], 200, 403),
        ([{"channel": "pec" if CHANNEL == "email" else "email", "sender": SENDER}], 200, 403),
        ([{"channel": "email", "sender": "email@example.org"}], 200, 403),
        ([{"channel": CHANNEL, "sender": SENDER}], 200, 200),
        ([{"channel": CHANNEL, "sender": SENDER}], 401, 401),
        (403, 200, 403),
        (502, 200, 503),
        (None, 200, 503),
    ],
)
def test_production_checks(monkeypatch, accounts, profile, status):
    client = httpx.Client

    def endpoint(request):
        assert request.url.host == "gaia-backend"
        assert request.headers["Authorization"] == "Bearer test"
        if accounts is None:
            raise httpx.ConnectTimeout("offline")
        if request.url.path == "/communications/accounts":
            return httpx.Response(accounts if isinstance(accounts, int) else 200, json=accounts)
        assert request.url.path == "/auth/me"
        return httpx.Response(profile, json={"id": 9, "username": "test"})

    def make_client(**opts):
        return client(transport=httpx.MockTransport(endpoint), **opts)

    monkeypatch.setattr(api.httpx, "Client", make_client)
    if status == 200:
        assert api.production_identity("test")["id"] == 9
    else:
        with pytest.raises(HTTPException) as exc:
            api.production_identity("test")
        assert exc.value.status_code == status


@pytest.mark.parametrize("scenario", ["new", "existing", "concurrent", "missing_sections"])
def test_attributed_operator(monkeypatch, scenario):
    db = MagicMock()
    db.get_bind.return_value.url = SimpleNamespace(host="db", database=DATABASE)
    existing = api.ApplicationUser(id=3, username="gaia-ced-9")
    db.scalar.side_effect = {
        "new": [None, None],
        "existing": [existing],
        "concurrent": [None, existing],
        "missing_sections": [None, None],
    }[scenario]
    db.scalars.return_value = (
        [] if scenario == "missing_sections" else [SimpleNamespace(id=1), SimpleNamespace(id=2)]
    )
    monkeypatch.setattr(api, "production_identity", lambda token: {"id": 9, "username": "test"})
    if scenario == "missing_sections":
        with pytest.raises(HTTPException, match="503"):
            api.trial_operator(db, "test")
        db.commit.assert_not_called()
        return
    actor = api.trial_operator(db, "test")
    assert actor.username == "gaia-ced-9"
    if scenario == "new":
        assert actor.role == "operator" and actor.full_name == "test"
        assert actor.module_ruolo and not actor.module_accessi
        grants = list(db.add_all.call_args.args[0])
        assert {grant.section_id for grant in grants} == {1, 2}
    else:
        assert actor is existing
        db.add.assert_not_called()
