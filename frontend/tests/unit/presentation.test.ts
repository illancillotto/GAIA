import { describe, expect, test } from "vitest";

import {
  errorMessageOr,
  formatDateTime,
  formatDuration,
  getPermissionLevel,
  optionalNumber,
  optionalNumberText,
  surfaceMqText,
} from "@/lib/presentation";

describe("formatDateTime", () => {
  test("returns em dash for empty values", () => {
    expect(formatDateTime(null)).toBe("—");
    expect(formatDateTime("")).toBe("—");
  });

  test("returns raw value when parsing fails", () => {
    expect(formatDateTime("not-a-date")).toBe("not-a-date");
  });

  test("formats valid ISO timestamps in Italian locale", () => {
    const formatted = formatDateTime("2026-05-16T14:30:00.000Z");
    expect(formatted).toMatch(/\d/);
    expect(formatted).not.toBe("—");
  });
});

describe("formatDuration", () => {
  test("returns em dash for null", () => {
    expect(formatDuration(null)).toBe("—");
  });

  test("formats sub-second durations in milliseconds", () => {
    expect(formatDuration(250)).toBe("250 ms");
    expect(formatDuration(999)).toBe("999 ms");
  });

  test("formats longer durations in seconds", () => {
    expect(formatDuration(1000)).toBe("1.0 s");
    expect(formatDuration(1530)).toBe("1.5 s");
  });
});

describe("getPermissionLevel", () => {
  test("maps permission flags to levels", () => {
    expect(getPermissionLevel({ is_denied: true, can_read: true, can_write: true })).toBe("deny");
    expect(getPermissionLevel({ is_denied: false, can_read: true, can_write: true })).toBe("rw");
    expect(getPermissionLevel({ is_denied: false, can_read: true, can_write: false })).toBe("read");
    expect(getPermissionLevel({ is_denied: false, can_read: false, can_write: false })).toBe("none");
  });
});

describe("errorMessageOr", () => {
  test("returns the message of Error instances, including empty messages and subclasses", () => {
    expect(errorMessageOr(new Error("boom"), "fallback")).toBe("boom");
    expect(errorMessageOr(new Error(""), "fallback")).toBe("");
    expect(errorMessageOr(new TypeError("type boom"), "fallback")).toBe("type boom");
  });

  test("returns the fallback for non-Error values", () => {
    expect(errorMessageOr("offline", "fallback")).toBe("fallback");
    expect(errorMessageOr({ message: "not an Error" }, "fallback")).toBe("fallback");
    expect(errorMessageOr(null, "fallback")).toBe("fallback");
    expect(errorMessageOr(undefined, "fallback")).toBe("fallback");
  });
});

describe("optionalNumber", () => {
  test.each([
    ["", null],
    ["0", 0],
    ["5", 5],
    ["12.5", 12.5],
    [" ", 0],
    ["abc", Number.NaN],
  ])("converts %j to %s", (value, expected) => {
    expect(optionalNumber(value)).toBe(expected);
  });
});

describe("optionalNumberText", () => {
  test.each([
    [0, "0"],
    [1234, "1234"],
    [12.5, "12.5"],
    [-3, "-3"],
    [Number.NaN, "NaN"],
    [null, null],
    [undefined, null],
  ])("formats %s as %s", (value, expected) => {
    expect(optionalNumberText(value)).toBe(expected);
  });
});

describe("surfaceMqText", () => {
  test.each([
    ["superficie catastale", { superficie_mq: 12.5, superficie_grafica_mq: 99 }, "12,5"],
    ["zero catastale non ricade sulla grafica", { superficie_mq: 0, superficie_grafica_mq: 99 }, "0"],
    ["null ricade sulla grafica", { superficie_mq: null, superficie_grafica_mq: 1234 }, "1234"],
    ["undefined ricade sulla grafica zero", { superficie_grafica_mq: 0 }, "0"],
    ["grandi numeri con separatore it-IT", { superficie_mq: 1234567.891 }, "1.234.567,891"],
    ["decimali arrotondati a 3 cifre", { superficie_mq: 0.12345 }, "0,123"],
    ["entrambe null", { superficie_mq: null, superficie_grafica_mq: null }, "-"],
    ["entrambe assenti", {}, "-"],
  ])("%s", (_name, parcel, expected) => {
    expect(surfaceMqText(parcel)).toBe(expected);
  });
});
