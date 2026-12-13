from collections.abc import Iterator

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.effective_permission import EffectivePermission
from app.models.nas_group import NasGroup
from app.models.nas_user import NasUser
from app.models.permission_entry import PermissionEntry
from app.models.share import Share
from app.models.snapshot import Snapshot
from app.schemas.permissions import EffectivePermissionPreviewResponse
from app.schemas.sync import SyncPreviewRequest
from app.services import sync as sync_service

PASSWD_TEXT = (
    "mrossi:x:1001:100:Mario Rossi:/var/services/homes/mrossi:/sbin/nologin\n"
    "lbianchi:x:1002:100::/var/services/homes/lbianchi:/sbin/nologin\n"
)
GROUP_TEXT = "amministrazione:x:2001:mrossi,mrossi\ndirezione:x:2002:lbianchi\n"


@pytest.fixture
def db() -> Iterator[Session]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def _permission_rows(db: Session) -> list[tuple]:
    rows = db.query(PermissionEntry).order_by(PermissionEntry.id).all()
    shares = {share.id: share.name for share in db.query(Share).all()}
    return [
        (
            row.snapshot_id,
            shares[row.share_id],
            row.subject_type,
            row.subject_name,
            row.permission_level,
            row.is_deny,
            row.source_system,
            row.raw_reference,
        )
        for row in rows
    ]


def _effective_rows(db: Session) -> list[tuple]:
    users = {user.id: user.username for user in db.query(NasUser).all()}
    shares = {share.id: share.name for share in db.query(Share).all()}
    return [
        (
            row.snapshot_id,
            users[row.nas_user_id],
            shares[row.share_id],
            row.can_read,
            row.can_write,
            row.is_denied,
            row.source_summary,
            row.details_json,
        )
        for row in db.query(EffectivePermission).order_by(EffectivePermission.id).all()
    ]


def test_apply_sync_payload_persists_entries_in_acl_order_and_skips_unusable_entries(
    db: Session,
) -> None:
    payload = SyncPreviewRequest(
        passwd_text=PASSWD_TEXT,
        group_text=GROUP_TEXT,
        shares_text="contabilita\ndirezione\narchivio\n",
        acl_texts=[
            "allow: group:amministrazione:read,write\n"
            "deny: user:lbianchi:read\n"
            "allow: :read\n"
            "allow: user:mrossi:execute\n"
            "allow: mrossi:rw\n",
            "[0] group:direzione:allow:r-x---a-R-c--:fd--\n",
        ],
    )

    result = sync_service.apply_sync_payload(db, payload)

    snapshot = db.query(Snapshot).one()
    assert snapshot.status == "completed"
    assert snapshot.notes == "Manual sync apply from preview payload"
    assert result.model_dump() == {
        "snapshot_id": snapshot.id,
        "snapshot_checksum": snapshot.checksum,
        "persisted_users": 2,
        "persisted_groups": 2,
        "persisted_shares": 3,
        "persisted_permission_entries": 4,
        "persisted_effective_permissions": 4,
        "share_acl_pairs_used": 2,
    }
    assert _permission_rows(db) == [
        (
            snapshot.id,
            "contabilita",
            "group",
            "amministrazione",
            "write",
            False,
            "sync_apply",
            "share=contabilita;subject=group:amministrazione;permissions=read,write;effect=allow",
        ),
        (
            snapshot.id,
            "contabilita",
            "user",
            "lbianchi",
            "read",
            True,
            "sync_apply",
            "share=contabilita;subject=user:lbianchi;permissions=read;effect=deny",
        ),
        (
            snapshot.id,
            "contabilita",
            "user",
            "mrossi",
            "write",
            False,
            "sync_apply",
            "share=contabilita;subject=mrossi;permissions=rw;effect=allow",
        ),
        (
            snapshot.id,
            "direzione",
            "group",
            "direzione",
            "read",
            False,
            "sync_apply",
            "share=direzione;subject=group:direzione;permissions=r-x---a-R-c--;effect=allow",
        ),
    ]
    assert _effective_rows(db) == [
        (
            snapshot.id,
            "mrossi",
            "contabilita",
            True,
            True,
            False,
            "group:amministrazione:write:allow, user:mrossi:write:allow",
            None,
        ),
        (snapshot.id, "mrossi", "direzione", False, False, False, "no-match", None),
        (
            snapshot.id,
            "lbianchi",
            "contabilita",
            False,
            False,
            True,
            "user:lbianchi:read:deny",
            None,
        ),
        (
            snapshot.id,
            "lbianchi",
            "direzione",
            True,
            False,
            False,
            "group:direzione:read:allow",
            None,
        ),
    ]
    assert [user.full_name for user in db.query(NasUser).order_by(NasUser.id)] == [
        "Mario Rossi",
        None,
    ]


