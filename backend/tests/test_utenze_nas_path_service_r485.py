"""Characterization of the canonical NAS folder path for Utenze subjects (R485)."""

from __future__ import annotations

from types import SimpleNamespace

import pytest

from app.modules.utenze.services import nas_path_service
from app.modules.utenze.services.nas_path_service import canonical_subject_nas_folder_path


def _use_roots(
    monkeypatch: pytest.MonkeyPatch,
    *,
    utenze: str | None,
    anagrafica: str | None,
) -> None:
    monkeypatch.setattr(
        nas_path_service,
        "get_settings",
        lambda: SimpleNamespace(
            utenze_nas_archive_root=utenze, anagrafica_nas_archive_root=anagrafica
        ),
    )


@pytest.mark.parametrize(
    ("utenze", "anagrafica", "expected"),
    [
        ("/nas/utenze", "/nas/anagrafica", "/nas/utenze/R/Rossi Mario"),
        (None, "/nas/anagrafica", "/nas/anagrafica/R/Rossi Mario"),
        ("", "/nas/anagrafica", "/nas/anagrafica/R/Rossi Mario"),
        ("  /nas/utenze//  ", "/nas/anagrafica", "/nas/utenze/R/Rossi Mario"),
        ("/", "/nas/anagrafica", "/R/Rossi Mario"),
        ("   ", "/nas/anagrafica", None),
        (None, None, None),
        (None, "", None),
        ("", "  ", None),
    ],
)
def test_root_selection_and_trimming(
    monkeypatch: pytest.MonkeyPatch,
    utenze: str | None,
    anagrafica: str | None,
    expected: str | None,
) -> None:
    _use_roots(monkeypatch, utenze=utenze, anagrafica=anagrafica)

    assert (
        canonical_subject_nas_folder_path(source_name_raw="Rossi Mario", nas_folder_letter="r")
        == expected
    )


@pytest.mark.parametrize(
    ("letter", "expected"),
    [
        ("r", "/nas/R/Rossi"),
        ("  b  ", "/nas/B/Rossi"),
        ("à", "/nas/À/Rossi"),
        ("ж", "/nas/Ж/Rossi"),
        ("ß", None),
        (None, None),
        ("", None),
        ("   ", None),
        ("AB", None),
        ("1", None),
        ("_", None),
        ("/", None),
    ],
)
def test_letter_normalization(
    monkeypatch: pytest.MonkeyPatch,
    letter: str | None,
    expected: str | None,
) -> None:
    _use_roots(monkeypatch, utenze="/nas", anagrafica=None)

    assert (
        canonical_subject_nas_folder_path(source_name_raw="Rossi", nas_folder_letter=letter)
        == expected
    )


@pytest.mark.parametrize(
    ("slug", "expected"),
    [
        ("  Rossi Mario  ", "/nas/R/Rossi Mario"),
        ("Società Àgricola \u2013 Ünicode", "/nas/R/Società Àgricola \u2013 Ünicode"),
        ("...", "/nas/R/..."),
        (".hidden", "/nas/R/.hidden"),
        ("a:b*c?d", "/nas/R/a:b*c?d"),
        ("X" * 300, "/nas/R/" + "X" * 300),
        (None, None),
        ("", None),
        ("   ", None),
        (".", None),
        ("..", None),
        (" .. ", None),
        ("a/b", None),
        ("a\\b", None),
        ("/", None),
        ("\\", None),
    ],
)
def test_slug_validation(
    monkeypatch: pytest.MonkeyPatch,
    slug: str | None,
    expected: str | None,
) -> None:
    _use_roots(monkeypatch, utenze="/nas", anagrafica=None)

    # None is not in the annotation but callers may pass a nullable column value.
    result = canonical_subject_nas_folder_path(source_name_raw=slug, nas_folder_letter="R")  # type: ignore[arg-type]
    assert result == expected
