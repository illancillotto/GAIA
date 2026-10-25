"""File LOC complexity trade (user decision 2026-10-25, "Scambio LOC file").

A legacy file already at or above the file LOC warning threshold may grow by
1..5 effective lines outside top-level import lines (counted as for the import
exclusion of 2026-10-24) only when, in the same change, at least one callable
resolved in baseline leaves the error band on cognitive or cyclomatic, both
file aggregates (``cognitive_sum`` and ``cyclomatic_sum``) drop, no callable of
the file enters the error band and the file LOC severity band does not change.
Any other growth stays a ``legacy_file_metric_regression`` finding; tolerated
growth is listed without changing the exit code.
"""

import importlib.util
import json
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

ROOT = Path(__file__).resolve().parents[2]
PATH = "backend/app/legacy.py"
BODY = "".join(f"VALUE_{n} = {n}\n" for n in range(12))
PY_IMPORTS = "from app.core import alpha, beta, gamma\nimport os\n\n"
PY_SPLIT = "from app.core import (\n    alpha,\n    beta,\n    gamma,\n)\nimport os\n\n"
FILE_FINDING = ("legacy_file_metric_regression", "loc")


def flat(name, branches):
    """``branches`` sequential ifs: cyclomatic 1 + branches, cognitive branches."""
    ifs = "".join(f"    if value == {n}:\n        return {n}\n" for n in range(branches))
    return f"\n\ndef {name}(value):\n{ifs}    return -1\n"


def nested(name, depth):
    """``depth`` nested ifs: cyclomatic 1 + depth, cognitive 1 + 2 + ... + depth."""
    ifs = "".join(f"{'    ' * (n + 1)}if value > {n}:\n" for n in range(depth))
    return f"\n\ndef {name}(value):\n{ifs}{'    ' * (depth + 1)}return 0\n    return -1\n"


def effective(text):
    return sum(1 for line in text.splitlines() if line.strip())


def grow(before, after, delta):
    """Pad ``after`` with module constants until the file LOC grows by ``delta``."""
    missing = delta - (effective(after) - effective(before))
    assert missing >= 0
    return after + "".join(f"EXTRA_{n} = {n}\n" for n in range(missing))


def git(root, *arguments):
    return subprocess.run(
        ["git", *arguments], cwd=root, capture_output=True, text=True, check=True
    ).stdout.strip()


@pytest.fixture
def tool(tmp_path, monkeypatch):
    spec = importlib.util.spec_from_file_location(
        "complexity_file_loc_trade", ROOT / "tools/code_quality/complexity.py"
    )
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    monkeypatch.setattr(module, "ROOT", tmp_path)
    monkeypatch.setattr(module, "load_exceptions", lambda: [])
    # Small thresholds keep the fixtures readable; the rule is threshold-agnostic.
    monkeypatch.setitem(module.FILE_THRESHOLDS, "loc", {"warning": 10, "error": 60})
    monkeypatch.setitem(module.CALLABLE_THRESHOLDS, "cyclomatic", {"warning": 4, "error": 6})
    monkeypatch.setitem(module.CALLABLE_THRESHOLDS, "cognitive", {"warning": 8, "error": 10})
    return module


def commit(root, path, text):
    source = root / path
    source.parent.mkdir(parents=True, exist_ok=True)
    source.write_text(text)
    if not (root / ".git").exists():
        git(root, "init", "-q")
    git(root, "add", path)
    git(
        root,
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=fixture@example.invalid",
        "commit",
        "-qm",
        "fixture",
    )
    return git(root, "rev-parse", "HEAD")


@pytest.fixture
def case(tool, tmp_path):
    def build(before, after):
        commit(tmp_path, PATH, before)
        baseline = tool.baseline_from_report(tool.scan([PATH]))
        (tmp_path / PATH).write_text(after)
        return tool.scan([PATH]), baseline

    return build


