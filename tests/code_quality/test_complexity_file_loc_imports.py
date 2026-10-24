"""File LOC ratchet without import lines (user decision 2026-10-24).

A legacy file already at or above the file LOC warning threshold may grow only
by lines owned by top-level import declarations (Python ``import``/``from ...
import``, TS/JS ``import ... from``/``export ... from``), e.g. the I001 split
imposed by the style gate. Both snapshots are re-read from source and must
reproduce the recorded LOC; anything else stays a
``legacy_file_metric_regression`` finding. The reported metric and thresholds
do not change and tolerated growth is listed without changing the exit code.
"""

import importlib.util
import json
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

ROOT = Path(__file__).resolve().parents[2]
PY_PATH = "backend/app/legacy.py"
TS_PATH = "frontend/src/Legacy.tsx"
PY_BODY = "".join(f"VALUE_{n} = {n}\n" for n in range(12)) + (
    "\n\ndef run(value):\n    return alpha(beta(gamma(value)))\n"
)
PY_IMPORTS = "from app.core import alpha, beta, gamma\nimport os\n\n"
PY_SPLIT = "from app.core import (\n    alpha,\n    beta,\n    gamma,\n)\nimport os\n\n"
TS_BODY = "".join(f"export const VALUE_{n} = {n};\n" for n in range(12))
TS_IMPORTS = "import { alpha, beta } from './core';\nexport { gamma } from './gamma';\n"
TS_SPLIT = (
    "import {\n  alpha,\n  // kept for the split\n  beta,\n} from './core';\n"
    "export {\n  gamma,\n} from './gamma';\n"
)


def git(root, *arguments):
    return subprocess.run(
        ["git", *arguments], cwd=root, capture_output=True, text=True, check=True
    ).stdout.strip()


@pytest.fixture
def tool(tmp_path, monkeypatch):
    spec = importlib.util.spec_from_file_location(
        "complexity_file_loc_imports", ROOT / "tools/code_quality/complexity.py"
    )
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    monkeypatch.setattr(module, "ROOT", tmp_path)
    monkeypatch.setattr(module, "load_exceptions", lambda: [])
    # Small thresholds keep the fixtures readable; the rule is threshold-agnostic.
    monkeypatch.setitem(module.FILE_THRESHOLDS, "loc", {"warning": 10, "error": 40})
    return module


@pytest.fixture
def case(tool, tmp_path):
    def build(path, before, after):
        source = tmp_path / path
        source.parent.mkdir(parents=True, exist_ok=True)
        # Bytes keep line terminators exactly as written.
        source.write_bytes(before.encode())
        if not (tmp_path / ".git").exists():
            git(tmp_path, "init", "-q")
        git(tmp_path, "add", path)
        git(
            tmp_path,
            "-c",
            "user.name=Fixture",
            "-c",
            "user.email=fixture@example.invalid",
            "commit",
            "-qm",
            "baseline fixture",
        )
        baseline = tool.baseline_from_report(tool.scan([path]))
        source.write_bytes(after.encode())
        return tool.scan([path]), baseline

    return build


def run(tool, report, baseline):
    tolerated = []
    code, findings = tool.compare(report, baseline, tolerated=tolerated)
    return code, [(f["reason"], f["metric"], f["delta"]) for f in findings], tolerated


def tolerance(path, baseline, value, import_delta):
    return {
        "reason": "file_loc_import_lines",
        "path": path,
        "metric": "loc",
        "baseline": baseline,
        "value": value,
        "delta": value - baseline,
        "import_delta": import_delta,
    }


def test_i001_split_of_module_imports_is_tolerated(tool, case):
    report, baseline = case(PY_PATH, PY_IMPORTS + PY_BODY, PY_SPLIT + PY_BODY)
    base_loc = baseline["files"][PY_PATH]["loc"]
    assert (base_loc, report["files"][PY_PATH]["loc"]) == (16, 20)
    assert run(tool, report, baseline) == (0, [], [tolerance(PY_PATH, 16, 20, 4)])


def test_split_with_a_real_code_reduction_reports_the_import_delta(tool, case):
    after = PY_SPLIT + PY_BODY.replace("VALUE_11 = 11\n", "")
    report, baseline = case(PY_PATH, PY_IMPORTS + PY_BODY, after)
    assert run(tool, report, baseline) == (0, [], [tolerance(PY_PATH, 16, 19, 4)])


