import { render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { MeterReadingsTable } from "@/components/catasto/meter-readings-table";

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  catastoGetMeterReading: vi.fn(),
  catastoListDistretti: vi.fn(),
  catastoListMeterReadingImports: vi.fn(),
  catastoListMeterReadings: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.getStoredAccessToken }));

vi.mock("@/lib/api/catasto", () => ({
  catastoGetMeterReading: mocks.catastoGetMeterReading,
  catastoListDistretti: mocks.catastoListDistretti,
  catastoListMeterReadingImports: mocks.catastoListMeterReadingImports,
  catastoListMeterReadings: mocks.catastoListMeterReadings,
}));

vi.mock("@/components/catasto/meter-reading-detail-drawer", () => ({ MeterReadingDetailDrawer: () => null }));

function buildReading(overrides: Record<string, unknown>) {
  return {
    id: "reading", anno: 2026, punto_consegna: "P", matricola: "M", sigillo: null, record_type: "CONT_NO_TES",
    record_kind: "meter_reading", operational_state: "active", tipologia_idrante: null, lettura_iniziale: "1",
    lettura_finale: "2", consumo_mc: "1", consumo_effettivo_mc: "1", data_lettura: "2026-06-22", operatore_lettura: "Op",
    intervento_da_eseguire: null, dui: null, codice_fiscale: null, codice_fiscale_normalizzato: null,
    subject_display_name: null, validation_status: "valid", validation_messages: [], source: "excel", ...overrides,
  };
}

const ITEMS = [
  buildReading({ id: "meter", punto_consegna: "A-METER", validation_status: "warning" }),
  buildReading({ id: "census", punto_consegna: "B-CENSUS", record_kind: "dismissed_point", validation_status: "error" }),
  buildReading({ id: "unknown", punto_consegna: "C-UNKNOWN", record_kind: null }),
];

const CASES = [
  { point: "A-METER", row: ["border-slate-100"], noRow: ["border-amber-100", "bg-amber-50/35"], badge: "Contatore",
    badgeClasses: ["bg-emerald-100", "text-emerald-800"], status: "Warning", statusClasses: ["bg-amber-100", "text-amber-800"] },
  { point: "B-CENSUS", row: ["border-amber-100", "bg-amber-50/35"], noRow: ["border-slate-100"], badge: "Censimento",
    badgeClasses: ["bg-amber-100", "text-amber-800"], status: "Errore", statusClasses: ["bg-rose-100", "text-rose-800"] },
  { point: "C-UNKNOWN", row: ["border-amber-100", "bg-amber-50/35"], noRow: ["border-slate-100"], badge: "Censimento",
    badgeClasses: ["bg-amber-100", "text-amber-800"], status: "Valida", statusClasses: ["bg-emerald-100", "text-emerald-800"] },
];

describe("MeterReadingsTable row styles (R1088)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.catastoListMeterReadingImports.mockResolvedValue([]);
    mocks.catastoListDistretti.mockResolvedValue([]);
    mocks.catastoListMeterReadings.mockResolvedValue({
      record_tab_counts: { meter: 1, other: 2 }, operational_counts: { all: 3 }, validation_counts: { all: 3 },
      items: ITEMS, total: 3, page: 1, page_size: 100,
    });
  });

  test.each(CASES)("styles the $point row, record badge and validation badge", async (expected) => {
    render(<MeterReadingsTable />);
    const point = await waitFor(() => screen.getByText(expected.point), { timeout: 5000 });
    const row = point.closest("tr") as HTMLElement;

    expect(row).toHaveClass("cursor-pointer", "border-t", "align-top", "transition", "hover:bg-slate-50", ...expected.row);
    for (const absent of expected.noRow) expect(row).not.toHaveClass(absent);
    const badge = within(row).getByText(expected.badge);
    expect(badge.tagName).toBe("SPAN");
    expect(badge).toHaveClass("rounded-full", "uppercase", "tracking-[0.14em]", ...expected.badgeClasses);
    expect(within(row).getByText(expected.status)).toHaveClass("rounded-full", "text-xs", ...expected.statusClasses);
  });
});
