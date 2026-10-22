import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { DailyRecordCard, formatDateLabel, requestBadgeLabel } from "@/app/me/daily-record-card";
import type { PresenzeDailyPunch, PresenzeDailyRecord } from "@/types/api";

// Only the fields read by the card are populated; the full page-level fixture lives in
// me-page-content-characterization.test.tsx.
function dailyRecord(overrides: Partial<PresenzeDailyRecord>): PresenzeDailyRecord {
  return {
    id: "rec-1",
    work_date: "2026-08-05",
    schedule_code: null,
    detail_programmed_schedule: null,
    detail_status: null,
    stato: null,
    ordinary_minutes: null,
    effective_extra_minutes: null,
    operational_worked_minutes: null,
    special_day: false,
    detail_anomalies: [],
    punches: [],
    resolved_absence_cause: null,
    request_description: null,
    ...overrides,
  } as PresenzeDailyRecord;
}

function punch(overrides: Partial<PresenzeDailyPunch>): PresenzeDailyPunch {
  return { id: "p-1", daily_record_id: "rec-1", sequence: 1, entry_time: null, exit_time: null, terminal_label: null, ...overrides };
}

function renderCard(record: PresenzeDailyRecord, onOpen = vi.fn(async () => undefined)) {
  const view = render(
    <DailyRecordCard record={record} className="card-shell" actionLabel="Apri giornata" onOpen={onOpen}>
      <span>contenuto specifico</span>
    </DailyRecordCard>,
  );
  return { ...view, onOpen };
}

describe("daily record card helpers", () => {
  test("formatDateLabel renders the short Italian weekday and date", () => {
    expect(formatDateLabel("2026-08-05")).toBe("mer 05/08/2026");
  });

  test("requestBadgeLabel prefers the absence cause, then the request description", () => {
    expect(requestBadgeLabel(dailyRecord({ resolved_absence_cause: "FERIE_GODUTE", request_description: "Ignorata" }))).toBe("FERIE GODUTE");
    expect(requestBadgeLabel(dailyRecord({ request_description: "Permesso breve" }))).toBe("Permesso breve");
    expect(requestBadgeLabel(dailyRecord({}))).toBeNull();
  });
});

describe("DailyRecordCard", () => {
  test("renders header, children, action and request note in order and opens the record", () => {
    const { container, onOpen } = renderCard(
      dailyRecord({ id: "rec-9", detail_programmed_schedule: "P-08", schedule_code: "SC", detail_status: "Validata", stato: "Base", request_description: "Permesso breve" }),
    );

    const card = container.firstElementChild as HTMLElement;
    expect(card.className).toBe("card-shell");
    expect(Array.from(card.children).map((child) => child.tagName)).toEqual(["DIV", "SPAN", "BUTTON", "P"]);
    expect(screen.getByText("mer 05/08/2026")).toBeInTheDocument();
    expect(screen.getByText("P-08")).toBeInTheDocument();
    expect(screen.getByText("Validata")).toBeInTheDocument();
    expect(screen.getByText("contenuto specifico")).toBeInTheDocument();
    expect(screen.getByText("Permesso breve")).toHaveClass("mt-3", "text-xs", "text-gray-500");

    const action = screen.getByRole("button", { name: "Apri giornata" });
    expect(action).toHaveAttribute("type", "button");
    fireEvent.click(action);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith("rec-9");
  });

  test("falls back to schedule code, stato and default labels and omits the note", () => {
    const { container, rerender } = renderCard(dailyRecord({ schedule_code: "SC1", stato: "Base" }));
    expect(screen.getByText("SC1")).toBeInTheDocument();
    expect(screen.getByText("Base")).toBeInTheDocument();
    expect((container.firstElementChild as HTMLElement).children).toHaveLength(3);

    rerender(
      <DailyRecordCard record={dailyRecord({})} className="card-shell" actionLabel="Apri giornata" onOpen={vi.fn(async () => undefined)}>
        {null}
      </DailyRecordCard>,
    );
    expect(screen.getByText("Orario non disponibile")).toBeInTheDocument();
    expect(screen.getByText("Regolare")).toBeInTheDocument();
  });

  test.each([
    ["unworked weekend", dailyRecord({ work_date: "2026-08-01", punches: [punch({})] }), "text-blue-700"],
    ["weekend with operational minutes", dailyRecord({ work_date: "2026-08-02", operational_worked_minutes: 30 }), "text-gray-500"],
    ["weekend with ordinary minutes", dailyRecord({ work_date: "2026-08-01", ordinary_minutes: 60 }), "text-gray-500"],
    ["weekend with extra minutes", dailyRecord({ work_date: "2026-08-02", effective_extra_minutes: 30 }), "text-green-700"],
    ["weekend with an entry punch", dailyRecord({ work_date: "2026-08-01", punches: [punch({ entry_time: "07:00" })] }), "text-gray-500"],
    ["weekend with an exit punch", dailyRecord({ work_date: "2026-08-02", punches: [punch({ exit_time: "13:00" })] }), "text-gray-500"],
    ["weekday with anomalies", dailyRecord({ detail_anomalies: [{ codice: "X" }] }), "text-amber-700"],
    ["weekday special day", dailyRecord({ special_day: true }), "text-amber-700"],
    ["weekday with extra minutes", dailyRecord({ effective_extra_minutes: 15 }), "text-green-700"],
    ["plain weekday", dailyRecord({}), "text-gray-500"],
    // Out-of-contract payload (backend always sends the array): exercises the defensive `?.length ?? 0`.
    ["weekday without anomalies array", { ...dailyRecord({}), detail_anomalies: undefined } as unknown as PresenzeDailyRecord, "text-gray-500"],
  ])("status badge tone for %s", (_label, record, toneClass) => {
    renderCard(dailyRecord({ ...record, stato: "Stato giornata" }));
    expect(screen.getByText("Stato giornata")).toHaveClass(toneClass);
  });
});
