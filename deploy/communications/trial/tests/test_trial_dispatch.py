from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
import trial_dispatch as trial


@pytest.fixture
def message():
    return SimpleNamespace(
        source_entity_id=1,
        notice_number=trial.PREFIX + "00000001",
        channel=trial.CHANNEL,
        sender=trial.SENDER,
        subject="[COLLAUDO GAIA] Avviso",
        body="Collaudo",
        version=1,
        id=2,
    )


@pytest.mark.parametrize("error", ["", "missing", "number", "batch", "subject", "body"])
def test_requires_synthetic_notice(message, error):
    db = MagicMock()
    db.get.return_value = (
        None
        if error == "missing"
        else SimpleNamespace(
            years_json=[2021],
            payload_json={"notice_number": message.notice_number},
            batch_id=1,
        )
    )
    db.scalar.return_value = "" if error == "batch" else trial.BATCH
    if error == "number":
        message.notice_number = "ordinary"
    if error in {"subject", "body"}:
        setattr(message, error, "ordinary")
    if error:
        with pytest.raises(trial.Conflict):
            trial.verify_trial(db, message)
    else:
        trial.verify_trial(db, message)


@pytest.mark.parametrize("state", ["draft", "ready", "approved", "queued", "extra_pdf"])
def test_dispatch_records_explicit_trial_only(monkeypatch, message, state):
    db = MagicMock()
    monkeypatch.setattr(trial, "guard", MagicMock())
    monkeypatch.setattr(trial, "verify_trial", MagicMock())
    monkeypatch.setattr(trial.store, "message", lambda *args, **kwargs: message)
    monkeypatch.setattr(trial.store, "transition", MagicMock())
    monkeypatch.setattr(trial, "envelope_digest", lambda *args: "digest")
    monkeypatch.setattr(
        trial.outbox, "verify", lambda *args: [1, 2] if state == "extra_pdf" else [1]
    )
    dispatch = MagicMock(return_value=SimpleNamespace(id=3))
    monkeypatch.setattr(trial.outbox, "dispatch", dispatch)
    monkeypatch.setattr(trial, "command", lambda db, operation: operation())
    message.state = "draft" if state == "extra_pdf" else state
    payload, actor = trial.VersionCommand(expected_version=1), SimpleNamespace(id=4)
    if state == "extra_pdf":
        with pytest.raises(trial.Conflict):
            trial.send_trial(2, payload, db, actor)
        dispatch.assert_not_called()
        return
    assert trial.send_trial(2, payload, db, actor) == {"id": 3}
    dispatch.assert_called_once_with(db, 2, payload, 4)
    if state in {"draft", "ready"}:
        authorization = db.add.call_args.args[0]
        assert authorization.checklist == {"trial_dispatch": True}
        assert authorization.actor_id == actor.id
    else:
        db.add.assert_not_called()
