import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import CatastoDistrettiPage from "@/app/catasto/distretti/page";

type TickRenderer = (props: {
  x?: number | string;
  y?: number | string;
  payload?: { value?: string };
}) => ReactElement;

type TooltipProps = {
  labelFormatter?: (label: unknown, payload?: Array<{ payload?: unknown }>) => string;
  formatter?: (value: unknown) => string;
};

type ColumnLike = {
  id: string;
  header: string;
  accessorFn: (row: unknown) => unknown;
  cell: (ctx: { row: { original: unknown } }) => ReactNode;
};

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  catastoListDistretti: vi.fn(),
  catastoGetImportHistory: vi.fn(),
  catastoGetDistrettoKpi: vi.fn(),
  chart: {
    ticks: [] as unknown[],
    tooltips: [] as unknown[],
    yTickFormatters: [] as unknown[],
    barData: [] as unknown[],
    cellFills: [] as string[],
  },
  table: {
    accessorValues: [] as Array<[string, unknown]>,
    initialSorting: null as unknown,
    initialPageSize: null as unknown,
  },
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/api/catasto", () => ({
  catastoListDistretti: mocks.catastoListDistretti,
  catastoGetImportHistory: mocks.catastoGetImportHistory,
  catastoGetDistrettoKpi: mocks.catastoGetDistrettoKpi,
}));