@pytest.fixture
def stale(tool, tmp_path):
    """Baseline recorded at ``recorded``; ``landed`` committed afterwards without
    syncing it; the change under review is ``after`` in the working tree."""

    def build(recorded, landed, after):
        commit(tmp_path, PATH, recorded)
        baseline = tool.baseline_from_report(tool.scan([PATH]))
        base = commit(tmp_path, PATH, landed)
        (tmp_path / PATH).write_text(after)
        return tool.scan([PATH]), baseline, base

    return build


def run(tool, report, baseline):
    tolerated = []
    code, findings = tool.compare(report, baseline, tolerated=tolerated)
    return code, [(f["reason"], f["metric"]) for f in findings], tolerated


def trade(report, baseline, non_import_delta, out=("legacy",), cognitive=-1, cyclomatic=-1):
    base_loc, loc = baseline["files"][PATH]["loc"], report["files"][PATH]["loc"]
    return {
        "reason": "file_loc_complexity_trade",
        "path": PATH,
        "metric": "loc",
        "baseline": base_loc,
        "value": loc,
        "delta": loc - base_loc,
        "non_import_delta": non_import_delta,
        "callables_out_of_error": list(out),
        "cognitive_sum_delta": cognitive,
        "cyclomatic_sum_delta": cyclomatic,
    }


def sums_delta(report, baseline):
    files = report["files"][PATH], baseline["files"][PATH]
    return tuple(files[0][f"{m}_sum"] - files[1][f"{m}_sum"] for m in ("cognitive", "cyclomatic"))


BEFORE = BODY + flat("legacy", 5) + flat("other", 0)


def traded(delta):
    """legacy leaves the cyclomatic error band (6 -> 5); both aggregates drop by 1."""
    return grow(BEFORE, BODY + flat("legacy", 4) + flat("other", 0), delta)


@pytest.mark.parametrize("delta", [1, 2, 3, 4, 5])
def test_growth_up_to_five_with_a_callable_out_of_error_is_tolerated(tool, case, delta):
    report, baseline = case(BEFORE, traded(delta))
    assert report["files"][PATH]["loc"] - baseline["files"][PATH]["loc"] == delta
    assert run(tool, report, baseline) == (0, [], [trade(report, baseline, delta)])


def test_growth_of_six_stays_a_finding(tool, case):
    report, baseline = case(BEFORE, traded(6))
    assert run(tool, report, baseline) == (1, [FILE_FINDING], [])


def test_growth_without_a_callable_out_of_error_stays_a_finding(tool, case):
    # legacy: cyclomatic 7 -> 6, still error; the aggregates drop anyway.
    before = BODY + flat("legacy", 6) + flat("other", 0)
    report, baseline = case(before, grow(before, BODY + flat("legacy", 5) + flat("other", 0), 3))
    assert sums_delta(report, baseline) == (-1, -1)
    assert run(tool, report, baseline) == (1, [FILE_FINDING], [])


@pytest.mark.parametrize(
    ("before", "after", "sums"),
    [
        # legacy leaves the error band, but flattening `other` and a new branch
        # in `third` make the cyclomatic aggregate grow.
        (
            BODY + flat("legacy", 5) + nested("other", 3) + flat("third", 0),
            BODY + flat("legacy", 4) + flat("other", 4) + flat("third", 1),
            (-2, 1),
        ),
        # The cyclomatic aggregate does not drop.
        (
            BODY + flat("legacy", 5) + nested("other", 2),
            BODY + flat("legacy", 4) + flat("other", 3),
            (-1, 0),
        ),
        # The cognitive aggregate grows while the cyclomatic one drops.
        (
            BODY + flat("legacy", 5) + flat("other", 2),
            BODY + flat("legacy", 3) + nested("other", 3),
            (2, -1),
        ),
    ],
    ids=["cyclomatic-grows", "cyclomatic-flat", "cognitive-grows"],
)
def test_aggregates_not_both_dropping_stay_a_finding(tool, case, before, after, sums):
    report, baseline = case(before, grow(before, after, 5))
    assert sums_delta(report, baseline) == sums
    # `other` also grows at callable level: only the file level is asserted here.
    code, findings, tolerated = run(tool, report, baseline)
    assert (code, FILE_FINDING in findings, tolerated) == (1, True, [])


