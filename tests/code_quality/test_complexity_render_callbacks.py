"""K1214 (user decision 2026-11-07): a ``.map`` callback that became a render
callback passed as a JSX attribute (``renderItem={(item) => ...}``) is paired
with the exited baseline callback its content comes from, not with a guessed
one-line ``Program<anonymous>``. It is settled only when no primary metric
grows against that callback; real growth, wholly new render callbacks and
content of a callable that is still present keep failing."""

import pytest
import test_complexity_anonymous_assignment as k1171
import test_complexity_contracts as contracts

tool = contracts.tool

PAGE = "frontend/src/features/wiki/Panel.tsx"
NAME = "Program<anonymous>"
REASON = k1171.REASON
LINKED = "linked.map[0]<callback>"
SIMILAR = "similar.map[0]<callback>"


@pytest.fixture
def repository(tool, tmp_path, monkeypatch):
    return k1171.repository.__wrapped__(tool, tmp_path, monkeypatch)


def page(*rows):
    return (
        "export function Panel({ linked, similar }) {\n"
        "  return (\n"
        "    <div>\n" + "".join(rows) + "    </div>\n"
        "  );\n"
        "}\n"
    )


SAVE = "      <Button onClick={() => void save()} />\n"
RESET = "      <Button onClick={() => void reset()} />\n"
CLOSE = "      <Button onClick={() => void close()} />\n"
# R1210 reduced: two ``.map`` callbacks with an inline action each.
LINKED_MAP = (
    "      {linked.map((item) => (\n"
    '        <div key={item.id} className="rounded border p-2">\n'
    '          <span className="linked-title">{item.title}</span>\n'
    "          {item.canonical ? <b>canonico</b> : null}\n"
    "          <Button onClick={() => void unlink(item.id)} />\n"
    "        </div>\n"
    "      ))}\n"
)
SIMILAR_MAP = (
    "      {similar.map((item) => (\n"
    '        <div key={item.id} className="rounded border p-2">\n'
    '          <span className="similar-score">{item.score}% match</span>\n'
    "          {item.reason ? <i>{item.reason}</i> : null}\n"
    "          <Button onClick={() => void mark(item.id)} />\n"
    "        </div>\n"
    "      ))}\n"
)
# The rows become render callbacks of a shared list; two buttons go, so no
# slot is free for a new callable.
LINKED_RENDER = (
    "      <AsyncList\n"
    "        items={linked}\n"
    "        renderItem={(item) => (\n"
    "          <Card key={item.id}>\n"
    '          <span className="linked-title">{item.title}</span>\n'
    "            <Button onClick={() => void unlink(item.id)} />\n"
    "          </Card>\n"
    "        )}\n"
    "      />\n"
)
SIMILAR_RENDER = (
    "      <AsyncList\n"
    "        items={similar}\n"
    "        renderItem={(item) => (\n"
    "          <Card key={item.id}>\n"
    '          <span className="similar-score">{item.score}% match</span>\n'
    "            <Button onClick={() => void mark(item.id)} />\n"
    "          </Card>\n"
    "        )}\n"
    "      />\n"
)
FILLER = "      <hr />\n" * 12
BASE = page(LINKED_MAP, SIMILAR_MAP, SAVE, RESET, CLOSE)
MOVED = page(LINKED_RENDER, SIMILAR_RENDER, SAVE)
# One list next to two handlers: the shape of the R1210 false positive.
SINGLE = page(LINKED_MAP, SAVE, RESET, FILLER)
SINGLE_MOVED = page(LINKED_RENDER, SAVE)


def summary(findings):
    return k1171.summary(findings)


def settled(tolerated):
    return [entry for entry in tolerated if entry["reason"] == REASON]


def line_of(text, fragment):
    return next(n for n, row in enumerate(text.splitlines(), 1) if fragment in row)


