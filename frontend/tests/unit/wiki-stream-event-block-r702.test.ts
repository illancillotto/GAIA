import { describe, expect, test } from "vitest";

import { parseWikiStreamEventBlock } from "@/features/wiki/useWikiChat";

type ParsedCase = {
  name: string;
  block: string;
  expected: ReturnType<typeof parseWikiStreamEventBlock>;
};

const parsedCases: ParsedCase[] = [
  { name: "empty block", block: "", expected: null },
  { name: "whitespace-only lines", block: "  \n\t\r\n   ", expected: null },
  { name: "comment only", block: ": keep-alive", expected: null },
  { name: "event without data", block: "event: delta", expected: null },
  { name: "id and retry only", block: "id: 7\nretry: 1000", expected: null },
  {
    name: "declared event with object data",
    block: 'event: delta\ndata: {"text":"ciao"}',
    expected: { event: "delta", data: { text: "ciao" } },
  },
  {
    name: "CRLF separators",
    block: 'event: meta\r\ndata: {"conversation_id":"c1"}\r\n',
    expected: { event: "meta", data: { conversation_id: "c1" } },
  },
  {
    name: "multiline data joined with newline",
    block: 'event: done\ndata: {"a":\ndata: 1}',
    expected: { event: "done", data: { a: 1 } },
  },
  {
    name: "comments, id, retry and unknown fields ignored",
    block: ': comment\nid: 3\nretry: 50\nfoo: bar\nevent: error\ndata: {"detail":"x"}',
    expected: { event: "error", data: { detail: "x" } },
  },
  {
    name: "last valid declared event wins",
    block: 'event: meta\nevent: done\ndata: {"k":1}',
    expected: { event: "done", data: { k: 1 } },
  },
  {
    name: "unknown declared event does not override a known one",
    block: 'event: delta\nevent: bogus\ndata: {"k":1}',
    expected: { event: "delta", data: { k: 1 } },
  },
  { name: "unknown declared event only", block: 'event: bogus\ndata: {"k":1}', expected: null },
  { name: "data without declared event", block: 'data: {"k":1}', expected: null },
  {
    name: "envelope payload wins over declared event",
    block: 'event: meta\ndata: {"event":"delta","data":{"text":"x"}}',
    expected: { event: "delta", data: { text: "x" } } as never,
  },
  {
    name: "envelope payload without declared event keeps extra fields",
    block: 'data: {"event":"error","data":{},"extra":true}',
    expected: { event: "error", data: {}, extra: true } as never,
  },
  {
    name: "envelope with unknown event falls back to declared event",
    block: 'event: done\ndata: {"event":"other","data":1}',
    expected: { event: "done", data: { event: "other", data: 1 } } as never,
  },
  {
    name: "envelope without data falls back to declared event",
    block: 'event: delta\ndata: {"event":"meta"}',
    expected: { event: "delta", data: { event: "meta" } } as never,
  },
  {
    name: "envelope without event key falls back to declared event",
    block: 'event: delta\ndata: {"data":1}',
    expected: { event: "delta", data: { data: 1 } } as never,
  },
  { name: "null payload with declared event", block: "event: delta\ndata: null", expected: { event: "delta", data: null } as never },
  { name: "null payload without declared event", block: "data: null", expected: null },
  { name: "string payload with declared event", block: 'event: meta\ndata: "event"', expected: { event: "meta", data: "event" } as never },
  { name: "numeric payload without declared event", block: "data: 42", expected: null },
  {
    name: "array payload with declared event",
    block: "event: done\ndata: [1,2]",
    expected: { event: "done", data: [1, 2] } as never,
  },
  {
    name: "indented fields are trimmed",
    block: '   event:   delta   \n   data:   {"t":1}   ',
    expected: { event: "delta", data: { t: 1 } },
  },
  {
    name: "field names are case sensitive",
    block: 'Event: delta\nDATA: {"t":1}\nevent: meta\ndata: {"t":2}',
    expected: { event: "meta", data: { t: 2 } },
  },
  {
    name: "event value is case sensitive",
    block: 'event: Delta\ndata: {"t":1}',
    expected: null,
  },
];

const throwingCases: Array<{ name: string; block: string }> = [
  { name: "invalid JSON with declared event", block: "event: delta\ndata: {nope" },
  { name: "invalid JSON without declared event", block: "data: nope" },
  { name: "empty data value", block: "event: delta\ndata:" },
  { name: "data split across lines with empty line removed", block: "event: delta\ndata: {\n\ndata: }x" },
];

describe("parseWikiStreamEventBlock (R702 characterization)", () => {
  test.each(parsedCases)("$name", ({ block, expected }) => {
    expect(parseWikiStreamEventBlock(block)).toEqual(expected);
  });

  test.each(throwingCases)("throws SyntaxError: $name", ({ block }) => {
    expect(() => parseWikiStreamEventBlock(block)).toThrow(SyntaxError);
  });

  test("returns the parsed envelope object itself", () => {
    const chunk = parseWikiStreamEventBlock('data: {"event":"meta","data":{"x":1}}');
    expect(chunk).toStrictEqual({ event: "meta", data: { x: 1 } });
  });
});
