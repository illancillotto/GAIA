"""K1171 (user decision 2026-11-06): a group of anonymous callables that the
matcher cannot pair by certain identity, because some left the file or are
new on the branch, is settled only when at least one content- and
position-coherent assignment lets no primary metric grow and no error
appear. Real growth keeps failing, also next to moves; nothing is guessed."""

import subprocess

import pytest
import test_complexity_contracts as contracts
import test_complexity_identity_tie as k815

tool = contracts.tool

PAGE = "frontend/src/app/Panel.tsx"
HOOK = "frontend/src/app/usePanelData.ts"
NAME = "Program<anonymous>"
REASON = "anonymous_assignment_settled"

EFFECT = (
    "  useEffect(() => {\n"
    "    let cancelled = false;\n"
    "    load().then((rows) => {\n"
    "      if (!cancelled) setRows(rows);\n"
    "    });\n"
    "    return () => {\n"
    "      cancelled = true;\n"
    "    };\n"
    "  }, []);\n"
)
STATE = "  const [rows, setRows] = useState([]);\n"
HOOK_SOURCE = "export function usePanelData() {\n" + STATE + EFFECT + "  return rows;\n}\n"
SAVE = "      <Button onClick={() => void save()} />\n"
RESET = "      <Button onClick={() => void reset()} />\n"
TOGGLE = "      <Toggle\n        onToggle={() => {\n          track();\n        }}\n      />\n"
ADDED = "      <List onChange={(value) => setValue(value)} />\n"


def panel(head, *rows):
    return (
        "export function Panel() {\n"
        + head
        + "  return (\n    <div>\n"
        + "".join(rows)
        + "    </div>\n  );\n}\n"
    )


BASE = panel(STATE + EFFECT, SAVE, RESET, TOGGLE)
# The effect moves into the hook; the branch adds a callback where the
# cleanup used to be closest.
IMPORT = 'import { usePanelData } from "./usePanelData";\n'
UNLINKED = panel("  const rows = usePanelData();\n", ADDED, SAVE, RESET, TOGGLE)
MOVED = IMPORT + UNLINKED


def git(root, *arguments):
    return subprocess.run(
        ["git", *arguments], cwd=root, capture_output=True, text=True, check=True
    ).stdout


@pytest.fixture
def repository(tool, tmp_path, monkeypatch):
    monkeypatch.setattr(tool, "ROOT", tmp_path)
    monkeypatch.setattr(tool, "load_exceptions", lambda: [])
    git(tmp_path, "init", "-q")

    def run(base, current, *, tolerated=None, added=True):
        for path in set(base) | set(current):
            (tmp_path / path).parent.mkdir(parents=True, exist_ok=True)
        for path, text in base.items():
            (tmp_path / path).write_text(text)
        git(tmp_path, "add", "-A")
        git(
            tmp_path,
            "-c",
            "user.name=F",
            "-c",
            "user.email=f@example.invalid",
            "commit",
            "-qm",
            "b",
        )
        baseline = tool.baseline_from_report(tool.scan(sorted(base)))
        for path in set(base) - set(current):
            (tmp_path / path).unlink()
        for path, text in current.items():
            (tmp_path / path).write_text(text)
        report = tool.scan(sorted(current))
        lines = (
            tool.added_lines_since(baseline["source_commit"], sorted(current)) if added else None
        )
        code, findings = tool.compare(report, baseline, added_lines=lines, tolerated=tolerated)
        return code, findings, report, baseline

    return run


def summary(findings):
    return [
        (f["reason"], f["symbol"], f.get("metric"), f.get("baseline"), f.get("value"))
        for f in findings
    ]


def settled(tolerated):
    return [entry for entry in tolerated if entry["reason"] == REASON]


def test_callback_moved_into_a_hook_and_one_added_is_settled(tool, repository, monkeypatch):
    tolerated = []
    code, findings, _, _ = repository(
        {PAGE: BASE}, {PAGE: MOVED, HOOK: HOOK_SOURCE}, tolerated=tolerated
    )
    assert (code, findings) == (0, [])
    [evidence] = settled(tolerated)
    assert evidence["path"] == PAGE and evidence["symbol"] == NAME
    assert evidence["departed"] == [[HOOK, 8]]
    assert evidence["new_allowed"] == 1
    assert [owner for _, owner in evidence["assignment"]].count(None) == 1
    assert evidence["explored"] <= evidence["limit"] == tool.ANONYMOUS_ASSIGNMENT_MAX_STEPS
    # The previous matcher paired the added callback with the moved cleanup.
    monkeypatch.setattr(tool, "settle_anonymous_assignment", lambda *arguments: None)
    code, findings, _, _ = repository({PAGE: BASE}, {PAGE: MOVED, HOOK: HOOK_SOURCE})
    assert code == 1
    assert summary(findings) == [("legacy_metric_regression", NAME, "params", 0, 1)]


def test_settlement_without_a_tolerated_list_still_passes(tool, repository):
    # The hook may also be imported through the frontend alias.
    aliased = MOVED.replace('"./usePanelData"', '"@/app/usePanelData"')
    assert repository({PAGE: BASE}, {PAGE: aliased, HOOK: HOOK_SOURCE})[:2] == (0, [])


GROWN = {
    # A callback edited in place gains a parameter, next to the move.
    "param_in_place": (
        MOVED.replace("() => void save()", "(event) => void save(event)"),
        ("legacy_metric_regression", NAME, "params", 0, 1),
    ),
    # A multi-line callback gains a decision, next to the move.
    "decision_in_place": (
        MOVED.replace("          track();\n", "          if (enabled) track();\n"),
        ("legacy_metric_regression", NAME, "cyclomatic", 1, 2),
    ),
}


