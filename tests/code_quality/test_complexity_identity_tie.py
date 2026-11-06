"""K815 (user decision 2026-10-26): an ``ambiguous_identity`` tie among
same-name anonymous callbacks is settled only when the identity is proven by
content and position, or cannot change the verdict. Every swap, rename or
real ambiguity that could hide growth keeps the refusal (exit 2); the T01
counterexample ``v3_swap_dup_among_homonyms`` included."""

import subprocess

import pytest
import test_complexity_contracts as contracts

tool = contracts.tool

PATH = "frontend/src/app/Page.tsx"
NAME = "useEffect[0]<callback>"
SURVIVOR = "  useEffect(() => {\n    if (!ready) return;\n    notify(ready);\n  }, [ready]);\n"
SECOND = "  useEffect(() => {\n    if (!open) return;\n    focus(open);\n  }, [open]);\n"
OTHER = "  const other = useOther(props);\n"
SHIFT = "".join(f"const SHIFT_{n} = {n};\n" for n in range(14))


def ifs(tag, count, start=0):
    return "".join(
        f"    if ({tag}{i}) {{\n      {tag}Run({i});\n    }}\n" for i in range(start, count)
    )


def effect(tag, count, deps=None):
    return f"  useEffect(() => {{\n{ifs(tag, count)}  }}, [{deps or tag}]);\n"


def member(tag):
    # Same metrics as effect(tag, 1), different structure (member call).
    return effect(tag, 1).replace(f"{tag}Run(0)", f"{tag}.run(0)")


def page(*blocks, prefix=""):
    return (
        prefix
        + "export function Page(props) {\n  const marker = useMarker(props);\n"
        + "\n".join(blocks)
        + "  return marker;\n}\n"
    )


def keep_big(tag, count):
    keep = "    const token = useToken(props);\n"
    return f"  useEffect(() => {{\n{keep}{ifs(tag, count)}  }}, [props]);\n"


# A third homonym, kept verbatim, holding copies of A's and B's lines: no line
# of A or B is unique among the same-name spans (T01 v3 counterexample).
HOLD = "  useEffect(() => {\n" + ifs("a", 5) + ifs("b", 6) + "  }, [hold]);\n"

