import { describe, expect, test } from "vitest";

import {
  ANOMALY_PANEL_FILTER_ACTIVE_CLASSES,
  ANOMALY_PANEL_FILTER_DESCRIPTIONS,
  ANOMALY_PANEL_FILTER_LABELS,
  ANOMALY_PANEL_GROUPING_LABELS,
  anomalyPanelFilterCount,
  filterAnomalyPanelRecords,
  pickFirstAnomalyPanelRecord,
} from "@/app/presenze/giornaliere/anomaly-panel-model";
import type { MonthAnomalyRecord } from "@/app/presenze/giornaliere/anomaly-panel-model";
import type { PresenzeDailyRecord } from "@/types/api";

function item(id: string, kind: MonthAnomalyRecord["kind"]): MonthAnomalyRecord {
  return { record: { id } as PresenzeDailyRecord, kind, reason: `reason-${id}` };
}

describe("anomaly panel toolbar model (R174)", () => {
  test("keeps the filter and grouping copy verbatim", () => {
    expect(ANOMALY_PANEL_FILTER_LABELS).toEqual({ all: "Tutte", anomaly: "Correggere subito", analysis: "Da verificare" });
    expect(ANOMALY_PANEL_FILTER_DESCRIPTIONS).toEqual({
      all: "Vista completa",
      anomaly: "Mostra solo le giornate bloccanti",
      analysis: "Mostra solo i casi da verificare",
    });
    expect(ANOMALY_PANEL_FILTER_ACTIVE_CLASSES).toEqual({
      all: "bg-slate-900 text-white",
      anomaly: "bg-red-700 text-white",
      analysis: "bg-amber-600 text-white",
    });
    expect(ANOMALY_PANEL_GROUPING_LABELS).toEqual({ day: "Giorno", collaborator: "Collaboratore" });
  });

  test("counts each filter option from the month total and the kind counts", () => {
    const counts = { anomaly: 2, analysis: 5 };
    expect(anomalyPanelFilterCount("all", 9, counts)).toBe(9);
    expect(anomalyPanelFilterCount("anomaly", 9, counts)).toBe(2);
    expect(anomalyPanelFilterCount("analysis", 9, counts)).toBe(5);
  });

  test("filters panel records by kind preserving order and identity", () => {
    const items = [item("a", "analysis"), item("b", "anomaly"), item("c", "analysis"), item("d", "anomaly")];
    const all = filterAnomalyPanelRecords(items, "all");
    expect(all).toEqual(items);
    expect(all).not.toBe(items);
    expect(filterAnomalyPanelRecords(items, "anomaly").map((entry) => entry.record.id)).toEqual(["b", "d"]);
    expect(filterAnomalyPanelRecords(items, "analysis").map((entry) => entry.record.id)).toEqual(["a", "c"]);
    expect(filterAnomalyPanelRecords(items, "analysis")[0]).toBe(items[0]);
    expect(filterAnomalyPanelRecords([], "anomaly")).toEqual([]);
  });

  test("picks the first blocking record, else the first record, else null", () => {
    const analysis = item("a", "analysis");
    const blocking = item("b", "anomaly");
    expect(pickFirstAnomalyPanelRecord([analysis, blocking, item("c", "anomaly")])).toBe(blocking);
    expect(pickFirstAnomalyPanelRecord([analysis, item("d", "analysis")])).toBe(analysis);
    expect(pickFirstAnomalyPanelRecord([])).toBeNull();
  });
});
