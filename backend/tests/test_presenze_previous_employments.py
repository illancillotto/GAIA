import json
import uuid
from datetime import date, time

import pytest
from test_presenze_api import (  # noqa: F401 - shared isolated database fixture
    TestingSessionLocal,
    _create_user,
    _login,
    client,
    setup_database,
)

from app.models.application_user import ApplicationUser
from app.modules.accessi.org_structure import OrgStructureAssignment
from app.modules.presenze.mapping_audit import PresenzeCollaboratorMappingAudit
from app.modules.presenze.models import (
    OrganizationTeam,
    OrganizationTeamMembership,
    PresenzeCollaborator,
    PresenzeDailyPunch,
    PresenzeDailyRecord,
)
from app.modules.presenze.previous_employment_models import PresenzePreviousEmployment
from app.modules.presenze.router.routes import previous_employments as routes
from app.modules.presenze.services import inaz_roster_registration as roster
from app.modules.presenze.services.collaborator_mapping import CollaboratorMappingConflictError
from app.modules.presenze.services.gate_employment_records import build_employment_record_items
from app.modules.presenze.services.visibility_policy import (
    can_approve_daily_record,
    can_read_collaborator,
    can_read_daily_record,
    collaborator_visibility_filter,
    daily_record_visibility_filter,
    resolve_presenze_visibility,
)
from scripts import link_presenze_previous_employments as script

PATH = "/presenze/previous-employments"


@pytest.fixture
def people():
    actor = _create_user("hr-admin")
    worker = _create_user("worker", role="viewer")
    with TestingSessionLocal() as db:
        old = PresenzeCollaborator(
            employee_code="1420",
            company_code="53",
            name="ROSSI ADA",
            application_user_id=worker.id,
            contract_kind="operaio",
            operai_group="agrario",
            standard_daily_minutes=420,
            birth_date=date(1980, 1, 2),
        )
        new = PresenzeCollaborator(
            employee_code="10128", company_code="999", name="Ada Rossi", contract_kind="operaio"
        )
        namesake = PresenzeCollaborator(
            employee_code="7", company_code="53", name="ROSSI ADA", birth_date=date(1999, 9, 9)
        )
        other = PresenzeCollaborator(employee_code="8", company_code="53", name="VERDI UGO")
        db.add_all([old, new, namesake, other])
        db.flush()
        for person, days in ((old, (30, 31)), (new, ())):
            for day in days:
                db.add(_day(person, date(2026, 10, day)))
        db.add(_day(old, date(2026, 11, 2)))
        worked = _day(new, date(2026, 11, 10))
        db.add(worked)
        db.flush()
        db.add(
            PresenzeDailyPunch(
                daily_record_id=worked.id, sequence=1, entry_time=time(7), exit_time=time(14)
            )
        )
        db.commit()
        return actor.id, worker.id, old.id, new.id


def _day(person, day):
    return PresenzeDailyRecord(
        id=uuid.uuid4(),
        collaborator_id=person.id,
        application_user_id=person.application_user_id,
        work_date=day,
        schedule_code="OPE0613",
        ordinary_minutes=420,
        reperibilita_unit="none",
        validation_status="pending",
    )


def _team(name, **membership):
    with TestingSessionLocal() as db:
        team = OrganizationTeam(name=name, personnel_area="IMPIANTI")
        db.add(team)
        db.flush()
        db.add(OrganizationTeamMembership(team_id=team.id, **membership))
        db.commit()
        return team.id


def _headers(username="hr-admin"):
    return {"Authorization": f"Bearer {_login(username)}"}


def _body(old, new, **changes):
    return {
        "previous_id": str(old),
        "successor_id": str(new),
        "ended_on": "2026-10-31",
        "successor_started_on": "2026-11-10",
        "reason": "Confermato da HR",
    } | changes