vi.mock("@/components/catasto/catasto-page", () => ({
  CatastoPage: ({ children, title }: { children: React.ReactNode; title: string }) => (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));

vi.mock("@/components/catasto/distretti/distretto-gis-preview", () => ({
  DistrettoGisPreview: ({
    distretto,
  }: {
    distretto: { num_distretto: string; nome_distretto: string | null };
  }) => (
    <div data-testid="distretto-gis-preview">
      GIS {distretto.num_distretto} {distretto.nome_distretto}
    </div>
  ),
}));

vi.mock("@/components/table/data-table", () => ({
  DataTable: ({
    data,
    columns,
    onRowClick,
    emptyTitle,
    emptyDescription,
    initialSorting,
    initialPageSize,
  }: {
    data: Array<{ id: string; num_distretto: string; nome_distretto: string | null }>;
    columns: ColumnLike[];
    onRowClick?: (row: { id: string; num_distretto: string; nome_distretto: string | null }) => void;
    emptyTitle: string;
    emptyDescription: string;
    initialSorting: unknown;
    initialPageSize: unknown;
  }) => {
    mocks.table.initialSorting = initialSorting;
    mocks.table.initialPageSize = initialPageSize;
    return (
      <div data-testid="data-table">
        <p>
          {emptyTitle} | {emptyDescription} | {columns.map((column) => column.header).join(",")}
        </p>
        {data.map((row) => (
          <div key={row.id} data-testid={`table-row-${row.id}`}>
            <button type="button" onClick={() => onRowClick?.(row)}>
              Riga distretto {row.num_distretto} {row.nome_distretto}
            </button>
            {columns.map((column) => {
              mocks.table.accessorValues.push([`${row.id}:${column.id}`, column.accessorFn(row)]);
              return (
                <div key={column.id} data-testid={`cell-${row.id}-${column.id}`}>
                  {column.cell({ row: { original: row } })}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    );
  },
}));

vi.mock("recharts", () => {
  function Wrapper({ children }: { children?: React.ReactNode }) {
    return <div>{children}</div>;
  }
  return {
    ResponsiveContainer: Wrapper,
    BarChart: ({ children, data }: { children?: React.ReactNode; data: unknown }) => {
      mocks.chart.barData.push(data);
      return <div>{children}</div>;
    },
    CartesianGrid: () => <div />,
    XAxis: ({ tick }: { tick: unknown }) => {
      mocks.chart.ticks.push(tick);
      return <div />;
    },
    YAxis: ({ tickFormatter }: { tickFormatter?: unknown }) => {
      mocks.chart.yTickFormatters.push(tickFormatter);
      return <div />;
    },
    Tooltip: (props: unknown) => {
      mocks.chart.tooltips.push(props);
      return <div />;
    },
    Bar: Wrapper,
    Cell: ({ fill }: { fill: string }) => {
      mocks.chart.cellFills.push(fill);
      return <div />;
    },
  };
});

function distretto(id: string, num: string, nome: string | null, attivo = true) {
  return {
    id,
    num_distretto: num,
    nome_distretto: nome,
    decreto_istitutivo: null,
    data_decreto: null,
    attivo,
    note: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

function kpi(overrides: Record<string, unknown>) {
  return {
    distretto_id: "x",
    anno: 2026,
    num_distretto: "x",
    totale_particelle: 12,
    totale_utenze: 4,
    totale_anomalie: 1,
    anomalie_error: 0,
    importo_totale_0648: "100",
    importo_totale_0985: "50",
    superficie_irrigabile_mq: "125000",
    ...overrides,
  };
}

const RICH_DISTRETTI = [
  distretto("d1", "01", "Sinis Nord Est"),
  distretto("d2", "02", null, false),
  distretto("d3", "03", "Campo con nome molto lungo"),
  distretto("d4", "4", "Zero"),
  distretto("fd", "FD", "Fuori distretto"),
];

const RICH_KPIS: Record<string, unknown> = {
  d1: kpi({
    totale_particelle: 12,
    totale_utenze: 4,
    totale_anomalie: 30,
    anomalie_error: 2,
    importo_totale_0648: "1000",
    importo_totale_0985: "500",
    superficie_irrigabile_mq: "125000",
  }),
  d2: kpi({
    totale_particelle: 3,
    totale_utenze: 10,
    totale_anomalie: 3,
    anomalie_error: 0,
    importo_totale_0648: "2000",
    importo_totale_0985: "",
    superficie_irrigabile_mq: "abc",
  }),
  d4: kpi({
    totale_particelle: null,
    totale_utenze: null,
    totale_anomalie: null,
    anomalie_error: null,
    importo_totale_0648: "",
    importo_totale_0985: null,
    superficie_irrigabile_mq: null,
  }),
};

function useRichFixtures() {
  mocks.catastoGetImportHistory.mockResolvedValue([
    { id: 1, filename: "a.xlsx", status: "completed", anno_campagna: 2026 },
    { id: 2, filename: "b.xlsx", status: "failed", anno_campagna: 2027 },
    { id: 3, filename: "c.xlsx", status: "completed", anno_campagna: null },
  ]);
  mocks.catastoListDistretti.mockResolvedValue(RICH_DISTRETTI);
  mocks.catastoGetDistrettoKpi.mockImplementation(async (_token: string, id: string) => {
    if (id === "d3") throw new Error("kpi missing");
    return RICH_KPIS[id];
  });
}

function normalize(text: string | null | undefined): string {
  return (text ?? "").replace(/\s/g, " ");
}

function cellText(rowId: string, columnId: string): string {
  return normalize(screen.getByTestId(`cell-${rowId}-${columnId}`).textContent);
}

function textOf(node: ReactElement): string {
  const { container, unmount } = render(<svg>{node}</svg>);
  const text = container.textContent ?? "";
  const tspans = Array.from(container.querySelectorAll("tspan")).map((el) => el.textContent);
  const transform = container.querySelector("g")?.getAttribute("transform");
  unmount();
  return `${transform}|${tspans.join("/")}|${text}`;
}

function byNormalizedText(expected: string) {
  return (_: string, element: Element | null) =>
    element?.children.length === 0 && normalize(element.textContent) === expected;
}

describe("CatastoDistrettiPage", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-15T10:00:00Z"));
    vi.clearAllMocks();
    mocks.chart.ticks.length = 0;
    mocks.chart.tooltips.length = 0;
    mocks.chart.yTickFormatters.length = 0;
    mocks.chart.barData.length = 0;
    mocks.chart.cellFills.length = 0;
    mocks.table.accessorValues.length = 0;
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.catastoGetImportHistory.mockResolvedValue([
      {
        id: 1,
        filename: "ruolo.xlsx",
        status: "completed",
        anno_campagna: 2026,
      },
    ]);
    mocks.catastoListDistretti.mockResolvedValue([
      distretto("distretto-1", "01", "Sinis Nord Est"),
      distretto("distretto-fd", "FD", "Fuori distretto"),
    ]);
    mocks.catastoGetDistrettoKpi.mockResolvedValue({
      distretto_id: "distretto-1",
      anno: 2026,
      num_distretto: "01",
      totale_particelle: 12,
      totale_utenze: 4,
      totale_anomalie: 1,
      anomalie_error: 0,
      importo_totale_0648: "100",
      importo_totale_0985: "50",
      superficie_irrigabile_mq: "125000",
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("opens the district modal with a read-only GIS preview", async () => {
    render(<CatastoDistrettiPage />);

    const rowButton = await screen.findByRole("button", {
      name: /Riga distretto 01 Sinis Nord Est/i,
    });
    fireEvent.click(rowButton);

    expect(await screen.findByTestId("distretto-gis-preview")).toHaveTextContent(
      "GIS 01 Sinis Nord Est",
    );
    expect(screen.getByTitle("Distretto 01")).toHaveAttribute(
      "src",
      "/catasto/distretti/distretto-1?embedded=1",
    );
    await waitFor(() => {
      expect(mocks.catastoGetDistrettoKpi).toHaveBeenCalledWith(
        "token",
        "distretto-1",
        2026,
      );
    });
    expect(screen.queryByText(/Fuori distretto/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    await waitFor(() => {
      expect(screen.queryByTestId("distretto-gis-preview")).not.toBeInTheDocument();
    });
  });

  test("renders totals, ranking, table cells and charts for the current imported year", async () => {
    useRichFixtures();
    render(<CatastoDistrettiPage />);

    expect(await screen.findByText("4 distretti")).toBeInTheDocument();
    expect(screen.getByText("anno 2026")).toBeInTheDocument();
    expect(screen.queryByText(/non risulta ancora caricato/)).not.toBeInTheDocument();
    expect(mocks.catastoGetDistrettoKpi.mock.calls.map((call) => call.slice(1))).toEqual([
      ["d1", 2026],
      ["d2", 2026],
      ["d3", 2026],
      ["d4", 2026],
    ]);

    // KPI cards + coverage counter both read "3/4"
    expect(screen.getAllByText("3/4")).toHaveLength(2);
    expect(screen.getByText("NaN ha")).toBeInTheDocument();
    expect(screen.getByText("15 particelle censite")).toBeInTheDocument();
    expect(screen.getByText(byNormalizedText("3500 €"))).toBeInTheDocument();
    expect(screen.getByText(byNormalizedText("0648 3000 € · 0985 500 €"))).toBeInTheDocument();
    expect(screen.getByText("33")).toBeInTheDocument();
    expect(screen.getByText("2 errori · 6% quota error")).toBeInTheDocument();

    // Spotlight ranking (rows with KPI only, max 3)
    const spotlight = screen
      .getAllByRole("button")
      .filter((button) => /^\d/.test(button.textContent ?? ""))
      .map((button) => normalize(button.textContent));
    expect(spotlight).toEqual([
      "1Distretto 01AltaSinis Nord Est30 anomalie · 2 errori · 4 utenze1500 €12,5 ha",
      "2Distretto 02MediaNome non disponibile3 anomalie · 0 errori · 10 utenze2000 €0,0 ha",
      "3Distretto 4StabileZero0 anomalie · 0 errori · 0 utenze0 €0,0 ha",
    ]);

    // Status breakdown
    expect(screen.getByText("Distretti con indicatori").nextSibling).toHaveTextContent("3 · 75%");
    expect(screen.getByText("Distretti stabili").nextSibling).toHaveTextContent("1 · 25%");
    expect(screen.getByText("Distretti con anomalie").nextSibling).toHaveTextContent("2 · 50%");
    expect(screen.getByText("Distretti senza indicatori").nextSibling).toHaveTextContent("1 · 25%");
    expect(screen.getByText("Errori aperti").nextSibling).toHaveClass("text-red-600");

    // Table rows ordered by priority, cells per column
    const table = screen.getByTestId("data-table");
    expect(
      within(table).getByText(/Nessun distretto \| Non risultano distretti disponibili\./),
    ).toHaveTextContent("Distretto,Priorità,Copertura,Utenze,Anomalie,Valore");
    expect(
      within(table)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual([
      "Riga distretto 01 Sinis Nord Est",
      "Riga distretto 02 ",
      "Riga distretto 03 Campo con nome molto lungo",
      "Riga distretto 4 Zero",
    ]);
    expect(mocks.table.initialSorting).toEqual([{ id: "priority", desc: true }]);
    expect(mocks.table.initialPageSize).toBe(12);
    expect(cellText("d1", "distretto")).toBe("Distretto 01Sinis Nord Est");
    expect(cellText("d2", "distretto")).toBe("Distretto 02Nome non disponibile");
    expect(cellText("d1", "priority")).toBe("Alta");
    expect(cellText("d2", "priority")).toBe("Media");
    expect(cellText("d3", "priority")).toBe("Stabile");
    expect(cellText("d1", "coverage")).toBe("12,5 ha12 particelle");
    expect(cellText("d3", "coverage")).toBe("—Nessun indicatore");
    expect(cellText("d1", "utenze")).toBe("4");
    expect(cellText("d3", "utenze")).toBe("—");
    expect(cellText("d1", "anomalie")).toBe("302 errori");
    expect(cellText("d4", "anomalie")).toBe("00 errori");
    expect(cellText("d3", "anomalie")).toBe("—");
    expect(cellText("d1", "valore")).toBe("1500 €0648 1000 €");
    expect(cellText("d3", "valore")).toBe("—Nessun importo");
    const accessors = Object.fromEntries(mocks.table.accessorValues);
    expect(accessors["d1:distretto"]).toBe("01");
    expect(accessors["d4:distretto"]).toBe("4");
    expect(accessors["d1:priority"]).toBe(2754);
    expect(accessors["d2:priority"]).toBe(85);
    expect(accessors["d4:priority"]).toBe(0);
    expect(accessors["d1:coverage"]).toBe(12.5);
    expect(accessors["d3:coverage"]).toBe(0);
    expect(accessors["d4:coverage"]).toBe(0);
    expect(accessors["d1:utenze"]).toBe(4);
    expect(accessors["d3:utenze"]).toBe(-1);
    expect(accessors["d4:utenze"]).toBe(-1);
    expect(accessors["d1:anomalie"]).toBe(30);
    expect(accessors["d3:anomalie"]).toBe(-1);
    expect(accessors["d2:valore"]).toBe(2000);
    expect(accessors["d3:valore"]).toBe(0);

    // Charts data (last render)
    const [operational, economic] = mocks.chart.barData.slice(-2);
    expect(operational).toEqual([
      { name: "D01 · Sinis Nord Est", fullName: "Distretto 01 · Sinis Nord Est", anomalie: 30, errori: 2, utenze: 4 },
      { name: "D02 · Senza nome", fullName: "Distretto 02", anomalie: 3, errori: 0, utenze: 10 },
      { name: "D4 · Zero", fullName: "Distretto 4 · Zero", anomalie: 0, errori: 0, utenze: 0 },
    ]);
    expect(economic).toEqual([
      { name: "D02 · Senza nome", fullName: "Distretto 02", importo0648: 2000, importo0985: 0 },
      { name: "D01 · Sinis Nord Est", fullName: "Distretto 01 · Sinis Nord Est", importo0648: 1000, importo0985: 500 },
      { name: "D4 · Zero", fullName: "Distretto 4 · Zero", importo0648: 0, importo0985: 0 },
    ]);
    expect(mocks.chart.cellFills.slice(-12)).toEqual([
      "#14532d",
      "#166534",
      "#047857",
      "#f97316",
      "#ea580c",
      "#ef4444",
      "#1d4e35",
      "#2E7D32",
      "#1565C0",
      "#8cb39d",
      "#9fbda9",
      "#9bb8c7",
    ]);
  });

  test("exposes chart tick, tooltip and axis formatters", async () => {
    render(<CatastoDistrettiPage />);
    await screen.findByText("1 distretti");

    const [operationalTick, economicTick] = mocks.chart.ticks.slice(-2) as TickRenderer[];
    expect(operationalTick).toBe(economicTick);
    expect(textOf(operationalTick({ x: 10, y: 20, payload: { value: "D01 · Sinis Nord Est" } }))).toBe(
      "translate(10,20)|D01/Sinis Nord Est|D01Sinis Nord Est",
    );
    expect(
      textOf(operationalTick({ x: "5", y: "7", payload: { value: "D02 · Nome davvero molto lungo · bis" } })),
    ).toBe("translate(5,7)|D02/Nome davvero molto…|D02Nome davvero molto…");
    expect(textOf(operationalTick({ payload: { value: "D03" } }))).toBe("translate(0,0)|D03|D03");
    expect(textOf(operationalTick({}))).toBe("translate(0,0)||");

    const [operationalTooltip, economicTooltip] = mocks.chart.tooltips.slice(-2) as TooltipProps[];
    expect(operationalTooltip.formatter).toBeUndefined();
    for (const tooltip of [operationalTooltip, economicTooltip]) {
      expect(tooltip.labelFormatter?.("x", [{ payload: { fullName: "Distretto 01" } }])).toBe("Distretto 01");
      expect(tooltip.labelFormatter?.("x", [{ payload: {} }])).toBe("");
      expect(tooltip.labelFormatter?.("x", [])).toBe("");
      expect(tooltip.labelFormatter?.("x", undefined)).toBe("");
    }
    expect(normalize(economicTooltip.formatter?.(1234))).toBe("1234 €");
    expect(normalize(economicTooltip.formatter?.("2500"))).toBe("2500 €");
    expect(normalize(economicTooltip.formatter?.(null))).toBe("0 €");
    expect(normalize(economicTooltip.formatter?.(undefined))).toBe("0 €");
    expect(normalize(economicTooltip.formatter?.("abc"))).toBe("0 €");

    const [operationalY, economicY] = mocks.chart.yTickFormatters.slice(-2) as Array<
      ((value: unknown) => string) | undefined
    >;
    expect(operationalY).toBeUndefined();
    expect(normalize(economicY?.(1500))).toBe("1,5K");
    expect(economicY?.("200")).toBe("200");
  });

  test("falls back to the latest imported year when the current one is missing", async () => {
    mocks.catastoGetImportHistory.mockResolvedValue([
      { id: 1, filename: "a.xlsx", status: "completed", anno_campagna: 2024 },
      { id: 2, filename: "b.xlsx", status: "completed", anno_campagna: 2025 },
    ]);
    render(<CatastoDistrettiPage />);

    expect(
      await screen.findByText("L'anno corrente (2026) non risulta ancora caricato. Mostro i dati dell'anno 2025."),
    ).toBeInTheDocument();
    expect(await screen.findByText("1 distretti")).toBeInTheDocument();
    expect(screen.getByText("anno 2025")).toBeInTheDocument();
    expect(screen.getByText("Anno campagna", { selector: "p" })).toBeInTheDocument();
    expect(mocks.catastoListDistretti).toHaveBeenCalledTimes(2);
    expect(mocks.catastoGetDistrettoKpi.mock.calls.map((call) => call.slice(1))).toEqual([["distretto-1", 2025]]);
    expect((screen.getByRole("combobox") as HTMLSelectElement).value).toBe("2025");
  });

  test("switches to a future imported year without a notice", async () => {
    mocks.catastoGetImportHistory.mockResolvedValue([
      { id: 1, filename: "a.xlsx", status: "completed", anno_campagna: 2027 },
    ]);
    render(<CatastoDistrettiPage />);

    expect(await screen.findByText("anno 2027")).toBeInTheDocument();
    await screen.findByText("1 distretti");
    expect(screen.queryByText(/non risulta ancora caricato/)).not.toBeInTheDocument();
    expect(mocks.catastoListDistretti).toHaveBeenCalledTimes(2);
    expect(mocks.catastoGetDistrettoKpi.mock.calls.map((call) => call.slice(1))).toEqual([["distretto-1", 2027]]);
  });

  test("snaps the selected year back to the latest imported one", async () => {
    render(<CatastoDistrettiPage />);
    await screen.findByText("1 distretti");

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "2024" } });

    await waitFor(() => {
      expect(mocks.catastoListDistretti).toHaveBeenCalledTimes(3);
    });
    await screen.findByText("anno 2026");
    expect((screen.getByRole("combobox") as HTMLSelectElement).value).toBe("2026");
    expect(screen.queryByText(/non risulta ancora caricato/)).not.toBeInTheDocument();
    expect(mocks.catastoGetDistrettoKpi.mock.calls.map((call) => call[2])).toEqual([2026, 2026]);
  });

  test("keeps the selected year when no import history exists and shows empty states", async () => {
    mocks.catastoGetImportHistory.mockResolvedValue([]);
    mocks.catastoListDistretti.mockResolvedValue([distretto("fd", "FD", "Fuori distretto")]);
    render(<CatastoDistrettiPage />);

    expect(await screen.findByText("0 distretti")).toBeInTheDocument();
    expect(
      screen.getByText("Nessun distretto con indicatori disponibili per l'anno selezionato."),
    ).toBeInTheDocument();
    expect(screen.getAllByText("0/0")).toHaveLength(2);
    expect(screen.getByText("Errori aperti").nextSibling).toHaveClass("text-green-700");
    expect(screen.queryByText("Distretti senza indicatori")).not.toBeInTheDocument();
    expect(screen.getByText("0 errori · 0% quota error")).toBeInTheDocument();
    expect(
      Array.from(screen.getByRole("combobox").querySelectorAll("option")).map((option) => option.textContent),
    ).toEqual(["2027", "2026", "2025", "2024"]);

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "2024" } });
    expect(await screen.findByText("anno 2024")).toBeInTheDocument();
    await waitFor(() => {
      expect(mocks.catastoListDistretti).toHaveBeenCalledTimes(2);
    });
    expect(mocks.catastoGetDistrettoKpi).not.toHaveBeenCalled();
  });

  test("shows loading placeholders and skips loading without a token", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    render(<CatastoDistrettiPage />);
    await act(async () => {});

    expect(screen.getByText("aggiornamento")).toBeInTheDocument();
    expect(screen.getByText("Caricamento…", { selector: "p.text-sm" })).toBeInTheDocument();
    expect(screen.getByText(/Caricamento… \| Sto caricando i distretti dal backend\./)).toBeInTheDocument();
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(6);
    expect(
      screen.queryByText("Nessun distretto con indicatori disponibili per l'anno selezionato."),
    ).not.toBeInTheDocument();
    expect(mocks.catastoListDistretti).not.toHaveBeenCalled();
    expect(mocks.catastoGetImportHistory).not.toHaveBeenCalled();
  });

  test("shows the error message of a failed load", async () => {
    mocks.catastoListDistretti.mockRejectedValue(new Error("boom"));
    render(<CatastoDistrettiPage />);

    expect(await screen.findByText("boom")).toBeInTheDocument();
    expect(screen.getByText("Errore caricamento")).toBeInTheDocument();
    expect(screen.getByText("anno 2026")).toBeInTheDocument();
    expect(mocks.catastoGetDistrettoKpi).not.toHaveBeenCalled();
  });

  test("uses the fallback message for non-Error failures", async () => {
    mocks.catastoGetImportHistory.mockRejectedValue("offline");
    render(<CatastoDistrettiPage />);

    expect(await screen.findByText("Errore caricamento distretti")).toBeInTheDocument();
  });

  test("opens the modal from a spotlight card", async () => {
    render(<CatastoDistrettiPage />);
    await screen.findByText("1 distretti");

    const spotlightCard = screen
      .getAllByRole("button")
      .find((button) => button.textContent?.startsWith("1Distretto 01"));
    fireEvent.click(spotlightCard as HTMLElement);
    expect(await screen.findByTestId("distretto-gis-preview")).toHaveTextContent("GIS 01 Sinis Nord Est");
  });
  test.each([
    {
      label: "a rejected KPI request",
      kpiResult: new Error("kpi missing"),
      expected: { priority: 0, coverage: 0, valore: 0, coverageCell: "—Nessun indicatore", rankedWithKpi: false },
    },
    {
      label: "a populated KPI",
      kpiResult: kpi({
        anomalie_error: 3,
        totale_anomalie: 7,
        totale_utenze: 9,
        importo_totale_0648: "120.5",
        importo_totale_0985: "30",
        superficie_irrigabile_mq: "25000",
      }),
      expected: { priority: 3184, coverage: 2.5, valore: 150.5, coverageCell: "2,5 ha12 particelle", rankedWithKpi: true },
    },
    {
      label: "a KPI with null counters and empty amounts",
      kpiResult: kpi({
        anomalie_error: null,
        totale_anomalie: null,
        totale_utenze: null,
        importo_totale_0648: "",
        importo_totale_0985: null,
        superficie_irrigabile_mq: "",
      }),
      expected: { priority: 0, coverage: 0, valore: 0, coverageCell: "0,0 ha12 particelle", rankedWithKpi: true },
    },
    {
      label: "a KPI with non numeric amounts",
      kpiResult: kpi({ importo_totale_0648: "abc", importo_totale_0985: "1", superficie_irrigabile_mq: "xyz" }),
      expected: { priority: 29, coverage: Number.NaN, valore: Number.NaN, coverageCell: "0,0 ha12 particelle", rankedWithKpi: true },
    },
  ])("derives the table row metrics from $label", async ({ kpiResult, expected }) => {
    mocks.catastoListDistretti.mockResolvedValue([distretto("dx", "8", "Canaletta")]);
    if (kpiResult instanceof Error) {
      mocks.catastoGetDistrettoKpi.mockRejectedValue(kpiResult);
    } else {
      mocks.catastoGetDistrettoKpi.mockResolvedValue(kpiResult);
    }
    render(<CatastoDistrettiPage />);
    await screen.findByText("1 distretti");

    const accessors = Object.fromEntries(mocks.table.accessorValues);
    expect(accessors["dx:distretto"]).toBe("8");
    expect(accessors["dx:priority"]).toBe(expected.priority);
    expect(accessors["dx:coverage"]).toBe(expected.coverage);
    expect(accessors["dx:valore"]).toBe(expected.valore);
    expect(cellText("dx", "coverage")).toBe(expected.coverageCell);
    expect(mocks.chart.barData.slice(-2)[0]).toHaveLength(expected.rankedWithKpi ? 1 : 0);
  });

  test.each([
    { label: "no import history", history: [], anno: "2026", notice: null, kpiYears: [2026] },
    { label: "an older latest import", history: [2024, 2025], anno: "2025", notice: "L'anno corrente (2026) non risulta ancora caricato. Mostro i dati dell'anno 2025.", kpiYears: [2025] },
    { label: "the current year imported", history: [2026], anno: "2026", notice: null, kpiYears: [2026] },
    { label: "a future year imported", history: [2027], anno: "2027", notice: null, kpiYears: [2027] },
  ])("resolves the campaign year and notice with $label", async ({ history, anno, notice, kpiYears }) => {
    mocks.catastoGetImportHistory.mockResolvedValue(
      history.map((year, index) => ({ id: index + 1, filename: `${year}.xlsx`, status: "completed", anno_campagna: year })),
    );
    render(<CatastoDistrettiPage />);

    expect(await screen.findByText(`anno ${anno}`)).toBeInTheDocument();
    await screen.findByText("1 distretti");
    if (notice) {
      expect(screen.getByText(notice)).toBeInTheDocument();
    } else {
      expect(screen.queryByText(/non risulta ancora caricato/)).not.toBeInTheDocument();
    }
    expect(mocks.catastoListDistretti).toHaveBeenCalledTimes(anno === "2026" ? 1 : 2);
    expect(mocks.catastoGetImportHistory).toHaveBeenCalledTimes(anno === "2026" ? 1 : 2);
    expect(mocks.catastoGetDistrettoKpi.mock.calls.map((call) => call.slice(1))).toEqual(
      kpiYears.map((year) => ["distretto-1", year]),
    );
  });
});
