import json
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]


@pytest.mark.parametrize("inherited", [None, "", "/caller/one:/caller/two with spaces"])
def test_worker_target_resolves_root_namespace_and_preserves_inherited_paths(tmp_path, inherited):
    root, result, records = run_target(tmp_path, inherited, 0)
    assert result.returncode == 0, result.stdout + result.stderr
    assert len(records) == 6
    worker = root / "modules/elaborazioni/worker"
    expected = [str(root / "backend"), str(worker), str(root)]
    if inherited:
        expected += inherited.split(":")
    assert all(record["pythonpath"] == expected for record in records)
    runs = [record for record in records if record["arguments"][2] == "run"]
    assert len(runs) == 2
    assert [record["arguments"][-1] for record in runs] == [
        "tests/test_alpha.py",
        "tests/test_zeta.py",
    ]
    assert all(record["cwd"] == str(worker) for record in runs)
    assert all(record["namespace_marker"] == "root script" for record in runs)
    assert all(record["backend_marker"] == "backend app" for record in runs)
    assert all(record["worker_marker"] == "worker module" for record in runs)
    assert all("--branch" in record["arguments"] for record in runs)
    assert all("--parallel-mode" in record["arguments"] for record in runs)
    assert all(f"--source={worker}" in record["arguments"] for record in runs)
    assert all(f"--omit={worker}/tests/*" in record["arguments"] for record in runs)
    assert all(not Path(record["coverage_file"]).parent.exists() for record in records)
    assert [record["arguments"][2] for record in records] == [
        "run",
        "run",
        "combine",
        "json",
        "xml",
        "report",
    ]


def test_worker_target_keeps_failure_and_cleans_owned_temporary_directory(tmp_path):
    _, result, records = run_target(tmp_path, None, 7)
    assert result.returncode != 0
    assert len(records) == 1
    assert records[0]["arguments"][2] == "run"
    assert "Error 7" in result.stderr
    assert not Path(records[0]["coverage_file"]).parent.exists()


def test_worker_target_cannot_be_redirected_by_study_environment(tmp_path, monkeypatch):
    monkeypatch.setenv("WORKER_STUDY_MAKEFILE", str(tmp_path / "not-the-project-makefile"))
    _, result, records = run_target(tmp_path, None, 0)
    assert result.returncode == 0, result.stdout + result.stderr
    assert len(records) == 6


def run_target(tmp_path, inherited, worker_exit):
    root = tmp_path / "private fixture with spaces"
    root.mkdir()
    shutil.copyfile(ROOT / "Makefile", root / "Makefile")
    worker = root / "modules/elaborazioni/worker"
    (worker / "tests").mkdir(parents=True)
    (worker / "tests/test_zeta.py").write_text("")
    (worker / "tests/test_alpha.py").write_text("")
    (worker / "tests/other.py").write_text("")
    (worker / "tests/nested").mkdir()
    (worker / "tests/nested/test_ignored.py").write_text("")
    (root / "scripts").mkdir()
    (root / "scripts/worker_make_probe.py").write_text('VALUE = "root script"\n')
    (root / "backend/scripts").mkdir(parents=True)
    (root / "backend/app").mkdir()
    (root / "backend/app/__init__.py").write_text('VALUE = "backend app"\n')
    (worker / "worker_make_probe.py").write_text('VALUE = "worker module"\n')
    interpreter = tmp_path / "private-interpreter"
    interpreter.write_text(
        f"#!{sys.executable}\n"
        "import json, os, sys\n"
        "from pathlib import Path\n"
        "record = {'arguments': sys.argv[1:], 'cwd': os.getcwd(), "
        "'pythonpath': os.environ['PYTHONPATH'].split(os.pathsep), "
        "'coverage_file': os.environ['COVERAGE_FILE']}\n"
        "if sys.argv[3] == 'run':\n"
        "    try:\n"
        "        from scripts.worker_make_probe import VALUE as namespace_marker\n"
        "        from app import VALUE as backend_marker\n"
        "        from worker_make_probe import VALUE as worker_marker\n"
        "    except ImportError as error:\n"
        "        record['import_error'] = str(error)\n"
        "    else:\n"
        "        record.update(namespace_marker=namespace_marker, "
        "backend_marker=backend_marker, worker_marker=worker_marker)\n"
        "with Path(os.environ['WORKER_STUDY_RECORD']).open('a') as output:\n"
        "    output.write(json.dumps(record) + '\\n')\n"
        "if 'import_error' in record:\n"
        "    raise SystemExit(19)\n"
        "if sys.argv[3] == 'run':\n"
        "    raise SystemExit(int(os.environ['WORKER_STUDY_EXIT']))\n"
    )
    interpreter.chmod(0o700)
    record_path = tmp_path / "records.jsonl"
    environment = {
        "PATH": "/usr/bin:/bin",
        "HOME": str(tmp_path),
        "LANG": "C.UTF-8",
        "PYTHONDONTWRITEBYTECODE": "1",
        "WORKER_STUDY_RECORD": str(record_path),
        "WORKER_STUDY_EXIT": str(worker_exit),
    }
    if inherited is not None:
        environment["PYTHONPATH"] = inherited
    result = subprocess.run(
        ["/usr/bin/make", "--no-print-directory", "test-worker", f"WORKER_PYTHON={interpreter}"],
        cwd=root,
        env=environment,
        capture_output=True,
        text=True,
        timeout=10,
    )
    records = [json.loads(line) for line in record_path.read_text().splitlines()]
    return root, result, records