@pytest.mark.parametrize("name", sorted(GROWN))
def test_real_growth_next_to_a_move_keeps_failing(tool, repository, name):
    current, finding = GROWN[name]
    tolerated = []
    code, findings, _, _ = repository(
        {PAGE: BASE}, {PAGE: current, HOOK: HOOK_SOURCE}, tolerated=tolerated
    )
    assert code == 1
    assert finding in summary(findings)
    # The added callback may still be settled as new; the grown one never is.
    for evidence in settled(tolerated):
        assert [6, None] in evidence["assignment"]
        assert len(evidence["assignment"]) == 1


@pytest.mark.parametrize(
    "case", ["cleanup_deleted", "hook_not_imported", "no_diff", "step_limit", "unverifiable_commit"]
)
def test_unprovable_assignments_stay_findings(tool, repository, monkeypatch, case):
    # Deleted without a trace, or moved into a module the page does not
    # import, the cleanup frees no slot for a new callback; without the diff
    # nothing is new; the search budget refuses when spent;
    # an unverifiable snapshot proves nothing.
    current = {PAGE: MOVED} if case == "cleanup_deleted" else {PAGE: MOVED, HOOK: HOOK_SOURCE}
    if case == "hook_not_imported":
        current[PAGE] = UNLINKED
    if case == "step_limit":
        monkeypatch.setattr(tool, "ANONYMOUS_ASSIGNMENT_MAX_STEPS", 1)
    if case == "unverifiable_commit":
        monkeypatch.setattr(tool, "valid_provenance_source", lambda *arguments: False)
    tolerated = []
    code, findings, _, _ = repository(
        {PAGE: BASE}, current, tolerated=tolerated, added=case != "no_diff"
    )
    assert code == 1
    assert summary(findings) == [("legacy_metric_regression", NAME, "params", 0, 1)]
    assert settled(tolerated) == []


def scenario_outcome(name):
    # Combined with K815, the assignment settles only the two refusals in
    # which no coherent assignment grows (positions unproven, every body
    # smaller than its content origin); every refusal with growth stays.
    expected = k815.SCENARIOS[name][2]
    return 0 if name in {"structure_crosses_slot", "two_unproven_in_one_slot"} else expected


@pytest.fixture
def k815_repository(tool, tmp_path, monkeypatch):
    return k815.repository.__wrapped__(tool, tmp_path, monkeypatch)


@pytest.mark.parametrize("name", sorted(k815.SCENARIOS))
def test_k815_scenarios_with_the_assignment(tool, k815_repository, name):
    base, current, _ = k815.SCENARIOS[name]
    tolerated = []
    code, findings, _, _ = k815_repository(base, current, tolerated=tolerated)
    assert code == scenario_outcome(name)
    reasons = {entry["reason"] for entry in tolerated}
    if code == 0 and k815.SCENARIOS[name][2] == 2:
        assert reasons == {REASON}
        assert findings == []
    else:
        assert REASON not in reasons
    if code == 2:
        assert [f["reason"] for f in findings] == ["ambiguous_identity"]


def test_regression_of_a_proven_callable_is_not_reassigned(tool, repository):
    # The grown callback keeps a distinctive unchanged line: its guessed owner
    # is the content owner too, so the regression stands unchanged.
    base = panel(STATE, SAVE, RESET, TOGGLE)
    current = panel(
        STATE,
        SAVE,
        RESET,
        TOGGLE.replace("          track();\n", "          track();\n          more();\n"),
    )
    tolerated = []
    code, findings, _, _ = repository({PAGE: base}, {PAGE: current}, tolerated=tolerated)
    assert code == 1
    assert ("legacy_metric_regression", NAME, "loc", 3, 4) in summary(findings)
    assert settled(tolerated) == []


def test_named_or_unmapped_callables_are_never_assigned(tool, monkeypatch):
    named = {"path": PAGE, "name": "Panel"}
    assert tool.settle_anonymous_assignment(named, {}, {}, {}) is None
    # A snapshot without a single unchanged line maps nothing.
    monkeypatch.setattr(tool, "source_snapshot_calls", lambda *arguments: ([], [], {}, [], []))
    assert tool.settle_anonymous_assignment({"path": PAGE, "name": NAME}, {}, {}, {}) is None


def call(line, fingerprint="f", path=PAGE, **metrics):
    values = dict.fromkeys(("cyclomatic", "cognitive", "loc", "nesting", "params"), 1)
    values.update(metrics)
    return {
        "path": path,
        "name": NAME,
        "line": line,
        "end_line": line,
        "fingerprint": fingerprint,
        "violations": [],
        **values,
    }


def test_each_mover_proves_one_departure(tool):
    old = [call(3), call(5)]
    mover = call(1, path=HOOK)
    other = call(2, path=HOOK, fingerprint="g")
    context = {"added_lines": {HOOK: {1, 2}}}
    departed = tool.departed_callables(
        old, old[0], {"callables": [mover, other]}, context, [IMPORT]
    )
    assert departed == [mover]


def test_search_respects_injectivity_and_the_new_budget(tool):
    owner = call(3)
    assert tool.anonymous_assignment([[owner], [owner]], [[], []], 2) == (None, 2)
    assert tool.anonymous_assignment([[None], [None]], [[], []], 1) == (None, 2)
    assert tool.anonymous_assignment([[None], [owner, None]], [[], []], 1) == ([None, owner], 3)
    # A new callable may not leave a rival of its region to an outsider.
    assert tool.anonymous_assignment([[None], [owner]], [[owner], []], 1) == (None, 3)
    assert tool.source_fence_image(call(4), {}, ["a", "b"]) == (0, 3)
