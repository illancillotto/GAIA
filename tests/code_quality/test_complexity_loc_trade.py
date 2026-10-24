"""Legacy LOC trade (user decision 2026-10-24).

A callable already in baseline may grow by 1..3 LOC when cognitive or
cyclomatic drops and no other primary metric grows. Every other growth stays a
``legacy_metric_regression`` finding, and the tolerated growth is listed in the
ratchet output without changing the exit code.
"""

import copy
import importlib.util
import json
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

ROOT = Path(__file__).resolve().parents[2]
PATH = "backend/app/example.py"
BASE = {"cyclomatic": 8, "cognitive": 10, "loc": 40, "nesting": 2, "params": 2}


@pytest.fixture
def tool():
    spec = importlib.util.spec_from_file_location(
        "complexity_loc_trade", ROOT / "tools/code_quality/complexity.py"
    )
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def pair(tool, tmp_path, monkeypatch):
    source = tmp_path / PATH
    source.parent.mkdir(parents=True)
    source.write_text("def example(value):\n    return value\n")
    monkeypatch.setattr(tool, "ROOT", tmp_path)
    monkeypatch.setattr(tool, "load_exceptions", lambda: [])
    report = tool.scan([str(source)])

    def build(base_metrics, new_metrics):
        current = copy.deepcopy(report)
        baseline = tool.baseline_from_report(copy.deepcopy(report))
        baseline["callables"][0].update(base_metrics)
        current["callables"][0].update(new_metrics)
        return current, baseline

    return build


def run(tool, current, baseline):
    tolerated = []
    code, findings = tool.compare(current, baseline, tolerated=tolerated)
    return code, sorted((f["reason"], f["metric"]) for f in findings), tolerated


def changed(**delta):
    return {m: BASE[m] + delta.get(m, 0) for m in BASE}


@pytest.mark.parametrize(
    ("delta", "reduced"),
    [
        ({"loc": 1, "cognitive": -1}, {"cognitive": -1}),
        ({"loc": 3, "cyclomatic": -2}, {"cyclomatic": -2}),
        ({"loc": 2, "cognitive": -3, "cyclomatic": -1}, {"cognitive": -3, "cyclomatic": -1}),
        ({"loc": 3, "cognitive": -1, "nesting": -1, "params": -1}, {"cognitive": -1}),
    ],
)
def test_loc_growth_up_to_three_with_reduction_is_tolerated(tool, pair, delta, reduced):
    code, findings, tolerated = run(tool, *pair(BASE, changed(**delta)))
    assert (code, findings) == (0, [])
    assert tolerated == [
        {
            "reason": "legacy_loc_trade",
            "path": PATH,
            "symbol": "example",
            "metric": "loc",
            "baseline": 40,
            "value": 40 + delta["loc"],
            "delta": delta["loc"],
            "reduced": reduced,
        }
    ]


@pytest.mark.parametrize(
    ("delta", "expected"),
    [
        # 4 LOC is past the trade limit even with a large reduction.
        ({"loc": 4, "cognitive": -5}, [("legacy_metric_regression", "loc")]),
        # Growth without a cognitive/cyclomatic reduction.
        ({"loc": 1}, [("legacy_metric_regression", "loc")]),
        ({"loc": 1, "nesting": -1, "params": -1}, [("legacy_metric_regression", "loc")]),
        # Any other primary metric growing voids the trade for loc too.
        (
            {"loc": 1, "cognitive": -1, "params": 1},
            [("legacy_metric_regression", "loc"), ("legacy_metric_regression", "params")],
        ),
        (
            {"loc": 1, "cognitive": -1, "nesting": 1},
            [("legacy_metric_regression", "loc"), ("legacy_metric_regression", "nesting")],
        ),
        (
            {"loc": 2, "cognitive": -2, "cyclomatic": 1},
            [("legacy_metric_regression", "cyclomatic"), ("legacy_metric_regression", "loc")],
        ),
    ],
)
def test_loc_growth_outside_the_trade_stays_a_finding(tool, pair, delta, expected):
    code, findings, tolerated = run(tool, *pair(BASE, changed(**delta)))
    assert (code, findings, tolerated) == (1, expected, [])


@pytest.mark.parametrize(
    ("base_loc", "new_loc", "tolerated_count"),
    [
        (46, 49, 1),  # under warning before and after
        (49, 50, 0),  # reaches the warning threshold: new severity
        (60, 63, 1),  # stays inside the warning band
        (77, 79, 1),  # stays under the error threshold
        (78, 80, 0),  # reaches the error threshold
        (80, 81, 0),  # already error-level: never grows
        (95, 96, 0),
    ],
)
def test_loc_trade_never_changes_severity_nor_grows_error_level(
    tool, pair, base_loc, new_loc, tolerated_count
):
    base = {**BASE, "loc": base_loc}
    current, baseline = pair(base, {**base, "loc": new_loc, "cognitive": 9})
    code, findings, tolerated = run(tool, current, baseline)
    assert len(tolerated) == tolerated_count
    assert code == 1 - tolerated_count
    assert findings == [("legacy_metric_regression", "loc")] * (1 - tolerated_count)


def test_unchanged_loc_with_reduction_is_neither_finding_nor_tolerated(tool, pair):
    assert run(tool, *pair(BASE, changed(cognitive=-2))) == (0, [], [])


def test_file_level_regression_is_unaffected_by_a_tolerated_callable(tool, pair):
    current, baseline = pair(BASE, changed(loc=1, cognitive=-1))
    baseline["files"][PATH]["loc"] = 600
    current["files"][PATH]["loc"] = 601
    code, findings, tolerated = run(tool, current, baseline)
    assert (code, findings) == (1, [("legacy_file_metric_regression", "loc")])
    assert [t["reason"] for t in tolerated] == ["legacy_loc_trade"]


def test_compare_without_tolerated_sink_applies_the_same_rule(tool, pair):
    assert tool.compare(*pair(BASE, changed(loc=2, cognitive=-1))) == (0, [])


def test_ratchet_lists_tolerated_growth_without_changing_exit_code(
    tool, pair, tmp_path, monkeypatch, capsys
):
    current, baseline = pair(BASE, changed(loc=3, cyclomatic=-1))
    monkeypatch.setattr(tool, "scan", lambda paths: current)
    monkeypatch.setattr(tool, "baseline_at_merge_base", lambda *args: ("base-sha", baseline))
    monkeypatch.setattr(tool, "changed_files", lambda *args, **kwargs: {PATH})
    monkeypatch.setattr(tool, "added_lines_since", lambda *args: {})
    args = SimpleNamespace(paths=[], baseline=str(tmp_path / "b.json"), base_ref="main")
    assert tool.cmd_ratchet(args) == 0
    result = json.loads(capsys.readouterr().out)
    assert result["findings"] == []
    assert [(t["reason"], t["symbol"], t["delta"], t["reduced"]) for t in result["tolerated"]] == [
        ("legacy_loc_trade", "example", 3, {"cyclomatic": -1})
    ]

    current["callables"][0]["loc"] = BASE["loc"] + 4
    assert tool.cmd_ratchet(args) == 1
    result = json.loads(capsys.readouterr().out)
    assert result["tolerated"] == []
    assert [f["metric"] for f in result["findings"]] == ["loc"]
