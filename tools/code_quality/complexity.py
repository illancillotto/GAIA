#!/usr/bin/env python3
"""Deterministic GAIA complexity scanner and differential gate.

Local-first tool for GAIA Code Complexity. It uses Python's stdlib AST for
Python and a real Babel parser AST helper for JS/TS/JSX/TSX.
"""

from __future__ import annotations

import argparse
import ast
import dataclasses
import fnmatch
import functools
import hashlib
import json
import posixpath
import re
import subprocess
import sys
import tempfile
from collections import Counter, defaultdict
from collections.abc import Callable, Iterable
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath
from typing import Any

SCHEMA_VERSION = 2
ROOT = Path(__file__).resolve().parents[2]
DEFAULT_BASELINE = ROOT / "config/code-quality/complexity-baseline.json"
DEFAULT_EXCEPTIONS = ROOT / "config/code-quality/complexity-exceptions.json"
DEFAULT_REPORT_JSON = ROOT / "reports/code-quality/complexity-report.json"
DEFAULT_REPORT_MD = ROOT / "reports/code-quality/complexity-report.md"
JS_AST_HELPER = ROOT / "tools/code_quality/js_ast_metrics.mjs"
INCLUDE = [
    "backend/app/**/*.py",
    "frontend/src/**/*.js",
    "frontend/src/**/*.jsx",
    "frontend/src/**/*.ts",
    "frontend/src/**/*.tsx",
    "modules/elaborazioni/worker/**/*.py",
]
EXCLUDE = [
    "**/__pycache__/**",
    "**/.pytest_cache/**",
    "**/.ruff_cache/**",
    "**/.next/**",
    "**/node_modules/**",
    "**/coverage/**",
    "**/htmlcov/**",
    "**/graphify-out/**",
    "backend/alembic/versions/*.py",
    "**/*.min.js",
    "**/*.d.ts",
    "**/fixtures/**",
    "**/__snapshots__/**",
]
CALLABLE_THRESHOLDS = {
    "cyclomatic": {"warning": 10, "error": 15},
    "cognitive": {"warning": 15, "error": 25},
    "loc": {"warning": 50, "error": 80},
    "nesting": {"warning": 4, "error": 5},
    "params": {"warning": 5, "error": 7},
}
FILE_THRESHOLDS = {
    "loc": {"warning": 500, "error": 800},
    "useState": {"warning": 10, "error": 20},
    "useEffect": {"warning": 5, "error": 8},
}
PRIMARY = ("cyclomatic", "cognitive", "loc", "nesting", "params")
LOC_TRADE_MAX_DELTA = 3
LOC_TRADE_METRICS = ("cognitive", "cyclomatic")
FILE_LOC_IMPORT_REASON = "file_loc_import_lines"
FILE_LOC_TRADE_REASON = "file_loc_complexity_trade"
FILE_LOC_TRADE_MAX_DELTA = 5
ANONYMOUS_MARKERS = ("<anonymous>", "<callback>")
ANONYMOUS_ASSIGNMENT_REASON = "anonymous_assignment_settled"
# Search budget of one anonymous group (K1171): beyond it the finding stays.
ANONYMOUS_ASSIGNMENT_MAX_STEPS = 20000
JS_IMPORT_SPECIFIER = re.compile(r"""\bfrom\s+["'](\.{1,2}/[^"']+|@/[^"']+)["']""")
JS_IMPORT_SUFFIXES = (
    "", ".ts", ".tsx", ".js", ".jsx", "/index.ts", "/index.tsx", "/index.js", "/index.jsx"
)
PY_NON_AST_LINE_BREAKS = re.compile("[\x0b\x0c\x1c\x1d\x1e\x85\u2028\u2029]")


@dataclasses.dataclass
class CallableMetric:
    path: str
    name: str
    kind: str
    line: int
    end_line: int
    cyclomatic: int
    cognitive: int
    loc: int
    nesting: int
    params: int
    fingerprint: str
    violations: list[dict[str, Any]]

    def key(self) -> str:
        return f"{self.path}::{self.name}"

    def to_dict(self) -> dict[str, Any]:
        return dataclasses.asdict(self)


def rel(path: Path) -> str:
    resolved = path.resolve()
    try:
        return resolved.relative_to(ROOT).as_posix()
    except ValueError:
        # Test fixtures may live outside the repo. Keep stable POSIX absolute paths
        # instead of failing; real checkout scans still produce repo-relative paths.
        return resolved.as_posix()


def run_git(args: list[str], check: bool = True) -> str:
    p = subprocess.run(["git", *args], cwd=ROOT, text=True, capture_output=True)
    if check and p.returncode != 0:
        raise RuntimeError(p.stderr.strip() or p.stdout.strip())
    return p.stdout.strip()


def source_commit() -> str:
    return run_git(["rev-parse", "HEAD"], check=False) or "unknown"


def provenance() -> dict[str, Any]:
    return {
        "tool": rel(Path(__file__)),
        "repo_root": ROOT.as_posix(),
        "source_commit": source_commit(),
    }


def engine_versions() -> dict[str, Any]:
    node = (
        subprocess.run(
            ["node", "--version"], text=True, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL
        ).stdout.strip()
        if shutil_which("node")
        else "missing"
    )
    babel = "missing"
    if shutil_which("node"):
        probe = subprocess.run(
            [
                "node",
                "-e",
                "try{console.log(require.resolve('@babel/parser',{paths:['./frontend/node_modules','./node_modules']}))}catch(e){process.exit(1)}",
            ],
            cwd=ROOT,
            text=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
        )
        if probe.returncode == 0:
            babel = "available"
    return {
        "python": {"name": "python-ast", "version": "1", "runtime": sys.version.split()[0]},
        "javascript": {
            "name": "babel-parser-ast",
            "version": "1",
            "runtime": node,
            "@babel/parser": babel,
        },
    }


def shutil_which(cmd: str) -> str | None:
    from shutil import which

    return which(cmd)


def is_excluded(path: Path) -> bool:
    s = rel(path)
    return any(fnmatch.fnmatch(s, pat) for pat in EXCLUDE)


def iter_scope(paths: list[str] | None = None) -> list[Path]:
    if paths:
        out = []
        for p in paths:
            pp = (ROOT / p).resolve()
            if pp.is_dir():
                out.extend(x for x in pp.rglob("*") if x.is_file())
            elif pp.is_file():
                out.append(pp)
        return sorted({p for p in out if is_runtime(p) and not is_excluded(p)})
    files: list[Path] = []
    for pat in INCLUDE:
        files.extend(ROOT.glob(pat))
    return sorted({p for p in files if p.is_file() and not is_excluded(p)})


def is_runtime(p: Path) -> bool:
    s = p.as_posix()
    return (
        s.endswith(".py") and ("/backend/app/" in s or "/modules/elaborazioni/worker/" in s)
    ) or bool(re.search(r"/frontend/src/.*\.(js|jsx|ts|tsx)$", s))


def effective_loc(lines: list[str], start: int, end: int) -> int:
    count = 0
    for line in lines[max(0, start - 1) : end]:
        t = line.strip()
        if t and not t.startswith("#") and not t.startswith("//"):
            count += 1
    return count


def violation_dict(
    metric: str, value: int, thresholds: dict[str, int], scope: str = "callable"
) -> dict[str, Any] | None:
    sev = None
    if value >= thresholds["error"]:
        sev = "error"
    elif value >= thresholds["warning"]:
        sev = "warning"
    if not sev:
        return None
    return {
        "scope": scope,
        "metric": metric,
        "severity": sev,
        "threshold": thresholds[sev],
        "value": value,
    }


class PyVisitor(ast.NodeVisitor):
    def __init__(self, path: Path, source: str):
        self.path = rel(path)
        self.source = source
        self.lines = source.splitlines()
        self.stack: list[str] = []
        self.callables: list[CallableMetric] = []

    def visit_FunctionDef(self, node: ast.FunctionDef):
        self._function(node, "function")

    def visit_AsyncFunctionDef(self, node: ast.AsyncFunctionDef):
        self._function(node, "async_function")

    def visit_ClassDef(self, node: ast.ClassDef):
        self.stack.append(node.name)
        for child in node.body:
            self.visit(child)
        self.stack.pop()

    def _function(self, node: ast.AST, kind: str):
        name = getattr(node, "name", "<lambda>")
        qn = ".".join([*self.stack, name]) if self.stack else name
        start = getattr(node, "lineno", 1)
        end = getattr(node, "end_lineno", start)
        ast.get_source_segment(self.source, node) or ""
        cyclo, cog, nest = py_complexities(node)
        params = py_param_count(node)
        loc = effective_loc(self.lines, start, end)
        violations = []
        for metric, value in {
            "cyclomatic": cyclo,
            "cognitive": cog,
            "loc": loc,
            "nesting": nest,
            "params": params,
        }.items():
            v = violation_dict(metric, value, CALLABLE_THRESHOLDS[metric])
            if v:
                violations.append(v)
        fp = hashlib.sha256(ast.dump(node, include_attributes=False).encode()).hexdigest()[:16]
        self.callables.append(
            CallableMetric(
                self.path, qn, kind, start, end, cyclo, cog, loc, nest, params, fp, violations
            )
        )
        self.stack.append(name)
        for child in getattr(node, "body", []):
            if isinstance(child, ast.FunctionDef | ast.AsyncFunctionDef | ast.ClassDef):
                self.visit(child)
        self.stack.pop()


def py_param_count(node: ast.AST) -> int:
    a = getattr(node, "args", None)
    if not a:
        return 0
    return len(a.posonlyargs) + len(a.args) + len(a.kwonlyargs) + bool(a.vararg) + bool(a.kwarg)


def py_complexities(node: ast.AST) -> tuple[int, int, int]:
    cyclo = 1
    cognitive = 0
    max_nesting = 0
    decision = (
        ast.If,
        ast.For,
        ast.AsyncFor,
        ast.While,
        ast.Try,
        ast.ExceptHandler,
        ast.IfExp,
        ast.BoolOp,
        ast.Match,
    )

    def walk(n: ast.AST, nesting: int = 0):
        nonlocal cyclo, cognitive, max_nesting
        inc_nest = isinstance(
            n, ast.If | ast.For | ast.AsyncFor | ast.While | ast.Try | ast.ExceptHandler | ast.Match
        )
        if isinstance(n, decision):
            cyclo += 1
            cognitive += 1 + nesting
            if isinstance(n, ast.BoolOp):
                cyclo += max(0, len(n.values) - 1)
                cognitive += max(0, len(n.values) - 1)
        if isinstance(n, ast.comprehension):
            cyclo += 1
            cognitive += 1 + nesting
        if inc_nest:
            nesting += 1
            max_nesting = max(max_nesting, nesting)
        for c in ast.iter_child_nodes(n):
            walk(c, nesting)

    walk(node, 0)
    return cyclo, cognitive, max_nesting


def scan_python(path: Path) -> tuple[list[CallableMetric], dict[str, Any]]:
    src = path.read_text(encoding="utf-8")
    tree = ast.parse(src, filename=rel(path))
    v = PyVisitor(path, src)
    v.visit(tree)
    imports = sum(isinstance(n, ast.Import | ast.ImportFrom) for n in ast.walk(tree))
    return v.callables, {
        "imports": imports,
        "loc": effective_loc(src.splitlines(), 1, len(src.splitlines())),
    }


