import { describe, expect, test } from "vitest";

import {
  REFRESH_MESSAGE_TONE_CLASSES,
  detailAnomalyAttributes,
  detailAnomalyTitle,
  hasDetectedCause,
  hasInazTechnicalAbsence,
  recordStatusLabel,
  syncJobBadgeVariant,
} from "@/app/presenze/giornaliere/selected-day-detail-model";
import type { PresenzeDailyRecord } from "@/types/api";

function record(overrides: Partial<PresenzeDailyRecord>): PresenzeDailyRecord {
  return {
    detail_status: null,
    stato: null,
    ordinary_minutes: null,
    absence_minutes: null,
    request_description: null,
    resolved_absence_cause: null,
    request_status: null,
    ...overrides,
  } as PresenzeDailyRecord;
}

describe("R168 selected-day detail model", () => {
  test("refresh message tone classes keep the original modal palette", () => {
    expect(REFRESH_MESSAGE_TONE_CLASSES).toEqual({
      success: "border-emerald-200 bg-emerald-50 text-emerald-800",
      info: "border-sky-200 bg-sky-50 text-sky-800",
      error: "border-red-200 bg-red-50 text-red-800",
    });
  });

  test.each([
    ["completed", "success"],
    ["failed", "danger"],
    ["queued", "warning"],
    ["running", "warning"],
    ["cancelled", "warning"],
    ["constructor", "warning"],
    ["", "warning"],
  ])("sync job %j badge variant is %s", (status, variant) => {
    expect(syncJobBadgeVariant(status)).toBe(variant);
  });

  test("status label prefers INAZ detail status, then stato, then the caller fallback", () => {
    expect(recordStatusLabel(record({ detail_status: "Dettaglio", stato: "Stato" }), "n/d")).toBe("Dettaglio");
    expect(recordStatusLabel(record({ detail_status: "", stato: "Stato" }), "n/d")).toBe("");
    expect(recordStatusLabel(record({ stato: "Stato" }), "n/d")).toBe("Stato");
    expect(recordStatusLabel(record({}), "n/d")).toBe("n/d");
    expect(recordStatusLabel(record({}), "—")).toBe("—");
  });

  test.each([
    [420, 60, true],
    [420, 0, false],
    [0, 60, false],
    [null, 60, false],
    [420, null, false],
    [null, null, false],
  ])("technical absence with ordinary %j and absence %j is %s", (ordinary, absence, expected) => {
    expect(hasInazTechnicalAbsence(record({ ordinary_minutes: ordinary, absence_minutes: absence }))).toBe(expected);
  });

  test("detected cause needs any request description, resolved cause or request status", () => {
    expect(hasDetectedCause(record({}))).toBe(false);
    expect(hasDetectedCause(record({ request_description: "" }))).toBe(false);
    expect(hasDetectedCause(record({ request_description: "Permesso" }))).toBe(true);
    expect(hasDetectedCause(record({ resolved_absence_cause: "FERIE" }))).toBe(true);
    expect(hasDetectedCause(record({ request_status: "Approvata" }))).toBe(true);
  });

  test("anomaly title follows the INAZ column precedence with a positional fallback", () => {
    expect(detailAnomalyTitle({ anomaliagiornata: "A", "Anomalia giornata": "B", col_1: "C" }, 0)).toBe("A");
    expect(detailAnomalyTitle({ "Anomalia giornata": "B", col_1: "C" }, 0)).toBe("B");
    expect(detailAnomalyTitle({ col_1: "C" }, 0)).toBe("C");
    expect(detailAnomalyTitle({ anomaliagiornata: "" }, 4)).toBe("");
    expect(detailAnomalyTitle({ other: "x" }, 2)).toBe("Anomalia 3");
  });

  test("anomaly attributes drop the title columns, keep order and show a dash for empty values", () => {
    expect(
      detailAnomalyAttributes({ Ora: "", anomaliagiornata: "A", Terminale: "T1", "Anomalia giornata": "B", col_1: "C", Nota: "n" }),
    ).toEqual([
      ["Ora", "—"],
      ["Terminale", "T1"],
      ["Nota", "n"],
    ]);
    expect(detailAnomalyAttributes({ anomaliagiornata: "A" })).toEqual([]);
  });
});
