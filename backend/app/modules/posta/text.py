"""Text used for search: folding keeps length so a match can be shown in the original."""

import re
import unicodedata
from html.parser import HTMLParser

_BLOCKS = {"p", "div", "br", "tr", "li", "h1", "h2", "h3", "h4", "table", "blockquote"}
_HIDDEN = {"script", "style", "title"}


def clean(value: str) -> str:
    """Composed accents; no NUL or unpaired surrogates, which PostgreSQL refuses."""
    valid = value.replace("\x00", "").encode("utf-8", "replace").decode("utf-8")
    return unicodedata.normalize("NFC", valid)


def one_line(value: str) -> str:
    return " ".join(clean(value).split())


def _fold_char(char: str) -> str:
    base = unicodedata.normalize("NFKD", char)[0].lower()
    return base if len(base) == 1 else char


def fold(value: str) -> str:
    """Lower case without accents, one character out for each character in."""
    if value.isascii():
        return value.lower()
    return "".join(map(_fold_char, value)).replace("\u2019", "'")


def terms(query: str) -> list[str]:
    """Every word must be found; words between quotes stay together."""
    pairs = re.findall(r'"([^"]+)"|(\S+)', fold(one_line(query)))
    return [word for pair in pairs if (word := (pair[0] or pair[1]).strip('" '))][:12]


def snippet(value: str, words: list[str], width: int = 180) -> list[dict] | None:
    """Text around the first match, split into plain and highlighted pieces."""
    folded = fold(value)
    starts = [at for word in words if (at := folded.find(word)) >= 0]
    if not starts:
        return None
    begin = max(0, min(starts) - width // 3)
    end = min(len(value), begin + width)
    pattern = "|".join(re.escape(word) for word in sorted(words, key=len, reverse=True))
    pieces, cursor = [], begin
    for match in re.finditer(pattern, folded[begin:end]):
        at = begin + match.start()
        pieces += [(value[cursor:at], False), (value[at : begin + match.end()], True)]
        cursor = begin + match.end()
    pieces.append((value[cursor:end], False))
    return [{"text": text, "hit": hit} for text, hit in pieces if text]


class _HtmlText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts, self.hidden = [], 0

    def handle_starttag(self, tag, attrs):
        if tag in _HIDDEN:
            self.hidden += 1
        elif tag in _BLOCKS:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in _HIDDEN:
            self.hidden = max(0, self.hidden - 1)
        elif tag in _BLOCKS:
            self.parts.append("\n")

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data)


def html_to_text(html: str) -> str:
    parser = _HtmlText()
    parser.feed(html)
    parser.close()
    lines = (" ".join(line.split()) for line in "".join(parser.parts).splitlines())
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()
