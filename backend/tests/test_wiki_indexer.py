"""
Test dell'indicizzatore Wiki: logica Python pura, nessun DB, nessuna API esterna.
Copre: _split_by_heading, _split_code_content, _sub_chunk, _find_docs, index_documents.
"""

from __future__ import annotations

import logging
import runpy
import tempfile
from pathlib import Path
from unittest.mock import MagicMock

import pytest

from app.modules.wiki.services import indexer
from app.modules.wiki.services.indexer import (
    MAX_CHUNK_CHARS,
    OVERLAP_CHARS,
    _find_docs,
    _split_by_heading,
    _split_code_content,
    _sub_chunk,
)

# ── _split_by_heading ─────────────────────────────────────────────────────────

def test_split_no_heading_returns_single_chunk() -> None:
    content = "Testo senza heading.\nSeconda riga."
    chunks = _split_by_heading(content)
    assert len(chunks) == 1
    assert chunks[0]["section_title"] is None
    assert "Testo senza heading" in chunks[0]["content"]


def test_split_single_heading() -> None:
    content = "## Titolo\nContenuto sezione."
    chunks = _split_by_heading(content)
    assert len(chunks) == 1
    assert chunks[0]["section_title"] == "Titolo"
    assert "Contenuto sezione" in chunks[0]["content"]


def test_split_multiple_headings() -> None:
    content = "## Prima sezione\nContenuto A.\n\n## Seconda sezione\nContenuto B."
    chunks = _split_by_heading(content)
    assert len(chunks) == 2
    assert chunks[0]["section_title"] == "Prima sezione"
    assert chunks[1]["section_title"] == "Seconda sezione"
    assert "Contenuto A" in chunks[0]["content"]
    assert "Contenuto B" in chunks[1]["content"]


def test_split_preamble_before_first_heading() -> None:
    content = "Introduzione.\n\n## Sezione\nContenuto."
    chunks = _split_by_heading(content)
    assert len(chunks) == 2
    assert chunks[0]["section_title"] is None
    assert "Introduzione" in chunks[0]["content"]
    assert chunks[1]["section_title"] == "Sezione"


def test_split_h1_and_h3_headings() -> None:
    content = "# Top\nIntro.\n\n### Sub\nDettagli."
    chunks = _split_by_heading(content)
    assert len(chunks) == 2
    assert chunks[0]["section_title"] == "Top"
    assert chunks[1]["section_title"] == "Sub"


def test_split_empty_section_is_skipped() -> None:
    content = "## Sezione A\n\n## Sezione B\nContenuto B."
    chunks = _split_by_heading(content)
    # Sezione A vuota deve essere saltata
    assert all(c["section_title"] != "Sezione A" for c in chunks)
    assert any(c["section_title"] == "Sezione B" for c in chunks)


def test_split_empty_content_returns_empty() -> None:
    chunks = _split_by_heading("")
    assert chunks == [] or all(c["content"] == "" for c in chunks)


# ── _sub_chunk ────────────────────────────────────────────────────────────────

def test_sub_chunk_small_content_unchanged() -> None:
    raw = [{"section_title": "A", "content": "Breve."}]
    result = _sub_chunk(raw)
    assert len(result) == 1
    assert result[0]["content"] == "Breve."