@pytest.mark.parametrize(
    ("after", "delta"),
    [
        # Import split plus one more line of real code.
        (PY_SPLIT + PY_BODY + "VALUE_EXTRA = 1\n", 5),
        # An import added inside a function is code, not a module import.
        (PY_IMPORTS + PY_BODY.replace("    return", "    import json\n    return"), 1),
        # A line shared with another statement is not an import line.
        (PY_IMPORTS + "import sys; FLAG = sys.argv\n" + PY_BODY, 1),
        # Imports under a module-level block are not top-level declarations.
        (PY_IMPORTS + "if os.name:\n    import json\n" + PY_BODY, 2),
        # Pure code growth.
        (PY_IMPORTS + PY_BODY + "VALUE_EXTRA = 1\n", 1),
    ],
)
def test_growth_outside_module_import_lines_stays_a_finding(tool, case, after, delta):
    report, baseline = case(PY_PATH, PY_IMPORTS + PY_BODY, after)
    code, findings, tolerated = run(tool, report, baseline)
    # The nested import also grows the callable; only the file level is asserted here.
    file_findings = [f for f in findings if f[0] == "legacy_file_metric_regression"]
    assert (code, file_findings, tolerated) == (
        1,
        [("legacy_file_metric_regression", "loc", delta)],
        [],
    )


def test_ts_multiline_import_and_reexport_split_is_tolerated(tool, case):
    report, baseline = case(TS_PATH, TS_IMPORTS + TS_BODY, TS_SPLIT + TS_BODY)
    # The comment inside the braces is not effective LOC.
    assert run(tool, report, baseline) == (0, [], [tolerance(TS_PATH, 14, 19, 5)])
    assert "import_loc" not in report["files"][TS_PATH]


@pytest.mark.parametrize(
    ("after", "delta"),
    [
        (TS_SPLIT + TS_BODY + "export const EXTRA = 1;\n", 6),
        (TS_IMPORTS + TS_BODY + "export function lazy() {\n  return import('./x');\n}\n", 3),
        (TS_IMPORTS + "export const local = 1;\n" + TS_BODY, 1),
    ],
)
def test_ts_growth_outside_top_level_imports_stays_a_finding(tool, case, after, delta):
    report, baseline = case(TS_PATH, TS_IMPORTS + TS_BODY, after)
    assert run(tool, report, baseline) == (1, [("legacy_file_metric_regression", "loc", delta)], [])


def test_ts_snapshot_with_recovered_parse_errors_is_conservative(tool, case):
    # Babel recovers the duplicate declaration (the report still scans it), but
    # the import-loc mode refuses it, so the growth stays a finding.
    after = TS_SPLIT + TS_BODY.replace("VALUE_1 =", "VALUE_0 =")
    report, baseline = case(TS_PATH, TS_IMPORTS + TS_BODY, after)
    assert report["parse_errors"] == []
    assert run(tool, report, baseline) == (1, [("legacy_file_metric_regression", "loc", 5)], [])


@pytest.mark.parametrize(
    "line",
    [
        "VALUE_0 = 0\x0c\x0c\x0c\n",  # form feed: Python whitespace
        *(f"VALUE_0 = 0  # a{sep}b{sep}c{sep}d\n" for sep in "\x0b\x1c\x1d\x1e\x85\u2028\u2029"),
    ],
)
def test_python_line_breaks_unknown_to_ast_are_conservative(tool, case, line):
    # splitlines() breaks on these, ast does not: the AST import span would
    # slide over the counted lines and hide the new code line.
    imports = "from os import (\n    path,\n    # c\n    # d\n    # e\n)\n"
    after = PY_BODY.replace("VALUE_0 = 0\n", line) + imports + "Z = 1\n"
    report, baseline = case(PY_PATH, PY_BODY + imports, after)
    assert report["parse_errors"] == []
    code, findings, tolerated = run(tool, report, baseline)
    assert (code, [f[:2] for f in findings], tolerated) == (
        1,
        [("legacy_file_metric_regression", "loc")],
        [],
    )


@pytest.mark.parametrize(
    ("tail", "expected"),
    [
        ("", (0, [], [tolerance(PY_PATH, 16, 20, 4)])),
        ("Z = 1\n", (1, [("legacy_file_metric_regression", "loc", 5)], [])),
    ],
)
def test_python_lone_carriage_return_is_counted_like_ast(tool, case, tail, expected):
    # ast and splitlines() both break on a lone \r: the counts stay aligned.
    after = "# head\r# more\n" + PY_SPLIT + PY_BODY + tail
    assert run(tool, *case(PY_PATH, PY_IMPORTS + PY_BODY, after)) == expected


