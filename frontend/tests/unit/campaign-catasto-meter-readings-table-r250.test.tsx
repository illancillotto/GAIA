import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { MeterReadingsTable } from "@/components/catasto/meter-readings-table";

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  catastoGetMeterReading: vi.fn(),
  catastoListDistretti: vi.fn(),
  catastoListMeterReadingImports: vi.fn(),
  catastoListMeterReadings: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/api/catasto", () => ({
  catastoGetMeterReading: mocks.catastoGetMeterReading,
  catastoListDistretti: mocks.catastoListDistretti,
  catastoListMeterReadingImports: mocks.catastoListMeterReadingImports,
  catastoListMeterReadings: mocks.catastoListMeterReadings,
}));

vi.mock("@/components/catasto/meter-reading-detail-drawer", () => ({
  MeterReadingDetailDrawer: () => null,
}));

const WAIT = { timeout: 5000 };

const RESPONSE = {
  record_tab_counts: { meter: 1, other: 2 },
  operational_counts: { all: 9, unlinked: 1, activities: 2, dismissed: 3, lowBattery: 4 },
  validation_counts: { all: 9, valid: 9, warning: 0, error: 0 },
  items: [],
  total: 9,
  page: 1,
  page_size: 100,
};

function operationalFilterButtons(): string[] {
  const group = screen.getByRole("button", { name: /^Non collegati · / }).parentElement as HTMLElement;
  return Array.from(group.querySelectorAll("button")).map((button) => button.textContent ?? "");
}

describe("MeterReadingsTable operational filters per tab (R250)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.catastoListMeterReadingImports.mockResolvedValue([]);
    mocks.catastoListDistretti.mockResolvedValue([]);
    mocks.catastoListMeterReadings.mockResolvedValue(RESPONSE);
  });

  test("shows the exact filters, in order, for the meter and other tabs", async () => {
    render(<MeterReadingsTable />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Batterie basse · 4" })).toBeInTheDocument(), WAIT);

    expect(operationalFilterButtons()).toEqual(["Tutte · 9", "Non collegati · 1", "Batterie basse · 4"]);

    fireEvent.click(screen.getByRole("button", { name: /Attivita e censimenti/ }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Punti dismessi · 3" })).toBeInTheDocument(), WAIT);

    expect(operationalFilterButtons()).toEqual([
      "Tutte · 9",
      "Non collegati · 1",
      "Attività operatore · 2",
      "Punti dismessi · 3",
    ]);

    fireEvent.click(screen.getByRole("button", { name: /Letture contatore/ }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Batterie basse · 4" })).toBeInTheDocument(), WAIT);

    expect(operationalFilterButtons()).toEqual(["Tutte · 9", "Non collegati · 1", "Batterie basse · 4"]);
  });
});