def test_render_callbacks_take_their_exited_map_callbacks(tool, repository):
    tolerated = []
    code, findings, _, _ = repository({PAGE: BASE}, {PAGE: MOVED}, tolerated=tolerated)
    assert (code, findings) == (0, [])
    [evidence] = settled(tolerated)
    linked, similar = [n for n, row in enumerate(MOVED.splitlines(), 1) if "renderItem" in row]
    assert evidence["exits"] == [
        [linked, line_of(BASE, "linked.map"), LINKED],
        [similar, line_of(BASE, "similar.map"), SIMILAR],
    ]
    assert [linked, line_of(BASE, "linked.map")] in evidence["assignment"]
    assert evidence["new_allowed"] == 0


def test_without_exits_the_identity_tie_stays_a_refusal(tool, repository, monkeypatch):
    monkeypatch.setattr(tool, "exit_options", lambda *arguments: None)
    code, findings, _, _ = repository({PAGE: BASE}, {PAGE: MOVED})
    assert code == 2
    assert [f["reason"] for f in findings] == ["ambiguous_identity"]


@pytest.mark.parametrize("exits", [True, False])
def test_render_callback_replacing_a_guessed_handler(tool, repository, monkeypatch, exits):
    # R1210: the matcher guessed a one-line handler as the owner of the
    # render callback (loc 1 -> 6, params 0 -> 1); its owner is the map
    # callback whose lines it carries, and nothing grows against it.
    if not exits:
        monkeypatch.setattr(tool, "exit_options", lambda *arguments: None)
    tolerated = []
    code, findings, _, _ = repository({PAGE: SINGLE}, {PAGE: SINGLE_MOVED}, tolerated=tolerated)
    if exits:
        assert (code, findings) == (0, [])
        [evidence] = settled(tolerated)
        assert evidence["exits"] == [
            [line_of(SINGLE_MOVED, "renderItem"), line_of(SINGLE, "linked.map"), LINKED]
        ]
    else:
        assert code == 1
        assert summary(findings) == [
            ("legacy_metric_regression", NAME, "loc", 1, 6),
            ("legacy_metric_regression", NAME, "params", 0, 1),
        ]
        assert settled(tolerated) == []


GROWN = {
    # The render callback gains a decision the map callback never had.
    "cyclomatic": LINKED_RENDER.replace(
        "          <Card key={item.id}>\n",
        "          <Card key={item.id}>\n"
        "            {item.canonical ? <b>canonico</b> : null}\n"
        "            {item.locked ? <b>bloccato</b> : null}\n",
    ),
    # It grows beyond the lines of the map callback.
    "loc": LINKED_RENDER.replace(
        "          </Card>\n", "            <hr />\n" * 3 + "          </Card>\n"
    ),
    # It takes one parameter more than the map callback.
    "params": LINKED_RENDER.replace("(item) => (", "(item, index) => ("),
}


@pytest.mark.parametrize("fixture", ["two_lists", "one_list"])
@pytest.mark.parametrize("metric", sorted(GROWN))
def test_real_growth_of_a_render_callback_keeps_failing(tool, repository, metric, fixture):
    base, current = (
        (BASE, page(GROWN[metric], SIMILAR_RENDER, SAVE))
        if fixture == "two_lists"
        else (SINGLE, page(GROWN[metric], SAVE))
    )
    tolerated = []
    code, findings, _, _ = repository({PAGE: base}, {PAGE: current}, tolerated=tolerated)
    assert code != 0
    assert all(entry["exits"] == [] for entry in settled(tolerated))
    if metric == "params" and fixture == "one_list":
        assert ("legacy_metric_regression", NAME, "params", 0, 2) in summary(findings)


def test_wholly_new_render_callback_is_not_an_exit(tool, repository):
    # The map callback is deleted without a trace; an unrelated render
    # callback shares none of its lines and finds no free slot.
    unrelated = (
        "      <AsyncList\n"
        "        items={linked}\n"
        "        renderItem={(entry) => (\n"
        "          <Row entry={entry} />\n"
        "        )}\n"
        "      />\n"
    )
    tolerated = []
    code, findings, _, _ = repository(
        {PAGE: SINGLE}, {PAGE: page(unrelated, SAVE)}, tolerated=tolerated
    )
    assert code == 1
    assert summary(findings) == [
        ("legacy_metric_regression", NAME, "loc", 1, 3),
        ("legacy_metric_regression", NAME, "params", 0, 1),
    ]
    assert settled(tolerated) == []