def test_proposal_confirmation_and_continuity(people):
    _actor_id, user_id, old_id, new_id = people
    open_team = _team("Aperta", collaborator_id=old_id, role="member")
    ending = _team(
        "A termine", application_user_id=user_id, role="lead", valid_to=date(2026, 12, 31)
    )
    future = _team("Futura", collaborator_id=old_id, valid_from=date(2026, 11, 20))
    closed = _team("Chiusa", collaborator_id=old_id, valid_to=date(2026, 5, 1))

    proposals = client.get(f"{PATH}/proposals", headers=_headers()).json()
    assert [(p["successor"]["employee_code"], p["successor_first_punch"]) for p in proposals] == [
        ("10128", "2026-11-10")
    ]
    assert [c["employee_code"] for c in proposals[0]["candidates"]] == ["1420"]

    response = client.post(PATH, json=_body(old_id, new_id), headers=_headers())
    assert response.status_code == 200, response.text
    assert response.json() == {"squadre": 3, "giornate_precedenti": 2, "giornate_dopo_la_fine": 1}
    assert client.get(f"{PATH}/proposals", headers=_headers()).json() == []

    with TestingSessionLocal() as db:
        old, new = db.get(PresenzeCollaborator, old_id), db.get(PresenzeCollaborator, new_id)
        assert (old.application_user_id, old.is_active) == (None, False)
        assert (new.application_user_id, new.is_active) == (user_id, True)
        assert (new.birth_date, new.operai_group, new.standard_daily_minutes) == (
            date(1980, 1, 2),
            "agrario",
            420,
        )
        audit = db.query(PresenzeCollaboratorMappingAudit).order_by("id").all()
        assert [(row.collaborator_id, row.action, row.source) for row in audit] == [
            (old_id, "unmap", "previous_employment"),
            (new_id, "map", "previous_employment"),
        ]
        memberships = {
            (m.team_id, m.collaborator_id, m.valid_from, m.valid_to, m.role)
            for m in db.query(OrganizationTeamMembership)
        }
        start, end = date(2026, 11, 10), date(2026, 10, 31)
        assert memberships == {
            (open_team, old_id, None, end, "member"),
            (open_team, new_id, start, None, "member"),
            (ending, None, None, end, "lead"),
            (ending, new_id, start, date(2026, 12, 31), "lead"),
            (future, new_id, date(2026, 11, 20), None, "member"),
            (closed, old_id, None, date(2026, 5, 1), "member"),
        }


def test_gate_receives_both_codes_as_the_same_person_without_double_days(people):
    _actor_id, user_id, old_id, new_id = people
    client.post(PATH, json=_body(old_id, new_id), headers=_headers())
    with TestingSessionLocal() as db:
        for month, expected in (
            ("2026-10", [("1420", "2026-10-31")] * 2),
            ("2026-11", [("10128", None)]),
        ):
            start = date.fromisoformat(month + "-01")
            records = (
                db.query(PresenzeDailyRecord)
                .filter(
                    PresenzeDailyRecord.work_date >= start,
                    PresenzeDailyRecord.work_date <= start.replace(day=30 + (month == "2026-10")),
                )
                .all()
            )
            items, _ = build_employment_record_items(db, month=month, records=records)
            assert {item["gaia_user_id"] for item in items} == {str(user_id)}
            assert [
                (item["employee_code"], item.get("employment_ended_on")) for item in items
            ] == expected


def test_manager_keeps_reading_but_not_approving_the_ended_employment(people):
    _actor_id, user_id, old_id, new_id = people
    client.post(PATH, json=_body(old_id, new_id), headers=_headers())
    manager = _create_user("manager", role="viewer")
    with TestingSessionLocal() as db:
        db.add(OrgStructureAssignment(application_user_id=user_id, manager_user_id=manager.id))
        db.add(OrgStructureAssignment(application_user_id=manager.id))
        db.commit()
        policy = resolve_presenze_visibility(db, db.get(ApplicationUser, manager.id))
        assert policy.previous_collaborator_ids == {old_id}
        visible = db.query(PresenzeCollaborator).filter(collaborator_visibility_filter(policy))
        assert {row.id for row in visible} == {old_id, new_id}
        days = db.query(PresenzeDailyRecord).filter(daily_record_visibility_filter(policy))
        assert {row.collaborator_id for row in days} == {old_id, new_id}
        old_day = next(row for row in days if row.collaborator_id == old_id)
        assert can_read_collaborator(policy, db.get(PresenzeCollaborator, old_id))
        assert can_read_daily_record(policy, old_day)
        assert not can_approve_daily_record(policy, old_day)