def test_growth_that_changes_the_severity_band_stays_a_finding(tool, case):
    padding = "".join(f"PAD_{n} = {n}\n" for n in range(32))
    before = padding + BEFORE
    report, baseline = case(before, grow(before, padding + BODY + flat("legacy", 4), 3))
    assert (baseline["files"][PATH]["loc"], report["files"][PATH]["loc"]) == (58, 61)
    assert run(tool, report, baseline) == (1, [FILE_FINDING], [])


@pytest.mark.parametrize(
    ("before", "after"),
    [
        # `other` enters the cognitive error band (4 -> 10) while legacy leaves
        # it (12 -> 4): both aggregates still drop.
        (
            BODY + flat("legacy", 12) + flat("other", 4),
            BODY + flat("legacy", 4) + nested("other", 4),
        ),
        # A new callable without a baseline owner already in the error band.
        (
            BODY + flat("legacy", 12) + flat("other", 0),
            BODY + flat("legacy", 4) + flat("other", 0) + flat("fresh", 5),
        ),
    ],
    ids=["owned-callable-enters-error", "new-callable-in-error"],
)
def test_new_error_on_another_callable_stays_a_finding(tool, case, before, after):
    report, baseline = case(before, grow(before, after, 3))
    cognitive, cyclomatic = sums_delta(report, baseline)
    assert cognitive < 0 and cyclomatic < 0
    code, findings, tolerated = run(tool, report, baseline)
    assert (code, FILE_FINDING in findings, tolerated) == (1, True, [])


def test_import_lines_are_excluded_before_the_trade(tool, case):
    before = PY_IMPORTS + BEFORE
    after = grow(before, PY_SPLIT + BODY + flat("legacy", 4) + flat("other", 0), 7)
    report, baseline = case(before, after)
    # +4 import lines from the I001 split, +3 lines of code.
    assert run(tool, report, baseline) == (0, [], [trade(report, baseline, 3)])
    assert run(tool, report, baseline)[2][0]["delta"] == 7


def test_six_lines_of_code_beside_import_lines_stay_a_finding(tool, case):
    before = PY_IMPORTS + BEFORE
    after = grow(before, PY_SPLIT + BODY + flat("legacy", 4) + flat("other", 0), 10)
    assert run(tool, *case(before, after)) == (1, [FILE_FINDING], [])


@pytest.mark.parametrize(
    "tamper",
    [
        # No verifiable baseline source commit.
        lambda baseline: baseline.update(source_commit="unknown"),
        # A commit that does not contain the file.
        lambda baseline: baseline.update(source_commit="0" * 40),
        # Recorded baseline LOC not reproduced by the baseline source.
        lambda baseline: baseline["files"][PATH].update(loc=25),
    ],
)
def test_missing_or_inconsistent_baseline_is_conservative(tool, case, tamper):
    report, baseline = case(BEFORE, traded(3))
    tamper(baseline)
    assert run(tool, report, baseline) == (1, [FILE_FINDING], [])


def test_file_under_threshold_is_unchanged(tool, case, monkeypatch):
    monkeypatch.setitem(tool.FILE_THRESHOLDS, "loc", {"warning": 100, "error": 200})
    report, baseline = case(BEFORE, traded(9))
    assert run(tool, report, baseline) == (0, [], [])


def test_other_file_metrics_are_never_traded(tool, case):
    report, baseline = case(BEFORE, traded(2))
    baseline["files"][PATH]["useState"] = 12
    report["files"][PATH]["useState"] = 13
    code, findings, tolerated = run(tool, report, baseline)
    assert (code, findings) == (1, [("legacy_file_metric_regression", "useState")])
    assert tolerated == [trade(report, baseline, 2)]