SCENARIOS = {
    # T01 rejected v3 on this one: A grows 3 -> 5 and swaps slot with B.
    "v3_swap_dup_among_homonyms": (
        page(effect("a", 3, "props"), SURVIVOR, effect("b", 6, "props"), HOLD, OTHER),
        page(effect("b", 1, "props"), SURVIVOR, effect("a", 5, "props"), HOLD, OTHER, prefix=SHIFT),
        2,
    ),
    "v3_swap_dup_among_homonyms_in_place": (
        page(effect("a", 3, "props"), SURVIVOR, effect("b", 6, "props"), HOLD, OTHER),
        page(effect("a", 5, "props"), SURVIVOR, effect("b", 1, "props"), HOLD, OTHER, prefix=SHIFT),
        2,
    ),
    "swap_mask": (
        page(effect("a", 3), SURVIVOR, effect("b", 6), OTHER),
        page(effect("b", 1), SURVIVOR, effect("a", 5), OTHER, prefix=SHIFT),
        2,
    ),
    "swap_with_deps_left_behind": (
        page(effect("a", 3), SURVIVOR, effect("b", 6), OTHER),
        page(effect("b", 1, "a"), SURVIVOR, effect("a", 5, "b"), OTHER, prefix=SHIFT),
        2,
    ),
    "swap_dup_with_deps_left_behind": (
        page(effect("a", 3), SURVIVOR, effect("b", 6), HOLD, OTHER),
        page(effect("b", 1, "a"), SURVIVOR, effect("a", 5, "b"), HOLD, OTHER, prefix=SHIFT),
        2,
    ),
    "rotation_with_growth": (
        page(effect("a", 2), SURVIVOR, effect("b", 4), SECOND, effect("c", 6), OTHER),
        page(effect("c", 1), SURVIVOR, effect("a", 3), SECOND, effect("b", 4), OTHER, prefix=SHIFT),
        2,
    ),
    # A rewritten body structurally identical to a homonym of another slot.
    "structure_crosses_slot": (
        page(effect("a", 2), SURVIVOR, effect("b", 4), SECOND, effect("c", 6), OTHER),
        page(effect("c", 1), SURVIVOR, effect("a", 1), SECOND, effect("b", 2), OTHER, prefix=SHIFT),
        2,
    ),
    # A's original body survives in another slot while A's slot keeps a line.
    "content_contradicts_structure": (
        page(effect("a", 3), SURVIVOR, effect("b", 6), OTHER),
        page(effect("a", 1), SURVIVOR, effect("b", 5), SECOND, effect("a", 3), OTHER, prefix=SHIFT),
        2,
    ),
    "new_error_level_effect_in_slot": (
        page(effect("a", 3), SURVIVOR, effect("b", 30), OTHER),
        page(effect("a", 2), SURVIVOR, effect("n", 27), effect("b", 1), OTHER, prefix=SHIFT),
        2,
    ),
    # An error-level body rewritten from scratch keeps one line of the
    # error-level owner (T01 v2 probe): content never proves an error budget.
    "error_level_rewrite_keeps_one_line": (
        page(effect("a", 3), SURVIVOR, keep_big("b", 26), OTHER),
        page(effect("a", 1), SURVIVOR, keep_big("z", 25), OTHER, prefix=SHIFT),
        2,
    ),
    # Proven in place: both shrink, or one grows and is measured.
    "in_place_both_shrink": (
        page(effect("a", 3), SURVIVOR, effect("b", 6), OTHER),
        page(effect("a", 1), SURVIVOR, effect("b", 5), OTHER, prefix=SHIFT),
        0,
    ),
    "in_place_one_grows": (
        page(effect("a", 3), SURVIVOR, effect("b", 6), OTHER),
        page(effect("a", 4), SURVIVOR, effect("b", 5), OTHER, prefix=SHIFT),
        1,
    ),
    "two_changed_in_one_slot": (
        page(effect("a", 3), effect("b", 6), SURVIVOR, OTHER),
        page(effect("a", 1), effect("b", 5), SURVIVOR, OTHER, prefix=SHIFT),
        0,
    ),
    # The survivor moves: no slots, but each body is proven by its content.
    "survivor_moved": (
        page(effect("a", 3), SURVIVOR, effect("b", 6), OTHER),
        page(SURVIVOR, effect("a", 1), effect("b", 5), OTHER, prefix=SHIFT),
        0,
    ),
    "survivor_moved_one_grows": (
        page(effect("a", 3), SURVIVOR, effect("b", 6), OTHER),
        page(SURVIVOR, effect("a", 4), effect("b", 5), OTHER, prefix=SHIFT),
        1,
    ),
    # Unproven bodies sharing one slot with smaller but different metric
    # tuples: the verdict would not change, yet no position is proven.
    "two_unproven_in_one_slot": (
        page(effect("a", 2), effect("b", 3), SURVIVOR, OTHER),
        page(effect("x", 1), effect("y", 1), SURVIVOR, OTHER, prefix=SHIFT),
        2,
    ),
    # Same slot, every unproven tuple consumes an identical baseline tuple.
    "two_unproven_identical_tuples_in_one_slot": (
        page(effect("a", 1), effect("b", 1), SURVIVOR, OTHER),
        page(member("x"), member("y"), SURVIVOR, OTHER, prefix=SHIFT),
        0,
    ),
    # Unproven but immaterial: every body ends below every changed budget.
    "swap_below_smallest_budget": (
        page(effect("a", 3), SURVIVOR, effect("b", 6), OTHER),
        page(effect("b", 1), SURVIVOR, effect("a", 2), OTHER, prefix=SHIFT),
        0,
    ),
    "dup_among_homonyms_without_growth": (
        page(effect("a", 3, "props"), SURVIVOR, effect("b", 6, "props"), HOLD, OTHER),
        page(effect("b", 1, "props"), SURVIVOR, effect("a", 2, "props"), HOLD, OTHER, prefix=SHIFT),
        0,
    ),
}


def git(root, *arguments):
    return subprocess.run(
        ["git", *arguments], cwd=root, capture_output=True, text=True, check=True
    ).stdout


@pytest.fixture(autouse=True)
def k815_alone(tool, monkeypatch):
    # These contracts measure the K815 settlement alone; the K1171 assignment
    # that may follow it is covered, on the same scenarios, by
    # test_complexity_anonymous_assignment.py.
    monkeypatch.setattr(tool, "settle_anonymous_assignment", lambda *arguments: None)


