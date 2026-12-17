"""The guarantee that matters most: nothing on the mail server can change."""

import pytest

from app.modules.posta import imap
from app.modules.posta.errors import LoginRefused, PostaFailure

READ_ONLY = {"CAPABILITY", "LOGIN", "LIST", "EXAMINE", "LOGOUT"}


def connect(server, password=None):
    return imap.connection("imaps.esempio.it", "ente", password or server.password)


@pytest.mark.parametrize(
    "call",
    [
        lambda c: c.store("1", "+FLAGS", "\\Deleted"),
        lambda c: c.uid("STORE", "1", "+FLAGS", "\\Deleted"),
        lambda c: c.uid("COPY", "1", "INBOX"),
        lambda c: c.uid("MOVE", "1", "INBOX"),
        lambda c: c.uid("EXPUNGE", "1"),
        lambda c: c.uid("FETCH", "1", "(BODY[])"),
        lambda c: c.uid("FETCH", "1", "(RFC822)"),
        lambda c: c.expunge(),
        lambda c: c.close(),
        lambda c: c.append("INBOX", "", "", b"x"),
        lambda c: c.delete("INBOX"),
        lambda c: c.rename("INBOX", "Altro"),
        lambda c: c.select("INBOX"),
    ],
)
def test_every_changing_command_is_refused_before_leaving_gaia(world, call):
    world.server.put("INBOX", 1, b"x")
    with connect(world.server) as client:
        imap.open_folder(client, "INBOX")
        sent = len(world.server.commands)
        with pytest.raises(RuntimeError, match="non consentito"):
            call(client)
        assert len(world.server.commands) == sent


def test_a_whole_pass_sends_only_reading_commands(world, copy):
    world.server.put("INBOX", 1, b"Subject: uno\r\n\r\nx")
    copy()
    for command in world.server.commands:
        words = command.split(" ")
        assert words[0] in READ_ONLY or words[:2] in (["UID", "SEARCH"], ["UID", "FETCH"])
        if words[:2] == ["UID", "FETCH"]:
            assert words[-1] in {"(BODY.PEEK[])", "(RFC822.SIZE)"}


def test_folders_names_and_exclusions(world):
    world.server.raw_list = (
        b'* LIST () "." INBOX\r\n'
        b'* LIST (\\Sent) "/" "Posta/Spedita"\r\n'
        b'* LIST () "." "INBOX.Attivit&AOA- &- altro"\r\n'
        b"* LIST () NIL Inviati\r\n"
        b'* LIST (\\Noselect) "." Radice\r\n'
        b'* LIST (\\Junk) "." Strana\r\n'
        b'* LIST () "." INBOX.Spam\r\n'
        b'* LIST () "." INBOX.Cestino\r\n'
        b'* LIST () "." {10}\r\nCon "apici\r\n'
    )
    with connect(world.server) as client:
        found = imap.folders(client)
    assert [(f.label, f.sent) for f in found[:4]] == [
        ("INBOX", False),
        ("Posta/Spedita", True),
        ("INBOX.Attività & altro", False),
        ("Inviati", True),
    ]
    assert found[4].label == "INBOX.Cestino"
    assert found[5].wire.startswith('"Con \\"')


def test_unreadable_folder_list_is_an_error_not_a_silent_gap(world):
    world.server.raw_list = b"* LIST boh\r\n"
    with connect(world.server) as client, pytest.raises(PostaFailure, match="non leggibile"):
        imap.folders(client)


def test_connection_problems_have_a_readable_reason(world, monkeypatch):
    with pytest.raises(LoginRefused), connect(world.server, "sbagliata"):
        pass
    with pytest.raises(LoginRefused), connect(world.server, "pàssword"):
        pass
    world.server.drop_on = "LOGIN"
    with pytest.raises(PostaFailure, match="interrotto"), connect(world.server):
        pass
    monkeypatch.setattr(
        imap.ReadOnlyIMAP, "_create_socket", lambda *_: (_ for _ in ()).throw(OSError())
    )
    with pytest.raises(PostaFailure, match="non raggiungibile"), connect(world.server):
        pass


def test_server_oddities(world):
    world.server.put("INBOX", 3, b"abc")
    with connect(world.server) as client:
        assert imap.open_folder(client, "INBOX") == ("7", 1)
        assert imap.newer(client, 3) == []
        assert imap.size_of(client, 99) is None
        with pytest.raises(PostaFailure, match="vuoto"):
            imap.fetch(client, 99)
        world.server.no_validity = True
        with pytest.raises(PostaFailure, match="stabile"):
            imap.open_folder(client, "INBOX")
