import { createContext, useContext, type ReactElement, type ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import CatastoDistrettiPage from "@/components/catasto/statistiche/distretti-view";

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  catastoListDistretti: vi.fn(),
  catastoGetImportHistory: vi.fn(),
  catastoGetDistrettoKpi: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/api/catasto", () => ({
  catastoListDistretti: mocks.catastoListDistretti,
  catastoGetImportHistory: mocks.catastoGetImportHistory,
  catastoGetDistrettoKpi: mocks.catastoGetDistrettoKpi,
}));

vi.mock("@/components/catasto/distretti/distretto-gis-preview", () => ({
  DistrettoGisPreview: ({
    distretto,
    kpi,
  }: {
    distretto: { num_distretto: string };
    kpi: { totale_utenze: number } | null;
  }) => (
    <div data-testid="distretto-gis-preview">
      GIS {distretto.num_distretto} kpi:{kpi ? kpi.totale_utenze : "none"}
    </div>
  ),
}));

type ChartRow = Record<string, unknown>;
type TickRenderer = (props: { x?: number | string; y?: number | string; payload?: { value?: string } }) => ReactElement;
type LabelFormatter = (label: unknown, payload?: Array<{ payload?: unknown }>) => string;
type ValueFormatter = (value: unknown) => string;

// Recharts is replaced by a thin harness that invokes the callbacks the view
// passes in (custom ticks, tooltip formatters, axis formatters) with the chart
// data, so their real output can be asserted in jsdom.
vi.mock("recharts", async () => {
  const ChartData = createContext<ChartRow[]>([]);

  function ResponsiveContainer({ children }: { children?: ReactNode }) {
    return <div>{children}</div>;
  }
  function BarChart({ data, children }: { data: ChartRow[]; children?: ReactNode }) {
    return (
      <ChartData.Provider value={data}>
        <div data-testid="bar-chart">{children}</div>
      </ChartData.Provider>
    );
  }
  function XAxis({ dataKey, tick }: { dataKey: string; tick: TickRenderer }) {
    const data = useContext(ChartData);
    return (
      <svg data-testid="x-axis">
        {data.map((entry, index) => (
          <g key={String(entry[dataKey])} data-testid="x-tick">
            {tick({
              x: index % 2 === 0 ? index * 10 : String(index * 10),
              y: index % 2 === 0 ? 5 : "5",
              payload: { value: String(entry[dataKey]) },
            })}
          </g>
        ))}
        <g data-testid="x-tick-empty">{tick({})}</g>
      </svg>
    );
  }
  function YAxis({ tickFormatter }: { tickFormatter?: (value: unknown) => string }) {
    return <div data-testid="y-axis">{tickFormatter ? tickFormatter("12500") : "no-formatter"}</div>;
  }
  function Tooltip({ labelFormatter, formatter }: { labelFormatter: LabelFormatter; formatter?: ValueFormatter }) {
    const data = useContext(ChartData);
    return (
      <div data-testid="tooltip">
        {data.map((entry) => (
          <span key={String(entry.name)} data-testid="tooltip-label">
            {labelFormatter(entry.name, [{ payload: entry }])}
          </span>
        ))}
        <span data-testid="tooltip-label-empty">[{labelFormatter("x", undefined)}]</span>
        <span data-testid="tooltip-label-nofull">[{labelFormatter("x", [{ payload: {} }])}]</span>
        {formatter ? (
          <span data-testid="tooltip-values">
            {[1500, "2500", undefined].map((value) => formatter(value)).join(" | ")}
          </span>
        ) : null}
      </div>
    );
  }
  function Bar({ dataKey, children }: { dataKey: string; children?: ReactNode }) {
    return <div data-testid={`bar-${dataKey}`}>{children}</div>;
  }
  function Cell({ fill }: { fill: string }) {
    return <span data-testid="cell" data-fill={fill} />;
  }
  function CartesianGrid() {
    return null;
  }
  return { ResponsiveContainer, BarChart, XAxis, YAxis, Tooltip, Bar, Cell, CartesianGrid };
});

