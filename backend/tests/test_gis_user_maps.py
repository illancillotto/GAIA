from __future__ import annotations

from collections.abc import Generator
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.deps import get_current_user
from app.core.database import get_db
from app.db.base import Base
from app.main import app
from app.models.application_user import ApplicationUser
from app.modules.gis.models import GisAuditLog, GisLayer, GisLayerPermission

TestingSession = sessionmaker()
client = TestClient(app)


def _user(username: str, role: str, **extra: object) -> ApplicationUser:
    values = {"is_active": True, "module_gis": True, **extra}
    return ApplicationUser(
        username=username,
        email=f"{username}@example.local",
        password_hash="x",
        role=role,
        **values,
    )


def _layer(name: str, **extra: object) -> GisLayer:
    values = {"workspace": "catasto", "source_type": "postgis", "is_active": True, **extra}
    return GisLayer(
        name=name,
        title=name.title(),
        domain_module="catasto",
        official_source="postgis",
        postgis_table=name,
        **values,
    )


@pytest.fixture
def db() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    TestingSession.configure(bind=engine)
    session = TestingSession()
    session.add_all(
        [
            _user("capo", "admin"),
            _user("operaio", "operator"),
            _user("senza", "operator", module_gis=False),
            _layer("condotte", workspace="rete"),
            _layer("distretti"),
            _layer("canali"),
            _layer("cat_dui_2026_current"),
            _layer("ruolo", metadata_json={"personal_data": True}),
            _layer("boschi", workspace="territorio"),
            _layer("pratiche", source_type="domain_registry"),
            _layer("spenta", is_active=False),
        ]
    )
    session.flush()
    _permission(session, "condotte", "role", "operator", can_view=True)
    session.commit()
    app.dependency_overrides[get_db] = lambda: session
    _login(session, "capo")
    yield session
    app.dependency_overrides.clear()
    session.close()


def _id(session: Session, name: str):
    return session.scalar(select(GisLayer.id).where(GisLayer.name == name))


def _user_id(session: Session, username: str) -> int:
    return session.scalar(select(ApplicationUser.id).where(ApplicationUser.username == username))


def _login(session: Session, username: str) -> None:
    user = session.get(ApplicationUser, _user_id(session, username))
    app.dependency_overrides[get_current_user] = lambda: user


def _permission(session: Session, layer: str, kind: str, key: str, **flags: bool) -> None:
    values = dict.fromkeys(
        ("can_view", "can_annotate", "can_edit", "can_approve", "can_manage"), False
    )
    session.add(
        GisLayerPermission(
            layer_id=_id(session, layer),
            principal_type=kind,
            principal_key=key,
            **{**values, **flags},
        )
    )


def _url(session: Session, username: str = "operaio") -> str:
    return f"/gis/users/{_user_id(session, username)}/maps"


def _by_title(payload: dict) -> dict[str, dict]:
    return {item["title"]: item for item in payload["items"]}


def test_lists_only_viewable_maps_with_plain_flags(db: Session) -> None:
    payload = client.get(_url(db)).json()
    items = _by_title(payload)
    assert payload["can_receive_maps"] is True
    assert set(items) == {
        "Condotte",
        "Distretti",
        "Canali",
        "Cat_Dui_2026_Current",
        "Ruolo",
        "Boschi",
    }
    assert (items["Condotte"]["visible"], items["Condotte"]["locked"]) == (True, True)
    assert (items["Distretti"]["visible"], items["Distretti"]["locked"]) == (False, False)
    assert items["Boschi"]["group"] == "regione"
    assert [title for title, item in items.items() if item["personal_data"]] == [
        "Cat_Dui_2026_Current",
        "Ruolo",
    ]


def test_administrators_already_see_everything(db: Session) -> None:
    items = client.get(_url(db, "capo")).json()["items"]
    assert all(item["visible"] and item["locked"] for item in items)


def test_grants_and_revokes_in_one_save(db: Session) -> None:
    user_id = _user_id(db, "operaio")
    _permission(db, "canali", "user", str(user_id), can_view=True, can_edit=True)
    _permission(db, "ruolo", "user", str(user_id))
    db.commit()
    distretti, canali, ruolo, condotte = (
        str(_id(db, name)) for name in ("distretti", "canali", "ruolo", "condotte")
    )

    response = client.put(
        _url(db), json={"grant": [distretti, distretti, ruolo, condotte], "revoke": [canali]}
    )

    assert response.status_code == 200
    items = _by_title(response.json())
    assert items["Distretti"]["visible"] and items["Ruolo"]["visible"]
    assert not items["Canali"]["visible"]
    rows = db.scalars(
        select(GisLayerPermission).where(GisLayerPermission.principal_type == "user")
    ).all()
    assert {(str(row.layer_id), row.can_view, row.can_edit) for row in rows} == {
        (distretti, True, False),
        (ruolo, True, False),
    }
    events = db.scalars(select(GisAuditLog.event_type)).all()
    assert sorted(events) == ["permission.granted", "permission.revoked", "permission.updated"]


def test_saving_the_current_state_changes_nothing(db: Session) -> None:
    body = {"grant": [str(_id(db, "condotte"))], "revoke": [str(_id(db, "canali"))]}
    assert client.put(_url(db), json=body).status_code == 200
    assert db.scalars(select(GisAuditLog)).all() == []


def test_rejects_changes_that_cannot_apply(db: Session) -> None:
    locked = client.put(_url(db), json={"revoke": [str(_id(db, "condotte"))]})
    assert locked.status_code == 409
    assert "tutto il ruolo" in locked.json()["detail"]
    assert client.put(_url(db), json={"grant": [str(uuid4())]}).status_code == 404
    assert client.put(_url(db), json={"grant": [str(_id(db, "pratiche"))]}).status_code == 404
    no_module = client.put(_url(db, "senza"), json={"grant": [str(_id(db, "canali"))]})
    assert no_module.status_code == 409
    assert client.get("/gis/users/9999/maps").status_code == 404


def test_is_reserved_to_administrators(db: Session) -> None:
    _login(db, "operaio")
    assert client.get(_url(db)).status_code == 403
    body = {"grant": [str(_id(db, "canali"))]}
    assert client.put(_url(db), json=body).status_code == 403


def test_people_list_says_how_many_maps_each_person_sees(db: Session) -> None:
    worker = db.scalar(select(ApplicationUser).where(ApplicationUser.username == "operaio"))
    worker.full_name = "Rossi Maria"
    db.add(_user("uscito", "operator", is_active=False))
    _permission(db, "distretti", "user", str(worker.id), can_view=True)
    _permission(db, "condotte", "user", str(worker.id), can_view=False)
    _permission(db, "canali", "role", "reviewer", can_view=False)
    db.commit()

    body = client.get("/gis/users/maps").json()

    assert body["map_count"] == 6
    people = {item["name"]: item for item in body["items"]}
    assert list(people) == ["capo", "Rossi Maria", "senza"]
    assert people["capo"]["sees_all"] is True
    assert people["capo"]["visible_count"] == 6
    assert people["Rossi Maria"]["visible_count"] == 1
    assert people["senza"]["visible_count"] == 1
    assert people["senza"]["can_receive_maps"] is False


def test_people_list_is_only_for_administrators(db: Session) -> None:
    _login(db, "operaio")
    assert client.get("/gis/users/maps").status_code == 403