@pytest.mark.parametrize("separator", ["\r", "\u2028", "\u2029"])
def test_ts_line_breaks_unknown_to_the_line_array_are_conservative(tool, case, separator):
    # Babel breaks lines on these, the helper line array does not: the import
    # span would slide over the new code line.
    imports = "import {\n  // c\n  // d\n  alpha,\n} from './a';\n"
    head = f"// x{separator}// y{separator}// z\n"
    report, baseline = case(
        TS_PATH, "// x\n" + imports + TS_BODY, head + imports + "const z = 1;\n" + TS_BODY
    )
    assert run(tool, report, baseline) == (1, [("legacy_file_metric_regression", "loc", 1)], [])


def test_file_under_threshold_is_unchanged(tool, case):
    before = PY_IMPORTS + "def run(value):\n    return value\n"
    after = PY_SPLIT + "def run(value):\n    return value\n\nEXTRA = 1\n"
    report, baseline = case(PY_PATH, before, after)
    assert baseline["files"][PY_PATH]["loc"] < 10
    assert run(tool, report, baseline) == (0, [], [])


def test_import_growth_that_changes_the_severity_band_stays_a_finding(tool, case):
    body = "".join(f"VALUE_{n} = {n}\n" for n in range(37))
    report, baseline = case(PY_PATH, PY_IMPORTS + body, PY_SPLIT + body)
    assert (baseline["files"][PY_PATH]["loc"], report["files"][PY_PATH]["loc"]) == (39, 43)
    assert run(tool, report, baseline) == (1, [("legacy_file_metric_regression", "loc", 4)], [])


@pytest.mark.parametrize(
    "tamper",
    [
        # No verifiable baseline source commit.
        lambda baseline: baseline.update(source_commit="unknown"),
        # A commit that does not contain the file.
        lambda baseline: baseline.update(source_commit="0" * 40),
        # Recorded baseline LOC not reproduced by the baseline source.
        lambda baseline: baseline["files"][PY_PATH].update(loc=15),
    ],
)
def test_missing_or_inconsistent_baseline_source_is_conservative(tool, case, tamper):
    report, baseline = case(PY_PATH, PY_IMPORTS + PY_BODY, PY_SPLIT + PY_BODY)
    tamper(baseline)
    code, findings, tolerated = run(tool, report, baseline)
    assert (code, [f[:2] for f in findings], tolerated) == (
        1,
        [("legacy_file_metric_regression", "loc")],
        [],
    )


def test_current_source_not_matching_the_report_is_conservative(tool, case, tmp_path):
    report, baseline = case(PY_PATH, PY_IMPORTS + PY_BODY, PY_SPLIT + PY_BODY)
    other = tmp_path / "elsewhere.py"
    other.write_text(PY_SPLIT + PY_BODY + "EXTRA = 1\n")
    tolerated = []
    code, findings = tool.compare(
        report, baseline, source_paths={PY_PATH: other}, tolerated=tolerated
    )
    assert (code, [f["reason"] for f in findings], tolerated) == (
        1,
        ["legacy_file_metric_regression"],
        [],
    )


def test_other_file_metrics_are_never_tolerated(tool, case):
    report, baseline = case(PY_PATH, PY_IMPORTS + PY_BODY, PY_SPLIT + PY_BODY)
    baseline["files"][PY_PATH]["useState"] = 12
    report["files"][PY_PATH]["useState"] = 13
    code, findings, tolerated = run(tool, report, baseline)
    assert (code, findings) == (1, [("legacy_file_metric_regression", "useState", 1)])
    assert [t["reason"] for t in tolerated] == ["file_loc_import_lines"]


def test_compare_without_tolerated_sink_applies_the_same_rule(tool, case):
    assert tool.compare(*case(PY_PATH, PY_IMPORTS + PY_BODY, PY_SPLIT + PY_BODY)) == (0, [])


def test_ratchet_lists_tolerated_file_growth_without_changing_exit_code(
    tool, case, tmp_path, monkeypatch, capsys
):
    report, baseline = case(PY_PATH, PY_IMPORTS + PY_BODY, PY_SPLIT + PY_BODY)
    monkeypatch.setattr(tool, "scan", lambda paths: report)
    monkeypatch.setattr(tool, "baseline_at_merge_base", lambda *args: ("base-sha", baseline))
    monkeypatch.setattr(tool, "changed_files", lambda *args, **kwargs: {PY_PATH})
    monkeypatch.setattr(tool, "added_lines_since", lambda *args: {})
    args = SimpleNamespace(paths=[], baseline=str(tmp_path / "b.json"), base_ref="main")
    assert tool.cmd_ratchet(args) == 0
    result = json.loads(capsys.readouterr().out)
    assert result["findings"] == []
    assert result["tolerated"] == [tolerance(PY_PATH, 16, 20, 4)]
