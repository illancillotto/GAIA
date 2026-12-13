import { describe, expect, test } from "vitest";

import { parseNumeric } from "@/components/utenze/number-format";

describe("parseNumeric", () => {
  test("returns null for empty values", () => {
    expect(parseNumeric(null)).toBeNull();
    expect(parseNumeric("")).toBeNull();
    expect(parseNumeric("   ")).toBeNull();
    expect(parseNumeric(undefined)).toBeNull();
  });

  test("returns finite numbers unchanged", () => {
    expect(parseNumeric(12.5)).toBe(12.5);
    expect(parseNumeric(Number.NaN)).toBeNull();
    expect(parseNumeric(Number.POSITIVE_INFINITY)).toBeNull();
    expect(Object.is(parseNumeric(-0), -0)).toBe(true);
  });

  test("parses comma and dot decimal separators", () => {
    expect(parseNumeric("1.234,56")).toBe(1234.56);
    expect(parseNumeric("1,234.56")).toBe(1234.56);
    expect(parseNumeric("12,5")).toBe(12.5);
    expect(parseNumeric("12.5")).toBe(12.5);
  });

  test("keeps only the last separator kind as decimal mark", () => {
    expect(parseNumeric(" -1.234.567,8 ")).toBe(-1234567.8);
    expect(parseNumeric("+1,234,567.8")).toBe(1234567.8);
    expect(parseNumeric("1,234")).toBe(1.234);
    expect(parseNumeric("1.2,3,4")).toBeNull();
    expect(parseNumeric("1,2,3")).toBeNull();
    expect(parseNumeric(",5")).toBe(0.5);
    expect(parseNumeric("5.")).toBe(5);
    expect(parseNumeric("1 234")).toBeNull();
  });

  test("returns null for non-numeric strings", () => {
    expect(parseNumeric("abc")).toBeNull();
    expect(parseNumeric("Infinity")).toBeNull();
    expect(parseNumeric("1,5e3")).toBe(1500);
  });

  test.each([
    ["1.234", 1.234],
    ["1,234", 1.234],
    ["1.234.567,89", 1234567.89],
    ["1,234,567.89", 1234567.89],
    [",5", 0.5],
    [".5", 0.5],
    [" -1.234,56 ", -1234.56],
    ["1,,2", null],
    ["1.2.3", null],
    ["Infinity", null],
  ])("preserves separator and invalid-input semantics for %s", (input, expected) => {
    expect(parseNumeric(input)).toBe(expected);
  });
});