def scan_js(path: Path) -> tuple[list[CallableMetric], dict[str, Any]]:
    if not shutil_which("node"):
        raise RuntimeError("node is required for JS/TS AST metrics")
    proc = subprocess.run(
        ["node", str(JS_AST_HELPER), str(path)], cwd=ROOT, text=True, capture_output=True
    )
    if proc.returncode != 0:
        raise RuntimeError(
            proc.stderr.strip() or proc.stdout.strip() or f"JS AST helper failed for {rel(path)}"
        )
    payload = json.loads(proc.stdout)
    out: list[CallableMetric] = []
    for item in payload.get("callables", []):
        violations = []
        for metric, value in {
            "cyclomatic": item["cyclomatic"],
            "cognitive": item["cognitive"],
            "loc": item["loc"],
            "nesting": item["nesting"],
            "params": item["params"],
        }.items():
            v = violation_dict(metric, value, CALLABLE_THRESHOLDS[metric])
            if v:
                violations.append(v)
        out.append(
            CallableMetric(
                rel(path),
                item["name"],
                item["kind"],
                item["line"],
                item["end_line"],
                item["cyclomatic"],
                item["cognitive"],
                item["loc"],
                item["nesting"],
                item["params"],
                item["fingerprint"],
                violations,
            )
        )
    return out, payload.get("file_metrics", {})


def load_exceptions(path: Path = DEFAULT_EXCEPTIONS) -> list[dict[str, Any]]:
    if not path.exists():
        return []
    data = json.loads(path.read_text())
    return data.get("exceptions", []) if isinstance(data, dict) else data


def validate_exceptions(excs: list[dict[str, Any]]) -> list[str]:
    errors = []
    today = datetime.now(UTC).date().isoformat()
    for i, e in enumerate(excs):
        p = e.get("path") or e.get("pattern")
        if not p:
            errors.append(f"exception[{i}] missing path/pattern")
        if p in {"backend/app/**", "frontend/src/**", "modules/elaborazioni/worker/**"} or (
            p and p.endswith("/**")
        ):
            errors.append(f"exception[{i}] too broad: {p}")
        for field in ("metric", "reason", "owner", "introduced_at"):
            if not e.get(field):
                errors.append(f"exception[{i}] missing {field}")
        exp = e.get("expires_at")
        if exp and exp < today:
            errors.append(f"exception[{i}] expired: {p}")
        if not exp and not e.get("no_expiry_reason"):
            errors.append(f"exception[{i}] missing expires_at or no_expiry_reason")
    return errors


def is_path_exception(path: str, violation: dict[str, Any], excs: list[dict[str, Any]]) -> bool:
    for e in excs:
        pat = e.get("path") or e.get("pattern")
        if pat and fnmatch.fnmatch(path, pat) and e.get("metric") in {violation["metric"], "*"}:
            return True
    return False


def is_exception(
    call: CallableMetric, violation: dict[str, Any], excs: list[dict[str, Any]]
) -> bool:
    return is_path_exception(call.path, violation, excs)


def scan(paths: list[str] | None = None) -> dict[str, Any]:
    files = iter_scope(paths)
    all_calls: list[CallableMetric] = []
    file_metrics: dict[str, Any] = {}
    calls_by_path: dict[str, list[CallableMetric]] = defaultdict(list)
    parse_errors = []
    for p in files:
        try:
            if p.suffix == ".py":
                calls, fm = scan_python(p)
            else:
                calls, fm = scan_js(p)
            path_key = rel(p)
            all_calls.extend(calls)
            calls_by_path[path_key].extend(calls)
            file_metrics[path_key] = {**fm, "callables": len(calls)}
        except Exception as e:
            parse_errors.append({"path": rel(p), "error": str(e)})
    excs = load_exceptions()
    for c in all_calls:
        for v in c.violations:
            v["excepted"] = is_exception(c, v, excs)
    by_area = Counter(
        "backend"
        if c.path.startswith("backend/")
        else "frontend"
        if c.path.startswith("frontend/")
        else "worker"
        for c in all_calls
    )
    callable_violations = [
        {"path": c.path, "symbol": c.name, "line": c.line, **v}
        for c in all_calls
        for v in c.violations
        if not v.get("excepted")
    ]
    file_violations: list[dict[str, Any]] = []
    for path_key, metrics in file_metrics.items():
        calls = calls_by_path.get(path_key, [])
        cyclomatic_sum = sum(c.cyclomatic for c in calls)
        cognitive_sum = sum(c.cognitive for c in calls)
        loc = max(1, int(metrics.get("loc") or 1))
        metrics.update(
            {
                "cyclomatic_sum": cyclomatic_sum,
                "cyclomatic_max": max((c.cyclomatic for c in calls), default=0),
                "cognitive_sum": cognitive_sum,
                "cognitive_max": max((c.cognitive for c in calls), default=0),
                "complexity_density": round((cyclomatic_sum + cognitive_sum) / loc, 6),
                "dependency_count": metrics.get("imports", 0),
            }
        )
        metrics["violations"] = []
        for metric, thresholds in FILE_THRESHOLDS.items():
            value = int(metrics.get(metric, 0) or 0)
            violation = violation_dict(metric, value, thresholds, scope="file")
            if not violation:
                continue
            violation["excepted"] = is_path_exception(path_key, violation, excs)
            metrics["violations"].append(violation)
            if not violation["excepted"]:
                file_violations.append(
                    {"path": path_key, "symbol": "<file>", "line": 1, **violation}
                )
    violations = callable_violations + file_violations
    return {
        "schema_version": SCHEMA_VERSION,
        "generated_at": datetime.now(UTC).isoformat(),
        "source_commit": source_commit(),
        "provenance": provenance(),
        "engines": engine_versions(),
        "scope": {"include": INCLUDE, "exclude": EXCLUDE, "files": len(files)},
        "summary": {
            "files": len(files),
            "callables": len(all_calls),
            "callables_by_area": dict(by_area),
            "violations": len(violations),
            "errors": sum(1 for v in violations if v["severity"] == "error"),
            "warnings": sum(1 for v in violations if v["severity"] == "warning"),
        },
        "files": file_metrics,
        "callables": [c.to_dict() for c in all_calls],
        "violations": violations,
        "parse_errors": parse_errors,
        "exception_errors": validate_exceptions(excs),
    }


def baseline_from_report(report: dict[str, Any]) -> dict[str, Any]:
    return {
        k: report[k]
        for k in (
            "schema_version",
            "generated_at",
            "source_commit",
            "provenance",
            "engines",
            "scope",
            "files",
            "callables",
        )
    }


def load_json(path: Path) -> dict[str, Any]:
    try:
        return json.loads(path.read_text())
    except json.JSONDecodeError as exc:
        raise ValueError(
            f"invalid JSON in {path}: {exc.msg} at line {exc.lineno} column {exc.colno}"
        ) from exc


def callable_key(c: dict[str, Any]) -> str:
    # Path + qualified name is the primary identity; source span and fingerprint
    # disambiguate repeated anonymous/callback symbols emitted by JS/TS ASTs.
    return f"{c['path']}::{c['name']}::{c.get('line', 0)}::{c.get('end_line', 0)}::{c.get('fingerprint', '')}"