def test_content_of_a_callable_still_present_is_not_an_exit(tool, repository):
    # The map callback stays in place: a render callback copying its lines
    # cannot take its budget.
    copy = LINKED_RENDER.replace(
        "            <Button onClick={() => void unlink(item.id)} />\n", ""
    )
    tolerated = []
    code, findings, _, _ = repository(
        {PAGE: SINGLE}, {PAGE: page(LINKED_MAP, copy)}, tolerated=tolerated
    )
    assert code == 1
    assert summary(findings) == [
        ("legacy_metric_regression", NAME, "loc", 1, 5),
        ("legacy_metric_regression", NAME, "params", 0, 1),
    ]
    assert settled(tolerated) == []


def test_one_exited_callback_lends_its_budget_once(tool, repository):
    # Two render callbacks carry distinctive lines of the same exited
    # callback: only one of them may descend from it.
    twin = (
        "      <AsyncList\n"
        "        items={pinned}\n"
        "        renderItem={(item) => (\n"
        "          <Card key={item.id}>\n"
        "          {item.canonical ? <b>canonico</b> : null}\n"
        "          </Card>\n"
        "        )}\n"
        "      />\n"
    )
    tolerated = []
    code, findings, _, _ = repository(
        {PAGE: SINGLE}, {PAGE: page(LINKED_RENDER, twin)}, tolerated=tolerated
    )
    assert code == 1
    assert ("legacy_metric_regression", NAME, "params", 0, 1) in summary(findings)
    assert settled(tolerated) == []


def anonymous(line, end, name=NAME, fingerprint="f", **metrics):
    values = dict.fromkeys(("cyclomatic", "cognitive", "loc", "nesting", "params"), 1)
    values.update(metrics)
    return {
        "path": PAGE,
        "name": name,
        "line": line,
        "end_line": end,
        "fingerprint": fingerprint,
        "violations": [],
        **values,
    }


def test_exit_options_require_a_free_unclaimed_unanchored_origin(tool):
    before = ["a", "moved", "b", "own", "shared"]
    after = ["moved", "own", "shared", "x"]
    current = anonymous(1, 3)
    neighbour = anonymous(4, 4, fingerprint="n")
    exited = anonymous(1, 2, name=LINKED, fingerprint="m", loc=5)
    kept_name = anonymous(1, 2, name="kept<callback>", fingerprint="k", loc=5)
    twin = anonymous(1, 2, name="twin<callback>", fingerprint="n", loc=5)
    small = anonymous(1, 2, name="small<callback>", fingerprint="s", loc=0)
    claimed = anonymous(1, 2, name="claimed<callback>", fingerprint="c", loc=5)
    named = anonymous(1, 2, name="Panel", fingerprint="p", loc=5)
    old_calls = [exited, kept_name, twin, small, claimed, named]
    new_calls = [current, neighbour, anonymous(4, 4, name="kept<callback>", fingerprint="z")]

    def options(old_open, occurrences):
        allowed = [[None], []]
        calls = ([current, neighbour], old_open, old_calls, new_calls)
        context = {"exits": {id(claimed)}}
        tool.exit_options(allowed, calls, ({}, before, after, occurrences), context)
        return allowed

    occurrences = {"moved": 1, "own": 1, "shared": 1, "x": 1}
    # Only the exited callback qualifies, tried before the option of being new;
    # the neighbour shares no line with it.
    assert options([], occurrences) == [[exited, None], []]
    # A same-name anchor keeps the current callable measured against it.
    anchor = anonymous(4, 4, fingerprint="o")
    assert options([anchor], occurrences) == [[None], []]
    # A line shared with an unrelated callable is not distinctive.
    after[0] = "x"
    assert options([], occurrences) == [[None], []]


def test_claimed_exits_are_recorded_once(tool):
    current, other = anonymous(3, 5), anonymous(7, 7)
    exited, same = anonymous(10, 20, name=LINKED), anonymous(30, 30)
    context = {"exits": set()}
    evidence = tool.claimed_exits([current, other, anonymous(9, 9)], [exited, same, None], context)
    assert evidence == [[3, 10, LINKED]]
    assert context["exits"] == {id(exited)}
