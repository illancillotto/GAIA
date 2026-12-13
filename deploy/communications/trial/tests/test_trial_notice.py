import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock
from uuid import uuid4

import prove
import pytest
from fastapi import HTTPException


@pytest.fixture
def db():
    session = MagicMock()
    session.get_bind.return_value.url = SimpleNamespace(host="db", database=prove.DATABASE)
    return session


def test_environment(db):
    prove.guard(db)
    db.get_bind.return_value.url.host = "production"
    with pytest.raises(RuntimeError):
        prove.guard(db)


def test_template(db, tmp_path, monkeypatch):
    path = tmp_path / "template.json"
    monkeypatch.setattr(prove, "Path", lambda _: path)
    path.write_text(json.dumps({"code": "wrong", "version": 5}))
    db.scalar.return_value = None
    with pytest.raises(RuntimeError):
        prove.office(db)
    source = {
        "code": f"sollecito_2021_ufficio_{prove.CHANNEL}",
        "version": 5,
        "subject": "avviso",
        "body": prove.PREFIX + json.dumps([{"kind": "paragraph", "text": "Prova"}]),
    }
    path.write_text(json.dumps(source))
    template = prove.office(db)
    assert template.channel == prove.CHANNEL and template.version == 5
    assert template.subject == "[COLLAUDO GAIA] avviso"
    db.scalar.return_value = template
    assert prove.office(db) is template


def test_invalid_or_repeated(db):
    actor = SimpleNamespace(id=1)
    key = uuid4()
    with pytest.raises(HTTPException) as error:
        prove.make_trial(prove.Trial(recipient="invalido", request_id=key), db, actor)
    assert error.value.status_code == 422
    db.scalar.return_value = SimpleNamespace(notice_number="existing")
    assert prove.make_trial(
        prove.Trial(recipient="test@example.org", request_id=key), db, actor
    ) == {"numero": "existing"}
    db.add.assert_not_called()


@pytest.mark.parametrize("failure", [None, "commit", "partial_pdf"])
def test_generate(db, tmp_path, monkeypatch, failure):
    monkeypatch.setattr(prove, "Path", lambda _: tmp_path)
    monkeypatch.setattr(prove, "office", MagicMock())
    monkeypatch.setattr(prove.pdf, "render_preview", lambda source: b"pdf")
    monkeypatch.setattr(prove.ruolo_source, "inspect", MagicMock())
    monkeypatch.setattr(prove.store, "event", MagicMock())
    monkeypatch.setattr(prove, "get_credential_fernet", MagicMock())
    db.scalar.side_effect = [None, SimpleNamespace(id=2) if failure else None, None]
    trial = prove.Trial(recipient="test@example.org", request_id=uuid4())
    actor = SimpleNamespace(id=1)
    if failure:
        if failure == "commit":
            db.commit.side_effect = RuntimeError("transazione interrotta")
            expected = RuntimeError
        else:

            def partial_write(path, data):
                with path.open("wb") as stream:
                    stream.write(data[:1])
                raise OSError("spazio esaurito")

            monkeypatch.setattr(Path, "write_bytes", partial_write)
            expected = OSError
        with pytest.raises(expected):
            prove.make_trial(trial, db, actor)
        assert not list(tmp_path.iterdir())
        db.rollback.assert_called_once()
    else:
        result = prove.make_trial(trial, db, actor)
        assert (tmp_path / (result["numero"] + ".pdf")).read_bytes() == b"pdf"
        (contact,) = (
            call.args[0]
            for call in db.add.call_args_list
            if isinstance(call.args[0], prove.AnagraficaElectronicContact)
        )
        assert (contact.address, contact.channel) == (trial.recipient, prove.CHANNEL)