def test_apply_sync_payload_updates_existing_rows_and_infers_longest_parent(db: Session) -> None:
    db.add(Share(name="a", path="/volume1/old-a", description="", last_seen_snapshot_id=None))
    db.add(NasUser(username="mrossi", full_name="Old", source_uid="1", is_active=False))
    db.add(NasGroup(name="direzione", description="old"))
    db.commit()
    payload = SyncPreviewRequest(
        passwd_text=PASSWD_TEXT,
        group_text=GROUP_TEXT,
        shares_text="a/b\na\na/b/c\n",
        acl_texts=["allow: group:direzione:write\n"],
    )

    first = sync_service.apply_sync_payload(db, payload)
    second = sync_service.apply_sync_payload(db, payload)

    assert second.snapshot_id == first.snapshot_id + 1
    assert second.snapshot_checksum == first.snapshot_checksum
    shares = {share.name: share for share in db.query(Share).all()}
    assert {name: (share.path, share.description) for name, share in shares.items()} == {
        "a": ("/volume1/a", "Importata da sync NAS"),
        "a/b": ("/volume1/a/b", "Importata da sync NAS"),
        "a/b/c": ("/volume1/a/b/c", "Importata da sync NAS"),
    }
    assert shares["a"].parent_id is None
    assert shares["a/b"].parent_id == shares["a"].id
    assert shares["a/b/c"].parent_id == shares["a/b"].id
    assert {share.last_seen_snapshot_id for share in shares.values()} == {second.snapshot_id}
    user = db.query(NasUser).filter(NasUser.username == "mrossi").one()
    assert (user.full_name, user.source_uid, user.is_active, user.last_seen_snapshot_id) == (
        "Mario Rossi",
        "1001",
        True,
        second.snapshot_id,
    )
    group = db.query(NasGroup).filter(NasGroup.name == "direzione").one()
    assert (group.description, group.last_seen_snapshot_id) == ("GID 2002", second.snapshot_id)
    assert db.query(PermissionEntry).count() == 2
    assert second.share_acl_pairs_used == 1


def test_assign_share_parents_logs_and_keeps_parent_when_inference_fails(
    db: Session, monkeypatch, caplog
) -> None:
    def broken_infer(child_path: str, all_shares: list[Share]) -> Share | None:
        raise ValueError(child_path)

    monkeypatch.setattr(sync_service, "_infer_parent", broken_infer)
    payload = SyncPreviewRequest(shares_text="a\na/b\n", acl_texts=[])

    result = sync_service.apply_sync_payload(db, payload)

    assert result.persisted_shares == 2
    assert [share.parent_id for share in db.query(Share).all()] == [None, None]
    assert "Unable to infer parent share for /volume1/a/b" in caplog.text