def test_refused_links_change_nothing(people, monkeypatch):
    _actor_id, user_id, old_id, new_id = people
    for body, message in [
        (_body(uuid.uuid4(), new_id), "Matricola non trovata"),
        (_body(old_id, uuid.uuid4()), "Matricola non trovata"),
        (_body(old_id, new_id, successor_started_on="2026-10-31"), "deve iniziare dopo"),
        (_body(new_id, old_id), "non è collegata"),
        (_body(old_id, old_id), "già collegata"),
    ]:
        response = client.post(PATH, json=body, headers=_headers())
        assert response.status_code == 409
        assert message in response.json()["detail"]
    assert (
        client.post(PATH, json=_body(old_id, new_id), headers=_headers("worker")).status_code == 403
    )
    assert client.get(f"{PATH}/proposals", headers=_headers("worker")).status_code == 403

    def conflict(db):
        db.rollback()
        raise CollaboratorMappingConflictError

    with monkeypatch.context() as patch:
        patch.setattr(routes, "commit_staged_collaborator_mappings", conflict)
        response = client.post(PATH, json=_body(old_id, new_id), headers=_headers())
    assert response.status_code == 409
    with TestingSessionLocal() as db:
        assert db.get(PresenzeCollaborator, old_id).application_user_id == user_id
        assert db.query(PresenzePreviousEmployment).count() == 0


def test_script_simulates_then_applies_attested_pairs(people, tmp_path, monkeypatch, capsys):
    actor_id, user_id, old_id, new_id = people
    monkeypatch.setattr(script, "SessionLocal", TestingSessionLocal)
    manifest = tmp_path / "pairs.json"
    pair = {
        "precedente": "53/1420",
        "nuova": "999/10128",
        "fine": "2026-10-31",
        "inizio": "2026-11-10",
    }
    manifest.write_text(json.dumps([pair]))
    args = [str(manifest), "--reason", "Attestazione", "--changed-by-gaia-user-id"]
    with pytest.raises(ValueError, match="autore"):
        script.main([*args, "999"])
    assert script.main([*args, str(actor_id)]) == 0
    assert "simulazione" in capsys.readouterr().out
    with TestingSessionLocal() as db:
        assert db.get(PresenzeCollaborator, old_id).application_user_id == user_id
    assert script.main([*args, str(actor_id), "--apply"]) == 0
    assert "applicato" in capsys.readouterr().out
    with TestingSessionLocal() as db:
        assert db.get(PresenzeCollaborator, new_id).application_user_id == user_id
    manifest.write_text(json.dumps([pair | {"nuova": "999/0"}]))
    with pytest.raises(ValueError, match="999/0"):
        script.main([*args, str(actor_id)])


def test_roster_adds_unknown_workers_and_shows_the_previous_code(people, monkeypatch):
    _actor_id, _user_id, old_id, new_id = people
    monkeypatch.setattr(roster, "SessionLocal", TestingSessionLocal)

    def person(code, company="999", **changes):
        base = dict(rapporto="1" + code, azienda=company, matricola=code, cognome="BIANCHI")
        return base | dict(nome="UGO", categoria="operai", giornate=3) | changes

    summary = {
        "personale": [
            person("10128"),
            person("20001"),
            person("20002", cognome=None, nome=None),
            person("20003", giornate=0),
            person("20004", categoria="impiegati"),
            person("9999", "53"),
        ]
    }
    roster.with_previous_codes(summary)
    assert all("precedente" not in row for row in summary["personale"])
    assert roster.register_new_workers(summary) == ["20001", "20002"]
    assert roster.register_new_workers(summary) == []
    with TestingSessionLocal() as db:
        rows = db.query(PresenzeCollaborator).filter(
            PresenzeCollaborator.employee_code.in_(["20001", "20002"])
        )
        assert {
            (r.kint, r.company_code, r.name, r.contract_kind, r.application_user_id, r.is_active)
            for r in rows
        } == {
            ("120001", "999", "BIANCHI UGO", "operaio", None, True),
            ("120002", "999", "20002", "operaio", None, True),
        }
    client.post(PATH, json=_body(old_id, new_id), headers=_headers())
    roster.with_previous_codes(summary)
    assert [row.get("precedente") for row in summary["personale"][:2]] == [
        {"azienda": "53", "matricola": "1420"},
        None,
    ]