const NOW_YEAR = new Date().getFullYear();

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
    anno: NOW_YEAR,
    num_distretto: "00",
    totale_particelle: 0,
    totale_utenze: 0,
    totale_anomalie: 0,
    anomalie_error: 0,
    importo_totale_0648: "0",
    importo_totale_0985: "0",
    superficie_irrigabile_mq: "0",
    ...overrides,
  };
}

function batch(anno: number | null, status = "completed") {
  return { id: `b-${anno}-${status}`, filename: "f.xlsx", status, anno_campagna: anno };
}

function getCard(title: string): HTMLElement {
  const article = screen.getByText(title).closest("article");
  if (!article) throw new Error(`card ${title} not found`);
  return article;
}

function getTableRow(text: string): HTMLElement {
  const row = screen.getByRole("table").querySelector("tbody");
  const match = Array.from(row?.querySelectorAll("tr") ?? []).find((tr) => tr.textContent?.includes(text));
  if (!match) throw new Error(`row ${text} not found`);
  return match as HTMLElement;
}

describe("CatastoDistrettiPage view coverage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.catastoGetImportHistory.mockResolvedValue([batch(NOW_YEAR)]);
  });

  test("without a token it never fetches and keeps the loading placeholders", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);

    render(<CatastoDistrettiPage />);

    expect(screen.getByText("aggiornamento")).toBeInTheDocument();
    expect(within(getCard("Distretti attivi")).getByText("—")).toBeInTheDocument();
    expect(screen.getAllByText("Caricamento…").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Sto caricando i distretti dal backend.")).toBeInTheDocument();
    expect(
      screen.queryByText(/Nessun distretto con indicatori disponibili/),
    ).not.toBeInTheDocument();
    await Promise.resolve();
    expect(mocks.catastoListDistretti).not.toHaveBeenCalled();
    expect(mocks.catastoGetImportHistory).not.toHaveBeenCalled();
  });

  test("shows the backend error message in a danger banner", async () => {
    mocks.catastoListDistretti.mockRejectedValue(new Error("Backend non raggiungibile"));

    render(<CatastoDistrettiPage />);

    expect(await screen.findByText("Backend non raggiungibile")).toBeInTheDocument();
    expect(screen.getByText("Errore caricamento")).toBeInTheDocument();
    expect(screen.getByText(`anno ${NOW_YEAR}`)).toBeInTheDocument();
  });

  test("falls back to a generic message when the failure is not an Error", async () => {
    mocks.catastoListDistretti.mockRejectedValue("boom");

    render(<CatastoDistrettiPage />);

    expect(await screen.findByText("Errore caricamento distretti")).toBeInTheDocument();
  });

  test("renders empty states when the backend returns no districts", async () => {
    mocks.catastoListDistretti.mockResolvedValue([distretto("fd", "FD", "Fuori distretto")]);
    mocks.catastoGetImportHistory.mockResolvedValue([]);

    render(<CatastoDistrettiPage />);

    expect(await screen.findByText("0 distretti")).toBeInTheDocument();
    expect(screen.getByText("Nessun distretto con indicatori disponibili per l'anno selezionato.")).toBeInTheDocument();
    expect(screen.getByText("Nessun distretto")).toBeInTheDocument();
    expect(screen.getByText("Non risultano distretti disponibili.")).toBeInTheDocument();
    expect(within(getCard("Distretti attivi")).getByText("0/0")).toBeInTheDocument();
    expect(within(getCard("Pressione anomalie")).getByText("0 errori · 0% quota error")).toBeInTheDocument();
    expect(screen.queryByText("Distretti senza indicatori")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText("Anno campagna", { selector: "p" })).not.toBeInTheDocument();
    expect(mocks.catastoGetDistrettoKpi).not.toHaveBeenCalled();
  });

  test("switches to the latest imported past year and warns that the current year is missing", async () => {
    const pastYear = NOW_YEAR - 1;
    mocks.catastoGetImportHistory.mockResolvedValue([
      batch(pastYear - 1),
      batch(pastYear),
      batch(NOW_YEAR + 3, "failed"),
      batch(null),
    ]);
    mocks.catastoListDistretti.mockResolvedValue([distretto("d1", "01", "Uno")]);
    mocks.catastoGetDistrettoKpi.mockResolvedValue(kpi({ totale_utenze: 3 }));

    render(<CatastoDistrettiPage />);

    const notice = `L'anno corrente (${NOW_YEAR}) non risulta ancora caricato. Mostro i dati dell'anno ${pastYear}.`;
    expect(await screen.findByText(notice)).toBeInTheDocument();
    await waitFor(() => expect(mocks.catastoGetDistrettoKpi).toHaveBeenCalledWith("token", "d1", pastYear));
    expect(mocks.catastoGetDistrettoKpi).not.toHaveBeenCalledWith("token", "d1", NOW_YEAR);
    expect(await screen.findByText(`anno ${pastYear}`)).toBeInTheDocument();
    expect(screen.getByRole("combobox")).toHaveValue(String(pastYear));
    expect(screen.getByText(notice)).toBeInTheDocument();
  });

  test("switches to a future imported year without any notice", async () => {
    const futureYear = NOW_YEAR + 1;
    mocks.catastoGetImportHistory.mockResolvedValue([batch(futureYear)]);
    mocks.catastoListDistretti.mockResolvedValue([distretto("d1", "01", "Uno")]);
    mocks.catastoGetDistrettoKpi.mockResolvedValue(kpi({}));

    render(<CatastoDistrettiPage />);

    await waitFor(() => expect(mocks.catastoGetDistrettoKpi).toHaveBeenCalledWith("token", "d1", futureYear));
    expect(await screen.findByText(`anno ${futureYear}`)).toBeInTheDocument();
    expect(screen.queryByText(/non risulta ancora caricato/)).not.toBeInTheDocument();
  });

  test("reloads KPIs when the user picks another campaign year", async () => {
    mocks.catastoGetImportHistory.mockResolvedValue([]);
    mocks.catastoListDistretti.mockResolvedValue([distretto("d1", "01", "Uno")]);
    mocks.catastoGetDistrettoKpi.mockResolvedValue(kpi({}));

    render(<CatastoDistrettiPage />);

    await waitFor(() => expect(mocks.catastoGetDistrettoKpi).toHaveBeenCalledWith("token", "d1", NOW_YEAR));
    const select = screen.getByRole("combobox");
    expect(Array.from((select as HTMLSelectElement).options).map((o) => o.value)).toEqual(
      [NOW_YEAR + 1, NOW_YEAR, NOW_YEAR - 1, NOW_YEAR - 2].map(String),
    );

    fireEvent.change(select, { target: { value: String(NOW_YEAR - 2) } });

    await waitFor(() => expect(mocks.catastoGetDistrettoKpi).toHaveBeenCalledWith("token", "d1", NOW_YEAR - 2));
    expect(await screen.findByText(`anno ${NOW_YEAR - 2}`)).toBeInTheDocument();
  });

  test("keeps the year picked by the user even when another year is the latest imported", async () => {
    mocks.catastoGetImportHistory.mockResolvedValue([batch(NOW_YEAR - 1), batch(NOW_YEAR - 2)]);
    mocks.catastoListDistretti.mockResolvedValue([distretto("d1", "01", "Uno")]);
    mocks.catastoGetDistrettoKpi.mockImplementation(async (_token: string, _id: string, anno: number) =>
      kpi({ totale_utenze: anno }),
    );

    render(<CatastoDistrettiPage />);
    await screen.findByText(`anno ${NOW_YEAR - 1}`);
    const select = screen.getByRole("combobox");

    fireEvent.change(select, { target: { value: String(NOW_YEAR - 2) } });
    expect(await screen.findByText(`anno ${NOW_YEAR - 2}`)).toBeInTheDocument();
    expect(select).toHaveValue(String(NOW_YEAR - 2));
    expect(screen.getByText("Utenze totali").nextElementSibling).toHaveTextContent(String(NOW_YEAR - 2));
    expect(screen.queryByText(/non risulta ancora caricato/)).not.toBeInTheDocument();

    fireEvent.change(select, { target: { value: String(NOW_YEAR) } });
    expect(await screen.findByText(`anno ${NOW_YEAR}`)).toBeInTheDocument();
    expect(
      screen.getByText(
        `L'anno ${NOW_YEAR} non risulta ancora caricato: i valori possono essere a zero. Ultimo anno caricato: ${NOW_YEAR - 1}.`,
      ),
    ).toBeInTheDocument();
  });

  test.each(["resolves", "rejects"])("ignores a previous year request that %s late", async (outcome) => {
    let settleSlow: () => void = () => undefined;
    mocks.catastoListDistretti
      .mockImplementationOnce(
        () =>
          new Promise((resolve, reject) => {
            settleSlow = () =>
              outcome === "resolves" ? resolve([distretto("old", "09", "Vecchio")]) : reject(new Error("Errore vecchio"));
          }),
      )
      .mockResolvedValue([distretto("d1", "01", "Uno")]);
    mocks.catastoGetDistrettoKpi.mockResolvedValue(kpi({}));

    render(<CatastoDistrettiPage />);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: String(NOW_YEAR - 1) } });
    await screen.findByText("1 distretti");

    await act(async () => {
      settleSlow();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(getTableRow("Distretto 01")).toBeInTheDocument();
    expect(screen.queryByText("Vecchio")).not.toBeInTheDocument();
    expect(screen.queryByText("Errore vecchio")).not.toBeInTheDocument();
  });

  test("clears the previous year's numbers when the newly picked year fails to load", async () => {
    mocks.catastoListDistretti.mockResolvedValueOnce([distretto("d1", "01", "Uno")]).mockRejectedValueOnce(new Error("Timeout"));
    mocks.catastoGetDistrettoKpi.mockResolvedValue(kpi({}));

    render(<CatastoDistrettiPage />);
    await screen.findByText("1 distretti");
    fireEvent.change(screen.getByRole("combobox"), { target: { value: String(NOW_YEAR - 1) } });

    expect(await screen.findByText("Timeout")).toBeInTheDocument();
    expect(await screen.findByText("0 distretti")).toBeInTheDocument();
  });

  test("ranks districts, colours priorities, renders charts and table columns", async () => {
    mocks.catastoListDistretti.mockResolvedValue([
      distretto("d-stable", "01", "Stabile Nord"),
      distretto("d-medium", "02", null),
      distretto("d-high", "03", "Distretto con nome molto lungo davvero"),
      distretto("d-nokpi", "04", "Senza indicatori", false),
      distretto("d-sparse", "05", "Dati parziali"),
      distretto("fd", "FD", "Fuori distretto"),
    ]);
    mocks.catastoGetDistrettoKpi.mockImplementation(async (_token: string, id: string) => {
      switch (id) {
        case "d-stable":
          return kpi({
            totale_utenze: 10,
            totale_particelle: 1500,
            importo_totale_0648: "1000",
            importo_totale_0985: "500",
            superficie_irrigabile_mq: "250000",
          });
        case "d-medium":
          return kpi({
            totale_utenze: 4,
            totale_particelle: 20,
            totale_anomalie: 5,
            anomalie_error: 0,
            importo_totale_0648: "200",
            importo_totale_0985: "",
            superficie_irrigabile_mq: "",
          });
        case "d-high":
          return kpi({
            totale_utenze: 2,
            totale_particelle: 7,
            totale_anomalie: 30,
            anomalie_error: 2,
            importo_totale_0648: "",
            importo_totale_0985: "300",
            superficie_irrigabile_mq: "100000",
          });
        case "d-sparse":
          return {
            distretto_id: id,
            anno: NOW_YEAR,
            num_distretto: "05",
            importo_totale_0648: "abc",
            importo_totale_0985: "0",
          };
        default:
          throw new Error("kpi missing");
      }
    });

    render(<CatastoDistrettiPage />);

    expect(await screen.findByText("5 distretti")).toBeInTheDocument();

    // KPI cards and totals (rows without KPI are excluded from totals)
    expect(within(getCard("Distretti attivi")).getByText("4/5")).toBeInTheDocument();
    expect(within(getCard("Superficie irrigabile")).getByText("35.0 ha")).toBeInTheDocument();
    expect(within(getCard("Pressione anomalie")).getByText("35")).toBeInTheDocument();
    expect(within(getCard("Pressione anomalie")).getByText("2 errori · 6% quota error")).toBeInTheDocument();
    expect(screen.getByText("Utenze totali").nextElementSibling).toHaveTextContent("16");

    // Status breakdown, including the "without KPI" progress row
    expect(screen.getByText("Distretti con indicatori").nextElementSibling).toHaveTextContent("4 · 80%");
    expect(screen.getByText("Distretti senza indicatori").nextElementSibling).toHaveTextContent("1 · 20%");
    expect(screen.getByText("Distretti stabili").nextElementSibling).toHaveTextContent("2 · 40%");
    expect(screen.getByText("Distretti con anomalie").nextElementSibling).toHaveTextContent("2 · 40%");

    // Spotlight: top 3 by priority score with tone labels
    const spotlight = getCard("Focus operativo");
    const spotlightButtons = within(spotlight).getAllByRole("button");
    expect(spotlightButtons).toHaveLength(3);
    expect(spotlightButtons[0]).toHaveTextContent("Distretto 03");
    expect(within(spotlightButtons[0]).getByText("Alta")).toHaveClass("bg-rose-50");
    expect(spotlightButtons[0]).toHaveTextContent("30 anomalie · 2 errori · 2 utenze");
    expect(spotlightButtons[0]).toHaveTextContent("10,0 ha");
    expect(spotlightButtons[1]).toHaveTextContent("Distretto 02");
    expect(within(spotlightButtons[1]).getByText("Media")).toHaveClass("bg-amber-50");
    expect(spotlightButtons[1]).toHaveTextContent("Nome non disponibile");
    expect(spotlightButtons[1]).toHaveTextContent("0,0 ha");
    expect(spotlightButtons[2]).toHaveTextContent("Distretto 01");
    expect(within(spotlightButtons[2]).getByText("Stabile")).toHaveClass("bg-emerald-50");

    // Charts: operational top list and economic ranking
    const [operationalChart, economicChart] = screen.getAllByTestId("bar-chart");
    const opLabels = within(operationalChart).getAllByTestId("tooltip-label").map((el) => el.textContent);
    expect(opLabels).toEqual([
      "Distretto 03 · Distretto con nome molto lungo davvero",
      "Distretto 02",
      "Distretto 01 · Stabile Nord",
      "Distretto 05 · Dati parziali",
    ]);
    expect(within(operationalChart).getByTestId("tooltip-label-empty")).toHaveTextContent("[]");
    expect(within(operationalChart).getByTestId("tooltip-label-nofull")).toHaveTextContent("[]");
    expect(within(operationalChart).queryByTestId("tooltip-values")).not.toBeInTheDocument();
    expect(within(operationalChart).getByTestId("y-axis")).toHaveTextContent("no-formatter");

    const opTicks = within(operationalChart).getAllByTestId("x-tick");
    expect(opTicks[0].querySelector("g")).toHaveAttribute("transform", "translate(0,5)");
    expect(opTicks[0].querySelectorAll("tspan")[0]).toHaveTextContent("D03");
    expect(opTicks[0].querySelectorAll("tspan")[1]).toHaveTextContent("Distretto con nome…");
    expect(opTicks[1].querySelector("g")).toHaveAttribute("transform", "translate(10,5)");
    expect(opTicks[1].querySelectorAll("tspan")[1]).toHaveTextContent(/^Senza nome$/);
    const emptyTick = within(operationalChart).getByTestId("x-tick-empty");
    expect(emptyTick.querySelector("g")).toHaveAttribute("transform", "translate(0,0)");
    expect(emptyTick.querySelectorAll("tspan")).toHaveLength(1);
    expect(emptyTick.querySelector("tspan")).toHaveTextContent("");

    const anomalieCells = within(within(operationalChart).getByTestId("bar-anomalie")).getAllByTestId("cell");
    expect(anomalieCells.map((c) => c.getAttribute("data-fill"))).toEqual(["#14532d", "#166534", "#047857", "#0f766e"]);
    const erroriCells = within(within(operationalChart).getByTestId("bar-errori")).getAllByTestId("cell");
    expect(erroriCells[0]).toHaveAttribute("data-fill", "#f97316");

    const ecoLabels = within(economicChart).getAllByTestId("tooltip-label").map((el) => el.textContent);
    expect(ecoLabels).toEqual([
      "Distretto 01 · Stabile Nord",
      "Distretto 03 · Distretto con nome molto lungo davvero",
      "Distretto 02",
      "Distretto 05 · Dati parziali",
    ]);
    expect(within(economicChart).getByTestId("tooltip-values").textContent).toMatch(/^1\.?500\s€ \| 2\.?500\s€ \| 0\s€$/);
    expect(within(economicChart).getByTestId("y-axis").textContent).toMatch(/^12,5\s?k$/i);
    const cells0648 = within(within(economicChart).getByTestId("bar-importo0648")).getAllByTestId("cell");
    expect(cells0648[0]).toHaveAttribute("data-fill", "#1d4e35");
    const cells0985 = within(within(economicChart).getByTestId("bar-importo0985")).getAllByTestId("cell");
    expect(cells0985[0]).toHaveAttribute("data-fill", "#8cb39d");

    // Table: initial ordering by priority and column cells
    const headers = within(screen.getByRole("table")).getAllByRole("columnheader").map((th) => th.textContent);
    expect(headers.map((h) => h?.replace(/[↑↓↕]/g, ""))).toEqual([
      "Distretto",
      "Priorità",
      "Copertura",
      "Utenze",
      "Anomalie",
      "Valore",
    ]);
    const noKpiRow = getTableRow("Distretto 04");
    expect(noKpiRow).toHaveTextContent("Senza indicatori");
    expect(noKpiRow).toHaveTextContent("Nessun indicatore");
    expect(noKpiRow).toHaveTextContent("Nessun importo");
    expect(within(noKpiRow).getAllByText("—").length).toBe(4);
    expect(within(noKpiRow).getByText("Stabile")).toBeInTheDocument();

    const highRow = getTableRow("Distretto 03");
    expect(highRow).toHaveTextContent("10,0 ha");
    expect(highRow).toHaveTextContent("7 particelle");
    expect(highRow).toHaveTextContent("2 errori");
    expect(highRow).toHaveTextContent(/0648 0\s?€/);
    expect(highRow).toHaveTextContent(/300\s?€/);

    const mediumRow = getTableRow("Distretto 02");
    expect(mediumRow).toHaveTextContent("Nome non disponibile");
    expect(mediumRow).toHaveTextContent("0,0 ha");

    const sparseRow = getTableRow("Distretto 05");
    expect(sparseRow).toHaveTextContent("0 errori");
    expect(sparseRow).toHaveTextContent(/0648 0\s?€/);
  });

  test("sorts every table column through its accessor", async () => {
    mocks.catastoListDistretti.mockResolvedValue([
      distretto("a", "01", "Alfa"),
      distretto("b", "02", "Beta"),
      distretto("c", "03", "Gamma"),
    ]);
    mocks.catastoGetDistrettoKpi.mockImplementation(async (_token: string, id: string) => {
      if (id === "c") throw new Error("missing");
      return id === "a"
        ? kpi({ totale_utenze: 1, totale_anomalie: 9, superficie_irrigabile_mq: "10000", importo_totale_0648: "900" })
        : kpi({ totale_utenze: 8, totale_anomalie: 1, superficie_irrigabile_mq: "90000", importo_totale_0648: "100" });
    });

    render(<CatastoDistrettiPage />);
    await screen.findByText("3 distretti");

    const rowOrder = () =>
      Array.from(screen.getByRole("table").querySelectorAll("tbody tr")).map(
        (tr) => tr.querySelector("td p")?.textContent,
      );
    const clickHeader = (name: string) =>
      fireEvent.click(within(screen.getByRole("table")).getByRole("button", { name: new RegExp(`^${name}`) }));

    // initial sort: priority desc -> b (8+25), a (9*25+1), c (0)
    expect(rowOrder()).toEqual(["Distretto 01", "Distretto 02", "Distretto 03"]);

    // numeric columns sort descending first, the text column ascending first;
    // rows without KPI map to -1 / 0 and sink to the bottom.
    clickHeader("Utenze");
    expect(rowOrder()).toEqual(["Distretto 02", "Distretto 01", "Distretto 03"]);

    clickHeader("Anomalie");
    expect(rowOrder()).toEqual(["Distretto 01", "Distretto 02", "Distretto 03"]);

    clickHeader("Copertura");
    expect(rowOrder()).toEqual(["Distretto 02", "Distretto 01", "Distretto 03"]);

    clickHeader("Valore");
    expect(rowOrder()).toEqual(["Distretto 01", "Distretto 02", "Distretto 03"]);

    clickHeader("Distretto");
    expect(rowOrder()).toEqual(["Distretto 01", "Distretto 02", "Distretto 03"]);
    clickHeader("Distretto");
    expect(rowOrder()).toEqual(["Distretto 03", "Distretto 02", "Distretto 01"]);
  });

  test("spotlight tolerates KPI payloads with missing counters", async () => {
    mocks.catastoListDistretti.mockResolvedValue([distretto("d1", "07", "Parziale")]);
    mocks.catastoGetDistrettoKpi.mockResolvedValue({
      distretto_id: "d1",
      anno: NOW_YEAR,
      num_distretto: "07",
      importo_totale_0648: "40",
      importo_totale_0985: "2",
    });

    render(<CatastoDistrettiPage />);
    await screen.findByText("1 distretti");

    const [button] = within(getCard("Focus operativo")).getAllByRole("button");
    expect(button).toHaveTextContent("0 anomalie · 0 errori · 0 utenze");
    expect(button).toHaveTextContent(/42\s€/);
    expect(button).toHaveTextContent("0,0 ha");
    expect(within(button).getByText("Stabile")).toBeInTheDocument();
  });

  test("opens the detail modal from spotlight and table and closes it", async () => {
    mocks.catastoListDistretti.mockResolvedValue([
      distretto("d1", "01", "Uno"),
      distretto("d2", "02", null),
    ]);
    mocks.catastoGetDistrettoKpi.mockImplementation(async (_token: string, id: string) =>
      id === "d1" ? kpi({ totale_utenze: 6 }) : kpi({ totale_utenze: 2, totale_anomalie: 1 }),
    );

    render(<CatastoDistrettiPage />);
    await screen.findByText("2 distretti");

    const spotlight = getCard("Focus operativo");
    fireEvent.click(within(spotlight).getAllByRole("button")[0]);

    expect(await screen.findByTestId("distretto-gis-preview")).toHaveTextContent("GIS 02 kpi:2");
    expect(screen.getByText("Dettaglio distretto aperto dalla lista distretti.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    await waitFor(() => expect(screen.queryByTestId("distretto-gis-preview")).not.toBeInTheDocument());

    fireEvent.click(getTableRow("Distretto 01"));
    expect(await screen.findByTestId("distretto-gis-preview")).toHaveTextContent("GIS 01 kpi:6");
    expect(screen.getAllByText("Uno").length).toBeGreaterThan(1);
  });
});