@pytest.fixture
def repository(tool, tmp_path, monkeypatch):
    monkeypatch.setattr(tool, "ROOT", tmp_path)
    monkeypatch.setattr(tool, "load_exceptions", lambda: [])
    source = tmp_path / PATH
    source.parent.mkdir(parents=True)
    git(tmp_path, "init", "-q")

    def run(base, current, *, added=True, lines=None, source_commit=None, tolerated=None):
        source.write_text(base)
        git(tmp_path, "add", PATH)
        git(
            tmp_path,
            "-c",
            "user.name=F",
            "-c",
            "user.email=f@example.invalid",
            "commit",
            "--allow-empty",
            "-qm",
            "b",
        )
        baseline = tool.baseline_from_report(tool.scan([PATH]))
        source.write_text(current)
        report = tool.scan([PATH])
        if lines is None and added:
            lines = tool.added_lines_since(baseline["source_commit"], [PATH])
        if source_commit is not None:
            baseline["source_commit"] = source_commit
        code, findings = tool.compare(report, baseline, added_lines=lines, tolerated=tolerated)
        return code, findings, report, baseline

    return run


def settled(tolerated):
    return [entry for entry in tolerated if entry["reason"] == "identity_tie_settled"]


@pytest.mark.parametrize("name", sorted(SCENARIOS))
def test_identity_tie_scenarios(tool, repository, name):
    base, current, expected = SCENARIOS[name]
    tolerated = []
    code, findings, _, _ = repository(base, current, tolerated=tolerated)
    assert code == expected
    if expected == 2:
        assert [(f["reason"], f["path"], f["symbol"]) for f in findings] == [
            ("ambiguous_identity", PATH, NAME)
        ]
        assert settled(tolerated) == []
    else:
        assert len(settled(tolerated)) == 1


def test_every_settled_scenario_was_refused_by_the_previous_matcher(tool, repository, monkeypatch):
    # The settlement only runs where the matcher already refused: without it
    # every scenario above is exit 2, so no exit 0/1 outcome is changed.
    monkeypatch.setattr(tool, "settle_identity_tie", lambda *arguments: None)
    exits = {name: repository(*SCENARIOS[name][:2])[0] for name in sorted(SCENARIOS)}
    assert exits == dict.fromkeys(SCENARIOS, 2)


def test_proven_owner_measures_the_regression_and_reports_the_pairing(tool, repository):
    tolerated = []
    base, current, _ = SCENARIOS["in_place_one_grows"]
    code, findings, report, baseline = repository(base, current, tolerated=tolerated)
    assert code == 1
    grown = [f for f in findings if f["symbol"] == NAME]
    assert {(f["metric"], f["baseline"], f["value"]) for f in grown} == {
        ("cyclomatic", 4, 5),
        ("cognitive", 3, 4),
        ("loc", 11, 14),
    }
    evidence = settled(tolerated)[0]
    lines = {c["line"]: c for c in report["callables"] if c["name"] == NAME}
    old = {c["line"]: c for c in baseline["callables"] if c["name"] == NAME}
    assert sorted(evidence["content_proven"]) == [[17, 3], [37, 20]]
    assert lines[17]["fingerprint"] != old[3]["fingerprint"]
    assert (evidence["kept"], evidence["immaterial_baseline"], evidence["immaterial_current"]) == (
        1,
        0,
        0,
    )


def test_immaterial_tie_reports_no_pairing(tool, repository):
    tolerated = []
    base, current, _ = SCENARIOS["swap_below_smallest_budget"]
    assert repository(base, current, tolerated=tolerated)[:2] == (0, [])
    evidence = settled(tolerated)[0]
    assert evidence == {
        "reason": "identity_tie_settled",
        "path": PATH,
        "symbol": NAME,
        "kept": 1,
        "content_proven": [],
        "immaterial_baseline": 2,
        "immaterial_current": 2,
    }


def test_settlement_without_tolerated_list(repository):
    base, current, _ = SCENARIOS["in_place_both_shrink"]
    assert repository(base, current)[:2] == (0, [])


def context():
    return {"source_paths": None, "added_lines": None, "snapshots": {}, "owners": set()}


