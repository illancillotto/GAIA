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

const METER_DESCRIPTION = "Vista dedicata alle letture vere, con consumo, matricola e anomalie del contatore.";
const OTHER_DESCRIPTION =
  "Vista dedicata a predisposizioni, diramatori, punti dismessi e altre righe non assimilabili a una lettura contatore.";

type CardExpectation = { label: string; value: string; sub: string; valueClass: string };

function expectMetricCard({ label, value, sub, valueClass }: CardExpectation) {
  const card = screen.getByText(label).parentElement as HTMLElement;
  const [, valueNode, subNode] = Array.from(card.querySelectorAll("p"));
  expect(valueNode.textContent).toBe(value);
  expect(valueNode).toHaveClass(valueClass);
  expect(subNode.textContent).toBe(sub);
}

function lastColumnHeader(): string {
  const headers = screen.getAllByRole("columnheader");
  return headers[headers.length - 1].textContent ?? "";
}

describe("MeterReadingsTable record tab copy (R1012)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.catastoListMeterReadingImports.mockResolvedValue([]);
    mocks.catastoListDistretti.mockResolvedValue([]);
    mocks.catastoListMeterReadings.mockResolvedValue(RESPONSE);
  });

  test("renders the meter and other tab titles, descriptions, columns and metric cards", async () => {
    render(<MeterReadingsTable />);
    await waitFor(() => expect(screen.getByText(METER_DESCRIPTION)).toBeInTheDocument(), WAIT);

    expect(screen.getByText("Registro letture contatori")).toBeInTheDocument();
    expect(lastColumnHeader()).toBe("Lettura");
    expectMetricCard({ label: "Letture in vista", value: "9", sub: "Pagina 1 di 1 · 9 server", valueClass: "text-gray-900" });
    expectMetricCard({ label: "Soggetti collegati", value: "8", sub: "Link anagrafico presente", valueClass: "text-green-700" });
    expectMetricCard({ label: "Letture / Batterie basse", value: "9 / 4", sub: "Volume operativo pagina corrente", valueClass: "text-blue-700" });

    fireEvent.click(screen.getByRole("button", { name: /Attivita e censimenti/ }));
    await waitFor(() => expect(screen.getByText(OTHER_DESCRIPTION)).toBeInTheDocument(), WAIT);

    expect(screen.getByText("Registro attivita e censimenti")).toBeInTheDocument();
    expect(lastColumnHeader()).toBe("Contesto operativo");
    expectMetricCard({ label: "Righe operative", value: "9", sub: "Pagina 1 di 1 · 9 server", valueClass: "text-gray-900" });
    expectMetricCard({ label: "Non collegati", value: "1", sub: "Da classificare o agganciare", valueClass: "text-amber-600" });
    expectMetricCard({ label: "Attivita / Dismessi", value: "2 / 3", sub: "Ripartizione pagina corrente", valueClass: "text-blue-700" });
  });

  test("keeps the subject labels and the meter tab copy when filtered by subject", async () => {
    render(<MeterReadingsTable subjectId="subject-1" />);
    await waitFor(() => expect(screen.getByText(METER_DESCRIPTION)).toBeInTheDocument(), WAIT);

    expect(screen.getByText("Letture collegate al soggetto")).toBeInTheDocument();
    expect(lastColumnHeader()).toBe("Lettura");
    expectMetricCard({ label: "Righe soggetto", value: "9", sub: "Filtro sul soggetto corrente", valueClass: "text-gray-900" });
    expectMetricCard({ label: "Soggetti collegati", value: "8", sub: "Link anagrafico presente", valueClass: "text-green-700" });
  });
});