def test_sub_chunk_large_content_splits() -> None:
    long_text = "Paragrafo.\n\n" * (MAX_CHUNK_CHARS // 12 + 5)
    raw = [{"section_title": "Lunga", "content": long_text}]
    result = _sub_chunk(raw)
    assert len(result) > 1
    for chunk in result:
        assert len(chunk["content"]) <= MAX_CHUNK_CHARS + OVERLAP_CHARS + 50


def test_sub_chunk_preserves_section_title() -> None:
    long_text = "Parola.\n\n" * (MAX_CHUNK_CHARS // 9 + 10)
    raw = [{"section_title": "Titolo", "content": long_text}]
    result = _sub_chunk(raw)
    assert all(c["section_title"] == "Titolo" for c in result)


def test_sub_chunk_multiple_inputs_preserved() -> None:
    raw = [
        {"section_title": "A", "content": "Breve A."},
        {"section_title": "B", "content": "Breve B."},
    ]
    result = _sub_chunk(raw)
    assert len(result) == 2


def test_split_code_content_breaks_on_symbols() -> None:
    content = "def first():\n    return 1\n\n\ndef second():\n    return 2\n"
    result = _split_code_content(content)
    assert len(result) == 2
    assert result[0]["section_title"] == "def first():"
    assert "return 1" in result[0]["content"]
    assert result[1]["section_title"] == "def second():"


@pytest.mark.parametrize("content", ["", "\n", "   \n\t\n"])
def test_split_code_content_blank_input_has_no_chunks(content: str) -> None:
    assert _split_code_content(content) == []


def test_split_code_content_preamble_keeps_no_title_until_symbol() -> None:
    content = "import os\n\n  export const Foo = 1;\nfoo()\n"
    assert _split_code_content(content) == [
        {"section_title": None, "content": "import os"},
        {"section_title": "export const Foo = 1;", "content": "export const Foo = 1;\nfoo()"},
    ]


def test_split_code_content_symbol_first_and_title_truncated() -> None:
    title_line = "class " + "X" * 200 + ":"
    content = f"{title_line}\n    pass\nasync def go():\n    pass"
    assert _split_code_content(content) == [
        {"section_title": title_line[:120], "content": f"{title_line}\n    pass"},
        {"section_title": "async def go():", "content": "async def go():\n    pass"},
    ]


def test_split_code_content_size_flush_resets_title() -> None:
    filler = "x" * 99
    lines = ["def big():"] + [filler] * 25
    result = _split_code_content("\n".join(lines))
    assert [chunk["section_title"] for chunk in result] == ["def big():", None]
    assert result[0]["content"] == "\n".join(lines[:21])
    assert result[1]["content"] == "\n".join(lines[21:])


def test_split_code_content_symbol_right_after_size_flush() -> None:
    lines = ["y" * 1999, "function after() {", "}"]
    assert _split_code_content("\n".join(lines)) == [
        {"section_title": None, "content": lines[0]},
        {"section_title": "function after() {", "content": "function after() {\n}"},
    ]


# ── _find_docs ────────────────────────────────────────────────────────────────

def test_find_docs_finds_md_files() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        (root / "docs").mkdir(parents=True)
        (root / "docs" / "README.md").write_text("# Readme")
        (root / "docs" / "NOTES.md").write_text("# Notes")
        (root / "backend" / "app").mkdir(parents=True)
        (root / "backend" / "app" / "script.py").write_text("# python")

        docs = _find_docs(root)
        names = [str(d.relative_to(root)) for d in docs]
        assert "docs/README.md" in names
        assert "docs/NOTES.md" in names
        assert "backend/app/script.py" in names


def test_find_docs_excludes_node_modules() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        nm = root / "node_modules" / "pkg"
        nm.mkdir(parents=True)
        (nm / "README.md").write_text("pkg readme")
        (root / "docs").mkdir(parents=True)
        (root / "docs" / "TOP.md").write_text("top")

        docs = _find_docs(root)
        names = [str(d.relative_to(root)) for d in docs]
        assert "README.md" not in names
        assert "docs/TOP.md" in names


def test_find_docs_recurses_domain_docs() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        dd = root / "domain-docs" / "catasto"
        dd.mkdir(parents=True)
        (dd / "PRD.md").write_text("# Catasto PRD")

        docs = _find_docs(root)
        names = [d.name for d in docs]
        assert "PRD.md" in names


def test_find_docs_no_files_returns_empty() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        docs = _find_docs(Path(tmp))
        assert docs == []


def test_find_docs_skips_excluded_parts_and_directories(tmp_path: Path) -> None:
    (tmp_path / "docs" / "node_modules").mkdir(parents=True)
    (tmp_path / "docs" / "node_modules" / "HIDDEN.md").write_text("hidden")
    (tmp_path / "docs" / "folder.md").mkdir()
    (tmp_path / "docs" / "KEEP.md").write_text("keep")

    assert _find_docs(tmp_path) == [tmp_path / "docs" / "KEEP.md"]


def test_sub_chunk_drops_blank_oversized_tail() -> None:
    assert _sub_chunk([{"section_title": "T", "content": " " * (MAX_CHUNK_CHARS + 1)}]) == []


# ── index_documents ───────────────────────────────────────────────────────────


def test_index_documents_routes_files_and_skips_unreadable_or_empty(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    (tmp_path / "docs").mkdir()
    (tmp_path / "docs" / "GUIDE.md").write_text("# Titolo\nCorpo guida")
    (tmp_path / "docs" / "BROKEN.md").write_text("ignored")
    (tmp_path / "backend" / "app").mkdir(parents=True)
    (tmp_path / "backend" / "app" / "mod.py").write_text("def run():\n    return 1\n")
    (tmp_path / "backend" / "app" / "empty.py").write_text("  \n\t\n")
    monkeypatch.setattr(indexer, "DOCS_ROOT", tmp_path)
    original_read_text = Path.read_text

    def read_text(path: Path, *args, **kwargs) -> str:
        if path.name == "BROKEN.md":
            raise OSError("unreadable")
        return original_read_text(path, *args, **kwargs)

    monkeypatch.setattr(Path, "read_text", read_text)
    db = MagicMock()

    result = indexer.index_documents(db, force=True)

    assert result == {"indexed_files": ["backend/app/mod.py", "docs/GUIDE.md"], "total_chunks": 2}
    added = [call.args[0] for call in db.add.call_args_list]
    assert [
        (c.source_file, c.section_title, c.content, c.chunk_index, c.token_count) for c in added
    ] == [
        ("backend/app/mod.py", "def run():", "def run():\n    return 1", 0, 5),
        ("docs/GUIDE.md", "Titolo", "Corpo guida", 0, 2),
    ]
    assert db.execute.call_count == 2
    assert db.commit.call_count == 1 + 2 * 3


def test_index_documents_without_force_keeps_existing_rows(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(indexer, "DOCS_ROOT", tmp_path)
    db = MagicMock()

    assert indexer.index_documents(db) == {"indexed_files": [], "total_chunks": 0}
    db.query.assert_not_called()
    db.commit.assert_not_called()


def test_indexer_module_entrypoint_indexes_and_closes_session(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    db = MagicMock()
    monkeypatch.setenv("WIKI_DOCS_ROOT", str(tmp_path))
    monkeypatch.setattr("app.core.database.SessionLocal", lambda: db)
    monkeypatch.setattr(logging, "basicConfig", lambda **kwargs: None)

    runpy.run_module("app.modules.wiki.services.indexer", run_name="__main__")

    assert capsys.readouterr().out == "Indicizzati 0 file, 0 chunk totali.\n"
    db.close.assert_called_once_with()