def test_apply_sync_payload_skips_effective_permissions_for_unknown_names(
    db: Session, monkeypatch
) -> None:
    def fake_calculate(request) -> list[EffectivePermissionPreviewResponse]:
        assert [entry.share_name for entry in request.permission_entries] == ["a"]
        return [
            EffectivePermissionPreviewResponse(
                username=username,
                share_name=share_name,
                can_read=True,
                can_write=False,
                is_denied=False,
                source_summary="fake",
            )
            for username, share_name in [("ghost", "a"), ("mrossi", "ghost"), ("mrossi", "a")]
        ]

    monkeypatch.setattr(sync_service, "calculate_effective_permissions", fake_calculate)
    payload = SyncPreviewRequest(
        passwd_text=PASSWD_TEXT, shares_text="a\n", acl_texts=["allow: mrossi:r\n"]
    )

    result = sync_service.apply_sync_payload(db, payload)

    assert result.persisted_effective_permissions == 3
    assert [row[1:3] for row in _effective_rows(db)] == [("mrossi", "a")]


class ScriptedClient:
    def __init__(self, responses: dict[str, str]) -> None:
        self.responses = responses
        self.commands: list[str] = []

    def run_command(self, command: str) -> str:
        self.commands.append(command)
        if command not in self.responses:
            raise RuntimeError(command)
        return self.responses[command]


def _configure_commands(monkeypatch, quick: str, full: str = "full {share}") -> None:
    monkeypatch.setattr(sync_service.settings, "nas_passwd_command", "passwd")
    monkeypatch.setattr(sync_service.settings, "nas_group_command", "group")
    monkeypatch.setattr(sync_service.settings, "nas_shares_command", "shares")
    monkeypatch.setattr(sync_service.settings, "nas_share_subpaths_command", quick)
    monkeypatch.setattr(sync_service.settings, "nas_share_subpaths_full_command", full)
    monkeypatch.setattr(sync_service.settings, "nas_acl_command_template", "acl {share}")


def test_build_live_sync_payload_full_profile_merges_duplicates_and_skips_failed_subpaths(
    monkeypatch,
) -> None:
    _configure_commands(monkeypatch, quick="quick {share}")
    client = ScriptedClient(
        {
            "passwd": "",
            "group": "",
            "shares": "a\nb\n",
            "full a": "a\na/x\n",
            "acl a": "allow: mrossi:r\n",
            "acl a/x": "",
        }
    )
    messages: list[str] = []

    payload = sync_service.build_live_sync_payload(
        client, profile="full", progress_callback=messages.append
    )

    assert payload.shares_text == "a\na/x\n"
    assert payload.acl_texts == ["allow: mrossi:r\n", ""]
    assert client.commands == [
        "passwd",
        "group",
        "shares",
        "full a",
        "full b",
        "acl a",
        "acl b",
        "acl a/x",
    ]
    assert "Subpath enumeration failed for share=b" in messages
    assert "ACL fetch failed for share=b" in messages


def test_build_live_sync_payload_keeps_root_shares_when_subpath_enumeration_breaks(
    monkeypatch,
) -> None:
    _configure_commands(monkeypatch, quick="quick {missing}")
    client = ScriptedClient({"passwd": "", "group": "", "shares": "a\n", "acl a": ""})
    messages: list[str] = []

    payload = sync_service.build_live_sync_payload(client, progress_callback=messages.append)

    assert payload.shares_text == "a\n"
    assert "Subpath enumeration failed; continuing with root shares only" in messages


def test_build_live_sync_payload_serializes_empty_share_listing(monkeypatch) -> None:
    _configure_commands(monkeypatch, quick="   ")
    client = ScriptedClient({"passwd": "", "group": "", "shares": ""})

    payload = sync_service.build_live_sync_payload(client)

    assert payload.shares_text == ""
    assert payload.acl_texts == []
    assert client.commands == ["passwd", "group", "shares"]


def test_apply_sync_payload_keeps_longest_parent_when_shorter_candidate_comes_later(
    db: Session,
) -> None:
    payload = SyncPreviewRequest(shares_text="a/b\na\na/b/c\n", acl_texts=[])

    sync_service.apply_sync_payload(db, payload)

    shares = {share.name: share for share in db.query(Share).all()}
    assert [share.name for share in db.query(Share).order_by(Share.id)] == ["a/b", "a", "a/b/c"]
    assert shares["a/b/c"].parent_id == shares["a/b"].id
    assert shares["a/b"].parent_id == shares["a"].id
    assert shares["a"].parent_id is None
