import { describe, expect, test } from "vitest";

import { effectiveExtraMinutes } from "@/lib/presenze-extra-minutes";
import type { PresenzeDailyRecord } from "@/types/api";

type ExtraFields = Pick<
  PresenzeDailyRecord,
  "effective_extra_minutes" | "effective_straordinario_minutes" | "straordinario_minutes" | "effective_mpe_minutes" | "mpe_minutes"
>;

function record(fields: Partial<Record<keyof ExtraFields, number | null | undefined>>): PresenzeDailyRecord {
  return fields as unknown as PresenzeDailyRecord;
}

describe("effectiveExtraMinutes", () => {
  test.each([
    { name: "effective_extra wins over every other field", fields: { effective_extra_minutes: 90, effective_straordinario_minutes: 10, straordinario_minutes: 20, effective_mpe_minutes: 30, mpe_minutes: 40 }, expected: 90 },
    { name: "effective_extra 0 is kept (no fallback on zero)", fields: { effective_extra_minutes: 0, effective_straordinario_minutes: 10, effective_mpe_minutes: 30 }, expected: 0 },
    { name: "null effective_extra sums effective components", fields: { effective_extra_minutes: null, effective_straordinario_minutes: 10, straordinario_minutes: 20, effective_mpe_minutes: 30, mpe_minutes: 40 }, expected: 40 },
    { name: "undefined effective_extra sums effective components", fields: { effective_straordinario_minutes: 15, effective_mpe_minutes: 5 }, expected: 20 },
    { name: "effective components at 0 do not fall back to raw ones", fields: { effective_extra_minutes: null, effective_straordinario_minutes: 0, straordinario_minutes: 20, effective_mpe_minutes: 0, mpe_minutes: 40 }, expected: 0 },
    { name: "null effective components fall back to raw ones", fields: { effective_extra_minutes: null, effective_straordinario_minutes: null, straordinario_minutes: 20, effective_mpe_minutes: null, mpe_minutes: 40 }, expected: 60 },
    { name: "undefined effective components fall back to raw ones", fields: { straordinario_minutes: 25, mpe_minutes: 35 }, expected: 60 },
    { name: "mixed: effective straordinario with raw mpe", fields: { effective_straordinario_minutes: 12, straordinario_minutes: 99, mpe_minutes: 8 }, expected: 20 },
    { name: "mixed: raw straordinario with effective mpe", fields: { straordinario_minutes: 7, effective_mpe_minutes: 3, mpe_minutes: 99 }, expected: 10 },
    { name: "all null yields 0", fields: { effective_extra_minutes: null, effective_straordinario_minutes: null, straordinario_minutes: null, effective_mpe_minutes: null, mpe_minutes: null }, expected: 0 },
    { name: "all missing yields 0", fields: {}, expected: 0 },
  ])("$name", ({ fields, expected }) => {
    expect(effectiveExtraMinutes(record(fields))).toBe(expected);
  });
});