@pytest.mark.parametrize("damage", ["", "not-a-commit", "0" * 40, "stale_metric"])
def test_unverifiable_snapshot_settles_nothing(tool, repository, damage):
    base, current, _ = SCENARIOS["in_place_both_shrink"]
    _, _, report, baseline = repository(base, current)
    tied = next(call for call in report["callables"] if call["name"] == NAME)
    assert tool.settle_identity_tie(tied, report, baseline, context()) is not None
    if damage == "stale_metric":
        baseline["callables"][1]["cognitive"] += 1
    else:
        baseline["source_commit"] = damage
    assert tool.settle_identity_tie(tied, report, baseline, context()) is None


def test_wholly_added_callables_prove_no_identity(repository):
    # Marked wholly added, the shrinking effects of the proven in-place case
    # lose the content proof; the immaterial check alone refuses (B' > A).
    base, current, _ = SCENARIOS["in_place_both_shrink"]
    everything = {PATH: set(range(1, current.count("\n") + 1))}
    code, findings, _, _ = repository(base, current, lines=everything)
    assert code == 2
    assert findings[0]["reason"] == "ambiguous_identity"


@pytest.mark.parametrize("excepted", [False, True])
def test_unproven_error_level_callable_is_refused_unless_excepted(
    tool, repository, monkeypatch, excepted
):
    # The new error-level effect shares no content: it cannot be new (a
    # violation) nor take the budget of the simplified B; an excepted
    # violation is not counted, as for any new callable.
    base, current, _ = SCENARIOS["new_error_level_effect_in_slot"]
    original = tool.settle_identity_tie

    def settle(current_call, report, baseline, context):
        for call in report["callables"]:
            for violation in call["violations"]:
                violation["excepted"] = excepted and call["name"] == NAME
        return original(current_call, report, baseline, context)

    monkeypatch.setattr(tool, "settle_identity_tie", settle)
    tolerated = []
    code, findings, _, _ = repository(base, current, tolerated=tolerated)
    if excepted:
        assert code != 2
        assert settled(tolerated)[0]["immaterial_current"] == 1
    else:
        assert (code, findings[0]["reason"]) == (2, "ambiguous_identity")


def test_only_ambiguous_identity_ties_are_settled(tool, repository, monkeypatch):
    original = tool.resolve_source_ambiguity
    refusal = {"reason": "ambiguous_fingerprint", "path": PATH, "symbol": NAME}

    def resolve(current, report, baseline, resolution, context):
        if current["name"] == NAME:
            return None, refusal, False
        return original(current, report, baseline, resolution, context)

    monkeypatch.setattr(tool, "resolve_source_ambiguity", resolve)
    base, current, _ = SCENARIOS["in_place_both_shrink"]
    assert repository(base, current)[:2] == (2, [refusal])


def test_settlement_replaces_every_earlier_resolution_of_the_group(tool, repository, monkeypatch):
    # An earlier group member resolved to a smaller owner (a guess) must not
    # keep that comparison once the tie of its group is settled.
    original = tool.resolve_source_ambiguity
    seen = []

    def resolve(current, report, baseline, resolution, context):
        if current["name"] != NAME or current["end_line"] - current["line"] == 3:
            return original(current, report, baseline, resolution, context)
        seen.append(current)
        if len(seen) == 1:
            smallest = min(
                (c for c in baseline["callables"] if c["name"] == NAME), key=lambda c: c["loc"]
            )
            return smallest, None, False
        ambiguity = {"reason": "ambiguous_identity", "path": PATH, "symbol": NAME, "candidates": 2}
        return None, ambiguity, False

    monkeypatch.setattr(tool, "resolve_source_ambiguity", resolve)
    base, current, _ = SCENARIOS["in_place_both_shrink"]
    assert repository(base, current)[:2] == (0, [])
    assert len(seen) == 2


def test_settled_members_include_proven_and_immaterial_callables(tool, repository):
    base, current, _ = SCENARIOS["in_place_both_shrink"]
    _, _, report, baseline = repository(base, current)
    changed = [c for c in report["callables"] if c["name"] == NAME and c["loc"] != 4]
    _, pairs, members = tool.settle_identity_tie(changed[0], report, baseline, context())
    assert [pair[0] for pair in pairs] == changed
    assert members == {id(call) for call in changed}


