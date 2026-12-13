from __future__ import annotations

from types import SimpleNamespace

import pytest
from sqlalchemy import select

from app.models.section_permission import Section
from app.modules.wiki.services import system_logic_accessi_catasto_ruolo as logic
from app.services import permission_resolver
from app.services.permission_resolver import ResolvedPermission


class _RecordingSession:
    def __init__(self, section: object | None) -> None:
        self.section = section
        self.statements: list[object] = []

    def scalar(self, statement: object) -> object | None:
        self.statements.append(statement)
        return self.section


def _literal_sql(statement: object) -> str:
    return str(statement.compile(compile_kwargs={"literal_binds": True}))


def _user(*, enabled_modules: list[str]) -> SimpleNamespace:
    return SimpleNamespace(username="mario.rossi", enabled_modules=enabled_modules)


def _patch_resolved(
    monkeypatch: pytest.MonkeyPatch, resolved: list[ResolvedPermission]
) -> list[tuple[object, object]]:
    calls: list[tuple[object, object]] = []

    def fake_resolve(db: object, current_user: object) -> list[ResolvedPermission]:
        calls.append((db, current_user))
        return resolved

    monkeypatch.setattr(permission_resolver, "resolve_user_permissions", fake_resolve)
    return calls


def _perm(key: str, *, granted: bool, source: str, module: str = "accessi") -> ResolvedPermission:
    return ResolvedPermission(key, f"Label {key}", module, granted, source)


@pytest.mark.parametrize(
    "enabled_modules, expected_enabled", [(["accessi"], True), (["catasto"], False)]
)
def test_accessi_permissions_without_resolved_sections(
    monkeypatch: pytest.MonkeyPatch, enabled_modules: list[str], expected_enabled: bool
) -> None:
    db = _RecordingSession(None)
    user = _user(enabled_modules=enabled_modules)
    calls = _patch_resolved(
        monkeypatch, [_perm("catasto.dashboard", granted=True, source="min_role", module="catasto")]
    )

    response = logic.explain_accessi_permissions(db, user, "perche?", "accessi.permissions")

    assert calls == [(db, user)]
    assert db.statements == []
    assert (
        response.answer
        == "Il tuo account non ha sezioni Accessi attive o il modulo non e abilitato."
    )
    assert response.mode == "logic"
    assert response.tool_calls[0].tool_name == "explain_accessi_permissions"
    evidence = response.evidences[0]
    assert evidence.label == "Permessi Accessi non disponibili"
    assert evidence.source_key == "accessi.permissions.none"
    assert evidence.excerpt == "Nessuna sezione Accessi risolta per l'utente corrente."
    assert evidence.payload == {"module_enabled": expected_enabled}


@pytest.mark.parametrize(
    "granted, source, section, expected_answer, expected_excerpt, expected_reason, expected_min_role",
    [
        (
            True,
            "min_role",
            SimpleNamespace(min_role="viewer"),
            "La sezione accessi.shares e abilitata per il tuo account: "
            "permesso concesso dalla soglia minima del ruolo della sezione.",
            "Sezione accessi.shares, esito granted, sorgente min_role.",
            "permesso concesso dalla soglia minima del ruolo della sezione",
            "viewer",
        ),
        (
            False,
            "denied",
            None,
            "La sezione accessi.shares e negata per il tuo account: "
            "nessuna regola applicativa ha concesso l'accesso.",
            "Sezione accessi.shares, esito denied, sorgente denied.",
            "nessuna regola applicativa ha concesso l'accesso",
            None,
        ),
        (
            False,
            "custom_rule",
            SimpleNamespace(min_role="admin"),
            "La sezione accessi.shares e negata per il tuo account: custom_rule.",
            "Sezione accessi.shares, esito denied, sorgente custom_rule.",
            "custom_rule",
            "admin",
        ),
    ],
)
def test_accessi_permissions_focused_section(
    monkeypatch: pytest.MonkeyPatch,
    granted: bool,
    source: str,
    section: object | None,
    expected_answer: str,
    expected_excerpt: str,
    expected_reason: str,
    expected_min_role: str | None,
) -> None:
    db = _RecordingSession(section)
    _patch_resolved(
        monkeypatch,
        [
            _perm("accessi.permissions", granted=True, source="super_admin"),
            _perm("accessi.shares", granted=granted, source=source),
        ],
    )

    response = logic.explain_accessi_permissions(
        db, _user(enabled_modules=["accessi"]), "q", "accessi.shares"
    )

    assert len(db.statements) == 1
    assert _literal_sql(db.statements[0]) == _literal_sql(
        select(Section).where(Section.key == "accessi.shares")
    )
    assert response.answer == expected_answer
    assert response.tool_calls[0].tool_name == "explain_accessi_permissions"
    evidence = response.evidences[0]
    assert evidence.label == "Spiegazione permesso sezione"
    assert evidence.source_key == "accessi.permissions.accessi.shares"
    assert evidence.excerpt == expected_excerpt
    assert list(evidence.payload) == [
        "section_key",
        "section_label",
        "module",
        "is_granted",
        "resolution_source",
        "resolution_reason",
        "min_role",
    ]
    assert evidence.payload == {
        "section_key": "accessi.shares",
        "section_label": "Label accessi.shares",
        "module": "accessi",
        "is_granted": granted,
        "resolution_source": source,
        "resolution_reason": expected_reason,
        "min_role": expected_min_role,
    }