def test_ratchet_lists_the_trade_without_changing_exit_code(
    tool, case, tmp_path, monkeypatch, capsys
):
    report, baseline = case(BEFORE, traded(5))
    monkeypatch.setattr(tool, "scan", lambda paths: report)
    base = git(tmp_path, "rev-parse", "HEAD")
    monkeypatch.setattr(tool, "baseline_at_merge_base", lambda *args: (base, baseline))
    monkeypatch.setattr(tool, "changed_files", lambda *args, **kwargs: {PATH})
    monkeypatch.setattr(tool, "added_lines_since", lambda *args: {})
    args = SimpleNamespace(paths=[], baseline=str(tmp_path / "b.json"), base_ref="main")
    assert tool.cmd_ratchet(args) == 0
    result = json.loads(capsys.readouterr().out)
    assert result["findings"] == []
    assert result["tolerated"] == [trade(report, baseline, 5)]


def test_callable_already_in_error_does_not_block_the_trade(tool, case):
    # `stuck` stays in the cyclomatic error band (7 -> 7): not a new violation.
    before = BEFORE + flat("stuck", 6)
    after = grow(before, BODY + flat("legacy", 4) + flat("other", 0) + flat("stuck", 6), 4)
    report, baseline = case(before, after)
    assert run(tool, report, baseline) == (0, [], [trade(report, baseline, 4)])


def run_at(tool, report, baseline, base):
    tolerated = []
    code, findings = tool.compare(report, baseline, tolerated=tolerated, base_commit=base)
    return code, [(f["reason"], f["metric"]) for f in findings], tolerated


STALE = BEFORE + flat("second", 6)
LANDED = BODY + flat("legacy", 4) + flat("other", 0) + flat("second", 6)


def test_stale_baseline_does_not_pay_for_a_neutral_change(tool, stale):
    # legacy left the error band in a landed commit the baseline never saw;
    # the change itself only adds code.
    report, baseline, base = stale(STALE, LANDED, grow(STALE, LANDED, 3))
    assert run_at(tool, report, baseline, base) == (1, [FILE_FINDING], [])
    # Without a base commit (check, baseline) the evidence is taken at the
    # baseline source commit, which here includes the landed refactor.
    assert run(tool, report, baseline)[0] == 0


def test_stale_baseline_with_a_change_that_leaves_the_error_band_is_tolerated(tool, stale):
    after = grow(STALE, BODY + flat("legacy", 4) + flat("other", 0) + flat("second", 4), 3)
    report, baseline, base = stale(STALE, LANDED, after)
    # second: cyclomatic 7 -> 5 in the change; legacy is unchanged since `base`.
    expected = trade(report, baseline, 3, out=("second",), cognitive=-2, cyclomatic=-2)
    assert run_at(tool, report, baseline, base) == (0, [], [expected])


@pytest.mark.parametrize(
    "landed",
    [
        # Base source not analyzable.
        LANDED.replace("def other(value):", "def other(value:"),
        # Base commit without the file.
        None,
    ],
    ids=["unparsable", "missing"],
)
def test_unreadable_base_source_is_conservative(tool, stale, tmp_path, landed):
    after = grow(STALE, BODY + flat("legacy", 4) + flat("other", 0) + flat("second", 4), 3)
    if landed is None:
        report, baseline, _ = stale(STALE, LANDED, after)
        commit(tmp_path, "backend/app/elsewhere.py", "X = 1\n")
        git(tmp_path, "rm", "-q", "--cached", PATH)
        git(tmp_path, "-c", "user.name=F", "-c", "user.email=f@x.invalid", "commit", "-qm", "rm")
        base = git(tmp_path, "rev-parse", "HEAD")
    else:
        report, baseline, base = stale(STALE, landed, after)
    assert run_at(tool, report, baseline, base) == (1, [FILE_FINDING], [])


def test_invalid_base_commit_is_conservative(tool, case):
    report, baseline = case(BEFORE, traded(3))
    assert run_at(tool, report, baseline, "base-sha") == (1, [FILE_FINDING], [])


DUPLICATE = "\n\ndef helper(value):\n    return value\n"


