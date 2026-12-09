import { describe, expect, it } from "vitest";
import { AVVENTIZIO_INAZ_NOTICE_TONE, dayCellTone as avventizioInazNoticeTone, dayCellTooltip as avventizioCellTooltip } from "@/app/presenze/giornaliere/gaia-day-status";
import { AVVENTIZIO_INAZ_NOTICE, withAvventizioHours, withAvventizioHoursList } from "@/lib/presenze-avventizio-hours";
import type { PresenzeDailyRecord } from "@/types/api";

const LABEL = "Personale avventizio · ore lavorate 4:37 su 6:30";

function record(overrides: Partial<PresenzeDailyRecord> = {}): PresenzeDailyRecord {
  return { operational_status: "blocking", operational_notes: ["Ore mancanti"], ...overrides } as PresenzeDailyRecord;
}

describe("avventizi paid by the hour", () => {
  it("shows an accepted day as fine and keeps the worked hours as the first note", () => {
    const accepted = withAvventizioHours(record({ avventizio_hours_label: LABEL, operational_notes: [LABEL, "Ore mancanti"] }));
    expect(accepted.operational_status).toBe("ok");
    expect(accepted.operational_notes).toEqual([LABEL, "Ore mancanti"]);
    const untouched = record();
    expect(withAvventizioHours(untouched)).toBe(untouched);
    expect(withAvventizioHoursList({ items: [record({ avventizio_hours_label: LABEL })], total: 1, page: 1, page_size: 50 }).items[0]!.operational_status).toBe("ok");
  });

  it("turns the cell orange only when INAZ marks the accepted day as anomalous", () => {
    expect(avventizioInazNoticeTone(record({ avventizio_hours_label: LABEL, avventizio_inaz_anomaly: true }), "base")).toBe(AVVENTIZIO_INAZ_NOTICE_TONE);
    expect(avventizioInazNoticeTone(record({ avventizio_hours_label: LABEL }), "base")).toBe("base");
    expect(avventizioInazNoticeTone(record({ avventizio_inaz_anomaly: true }), "base")).toBe("base");
  });

  it("explains the notice in the cell tooltip", () => {
    expect(avventizioCellTooltip(record({ avventizio_hours_label: LABEL, avventizio_inaz_anomaly: true }), "base")).toBe(LABEL + " · " + AVVENTIZIO_INAZ_NOTICE);
    expect(avventizioCellTooltip(record({ avventizio_hours_label: LABEL }), "base")).toBe(LABEL);
    expect(avventizioCellTooltip(record(), "base")).toBe("base");
  });
});