GRANTED_KEYS = [f"accessi.g{index}" for index in range(6)]


@pytest.mark.parametrize(
    "section_key, resolved, expected_answer_counts, expected_excerpt",
    [
        (
            None,
            [_perm(key, granted=True, source="min_role") for key in GRANTED_KEYS]
            + [_perm("catasto.x", granted=False, source="denied", module="catasto")],
            "6 sezioni abilitate e 0 negate. ",
            "Granted: accessi.g0, accessi.g1, accessi.g2, accessi.g3, accessi.g4. Denied: nessuna.",
        ),
        (
            "accessi.unknown",
            [
                _perm("accessi.d1", granted=False, source="denied"),
                _perm("accessi.d2", granted=False, source="user_override"),
            ],
            "0 sezioni abilitate e 2 negate. ",
            "Granted: nessuna. Denied: accessi.d1, accessi.d2.",
        ),
        (
            "",
            [
                _perm("accessi.g", granted=True, source="role_default"),
                _perm("accessi.d", granted=False, source="denied"),
            ],
            "1 sezioni abilitate e 1 negate. ",
            "Granted: accessi.g. Denied: accessi.d.",
        ),
        (
            None,
            [_perm(key, granted=True, source="min_role") for key in GRANTED_KEYS[:5]]
            + [_perm(f"accessi.d{index}", granted=False, source="denied") for index in range(7)],
            "5 sezioni abilitate e 7 negate. ",
            "Granted: accessi.g0, accessi.g1, accessi.g2, accessi.g3, accessi.g4. "
            "Denied: accessi.d0, accessi.d1, accessi.d2, accessi.d3, accessi.d4.",
        ),
    ],
)
def test_accessi_permissions_summary(
    monkeypatch: pytest.MonkeyPatch,
    section_key: str | None,
    resolved: list[ResolvedPermission],
    expected_answer_counts: str,
    expected_excerpt: str,
) -> None:
    db = _RecordingSession(SimpleNamespace(min_role="viewer"))
    _patch_resolved(monkeypatch, resolved)

    response = logic.explain_accessi_permissions(
        db, _user(enabled_modules=["accessi"]), "q", section_key
    )

    accessi = [item for item in resolved if item.module == "accessi"]
    assert db.statements == []
    assert response.answer == (
        "Permessi Accessi risolti per mario.rossi: "
        f"{expected_answer_counts}"
        "Se mi indichi una section key come accessi.permissions posso spiegarti la regola applicata."
    )
    evidence = response.evidences[0]
    assert evidence.label == "Risoluzione permessi Accessi"
    assert evidence.source_key == "accessi.permissions.summary"
    assert evidence.excerpt == expected_excerpt
    assert list(evidence.payload) == ["granted_keys", "denied_keys", "resolution_sources"]
    assert evidence.payload == {
        "granted_keys": [item.section_key for item in accessi if item.is_granted],
        "denied_keys": [item.section_key for item in accessi if not item.is_granted],
        "resolution_sources": {item.section_key: item.source for item in accessi},
    }


@pytest.mark.parametrize(
    "question, expected_key",
    [
        ("Quante PARTICELLE importi?", "particelle"),
        ("Come calcoli gli importi?", "importi"),
        ("quanti euro", "importi"),
        ("copertura", "copertura"),
        ("geometria", "copertura"),
        ("distretto", "copertura"),
        ("collegate", "copertura"),
        ("anomalie aperte", "anomalie"),
    ],
)
def test_explain_catasto_metric(question: str, expected_key: str) -> None:
    response = logic.explain_catasto_metric(question)

    explanation = logic.CATALOG_CAT_METRICS[expected_key]
    assert response.answer == explanation.answer_template
    assert response.tool_calls[0].tool_name == "explain_catasto_metric"
    evidence = response.evidences[0]
    assert evidence.label == explanation.label
    assert evidence.source_key == explanation.source_key
    assert evidence.excerpt == explanation.excerpt
    assert evidence.payload == {"metric_key": expected_key}


@pytest.mark.parametrize(
    "question, expected_key",
    [
        ("avvisi NON COLLEGATI", "avvisi_non_collegati"),
        ("avviso non collegato", "avvisi_non_collegati"),
        ("avvisi collegati", "avvisi_collegati"),
        ("non collegati importi", "totale_importi"),
        ("totale", "totale_importi"),
        ("euro", "totale_importi"),
    ],
)
def test_explain_ruolo_metric(question: str, expected_key: str) -> None:
    response = logic.explain_ruolo_metric(question)

    explanation = logic.CATALOG_RUOLO_METRICS[expected_key]
    assert response.answer == explanation.answer_template
    assert response.tool_calls[0].tool_name == "explain_ruolo_metric"
    evidence = response.evidences[0]
    assert evidence.label == explanation.label
    assert evidence.source_key == explanation.source_key
    assert evidence.excerpt == explanation.excerpt
    assert evidence.payload == {"metric_key": expected_key}