@pytest.mark.parametrize(
    ("extra_before", "extra_after", "expected_code"),
    [
        # Unchanged repeated names bring no evidence and do not block.
        (DUPLICATE * 2, DUPLICATE * 2, 0),
        # A repeated name whose metrics change cannot be paired: ambiguous.
        (DUPLICATE * 2, DUPLICATE + flat("helper", 1), 1),
        # A single callable whose name was repeated in the base source.
        (DUPLICATE * 2, DUPLICATE, 1),
    ],
    ids=["unchanged-group", "changed-group", "group-collapsed"],
)
def test_repeated_callable_names(tool, case, extra_before, extra_after, expected_code):
    before = BEFORE + extra_before
    after = grow(before, BODY + flat("legacy", 4) + flat("other", 0) + extra_after, 3)
    code, findings, tolerated = run(tool, *case(before, after))
    assert (code, [t["reason"] for t in tolerated]) == (
        (0, ["file_loc_complexity_trade"]) if expected_code == 0 else (1, [])
    )
    assert (FILE_FINDING in findings) is bool(expected_code)


def test_base_commit_must_be_a_full_sha(tool, case):
    # `HEAD` would resolve, but only a verifiable 40-hex commit is accepted.
    report, baseline = case(BEFORE, traded(3))
    assert run_at(tool, report, baseline, "HEAD") == (1, [FILE_FINDING], [])


@pytest.mark.parametrize("command", ["ratchet", "changed"])
def test_ratchet_and_changed_take_the_evidence_at_the_merge_base(
    tool, stale, tmp_path, monkeypatch, capsys, command
):
    report, baseline, base = stale(STALE, LANDED, grow(STALE, LANDED, 3))
    baseline_path = tmp_path / "b.json"
    baseline_path.write_text(json.dumps(baseline))
    monkeypatch.setattr(tool, "scan", lambda paths: report)
    monkeypatch.setattr(tool, "baseline_at_merge_base", lambda *args: (base, baseline))
    monkeypatch.setattr(tool, "merge_base", lambda *args: base)
    monkeypatch.setattr(tool, "changed_files", lambda *args, **kwargs: {PATH})
    monkeypatch.setattr(tool, "added_lines_since", lambda *args: {})
    args = SimpleNamespace(paths=[], baseline=str(baseline_path), base_ref="main")
    assert getattr(tool, f"cmd_{command}")(args) == 1
    result = json.loads(capsys.readouterr().out)
    assert [(f["reason"], f["metric"]) for f in result["findings"]] == [FILE_FINDING]


def wide(name, params):
    """A trivial callable with ``params`` parameters."""
    args = ", ".join(f"p{n}" for n in range(params))
    return f"\n\ndef {name}({args}):\n    return p0\n"


def test_leaving_the_error_band_only_on_params_is_no_evidence(tool, case):
    # `wide` leaves the params error band (7 -> 6) and `other` lowers both
    # aggregates, but no callable leaves the band on cognitive or cyclomatic.
    before = BODY + flat("legacy", 4) + wide("wide", 7) + flat("other", 2)
    after = grow(before, BODY + flat("legacy", 4) + wide("wide", 6) + flat("other", 1), 3)
    report, baseline = case(before, after)
    assert sums_delta(report, baseline) == (-1, -1)
    assert run(tool, report, baseline) == (1, [FILE_FINDING], [])


def test_entering_the_error_band_only_on_params_is_never_traded(tool, case):
    # legacy leaves the cyclomatic error band and both aggregates drop, but
    # `wide` enters the params error band (6 -> 7): no trade is listed.
    before = BEFORE + wide("wide", 6)
    after = grow(before, BODY + flat("legacy", 4) + flat("other", 0) + wide("wide", 7), 3)
    report, baseline = case(before, after)
    assert sums_delta(report, baseline) == (-1, -1)
    code, findings, tolerated = run(tool, report, baseline)
    assert (code, FILE_FINDING in findings, tolerated) == (1, True, [])