def test_unproven_callable_must_fit_every_changed_budget(tool, repository):
    # x (3 ifs) fits A (6) but not B (2): one assignment hides growth.
    base = page(effect("a", 6), SURVIVOR, effect("b", 2), OTHER)
    current = page(effect("x", 3), SURVIVOR, effect("y", 1), OTHER, prefix=SHIFT)
    _, _, report, baseline = repository(base, current)
    first = next(c for c in report["callables"] if c["name"] == NAME)
    assert tool.settle_identity_tie(first, report, baseline, context()) is None
    smaller = page(effect("x", 1), SURVIVOR, effect("y", 1), OTHER, prefix=SHIFT)
    _, _, report, baseline = repository(base, smaller)
    first = next(c for c in report["callables"] if c["name"] == NAME)
    assert tool.settle_identity_tie(first, report, baseline, context()) is not None


def span(line, end, fingerprint="f"):
    return {"line": line, "end_line": end, "fingerprint": fingerprint}


@pytest.mark.parametrize(
    ("survivor", "mapping", "held"),
    [
        (span(20, 22), {20: 10, 21: 11, 22: 12}, True),
        (span(20, 22, "g"), {20: 10, 21: 11, 22: 12}, False),
        (span(20, 21), {20: 10, 21: 11}, False),
        (span(20, 22), {20: 10, 22: 12}, False),
        (span(20, 22), {20: 10, 21: 12, 22: 13}, False),
    ],
)
def test_kept_callable_maps_line_by_line_onto_one_span(tool, survivor, mapping, held):
    owner = span(10, 12)
    assert tool.held_source_pairs([owner], [survivor], mapping) == (
        ([owner], [survivor]) if held else ([], [])
    )


def test_slot_counts_only_kept_callables_starting_before(tool):
    assert tool.source_slot({"line": 5}, [{"line": 3}, {"line": 5}, {"line": 9}]) == 1


def proof_case(**damage):
    before = [
        "useEffect(() => {",
        "  alpha();",
        "}, [a]);",
        "useEffect(() => {",
        "  beta();",
        "}, [b]);",
    ]
    after = [
        "useEffect(() => {",
        "  alpha();",
        "}, [a]);",
        "useEffect(() => {",
        "  beta();",
        "}, [b]);",
    ]
    mapping = {line: line for line in range(1, 7)}
    old = [span(1, 3, "A"), span(4, 6, "B")]
    new = [span(1, 3, "A2"), span(4, 6, "B2")]
    held = ([], [])
    if damage.get("unmapped"):
        mapping.pop(2)
        mapping.pop(3)
    if damage.get("current_has_other_line"):
        before[4:5] = ["  beta();  // b", "  shared();"]
        old[1] = span(4, 7, "B")
        after[1:2] = ["  alpha();", "  shared();"]
        new = [span(1, 4, "A2"), span(5, 7, "B2")]
        after[4:5] = ["  beta();  // b"]
        mapping = {1: 1, 2: 2, 4: 3, 5: 4, 6: 5, 7: 7}
    if damage.get("owner_has_other_line"):
        before[1:2] = ["  alpha();", "  moved();"]
        old = [span(1, 4, "A"), span(5, 7, "B")]
        after[4:5] = ["  beta();", "  moved();"]
        new = [span(1, 3, "A2"), span(4, 7, "B2")]
        mapping = {1: 1, 2: 2, 3: 4, 4: 5, 5: 6, 7: 7}
    if damage.get("slot"):
        held = ([{"line": 0}], [])
    if damage.get("current_fingerprint"):
        new[0]["fingerprint"] = "B"
    if damage.get("owner_fingerprint"):
        new[1]["fingerprint"] = "A"
    return (old, new), held, (mapping, before, after)


@pytest.mark.parametrize(
    "damage",
    [
        {},
        {"unmapped": True},
        {"current_has_other_line": True},
        {"owner_has_other_line": True},
        {"slot": True},
        {"current_fingerprint": True},
        {"owner_fingerprint": True},
    ],
)
def test_content_proof_conditions(tool, damage):
    (old, new), held, snapshot = proof_case(**damage)
    pairs = tool.content_proven_pairs((old, new), (old, new), held, snapshot, None)
    first = [pair for pair in pairs if pair[0] is new[0]]
    assert first == ([] if damage else [(new[0], old[0])])


def test_structure_rule_applies_to_unique_fingerprints_only(tool):
    held = ([{"line": 10}], [{"line": 10}])
    twins = ([span(1, 2, "F"), span(11, 12, "F")], [span(11, 12, "F"), span(1, 2, "F")])
    assert tool.slots_stay_consistent(*held, *twins)
    crossing = ([span(1, 2, "F")], [span(11, 12, "F")])
    assert not tool.slots_stay_consistent(*held, *crossing)