def call_index(data: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {callable_key(c): c for c in data.get("callables", [])}


def baseline_integrity_errors(baseline: dict[str, Any]) -> list[dict[str, Any]]:
    errors: list[dict[str, Any]] = []
    if baseline.get("schema_version") != SCHEMA_VERSION:
        errors.append(
            {"reason": "invalid_baseline_schema_version", "value": baseline.get("schema_version")}
        )
    for key in ("engines", "scope", "files", "callables"):
        if key not in baseline:
            errors.append({"reason": "invalid_baseline_missing_key", "key": key})
    files = baseline.get("files", {}) if isinstance(baseline.get("files"), dict) else {}
    calls = baseline.get("callables", []) if isinstance(baseline.get("callables"), list) else []
    by_path = Counter(c.get("path") for c in calls)
    for path, metrics in files.items():
        expected = metrics.get("callables") if isinstance(metrics, dict) else None
        if expected is not None and by_path.get(path, 0) != expected:
            errors.append(
                {
                    "reason": "baseline_callable_count_mismatch",
                    "path": path,
                    "expected": expected,
                    "actual": by_path.get(path, 0),
                }
            )
    return errors


def scope_policy_errors(old: dict[str, Any], new: dict[str, Any]) -> list[dict[str, Any]]:
    errors: list[dict[str, Any]] = []
    old_scope = old.get("scope", {}) if isinstance(old.get("scope"), dict) else {}
    new_scope = new.get("scope", {}) if isinstance(new.get("scope"), dict) else {}
    if set(old_scope.get("include", [])) != set(new_scope.get("include", [])):
        errors.append(
            {
                "reason": "baseline_scope_include_changed",
                "old": old_scope.get("include", []),
                "new": new_scope.get("include", []),
            }
        )
    if set(old_scope.get("exclude", [])) != set(new_scope.get("exclude", [])):
        errors.append(
            {
                "reason": "baseline_scope_exclude_changed",
                "old": old_scope.get("exclude", []),
                "new": new_scope.get("exclude", []),
            }
        )
    return errors


def comparable_engines(engines: dict[str, Any] | None) -> dict[str, Any]:
    comparable = json.loads(json.dumps(engines or {}))
    for engine in comparable.values():
        if isinstance(engine, dict):
            engine.pop("runtime", None)
    return comparable


def span_distance(a: dict[str, Any], b: dict[str, Any]) -> int:
    a_start = int(a.get("line") or 0)
    a_end = int(a.get("end_line") or a_start)
    b_start = int(b.get("line") or 0)
    b_end = int(b.get("end_line") or b_start)
    if a_start <= b_end and b_start <= a_end:
        return 0
    return min(
        abs(a_start - b_end), abs(b_start - a_end), abs(a_start - b_start), abs(a_end - b_end)
    )


def metric_tuple(c: dict[str, Any]) -> tuple[int, ...]:
    return tuple(int(c.get(m, 0) or 0) for m in PRIMARY)


def unique_line_tiebreak(
    c: dict[str, Any], candidates: list[dict[str, Any]]
) -> dict[str, Any] | None:
    if not candidates:
        return None
    ranked = sorted(((span_distance(c, b), b) for b in candidates), key=lambda item: item[0])
    if len(ranked) == 1:
        return ranked[0][1]
    if ranked[0][0] < ranked[1][0]:
        return ranked[0][1]
    return None


def callable_is_wholly_added(c: dict[str, Any], added_lines: dict[str, set[int]] | None) -> bool:
    if not added_lines:
        return False
    start = int(c.get("line") or 0)
    end = int(c.get("end_line") or start)
    path_lines = added_lines.get(c.get("path", ""), set())
    return start > 0 and all(line in path_lines for line in range(start, end + 1))


def remove_candidates_reserved_by_unique_fingerprint(
    c: dict[str, Any],
    candidates: list[dict[str, Any]],
    current_calls: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    base_fingerprints = Counter(candidate.get("fingerprint") for candidate in candidates)
    current_fingerprints = Counter(call.get("fingerprint") for call in current_calls)
    reserved = {
        fingerprint
        for fingerprint, count in base_fingerprints.items()
        if fingerprint != c.get("fingerprint")
        and count == 1
        and current_fingerprints[fingerprint] == 1
    }
    return [candidate for candidate in candidates if candidate.get("fingerprint") not in reserved]


def resolve_baseline_callable(
    c: dict[str, Any],
    report: dict[str, Any],
    base: dict[str, dict[str, Any]],
    base_by_fp: dict[str, list[tuple[str, dict[str, Any]]]],
    added_lines: dict[str, set[int]] | None = None,
) -> tuple[dict[str, Any] | None, dict[str, Any] | None, bool]:
    exact = base.get(callable_key(c))
    if exact and not callable_is_wholly_added(c, added_lines):
        return exact, None, False

    same_identity = [
        bc
        for bc in base.values()
        if bc.get("path") == c.get("path") and bc.get("name") == c.get("name")
    ]
    same_identity_fp = [bc for bc in same_identity if bc.get("fingerprint") == c.get("fingerprint")]
    if len(same_identity_fp) == 1:
        return same_identity_fp[0], None, False
    if len(same_identity_fp) > 1:
        current_same_fp = [
            rc
            for rc in report["callables"]
            if rc.get("path") == c.get("path")
            and rc.get("name") == c.get("name")
            and rc.get("fingerprint") == c.get("fingerprint")
        ]
        base_metrics = Counter(metric_tuple(bc) for bc in same_identity_fp)
        current_metrics = Counter(metric_tuple(rc) for rc in current_same_fp)
        # Removing unchanged duplicates needs no positional guess. Multiplicities
        # ensure each surviving callable has its own metric-identical baseline entry.
        if current_metrics <= base_metrics:
            if exact:
                return exact, None, False
            return None, None, True
        surviving_metrics = Counter(
            metric_tuple(rc)
            for rc in current_same_fp
            if not callable_is_wholly_added(rc, added_lines)
        )
        if len(current_same_fp) > len(same_identity_fp) and surviving_metrics == base_metrics:
            return None, None, not callable_is_wholly_added(c, added_lines)
        if exact:
            return exact, None, False
        picked = unique_line_tiebreak(c, same_identity_fp)
        if picked:
            return picked, None, False
        if callable_is_wholly_added(c, added_lines):
            return None, None, False
        return (
            None,
            {
                "reason": "ambiguous_identity",
                "path": c["path"],
                "symbol": c["name"],
                "fingerprint": c.get("fingerprint"),
            },
            False,
        )

    if len(same_identity) == 1:
        return same_identity[0], None, False
    if same_identity:
        current_same_identity = [
            rc
            for rc in report["callables"]
            if rc.get("path") == c.get("path") and rc.get("name") == c.get("name")
        ]
        remaining = remove_candidates_reserved_by_unique_fingerprint(
            c, same_identity, current_same_identity
        )
        if len(remaining) == 1:
            return remaining[0], None, False
        picked = unique_line_tiebreak(c, remaining)
        if picked:
            return picked, None, False
        if callable_is_wholly_added(c, added_lines):
            return None, None, False
        return (
            None,
            {
                "reason": "ambiguous_identity",
                "path": c["path"],
                "symbol": c["name"],
                "candidates": len(same_identity),
            },
            False,
        )

    same_path_fp = [
        bc
        for bc in base.values()
        if bc.get("path") == c.get("path") and bc.get("fingerprint") == c.get("fingerprint")
    ]
    if len(same_path_fp) == 1:
        return same_path_fp[0], None, False
    if len(same_path_fp) > 1:
        current_same_path_fp = [
            rc
            for rc in report["callables"]
            if rc.get("path") == c.get("path") and rc.get("fingerprint") == c.get("fingerprint")
        ]
        base_metrics = sorted(metric_tuple(bc) for bc in same_path_fp)
        current_metrics = sorted(metric_tuple(rc) for rc in current_same_path_fp)
        if len(current_same_path_fp) == len(same_path_fp) and current_metrics == base_metrics:
            return None, None, True
        picked = unique_line_tiebreak(c, same_path_fp)
        if picked:
            return picked, None, False
        if callable_is_wholly_added(c, added_lines):
            return None, None, False
        return (
            None,
            {"reason": "ambiguous_fingerprint", "path": c["path"], "symbol": c["name"]},
            False,
        )

    if any(bc.get("path") == c.get("path") for bc in base.values()):
        return None, None, False

    current_paths = {rc.get("path") for rc in report["callables"]}
    matches = [
        match
        for match in base_by_fp.get(c.get("fingerprint"), [])
        if match[1].get("path") not in current_paths
    ]
    if len(matches) == 1:
        return matches[0][1], None, False
    if len(matches) > 1:
        match_calls = [m[1] for m in matches]
        current_same_fp = [
            rc for rc in report["callables"] if rc.get("fingerprint") == c.get("fingerprint")
        ]
        base_metrics = sorted(metric_tuple(bc) for bc in match_calls)
        current_metrics = sorted(metric_tuple(rc) for rc in current_same_fp)
        if len(current_same_fp) == len(match_calls) and current_metrics == base_metrics:
            return None, None, True
        picked = unique_line_tiebreak(c, match_calls)
        if picked:
            return picked, None, False
        if callable_is_wholly_added(c, added_lines):
            return None, None, False
        return (
            None,
            {"reason": "ambiguous_fingerprint", "path": c["path"], "symbol": c["name"]},
            False,
        )

    # A module split can require import aliases or equivalent attribute access,
    # which changes the AST fingerprint. Treat a unique qualified name from a
    # removed path as a move; synthetic callback names do not identify ownership.
    if "<callback>" in c["name"] or "<anonymous>" in c["name"]:
        return None, None, False
    if sum(rc.get("name") == c["name"] for rc in report["callables"]) != 1:
        return None, None, False
    moved_name_matches = [
        bc
        for bc in base.values()
        if bc.get("name") == c.get("name") and bc.get("path") not in current_paths
    ]
    if len(moved_name_matches) == 1:
        return moved_name_matches[0], None, False
    return None, None, False


def source_callable_signature(c: dict[str, Any]) -> tuple[Any, ...]:
    return (
        c.get("name"), c.get("kind"), c.get("line"), c.get("end_line"),
        c.get("fingerprint"), metric_tuple(c),
    )


def unchanged_source_lines(diff: str, before: list[str], after: list[str]) -> dict[int, int]:
    headers = list(re.finditer(r"^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@.*$", diff, re.M))
    mapping: dict[int, int] = {}
    old_cursor = new_cursor = 0
    for number, header in enumerate(headers):
        old_start, old_count, new_start, new_count = header.groups()
        old_count = int(old_count) if old_count is not None else 1
        new_count = int(new_count) if new_count is not None else 1
        old_start = int(old_start) - bool(old_count)
        new_start = int(new_start) - bool(new_count)
        old_end, new_end = old_start + old_count, new_start + new_count
        limit = headers[number + 1].start() if number + 1 < len(headers) else len(diff)
        payload = diff[header.end():limit].splitlines()
        old_bounds, new_bounds = (old_cursor, old_start, old_end), (new_cursor, new_start, new_end)
        if not valid_source_hunk(before, after, old_bounds, new_bounds, payload):
            return {}
        mapping.update({new_cursor + offset + 1: old_cursor + offset + 1
                        for offset in range(old_start - old_cursor)})
        old_cursor, new_cursor = old_end, new_end
    if before[old_cursor:] != after[new_cursor:]:
        return {}
    mapping.update({new_cursor + offset + 1: old_cursor + offset + 1
                    for offset in range(len(before) - old_cursor)})
    return mapping


def valid_source_hunk(before, after, old_bounds, new_bounds, payload) -> bool:
    old_cursor, old_start, old_end = old_bounds
    new_cursor, new_start, new_end = new_bounds
    if not (old_cursor <= old_start <= old_end <= len(before)
            and new_cursor <= new_start <= new_end <= len(after)):
        return False
    if any(line and line[0] not in "-+\\" for line in payload):
        return False
    removed = [line[1:] for line in payload if line.startswith("-")]
    inserted = [line[1:] for line in payload if line.startswith("+")]
    return (before[old_cursor:old_start] == after[new_cursor:new_start]
            and removed == before[old_start:old_end] and inserted == after[new_start:new_end])


def validated_source_mapping(path, commit, source, old_calls, new_calls):
    previous = subprocess.run(
        ["git", "--no-replace-objects", "show", f"{commit}:{path}"],
        cwd=ROOT, capture_output=True, check=True,
    ).stdout
    present = source.read_bytes()
    with tempfile.TemporaryDirectory(prefix="gaia-callable-provenance-") as directory:
        old_path = Path(directory) / ("before" + Path(path).suffix)
        new_path = Path(directory) / ("after" + Path(path).suffix)
        old_path.write_bytes(previous)
        new_path.write_bytes(present)
        scanner = scan_python if Path(path).suffix == ".py" else scan_js
        for snapshot, expected in ((old_path, old_calls), (new_path, new_calls)):
            calls, _ = scanner(snapshot)
            if Counter(source_callable_signature(call.to_dict()) for call in calls) != Counter(
                source_callable_signature(call) for call in expected
            ):
                return {}, [], []
        process = subprocess.run(
            ["git", "diff", "--no-index", "--no-ext-diff", "--no-textconv", "--no-color",
             "--diff-algorithm=myers", "--no-indent-heuristic", "--unified=0",
             "--", str(old_path), str(new_path)],
            cwd=ROOT, text=True, capture_output=True,
        )
        if process.returncode not in (0, 1) or process.stderr:
            return {}, [], []
        before, after = previous.decode("utf-8").splitlines(), present.decode("utf-8").splitlines()
        return unchanged_source_lines(process.stdout, before, after), before, after


def source_anchor(mapping, before, after, boundary, direction):
    positions = range(max(1, boundary - 8), boundary) if direction < 0 else range(
        boundary + 1, min(len(after), boundary + 8) + 1
    )
    for line in positions:
        if mapping.get(line) is None:
            continue
        if before.count(after[line - 1]) != 1 or after.count(after[line - 1]) != 1:
            continue
        interval = range(min(line, boundary), max(line, boundary) + 1)
        if all(mapping.get(position) == mapping[line] + position - line for position in interval):
            return line
    return None


def unclaimed_source_owner(current, owner, new_calls, report, baseline, added_lines):
    if owner is None:
        return False
    base = call_index(baseline)
    by_fingerprint = defaultdict(list)
    for key, call in base.items():
        by_fingerprint[call.get("fingerprint")].append((key, call))
    for sibling in new_calls:
        if sibling is current:
            continue
        claimed, _, equivalent = resolve_baseline_callable(
            sibling, report, base, by_fingerprint, added_lines
        )
        if claimed == owner or (equivalent and sibling.get("fingerprint") == owner.get("fingerprint")):
            return False
    return True


def unique_mapped_callable(current, mapping, old_calls, new_calls):
    span = mapping.get(current["line"]), mapping.get(current["end_line"])
    candidates = [call for call in old_calls if call["name"] == current["name"]]
    candidates = remove_candidates_reserved_by_unique_fingerprint(current, candidates, new_calls)
    owners = [call for call in candidates if (call["line"], call["end_line"]) == span]
    consumers = [call for call in new_calls if call["name"] == current["name"]
                 and (mapping.get(call["line"]), mapping.get(call["end_line"])) == span]
    if len(owners) == len(consumers) == 1:
        return owners[0]
    return None


def source_provenance_owner(
    current: dict[str, Any], report: dict[str, Any], baseline: dict[str, Any],
    source_paths: dict[str, Path] | None = None,
    added_lines: dict[str, set[int]] | None = None,
    context: dict[str, Any] | None = None,
) -> dict[str, Any] | None:
    path = current["path"]
    commit = baseline.get("source_commit", "")
    if not valid_provenance_source(commit, path):
        return None
    old_calls = [call for call in baseline["callables"] if call["path"] == path]
    new_calls = [call for call in report["callables"] if call["path"] == path]
    try:
        source = (source_paths or {}).get(path, ROOT / path)
        mapping, before, after = source_snapshot_mapping(
            path, commit, source, old_calls, new_calls, context
        )
        start, end = current["line"], current["end_line"]
        if source_anchor(mapping, before, after, start, -1) is None:
            return None
        if source_anchor(mapping, before, after, end, 1) is None:
            return None
        if end <= start:
            return None
        owner = unique_mapped_callable(current, mapping, old_calls, new_calls)
        if (unclaimed_source_owner(current, owner, new_calls, report, baseline, added_lines)
                and claim_provenance_owner(owner, context)):
            return owner
    except (OSError, ValueError, SyntaxError, RuntimeError, subprocess.CalledProcessError):
        return None
    return None


def source_snapshot_mapping(path, commit, source, old_calls, new_calls, context):
    snapshots = context["snapshots"] if context is not None else {}
    if path not in snapshots:
        snapshots[path] = ({}, [], [])
        snapshots[path] = validated_source_mapping(path, commit, source, old_calls, new_calls)
    return snapshots[path]


def claim_provenance_owner(owner, context):
    if context is None:
        return True
    identity = callable_key(owner)
    if identity in context["owners"]:
        return False
    context["owners"].add(identity)
    return True


def valid_provenance_source(commit, path):
    return (isinstance(commit, str) and re.fullmatch(r"[0-9a-f]{40}", commit) is not None
            and not Path(path).is_absolute() and ".." not in Path(path).parts)


def positional_candidates(current, report, baseline, owner):
    if owner is None or owner.get("fingerprint") == current.get("fingerprint"):
        return []
    if callable_key(current) in call_index(baseline):
        return []
    candidates = [call for call in baseline["callables"]
                  if call["path"] == current["path"] and call["name"] == current["name"]]
    siblings = [call for call in report["callables"]
                if call["path"] == current["path"] and call["name"] == current["name"]]
    remaining = remove_candidates_reserved_by_unique_fingerprint(current, candidates, siblings)
    return remaining if owner in remaining and len(remaining) > 1 else []


def exterior_source_fence(mapping, before, after, boundary, direction):
    positions = range(boundary - 1, max(0, boundary - 9), -1) if direction < 0 else range(
        boundary + 1, min(len(after), boundary + 8) + 1
    )
    for line in positions:
        if mapping.get(line) is None:
            continue
        if before.count(after[line - 1]) != 1 or after.count(after[line - 1]) != 1:
            continue
        interval = range(line, boundary + 1) if direction < 0 else range(boundary + 1, line + 1)
        if all(mapping.get(position) == mapping[line] + position - line for position in interval):
            return line
    return None


def enclosed_source_callables(calls, current, leading, trailing):
    return [call for call in calls if call["name"] == current["name"]
            and call.get("kind") == current.get("kind")
            and call["line"] < trailing and call["end_line"] > leading]


def source_fence_has_peer(calls, owner, leading, trailing):
    start, end = owner["line"], owner["end_line"]
    for call in calls:
        other_start, other_end = call["line"], call["end_line"]
        if other_end < leading or other_start > trailing:
            continue
        if other_start <= start and other_end >= end:
            continue
        if start <= other_start and other_end <= end:
            continue
        return True
    return False


def contextual_source_owner(current, mapping, before, after, old_calls, new_calls):
    start, end = current["line"], current["end_line"]
    if end <= start:
        return None
    leading = exterior_source_fence(mapping, before, after, start, -1)
    trailing = exterior_source_fence(mapping, before, after, end, 1)
    if leading is None or trailing is None:
        return None
    old_leading, old_trailing = mapping[leading], mapping[trailing]
    owners = enclosed_source_callables(old_calls, current, old_leading, old_trailing)
    consumers = enclosed_source_callables(new_calls, current, leading, trailing)
    if len(owners) != 1 or len(consumers) != 1 or consumers[0] is not current:
        return None
    owner = owners[0]
    if owner["line"] != mapping.get(start) or owner["end_line"] >= old_trailing:
        return None
    if (source_fence_has_peer(old_calls, owner, old_leading, old_trailing)
            or source_fence_has_peer(new_calls, current, leading, trailing)):
        return None
    return owner


def resolve_source_position(current, report, baseline, resolution, context):
    owner, ambiguity, equivalent = resolution
    if ambiguity or equivalent:
        return resolution
    candidates = positional_candidates(current, report, baseline, owner)
    if not candidates:
        return resolution
    snapshot = source_snapshot_calls(current, report, baseline, context)
    if snapshot is None:
        return resolution
    path = current["path"]
    old_calls, new_calls, mapping, before, after = snapshot
    mapped_start = mapping.get(current["line"])
    if mapped_start is None or mapped_start == owner["line"]:
        return resolution
    proven = contextual_source_owner(current, mapping, before, after, old_calls, new_calls)
    if (unclaimed_source_owner(current, proven, new_calls, report, baseline,
                               context["added_lines"])
            and claim_provenance_owner(proven, context)):
        return proven, None, False
    return None, {"reason": "ambiguous_identity", "path": path,
                  "symbol": current["name"], "candidates": len(candidates)}, False


def source_snapshot_calls(current, report, baseline, context):
    # The validated snapshot of the current path at the baseline source commit:
    # its old and new callables, and the unchanged current lines mapped to their
    # baseline source lines with the before/after context; None when the commit
    # is unverifiable or the snapshot cannot be read.
    path, commit = current["path"], baseline.get("source_commit", "")
    if not valid_provenance_source(commit, path):
        return None
    old_calls = [call for call in baseline["callables"] if call["path"] == path]
    new_calls = [call for call in report["callables"] if call["path"] == path]
    try:
        source = (context["source_paths"] or {}).get(path, ROOT / path)
        mapping, before, after = source_snapshot_mapping(
            path, commit, source, old_calls, new_calls, context
        )
    except (OSError, ValueError, SyntaxError, RuntimeError, subprocess.CalledProcessError):
        return None
    return old_calls, new_calls, mapping, before, after


def source_held_candidates(current, report, baseline, context):
    # Baseline callables named like the current one that a validated source
    # snapshot shows surviving unchanged: some other current callable with the
    # same name and fingerprint maps line by line, without gaps, onto exactly
    # their span. None means no verifiable snapshot, so nothing is proven.
    snapshot = source_snapshot_calls(current, report, baseline, context)
    if snapshot is None:
        return None
    old_calls, new_calls, mapping, _, _ = snapshot
    held = []
    for owner in old_calls:
        if owner["name"] != current["name"]:
            continue
        for survivor in new_calls:
            start, end = survivor["line"], survivor["end_line"]
            if (survivor is not current
                    and survivor["name"] == owner["name"]
                    and survivor.get("fingerprint") == owner.get("fingerprint")
                    and end - start == owner["end_line"] - owner["line"]
                    and all(mapping.get(line) == owner["line"] + line - start
                            for line in range(start, end + 1))):
                held.append(owner)
                break
    return held


def unheld_source_owner(current, owner, report, baseline, context):
    # A wholly added callable has no baseline source of its own, so a guessed
    # owner that provably survives elsewhere is unrelated. Identical twins are
    # only proven as a class, so every same-fingerprint twin must survive. Then
    # only elimination is trusted: a single unaccounted, unclaimed same-name
    # callable is the owner; none or several leave the callable new.
    if (owner.get("fingerprint") == current.get("fingerprint")
            or owner.get("path") != current["path"]
            or not callable_is_wholly_added(current, context["added_lines"])):
        return owner
    held = source_held_candidates(current, report, baseline, context)
    if not held:
        return owner
    same_name = [call for call in baseline["callables"]
                 if call["path"] == current["path"] and call["name"] == current["name"]]
    twins = [call for call in same_name if call.get("fingerprint") == owner.get("fingerprint")]
    if not all(any(twin is kept for kept in held) for twin in twins):
        return owner
    remaining = [call for call in same_name if not any(call is kept for kept in held)]
    if len(remaining) != 1:
        return None
    # The eliminated callable lends its budget only if no other current callable
    # still claims it, and only once.
    new_calls = [call for call in report["callables"] if call["path"] == current["path"]]
    if not (unclaimed_source_owner(current, remaining[0], new_calls, report, baseline,
                                   context["added_lines"])
            and claim_provenance_owner(remaining[0], context)):
        return owner
    return remaining[0]


def contextual_ambiguity_owner(current, report, baseline, context):
    # Elimination only, for an identity tie the strict anchors cannot prove: the
    # unique exterior fences must enclose exactly one old and one new same-name
    # callable, and the old one must be a same-name candidate not reserved by a
    # unique fingerprint, unclaimed by any sibling and lent once. A wholly added
    # callable has no source slot. Without that proof the original ambiguity
    # stands; distance is never consulted.
    if callable_is_wholly_added(current, context["added_lines"]):
        return None
    snapshot = source_snapshot_calls(current, report, baseline, context)
    if snapshot is None:
        return None
    old_calls, new_calls, mapping, before, after = snapshot
    candidates = remove_candidates_reserved_by_unique_fingerprint(
        current,
        [call for call in old_calls if call["name"] == current["name"]],
        [call for call in new_calls if call["name"] == current["name"]],
    )
    proven = contextual_source_owner(current, mapping, before, after, old_calls, new_calls)
    if not any(proven is call for call in candidates):
        return None
    if (unclaimed_source_owner(current, proven, new_calls, report, baseline,
                               context["added_lines"])
            and claim_provenance_owner(proven, context)):
        return proven
    return None


def resolve_source_ambiguity(current, report, baseline, resolution, context):
    ambiguity = resolution[1]
    if ambiguity:
        proven = source_provenance_owner(
            current, report, baseline, context["source_paths"], context["added_lines"], context
        )
        if proven is None and ambiguity["reason"] == "ambiguous_identity":
            proven = contextual_ambiguity_owner(current, report, baseline, context)
        if proven is not None:
            return proven, None, False
    return resolve_source_position(current, report, baseline, resolution, context)


def source_start_holds(current, owner, report, baseline, context):
    # Both diffs must agree: a first line the added-lines diff reports as added
    # holds nothing, even if the snapshot diff slides an identical line onto it.
    added = (context["added_lines"] or {}).get(current["path"], set())
    if owner.get("path") != current["path"] or current["line"] in added:
        return False
    snapshot = source_snapshot_calls(current, report, baseline, context)
    return snapshot is not None and snapshot[2].get(current["line"]) == owner["line"]


def shared_budget_borrowers(resolved, equivalent_fingerprints, report, baseline, context):
    # A baseline callable lends its budget to one current callable. When
    # several resolve to the same owner, or an equivalent group still holds its
    # fingerprint, it is held only by the unique sharer whose unchanged first
    # line is the owner's own in both diffs; every other sharer, or without a
    # holder every wholly added one, is also checked as new. The owner
    # comparison stays, so an edited callable never loses its ratchet; nothing
    # is re-guessed.
    users = defaultdict(list)
    for current, owner in resolved:
        if owner:
            users[callable_key(owner)].append(current)
    borrowers = set()
    for current, owner in resolved:
        if not owner:
            continue
        sharers = users[callable_key(owner)]
        if (len(sharers) < 2
                and (owner.get("path"), owner.get("fingerprint")) not in equivalent_fingerprints):
            continue
        holders = [sharer for sharer in sharers
                   if source_start_holds(sharer, owner, report, baseline, context)]
        if len(holders) == 1:
            unproven = current is not holders[0]
        else:
            unproven = callable_is_wholly_added(current, context["added_lines"])
        if unproven:
            borrowers.add(id(current))
    return borrowers


def held_source_pairs(old, new, mapping):
    # Same-name callables kept verbatim: the current span maps line by line,
    # through the validated source diff, onto a baseline span with the same
    # fingerprint. The mapping is injective and monotone, so pairs never cross.
    held_old, held_new = [], []
    for survivor in new:
        start, end = survivor["line"], survivor["end_line"]
        for owner in old:
            if (owner.get("fingerprint") == survivor.get("fingerprint")
                    and owner["end_line"] - owner["line"] == end - start
                    and all(mapping.get(line) == owner["line"] + line - start
                            for line in range(start, end + 1))):
                held_old.append(owner)
                held_new.append(survivor)
                break
    return held_old, held_new


def has_error_violation(call):
    return any(v["severity"] == "error" and not v.get("excepted")
               for v in call.get("violations", []))


def source_slot(call, held):
    # Kept callables split both snapshots into the same ordered slots.
    return sum(kept["line"] < call["line"] for kept in held)


def span_texts(lines, call):
    # Stripped non-empty line texts of one callable span.
    return {lines[number - 1].strip() for number in range(call["line"], call["end_line"] + 1)} - {""}


def anchored_pair(current, owner, occurrences, mapping, after):
    # An unchanged line of the validated diff, inside both spans, whose text
    # occurs in exactly one same-name span of each snapshot.
    for line in range(current["line"], current["end_line"] + 1):
        text = after[line - 1].strip()
        if (occurrences[0][text] == occurrences[1][text] == 1
                and owner["line"] <= mapping.get(line, 0) <= owner["end_line"]):
            return True
    return False


def content_proven_pairs(group, rest, held, snapshot, added_lines):
    """A changed current callable is proven to be a changed baseline one by
    content and position together: one of its lines is an unchanged line of
    the validated source diff inside both spans whose text occurs in no other
    same-name span of either snapshot, kept ones included; no text it shares
    with any changed baseline span is missing from the owner, and no text the
    owner shares with any changed current span is missing from it; both sit in
    the same slot; no other changed callable on the opposite side has the
    fingerprint of either one. A wholly added callable proves nothing, and an
    error-level one is never proven by content (a rewrite keeping one line must
    not inherit an error budget). These conditions make the pairing injective."""
    (old, new), (old_rest, new_rest) = group, rest
    mapping, before, after = snapshot
    occurrences = [Counter(), Counter()]
    for side, (lines, calls) in enumerate(((before, old), (after, new))):
        for call in calls:
            occurrences[side].update(span_texts(lines, call))
    old_union = set().union(*(span_texts(before, call) for call in old_rest))
    new_union = set().union(*(span_texts(after, call) for call in new_rest))
    pairs = []
    for current in new_rest:
        mine = span_texts(after, current)
        for owner in old_rest:
            theirs = span_texts(before, owner)
            if (anchored_pair(current, owner, occurrences, mapping, after)
                    and mine & old_union <= theirs and theirs & new_union <= mine
                    and source_slot(owner, held[0]) == source_slot(current, held[1])
                    and not any(other is not current and other.get("fingerprint")
                                == owner.get("fingerprint") for other in new_rest)
                    and not any(other is not owner and other.get("fingerprint")
                                == current.get("fingerprint") for other in old_rest)
                    and not callable_is_wholly_added(current, added_lines)
                    and not has_error_violation(current)):
                pairs.append((current, owner))
    return pairs


def slots_stay_consistent(held_old, held_new, old_rest, new_rest):
    # Unproven changed callables keep their positions: a slot holds at most
    # one per side, or its current metric tuples are a sub-multiset of its
    # baseline ones (each consumes a distinct identical tuple, as for an
    # equivalent group); a fingerprint carried by exactly one unproven callable
    # per side keeps both in one slot, so structure never contradicts position.
    slots = defaultdict(lambda: (Counter(), Counter()))
    homes = defaultdict(lambda: ([], []))
    for side, (held, rest) in enumerate(((held_old, old_rest), (held_new, new_rest))):
        for call in rest:
            slot = source_slot(call, held)
            slots[slot][side][metric_tuple(call)] += 1
            homes[call.get("fingerprint")][side].append(slot)
    return (all((before.total() <= 1 and after.total() <= 1) or after <= before
                for before, after in slots.values())
            and all(len(before) != 1 or len(after) != 1 or before == after
                    for before, after in homes.values()))


def settle_identity_tie(current, report, baseline, context):
    """User decision 2026-10-26: an ``ambiguous_identity`` tie among the
    same-name callables of one path is settled, never guessed, on a verifiable
    source snapshot. Callables kept verbatim are proven by the diff; a changed
    one is proven by distinctive content (``content_proven_pairs``) and then
    measured against that owner as usual. Every other changed current callable
    may descend from any other changed baseline one, or be new: their slots
    stay consistent (``slots_stay_consistent``) and no such assignment may let
    a primary metric grow or an error-level violation appear. Otherwise the tie
    stays a refusal."""
    snapshot = source_snapshot_calls(current, report, baseline, context)
    if snapshot is None or not snapshot[2]:
        return None
    old_calls, new_calls, mapping, before, after = snapshot
    old = [call for call in old_calls if call["name"] == current["name"]]
    new = [call for call in new_calls if call["name"] == current["name"]]
    held = held_source_pairs(old, new, mapping)
    old_rest = [call for call in old if not any(call is kept for kept in held[0])]
    new_rest = [call for call in new if not any(call is kept for kept in held[1])]
    pairs = content_proven_pairs((old, new), (old_rest, new_rest), held,
                                 (mapping, before, after), context["added_lines"])
    proven = {id(call) for pair in pairs for call in pair}
    old_open = [call for call in old_rest if id(call) not in proven]
    new_open = [call for call in new_rest if id(call) not in proven]
    if not slots_stay_consistent(held[0], held[1], old_open, new_open):
        return None
    for call in new_open:
        if has_error_violation(call) or any(
            call[m] > owner.get(m, 0) for owner in old_open for m in PRIMARY
        ):
            return None
    evidence = {"reason": "identity_tie_settled", "path": current["path"],
                "symbol": current["name"], "kept": len(held[1]),
                "content_proven": [[call["line"], owner["line"]] for call, owner in pairs],
                "immaterial_baseline": len(old_open), "immaterial_current": len(new_open)}
    return evidence, pairs, {id(call) for call in new_rest}


def is_anonymous_callable(call):
    return any(marker in call["name"] for marker in ANONYMOUS_MARKERS)


def source_fence_image(call, mapping, before):
    # The baseline lines strictly between the nearest unchanged lines around
    # the current span: the region the span may have replaced or kept.
    lead = max((old for new, old in mapping.items() if new < call["line"]), default=0)
    trail = min(
        (old for new, old in mapping.items() if new > call["end_line"]), default=len(before) + 1
    )
    return lead, trail


def within_budget(current, owner):
    return all(current[m] <= owner.get(m, 0) for m in PRIMARY)


def source_anchors(current, old_open, occurrences, before, after):
    # Unproven baseline callables sharing with the current span a line text
    # that no other unproven current span has: content ties the current
    # callable to each of them, wherever the diff aligned its lines.
    distinctive = {text for text in span_texts(after, current) if occurrences[text] == 1}
    return [owner for owner in old_open if distinctive & span_texts(before, owner)]


def imported_source_paths(path, lines):
    # Repository paths a JS/TS source imports, relatively or through the
    # frontend ``@/`` alias, with each resolvable extension or index file.
    imported = set()
    for spec in JS_IMPORT_SPECIFIER.findall("\n".join(lines)):
        if spec.startswith("@/"):
            base = "frontend/src/" + spec[2:]
        else:
            base = str(PurePosixPath(path).parent / spec)
        base = posixpath.normpath(base)
        imported |= {base + suffix for suffix in JS_IMPORT_SUFFIXES}
    return imported


def departed_callables(old_open, current, report, context, after):
    # Baseline callables that left the path: each consumes a distinct wholly
    # added callable, with the same name, fingerprint and metrics, of a
    # module the current source imports (a move into a hook or module).
    # Consumed callables stay claimed for the whole comparison.
    claimed = context.setdefault("departures", set())
    imported = imported_source_paths(current["path"], after)
    movers = [call for call in report["callables"]
              if call["path"] in imported and call["name"] == current["name"]
              and id(call) not in claimed
              and callable_is_wholly_added(call, context["added_lines"])]
    departed = []
    for owner in old_open:
        for mover in movers:
            if (mover.get("fingerprint") == owner.get("fingerprint")
                    and metric_tuple(mover) == metric_tuple(owner)
                    and not any(mover is used for used in departed)):
                departed.append(mover)
                break
    return departed


def anonymous_assignment(options, rivals, slack):
    """Depth-first search, within ANONYMOUS_ASSIGNMENT_MAX_STEPS, of one
    injective assignment: current callable ``index`` takes a distinct owner
    from ``options[index]`` (None stands for new); every new one leaves no
    region rival (``rivals[index]``) that is not taken from inside its own
    region, so an edit in place is never new; at most ``slack`` are new.
    Returns the chosen owners, or None when no assignment exists, and the
    steps spent; reaching the limit refuses (fail-closed)."""
    chosen, steps = [], 0

    def extend(index):
        nonlocal steps
        steps += 1
        if steps > ANONYMOUS_ASSIGNMENT_MAX_STEPS:
            raise OverflowError
        used = {id(owner) for owner in chosen if owner is not None}
        if index == len(options):
            local = {id(owner) for slot, owner in enumerate(chosen)
                     if any(owner is rival for rival in rivals[slot])}
            return all(owner is not None or all(id(rival) in local for rival in rivals[slot])
                       for slot, owner in enumerate(chosen))
        fresh = sum(owner is None for owner in chosen)
        for owner in options[index]:
            if (id(owner) in used) if owner is not None else fresh >= slack:
                continue
            chosen.append(owner)
            if extend(index + 1):
                return True
            chosen.pop()
        return False

    try:
        found = extend(0)
    except OverflowError:
        return None, steps
    return (chosen if found else None), steps


def assignment_options(new_open, old_open, snapshot, added_lines):
    # Per unproven current callable: the owners it may take (its region, or a
    # structurally identical one anywhere; only its anchors when content ties
    # it to baseline callables, and nothing if it outgrows any anchor, since
    # each may be its origin) without a primary metric growing, then None when
    # it may be new (wholly added, no anchor).
    mapping, before, after, occurrences = snapshot
    options, rivals = [], []
    for current in new_open:
        lead, trail = source_fence_image(current, mapping, before)
        region = [owner for owner in old_open if owner["line"] < trail and owner["end_line"] > lead]
        anchors = source_anchors(current, old_open, occurrences, before, after)
        allowed = [owner for owner in old_open
                   if (any(owner is anchor for anchor in anchors) if anchors else
                       any(owner is rival for rival in region)
                       or owner.get("fingerprint") == current.get("fingerprint"))
                   and within_budget(current, owner)]
        if not all(within_budget(current, anchor) for anchor in anchors):
            allowed = []
        if not anchors and callable_is_wholly_added(current, added_lines):
            allowed.append(None)
        options.append(allowed)
        rivals.append(region)
    return options, rivals


def related_spans(one, other):
    # One span encloses the other: a nested callable or an enclosing one.
    return (one["line"] <= other["line"] and other["end_line"] <= one["end_line"]) or (
        other["line"] <= one["line"] and one["end_line"] <= other["end_line"]
    )


def family_texts(lines, call, calls):
    # Line texts of a span that no unrelated callable of its snapshot shares.
    foreign = [span_texts(lines, other) for other in calls if not related_spans(other, call)]
    return span_texts(lines, call).difference(*foreign)


def exited_origins(old_calls, new_calls, before, claimed):
    # Anonymous baseline callables of the path without a counterpart: no
    # current callable keeps their name or fingerprint and no earlier
    # settlement claimed them; each with its distinctive line texts.
    names = {call["name"] for call in new_calls}
    prints = {call.get("fingerprint") for call in new_calls}
    return [(owner, family_texts(before, owner, old_calls)) for owner in old_calls
            if is_anonymous_callable(owner) and id(owner) not in claimed
            and owner["name"] not in names and owner.get("fingerprint") not in prints]


def exit_options(options, calls, snapshot, context):
    """User decision 2026-11-07 (K1214): an unproven current callable without
    a same-name anchor may also take an exited anonymous baseline callable of
    another name (a ``.map`` callback that became a render callback passed as
    a JSX attribute, ``exited_origins``) that shares with it a line text
    (stripped of indentation) no unrelated callable of either snapshot has,
    when no primary metric grows against it. Exits are tried before the
    option of being new."""
    new_open, old_open, old_calls, new_calls = calls
    _, before, after, occurrences = snapshot
    origins = exited_origins(old_calls, new_calls, before, context.setdefault("exits", set()))
    for allowed, current in zip(options, new_open, strict=True):
        if source_anchors(current, old_open, occurrences, before, after):
            continue
        mine, fresh = family_texts(after, current, new_calls), len(allowed) - allowed.count(None)
        allowed[fresh:fresh] = [owner for owner, theirs in origins
                                if mine & theirs and within_budget(current, owner)]


def claimed_exits(new_open, chosen, context):
    # The exit pairs of the chosen assignment; each exited callable is claimed
    # once for the whole comparison.
    pairs = [(call, owner) for call, owner in zip(new_open, chosen, strict=True)
             if owner is not None and owner["name"] != call["name"]]
    context["exits"] |= {id(owner) for _, owner in pairs}
    return [[call["line"], owner["line"], owner["name"]] for call, owner in pairs]


def settle_anonymous_assignment(current, report, baseline, context):
    """User decision 2026-11-06 (K1171): a group of anonymous callables of one
    path and name that the matcher cannot pair by certain identity, because
    some callables left the file or are new on the branch, is settled when at
    least one coherent assignment lets no primary metric grow and no error
    appear. Kept and content-proven pairs (K815) stay fixed and are measured
    as usual; every other current callable is assigned on a verifiable source
    snapshot (``assignment_options``, ``anonymous_assignment``). New callables
    are bounded by the surplus of current callables plus the baseline ones
    proven to have left the path. Otherwise the finding stays."""
    if not is_anonymous_callable(current):
        return None
    snapshot = source_snapshot_calls(current, report, baseline, context)
    if snapshot is None or not snapshot[2]:
        return None
    old_calls, new_calls, mapping, before, after = snapshot
    old = [call for call in old_calls if call["name"] == current["name"]]
    new = [call for call in new_calls if call["name"] == current["name"]]
    held = held_source_pairs(old, new, mapping)
    old_rest = [call for call in old if not any(call is kept for kept in held[0])]
    new_rest = [call for call in new if not any(call is kept for kept in held[1])]
    proven = content_proven_pairs((old, new), (old_rest, new_rest), held,
                                  (mapping, before, after), context["added_lines"])
    fixed = {id(call) for pair in proven for call in pair}
    old_open = [call for call in old_rest if id(call) not in fixed]
    new_open = [call for call in new_rest if id(call) not in fixed]
    if any(has_error_violation(call) for call in new_open):
        return None
    occurrences = Counter()
    for call in new_open:
        occurrences.update(span_texts(after, call))
    snapshot = (mapping, before, after, occurrences)
    options, rivals = assignment_options(new_open, old_open, snapshot, context["added_lines"])
    exit_options(options, (new_open, old_open, old_calls, new_calls), snapshot, context)
    departed = departed_callables(old_open, current, report, context, after)
    slack = max(0, len(new_open) - len(old_open)) + len(departed)
    chosen, steps = anonymous_assignment(options, rivals, slack)
    if chosen is None:
        return None
    context["departures"] |= {id(mover) for mover in departed}
    taken = {id(owner) for owner in chosen if owner is not None}
    evidence = {
        "reason": ANONYMOUS_ASSIGNMENT_REASON, "path": current["path"],
        "symbol": current["name"], "kept": len(held[1]),
        "content_proven": [[call["line"], owner["line"]] for call, owner in proven],
        "assignment": [[call["line"], owner["line"] if owner else None]
                       for call, owner in zip(new_open, chosen, strict=True)],
        "unassigned_baseline": [owner["line"] for owner in old_open if id(owner) not in taken],
        "departed": [[mover["path"], mover["line"]] for mover in departed],
        "exits": claimed_exits(new_open, chosen, context),
        "new_allowed": slack, "explored": steps, "limit": ANONYMOUS_ASSIGNMENT_MAX_STEPS,
    }
    pairs = list(zip(held[1], held[0], strict=True)) + proven
    return evidence, pairs, {id(call) for call in new}


def settle_anonymous_regressions(resolved, settled_groups, report, baseline, context, tolerated):
    # A legacy regression of an anonymous callable whose owner is a guess
    # (neither kept nor proven by content) is re-examined, once per group: when
    # an assignment settles the group, its pairs replace the guessed ones and
    # the kept or proven pairs keep being measured.
    attempts = {}
    for current, owner in list(resolved):
        group = (current["path"], current["name"])
        if (not owner or group in settled_groups or not is_anonymous_callable(current)
                or not legacy_metric_findings(current, owner, None)):
            continue
        if group not in attempts:
            attempts[group] = settle_anonymous_assignment(current, report, baseline, context)
        settled = attempts[group]
        if settled is None or any(pair[0] is current for pair in settled[1]):
            continue
        settled_groups.add(group)
        if tolerated is not None:
            tolerated.append(settled[0])
        resolved = [pair for pair in resolved if id(pair[0]) not in settled[2]] + settled[1]
    return resolved


def loc_severity(value: int) -> str | None:
    violation = violation_dict("loc", value, CALLABLE_THRESHOLDS["loc"])
    return violation["severity"] if violation else None


def legacy_loc_trade(c: dict[str, Any], b: dict[str, Any]) -> dict[str, Any] | None:
    """User decision 2026-10-24: a legacy callable may grow by 1..3 LOC when
    cognitive or cyclomatic drops and no other primary metric grows. The
    growth never reaches the error threshold nor changes the LOC severity."""
    baseline_loc = int(b.get("loc", 0) or 0)
    delta = c["loc"] - baseline_loc
    if not 1 <= delta <= LOC_TRADE_MAX_DELTA:
        return None
    if any(c[m] > b.get(m, 0) for m in PRIMARY if m != "loc"):
        return None
    if c["loc"] >= CALLABLE_THRESHOLDS["loc"]["error"]:
        return None
    if loc_severity(c["loc"]) != loc_severity(baseline_loc):
        return None
    reduced = {m: c[m] - b.get(m, 0) for m in LOC_TRADE_METRICS if c[m] < b.get(m, 0)}
    if not reduced:
        return None
    return {
        "reason": "legacy_loc_trade",
        "path": c["path"],
        "symbol": c["name"],
        "metric": "loc",
        "baseline": baseline_loc,
        "value": c["loc"],
        "delta": delta,
        "reduced": reduced,
    }


def legacy_metric_findings(
    c: dict[str, Any], b: dict[str, Any], tolerated: list[dict[str, Any]] | None
) -> list[dict[str, Any]]:
    trade = legacy_loc_trade(c, b)
    if trade and tolerated is not None:
        tolerated.append(trade)
    return [
        {
            "reason": "legacy_metric_regression",
            "path": c["path"],
            "symbol": c["name"],
            "metric": m,
            "baseline": b.get(m, 0),
            "value": c[m],
            "delta": c[m] - b.get(m, 0),
        }
        for m in PRIMARY
        if c[m] > b.get(m, 0) and not (m == "loc" and trade)
    ]


def python_import_lines(source: str) -> set[int]:
    """Lines owned only by module-level ``import``/``from ... import`` statements
    (parenthesised continuations included). Imports nested in functions,
    classes or blocks are not module-level and stay ordinary code; a line
    shared with any other module-level statement is not an import line."""
    imports: set[int] = set()
    other: set[int] = set()
    for node in ast.parse(source).body:
        lines = range(node.lineno, (node.end_lineno or node.lineno) + 1)
        (imports if isinstance(node, ast.Import | ast.ImportFrom) else other).update(lines)
    return imports - other


def file_loc_split(path: str, data: bytes) -> tuple[int, int]:
    """Effective file LOC of a source snapshot and the part of it on top-level
    import lines, counted with the same rules as the reported file LOC."""
    suffix = Path(path).suffix
    if suffix == ".py":
        text = data.decode("utf-8")
        if PY_NON_AST_LINE_BREAKS.search(text):
            # str.splitlines() breaks on these but ast does not: AST line
            # numbers would not index the counted lines.
            raise ValueError("line breaks not shared by ast and splitlines")
        lines = text.splitlines()
        import_loc = sum(effective_loc(lines, n, n) for n in python_import_lines(text))
        return effective_loc(lines, 1, len(lines)), import_loc
    with tempfile.TemporaryDirectory(prefix="gaia-file-loc-imports-") as directory:
        snapshot = Path(directory) / ("snapshot" + suffix)
        snapshot.write_bytes(data)
        proc = subprocess.run(
            ["node", str(JS_AST_HELPER), str(snapshot), "--import-loc"],
            cwd=ROOT,
            text=True,
            capture_output=True,
            check=True,
        )
    payload = json.loads(proc.stdout)
    return int(payload["loc"]), int(payload["import_loc"])


def file_loc_severity(value: int) -> str | None:
    violation = violation_dict("loc", value, FILE_THRESHOLDS["loc"], scope="file")
    return violation["severity"] if violation else None


def file_loc_snapshot_deltas(
    path: str,
    baseline_value: int,
    value: int,
    baseline: dict[str, Any],
    source_paths: dict[str, Path] | None,
) -> tuple[int, int] | None:
    """Growth of the file LOC outside and on top-level import lines, from both
    source snapshots (baseline at its ``source_commit``). Each snapshot must
    reproduce the recorded LOC; any missing or inconsistent source is
    conservative and gives ``None``."""
    commit = baseline.get("source_commit", "")
    if not valid_provenance_source(commit, path):
        return None
    try:
        previous = subprocess.run(
            ["git", "--no-replace-objects", "show", f"{commit}:{path}"],
            cwd=ROOT,
            capture_output=True,
            check=True,
        ).stdout
        present = (source_paths or {}).get(path, ROOT / path).read_bytes()
        base_loc, base_imports = file_loc_split(path, previous)
        loc, imports = file_loc_split(path, present)
    except (OSError, ValueError, SyntaxError, KeyError, subprocess.CalledProcessError):
        return None
    if (base_loc, loc) != (baseline_value, value):
        return None
    return (loc - imports) - (base_loc - base_imports), imports - base_imports


def in_error_band(c: dict[str, Any], metric: str) -> bool:
    return int(c.get(metric, 0) or 0) >= CALLABLE_THRESHOLDS[metric]["error"]


def base_source_calls(path: str, commit: str) -> list[dict[str, Any]] | None:
    """Callables of ``path`` at ``commit``, measured by the same analyzer as the
    report; ``None`` when the commit is unverifiable or the source unreadable."""
    if not valid_provenance_source(commit, path):
        return None
    try:
        previous = subprocess.run(
            ["git", "--no-replace-objects", "show", f"{commit}:{path}"],
            cwd=ROOT,
            capture_output=True,
            check=True,
        ).stdout
        with tempfile.TemporaryDirectory(prefix="gaia-file-loc-trade-") as directory:
            snapshot = Path(directory) / ("snapshot" + Path(path).suffix)
            snapshot.write_bytes(previous)
            scanner = scan_python if snapshot.suffix == ".py" else scan_js
            calls, _ = scanner(snapshot)
    except (OSError, ValueError, SyntaxError, RuntimeError, subprocess.CalledProcessError):
        return None
    return [call.to_dict() for call in calls]


def paired_callables(
    base_calls: list[dict[str, Any]], calls: list[dict[str, Any]]
) -> list[tuple[dict[str, Any] | None, dict[str, Any]]] | None:
    """Current callables paired by name with their base source callable (or
    ``None`` when new). Repeated names pass only as an unchanged group (same
    primary metrics before and after), which brings no evidence; any other
    repetition is ambiguous and gives ``None``."""
    before, after = defaultdict(list), defaultdict(list)
    for call in base_calls:
        before[call["name"]].append(call)
    for call in calls:
        after[call["name"]].append(call)
    pairs = []
    for name, current in after.items():
        previous = before.get(name, [])
        if len(current) == 1 and len(previous) <= 1:
            pairs.append((previous[0] if previous else None, current[0]))
        elif sorted(map(metric_tuple, current)) != sorted(map(metric_tuple, previous)):
            return None
    return pairs


def file_complexity_trade(
    path: str, commit: str, calls: list[dict[str, Any]]
) -> dict[str, Any] | None:
    """Evidence for the file LOC trade (user decision 2026-10-25), attributed to
    the change alone: the current callables are compared with the file source at
    the base commit, analyzed again. No callable enters the error band on any
    primary metric, at least one callable leaves it on cognitive or cyclomatic,
    and both file aggregates drop."""
    base_calls = base_source_calls(path, commit)
    pairs = None if base_calls is None else paired_callables(base_calls, calls)
    if pairs is None:
        return None
    out_of_error = []
    for b, c in pairs:
        if any(in_error_band(c, m) and not (b and in_error_band(b, m)) for m in PRIMARY):
            return None
        if b and any(in_error_band(b, m) and not in_error_band(c, m) for m in LOC_TRADE_METRICS):
            out_of_error.append(c["name"])
    sums = {}
    for metric in LOC_TRADE_METRICS:
        delta = sum(c[metric] for c in calls) - sum(c[metric] for c in base_calls)
        if delta >= 0:
            return None
        sums[f"{metric}_sum_delta"] = delta
    if not out_of_error:
        return None
    return {"callables_out_of_error": sorted(out_of_error), **sums}


def file_loc_tolerance(
    path: str,
    baseline_value: int,
    value: int,
    baseline: dict[str, Any],
    source_paths: dict[str, Path] | None,
    trade: Callable[[], dict[str, Any] | None],
) -> dict[str, Any] | None:
    """User decisions on the file LOC ratchet. 2026-10-24 ("Escludi righe
    import"): growth made only of top-level import lines is ignored.
    2026-10-25 ("Scambio LOC file"): the LOC outside import lines may grow by
    1..5 when ``trade`` proves the complexity exchange. The severity band never
    changes; every other case stays a finding."""
    deltas = file_loc_snapshot_deltas(path, baseline_value, value, baseline, source_paths)
    if deltas is None or file_loc_severity(value) != file_loc_severity(baseline_value):
        return None
    non_import_delta, import_delta = deltas
    allowance = {
        "path": path,
        "metric": "loc",
        "baseline": baseline_value,
        "value": value,
        "delta": value - baseline_value,
    }
    if non_import_delta <= 0:
        return {"reason": FILE_LOC_IMPORT_REASON, **allowance, "import_delta": import_delta}
    if non_import_delta > FILE_LOC_TRADE_MAX_DELTA:
        return None
    evidence = trade()
    if not evidence:
        return None
    return {
        "reason": FILE_LOC_TRADE_REASON,
        **allowance,
        "non_import_delta": non_import_delta,
        **evidence,
    }


def legacy_file_findings(
    path: str,
    metrics: dict[str, Any],
    base_metrics: dict[str, Any],
    baseline: dict[str, Any],
    source_paths: dict[str, Path] | None,
    tolerated: list[dict[str, Any]] | None,
    trade: Callable[[], dict[str, Any] | None],
) -> list[dict[str, Any]]:
    findings = []
    for metric, thresholds in FILE_THRESHOLDS.items():
        baseline_value = int(base_metrics.get(metric, 0) or 0)
        value = int(metrics.get(metric, 0) or 0)
        if baseline_value < thresholds["warning"] or value <= baseline_value:
            continue
        if metric == "loc":
            allowance = file_loc_tolerance(
                path, baseline_value, value, baseline, source_paths, trade
            )
            if allowance:
                if tolerated is not None:
                    tolerated.append(allowance)
                continue
        findings.append(
            {
                "reason": "legacy_file_metric_regression",
                "path": path,
                "metric": metric,
                "baseline": baseline_value,
                "value": value,
                "delta": value - baseline_value,
            }
        )
    return findings


def compare(
    report: dict[str, Any],
    baseline: dict[str, Any] | None,
    changed_only: set[str] | None = None,
    added_lines: dict[str, set[int]] | None = None,
    *,
    source_paths: dict[str, Path] | None = None,
    tolerated: list[dict[str, Any]] | None = None,
    base_commit: str | None = None,
) -> tuple[int, list[dict[str, Any]]]:
    if report.get("parse_errors") or report.get("exception_errors"):
        return 2, [
            {
                "reason": "configuration_error",
                "parse_errors": report.get("parse_errors"),
                "exception_errors": report.get("exception_errors"),
            }
        ]
    if baseline is None:
        errors = [v for v in report["violations"] if v["severity"] == "error"]
        return (1 if errors else 0), [{"reason": "new_violation_no_baseline", **v} for v in errors]
    integrity = baseline_integrity_errors(baseline)
    if integrity:
        return 2, integrity
    base = call_index(baseline)
    findings = []
    base_by_fp = defaultdict(list)
    for k, c in base.items():
        base_by_fp[c.get("fingerprint")].append((k, c))
    source_context = {"source_paths": source_paths, "added_lines": added_lines,
                      "snapshots": {}, "owners": set()}
    resolved, equivalent_fingerprints, immaterial, settled_groups = [], set(), set(), set()
    for c in report["callables"]:
        if (changed_only is not None and c["path"] not in changed_only) or id(c) in immaterial:
            continue
        resolution = resolve_baseline_callable(
            c, report, base, base_by_fp, added_lines
        )
        b, ambiguity, equivalent_group = resolve_source_ambiguity(
            c, report, baseline, resolution, source_context
        )
        if ambiguity:
            settled = None
            if ambiguity["reason"] == "ambiguous_identity":
                settled = settle_identity_tie(c, report, baseline, source_context)
                if settled is None:
                    settled = settle_anonymous_assignment(c, report, baseline, source_context)
                    if settled and any(legacy_metric_findings(*pair, None) for pair in settled[1]):
                        settled = None
            if settled is None:
                return 2, [ambiguity]
            settled_groups.add((c["path"], c["name"]))
            if tolerated is not None:
                tolerated.append(settled[0])
            immaterial |= settled[2]
            resolved = [pair for pair in resolved if id(pair[0]) not in immaterial] + settled[1]
            continue
        if equivalent_group:
            equivalent_fingerprints.add((c["path"], c.get("fingerprint")))
            continue
        if b:
            b = unheld_source_owner(c, b, report, baseline, source_context)
        resolved.append((c, b))
    resolved = settle_anonymous_regressions(
        resolved, settled_groups, report, baseline, source_context, tolerated
    )
    lent = shared_budget_borrowers(
        resolved, equivalent_fingerprints, report, baseline, source_context
    )
    for c, b in resolved:
        if not b or id(c) in lent:
            for v in c.get("violations", []):
                if v["severity"] == "error" and not v.get("excepted"):
                    findings.append(
                        {
                            "reason": "new_callable_violation",
                            "path": c["path"],
                            "symbol": c["name"],
                            **v,
                        }
                    )
        if not b:
            continue
        findings.extend(legacy_metric_findings(c, b, tolerated))
    trade_commit = base_commit or baseline.get("source_commit", "")
    calls_by_path = defaultdict(list)
    for c in report["callables"]:
        calls_by_path[c["path"]].append(c)
    baseline_files = baseline.get("files", {})
    for path, metrics in report.get("files", {}).items():
        if changed_only is not None and path not in changed_only:
            continue
        base_metrics = baseline_files.get(path)
        if not base_metrics:
            for violation in metrics.get("violations", []):
                if violation["severity"] == "error" and not violation.get("excepted"):
                    findings.append({"reason": "new_file_violation", "path": path, **violation})
            continue
        trade = functools.partial(file_complexity_trade, path, trade_commit, calls_by_path[path])
        findings.extend(
            legacy_file_findings(
                path, metrics, base_metrics, baseline, source_paths, tolerated, trade
            )
        )
    return (1 if findings else 0), findings


def merge_base(base_ref: str) -> str:
    mb = subprocess.run(
        ["git", "merge-base", base_ref, "HEAD"], cwd=ROOT, text=True, capture_output=True
    )
    if mb.returncode != 0 or not mb.stdout.strip():
        raise RuntimeError(f"merge-base unavailable for {base_ref}: {mb.stderr.strip()}")
    return mb.stdout.strip()


def changed_files(base_ref: str, merge_base_commit: str | None = None) -> set[str]:
    base = merge_base_commit or merge_base(base_ref)
    committed = run_git(["diff", "--name-only", f"{base}...HEAD"])
    worktree = run_git(["diff", "--name-only", "HEAD"])
    untracked = run_git(["ls-files", "--others", "--exclude-standard"])
    return {x for output in (committed, worktree, untracked) for x in output.splitlines() if x}


def parse_added_lines(diff: str) -> dict[str, set[int]]:
    added: dict[str, set[int]] = defaultdict(set)
    path: str | None = None
    hunk_pattern = re.compile(r"^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@")
    for line in diff.splitlines():
        if line.startswith("+++ "):
            destination = line[4:].split("\t", 1)[0]
            path = destination[2:] if destination.startswith("b/") else None
            continue
        match = hunk_pattern.match(line)
        if not path or not match:
            continue
        start = int(match.group(1))
        count = int(match.group(2) or 1)
        added[path].update(range(start, start + count))
    return dict(added)


def added_lines_since(base_commit: str | None, paths: Iterable[str]) -> dict[str, set[int]]:
    repo_paths = sorted({path for path in paths if path and not Path(path).is_absolute()})
    if not base_commit or not repo_paths:
        return {}
    diff = subprocess.run(
        ["git", "diff", "--unified=0", "--no-color", base_commit, "--", *repo_paths],
        cwd=ROOT,
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
    )
    if diff.returncode != 0:
        return {}
    added = parse_added_lines(diff.stdout)
    untracked = subprocess.run(
        ["git", "ls-files", "--others", "--exclude-standard", "-z", "--", *repo_paths],
        cwd=ROOT,
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
    )
    if untracked.returncode == 0:
        for path in untracked.stdout.split("\0"):
            if path:
                added[path] = set(range(1, len((ROOT / path).read_bytes().splitlines()) + 1))
    return added


def baseline_at_merge_base(base_ref: str, baseline_path: Path) -> tuple[str, dict[str, Any]]:
    base = merge_base(base_ref)
    try:
        relative_path = baseline_path.resolve().relative_to(ROOT).as_posix()
    except ValueError as exc:
        raise RuntimeError(f"baseline path must be inside the repository: {baseline_path}") from exc
    result = subprocess.run(
        ["git", "show", f"{base}:{relative_path}"],
        cwd=ROOT,
        text=True,
        capture_output=True,
    )
    if result.returncode != 0:
        raise RuntimeError(
            f"baseline unavailable at merge-base {base}: {relative_path}. "
            "Merge the reviewed baseline before enabling the blocking ratchet gate."
        )
    try:
        return base, json.loads(result.stdout)
    except json.JSONDecodeError as exc:
        raise RuntimeError(
            f"invalid baseline JSON at merge-base {base}: {exc.msg} "
            f"at line {exc.lineno} column {exc.colno}"
        ) from exc


def write_report(report: dict[str, Any], json_path: Path, md_path: Path) -> None:
    json_path.parent.mkdir(parents=True, exist_ok=True)
    md_path.parent.mkdir(parents=True, exist_ok=True)
    json_path.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n")
    s = report["summary"]
    top = sorted(
        report["callables"], key=lambda c: (c["cognitive"], c["cyclomatic"], c["loc"]), reverse=True
    )[:20]
    md = [
        "# GAIA Complexity Report",
        "",
        f"- Commit: `{report['source_commit']}`",
        f"- Files: `{s['files']}`",
        f"- Callables: `{s['callables']}`",
        f"- Violations: `{s['violations']}` (`{s['errors']}` error, `{s['warnings']}` warning)",
        "",
        "## Top callable",
        "",
        "| Path | Symbol | Line | Cog | Cyc | LOC | Nest | Params |",
        "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for c in top:
        md.append(
            f"| `{c['path']}` | `{c['name']}` | {c['line']} | {c['cognitive']} | {c['cyclomatic']} | {c['loc']} | {c['nesting']} | {c['params']} |"
        )
    md_path.write_text("\n".join(md) + "\n")


def cmd_report(args):
    r = scan(args.paths)
    write_report(r, Path(args.json), Path(args.markdown))
    print(json.dumps(r["summary"], sort_keys=True))
    return 2 if r["parse_errors"] or r["exception_errors"] else 0


def cmd_check(args):
    r = scan(args.paths)
    try:
        b = load_json(Path(args.baseline)) if Path(args.baseline).exists() else None
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    added_lines = added_lines_since(b.get("source_commit"), r.get("files", {})) if b else {}
    code, findings = compare(r, b, added_lines=added_lines)
    print(
        json.dumps({"summary": r["summary"], "findings": findings[:100]}, indent=2, sort_keys=True)
    )
    return code


def cmd_changed(args):
    try:
        base = merge_base(args.base_ref)
        changed = changed_files(args.base_ref, merge_base_commit=base)
    except Exception as e:
        print(str(e), file=sys.stderr)
        return 2
    r = scan(args.paths)
    try:
        b = load_json(Path(args.baseline)) if Path(args.baseline).exists() else None
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    code, findings = compare(
        r, b, changed_only=changed, added_lines=added_lines_since(base, changed), base_commit=base
    )
    print(
        json.dumps(
            {"changed_files": sorted(changed), "findings": findings[:100]}, indent=2, sort_keys=True
        )
    )
    return code


def cmd_ratchet(args):
    try:
        base, baseline = baseline_at_merge_base(args.base_ref, Path(args.baseline))
        changed = changed_files(args.base_ref, merge_base_commit=base)
    except Exception as exc:
        print(str(exc), file=sys.stderr)
        return 2
    report = scan(args.paths)
    scope_errors = scope_policy_errors(baseline, baseline_from_report(report))
    if scope_errors:
        print(
            json.dumps(
                {"error": "ratchet_scope_changed", "findings": scope_errors[:100]}, indent=2
            ),
            file=sys.stderr,
        )
        return 2
    if comparable_engines(baseline.get("engines")) != comparable_engines(report.get("engines")):
        print(
            json.dumps(
                {
                    "error": "ratchet_engine_changed",
                    "baseline_engines": comparable_engines(baseline.get("engines")),
                    "current_engines": comparable_engines(report.get("engines")),
                },
                indent=2,
            ),
            file=sys.stderr,
        )
        return 2
    tolerated = []
    added = added_lines_since(base, changed)
    code, findings = compare(
        report,
        baseline,
        changed_only=changed,
        added_lines=added,
        tolerated=tolerated,
        base_commit=base,
    )
    print(
        json.dumps(
            {
                "base_ref": args.base_ref,
                "baseline_commit": base,
                "changed_files": sorted(changed),
                "findings": findings[:100],
                "tolerated": tolerated[:100],
            },
            indent=2,
            sort_keys=True,
        )
    )
    return code


def cmd_baseline(args):
    r = scan(args.paths)
    newb = baseline_from_report(r)
    bp = Path(args.baseline)
    if bp.exists():
        try:
            old = load_json(bp)
        except ValueError as exc:
            print(str(exc), file=sys.stderr)
            return 2
        scope_errors = scope_policy_errors(old, newb)
        if scope_errors:
            print(
                json.dumps(
                    {"error": "baseline_update_rejected", "findings": scope_errors[:100]}, indent=2
                ),
                file=sys.stderr,
            )
            return 2
        if comparable_engines(old.get("engines")) != comparable_engines(newb.get("engines")):
            if not args.allow_engine_migration:
                print(
                    json.dumps(
                        {
                            "error": "engine_migration_requires_approval",
                            "old_engines": old.get("engines"),
                            "new_engines": newb.get("engines"),
                        },
                        indent=2,
                    ),
                    file=sys.stderr,
                )
                return 2
        added_lines = added_lines_since(old.get("source_commit"), r.get("files", {}))
        code, findings = compare(r, old, added_lines=added_lines)
        if code != 0:
            print(
                json.dumps(
                    {"error": "baseline_update_rejected", "findings": findings[:100]}, indent=2
                ),
                file=sys.stderr,
            )
            return code
    bp.parent.mkdir(parents=True, exist_ok=True)
    bp.write_text(json.dumps(newb, indent=2, sort_keys=True) + "\n")
    print(f"wrote {bp}")
    return 0


def cmd_baseline_repair(args):
    """Reproduce committed runtime only; never absorb an uncommitted feature."""
    if args.paths:
        print("baseline-repair requires the complete repository scope", file=sys.stderr)
        return 2
    changed = changed_files("HEAD")
    protected = {
        path
        for path in changed
        if is_runtime(ROOT / path) or path == DEFAULT_EXCEPTIONS.relative_to(ROOT).as_posix()
    }
    if protected:
        print(
            json.dumps(
                {"error": "baseline_repair_requires_clean_runtime", "paths": sorted(protected)}
            )
        )
        return 2
    errors = validate_exceptions(load_exceptions())
    if errors:
        print(json.dumps({"error": "invalid_exceptions", "findings": errors}))
        return 2
    report = scan()
    baseline = baseline_from_report(report)
    path = Path(args.baseline)
    if not path.exists():
        print("baseline-repair requires an existing baseline", file=sys.stderr)
        return 2
    scope_errors = scope_policy_errors(load_json(path), baseline)
    if scope_errors:
        print(json.dumps({"error": "baseline_repair_scope_changed", "findings": scope_errors}))
        return 2
    path.write_text(json.dumps(baseline, indent=2, sort_keys=True) + "\n")
    print(f"repaired {path} from unchanged runtime at {source_commit()}")
    return 0


def cmd_baseline_verify(args):
    bp = Path(args.baseline)
    if not bp.exists():
        print(f"missing baseline {bp}", file=sys.stderr)
        return 2
    before = bp.read_text()
    r = scan(args.paths)
    candidate = json.dumps(baseline_from_report(r), indent=2, sort_keys=True) + "\n"

    def norm(s: str) -> dict[str, Any]:
        try:
            d = json.loads(s)
        except json.JSONDecodeError as exc:
            raise ValueError(
                f"invalid JSON in {bp}: {exc.msg} at line {exc.lineno} column {exc.colno}"
            ) from exc
        d.pop("generated_at", None)
        d.pop("source_commit", None)
        provenance = d.get("provenance")
        if isinstance(provenance, dict):
            provenance.pop("source_commit", None)
            provenance.pop("repo_root", None)
        engines = d.get("engines")
        if isinstance(engines, dict):
            for engine in engines.values():
                if isinstance(engine, dict):
                    engine.pop("runtime", None)
        return d

    try:
        ok = norm(before) == norm(candidate)
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    print(json.dumps({"baseline_reproducible_ignoring_timestamp_commit": ok}, sort_keys=True))
    return 0 if ok else 1


def cmd_validate_exceptions(args):
    errors = validate_exceptions(load_exceptions(Path(args.exceptions)))
    print(json.dumps({"errors": errors}, indent=2))
    return 2 if errors else 0


def main(argv=None) -> int:
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="cmd", required=True)

    def common(sp):
        sp.add_argument("--baseline", default=str(DEFAULT_BASELINE))
        sp.add_argument("paths", nargs="*")

    sp = sub.add_parser("report")
    common(sp)
    sp.add_argument("--json", default=str(DEFAULT_REPORT_JSON))
    sp.add_argument("--markdown", default=str(DEFAULT_REPORT_MD))
    sp.set_defaults(func=cmd_report)
    sp = sub.add_parser("check")
    common(sp)
    sp.set_defaults(func=cmd_check)
    sp = sub.add_parser("changed")
    common(sp)
    sp.add_argument("--base-ref", default="origin/main")
    sp.set_defaults(func=cmd_changed)
    sp = sub.add_parser("ratchet")
    common(sp)
    sp.add_argument("--base-ref", default="origin/main")
    sp.set_defaults(func=cmd_ratchet)
    sp = sub.add_parser("baseline")
    common(sp)
    sp.add_argument(
        "--allow-engine-migration",
        action="store_true",
        help="rewrite baseline after an explicit metrics-engine migration approval",
    )
    sp.set_defaults(func=cmd_baseline)
    sp = sub.add_parser("baseline-repair")
    common(sp)
    sp.set_defaults(func=cmd_baseline_repair)
    sp = sub.add_parser("baseline-verify")
    common(sp)
    sp.set_defaults(func=cmd_baseline_verify)
    sp = sub.add_parser("validate-exceptions")
    sp.add_argument("--exceptions", default=str(DEFAULT_EXCEPTIONS))
    sp.set_defaults(func=cmd_validate_exceptions)
    args = p.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
