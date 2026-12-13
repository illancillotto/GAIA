"""Conservative name comparison: a doubt goes to the review queue, never to a link."""

import re
import unicodedata

_IGNORED = {"EREDI", "DI", "DE"}


def _tokens(name: str) -> list[str]:
    text = unicodedata.normalize("NFKD", name.upper()).replace("'", "")
    plain = "".join(char for char in text if not unicodedata.combining(char))
    return [word for word in re.findall(r"[A-Z]+", plain) if len(word) > 1 and word not in _IGNORED]


def same_person(first: str | None, second: str | None) -> bool:
    left, right = _tokens(first or ""), _tokens(second or "")
    if not left or not right:
        return False
    common = len(set(left) & set(right))
    return common >= min(2, len(left), len(right)) or "".join(left) == "".join(right)
