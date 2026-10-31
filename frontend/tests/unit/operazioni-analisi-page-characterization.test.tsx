import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import AnalisiPage from "@/app/operazioni/analisi/page";

const mocks = vi.hoisted(() => ({
  getAnalyticsSummary: vi.fn(),
  getAnalyticsFuel: vi.fn(),
  getAnalyticsKm: vi.fn(),
  getAnalyticsWorkHours: vi.fn(),
  getAnalyticsAnomalies: vi.fn(),
  getAnalyticsAvailablePeriods: vi.fn(),
  getUnresolvedTransactions: vi.fn(),
  getOperatorDetail: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, onClick }: { href: string; children: ReactNode; onClick?: () => void }) => (
    <a href={href} onClick={onClick}>
      {children}
    </a>
  ),
}));

// Chart primitives are replaced by plain nodes that call the formatter/label
// callbacks, so their output is observable in the DOM.
vi.mock("recharts", () => {
  function Wrapper({ children }: { children?: ReactNode }) {
    return <div>{children}</div>;
  }
  type PieLabel = (entry: { name?: string; percent?: number }) => string;
  return {
    ResponsiveContainer: Wrapper,
    BarChart: Wrapper,
    Bar: Wrapper,
    LineChart: Wrapper,
    Line: Wrapper,
    PieChart: Wrapper,
    Pie: ({ label }: { label?: PieLabel }) => (
      <div>{label ? `pie:${label({ name: "Scavo", percent: 0.25 })}|${label({})}` : "pie"}</div>
    ),
    XAxis: () => <div />,
    YAxis: () => <div />,
    CartesianGrid: () => <div />,
    Tooltip: ({ formatter }: { formatter?: (v: unknown) => string[] }) => (
      <div>{formatter ? `tooltip:${formatter(7).join("/")}` : "tooltip"}</div>
    ),
    Legend: () => <div />,
  };
});

vi.mock("@/components/operazioni/operazioni-module-page", () => ({
  OperazioniModulePage: ({ children }: { children: () => ReactNode }) => <div>{children()}</div>,
}));

vi.mock("@/features/operazioni/api/client", () => mocks);

const emptyFuel = {
  time_series: [], cost_series: [], top_vehicles: [], top_operators: [],
  total_liters: 0, total_cost: 0, avg_liters_per_refuel: 0,
};
const emptyKm = {
  time_series: [], top_vehicles: [], top_operators: [], total_km: 0, avg_km_per_session: 0,
  longest_session: null, shortest_session: null,
};
const emptyHours = {
  time_series: [], top_operators: [], by_team: [], by_category: [], total_hours: 0, avg_hours_per_operator: 0,
};
const emptyAnomalies = { items: [], total: 0, by_type: {}, by_severity: {} };

function vehicle(id: string, extra: Record<string, unknown> = {}) {
  return { id, label: `Mezzo ${id}`, total_liters: 10, total_cost: 20, refuel_count: 1, ...extra };
}

function operatorDetail(extra: Record<string, unknown> = {}) {
  return {
    operator: { id: "op-1", role: null, email: null, username: null, enabled: false },
    stats: {
      total_liters: "", total_fuel_cost: "abc", total_km_travelled: "12.5",
      most_used_vehicle: { vehicle_label: "Iveco Daily" },
    },
    current_fuel_cards: [{ id: "c1", codice: null, pan: "PAN-1" }, { id: "c2", codice: "TESS-2", pan: "PAN-2" }],
    recent_fuel_logs: [],
    ...extra,
  };
}

function anomaly(id: string, type: string, details: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  return {
    id, type, severity: "low", description: `Descrizione ${id}`, entity_id: null, entity_label: null,
    detected_at: "2026-07-01T08:30:00Z", details, ...extra,
  };
}

function renderPage() {
  return render(<AnalisiPage />);
}

async function openTab(name: RegExp) {
  fireEvent.click(await screen.findByRole("button", { name }));
}

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.getAnalyticsAvailablePeriods.mockResolvedValue({ years: [], quarters: [], months: [] });
  mocks.getAnalyticsSummary.mockResolvedValue({
    period_label: "Periodo test", total_km: 1200, total_liters: 300, total_fuel_cost: 450,
    total_work_hours: 80, work_hours_source: "manual", active_sessions: 0, anomaly_count: 0,
    avg_consumption_l_per_100km: 8.5,
  });
  mocks.getAnalyticsFuel.mockResolvedValue(emptyFuel);
  mocks.getAnalyticsKm.mockResolvedValue(emptyKm);
  mocks.getAnalyticsWorkHours.mockResolvedValue(emptyHours);
  mocks.getAnalyticsAnomalies.mockResolvedValue(emptyAnomalies);
  mocks.getUnresolvedTransactions.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 10 });
});

describe("AnalisiContent header, KPI and quick filters", () => {
  test("renders summary KPIs without session source and toggles date controls", async () => {
    renderPage();
    expect(await screen.findByText("Periodo test")).toBeInTheDocument();
    expect(screen.getByText("8.5")).toBeInTheDocument();
    expect(screen.queryByText("Da sessioni veicolo")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Anomalie/ })).toHaveTextContent(/^Anomalie$/);

    const [fromInput, toInput] = screen.getAllByDisplayValue(/\d{4}-\d{2}-\d{2}/);
    fireEvent.change(fromInput, { target: { value: "2026-01-01" } });
    fireEvent.change(toInput, { target: { value: "2026-02-01" } });
    fireEvent.change(screen.getByDisplayValue("Mensile"), { target: { value: "week" } });
    await waitFor(() => {
      expect(mocks.getAnalyticsSummary).toHaveBeenLastCalledWith({ from_date: "2026-01-01", to_date: "2026-02-01" });
    });
    await waitFor(() => {
      expect(mocks.getAnalyticsFuel).toHaveBeenLastCalledWith({ from_date: "2026-01-01", to_date: "2026-02-01", granularity: "week" });
    });
  });

  test("session source, null consumption and anomaly badge", async () => {
    mocks.getAnalyticsSummary.mockResolvedValue({
      period_label: "P", total_km: 0, total_liters: 0, total_fuel_cost: 0, total_work_hours: 0,
      work_hours_source: "session", active_sessions: 2, anomaly_count: 3, avg_consumption_l_per_100km: null,
    });
    renderPage();
    expect(await screen.findByText("Da sessioni veicolo")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Anomalie/ })).toHaveTextContent("Anomalie3");
  });

  test("failed summary and periods leave KPI strip and quick filters empty", async () => {
    mocks.getAnalyticsSummary.mockRejectedValue(new Error("x"));
    mocks.getAnalyticsAvailablePeriods.mockRejectedValue(new Error("y"));
    renderPage();
    await waitFor(() => expect(mocks.getAnalyticsSummary).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText("Km totali")).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Anno" })).not.toBeInTheDocument();
  });

  test("quick filters apply year, quarter and month periods", async () => {
    mocks.getAnalyticsAvailablePeriods.mockResolvedValue({
      years: [2025],
      quarters: [{ year: 2025, quarter: 2, label: "Q2 2025", from_date: "2025-04-01", to_date: "2025-06-30" }],
      months: [{ year: 2025, month: 5, label: "Maggio 2025", from_date: "2025-05-01", to_date: "2025-05-31" }],
    });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Maggio 2025" }));
    await waitFor(() => {
      expect(mocks.getAnalyticsFuel).toHaveBeenLastCalledWith({ from_date: "2025-05-01", to_date: "2025-05-31", granularity: "day" });
    });
    expect(screen.getByRole("button", { name: "Maggio 2025" })).toHaveClass("bg-blue-600");

    fireEvent.click(screen.getByRole("button", { name: "Trimestre" }));
    fireEvent.click(screen.getByRole("button", { name: "Q2 2025" }));
    await waitFor(() => {
      expect(mocks.getAnalyticsFuel).toHaveBeenLastCalledWith({ from_date: "2025-04-01", to_date: "2025-06-30", granularity: "month" });
    });
    expect(screen.getByRole("button", { name: "Q2 2025" })).toHaveClass("bg-blue-600");

    fireEvent.click(screen.getByRole("button", { name: "Anno" }));
    expect(screen.getByRole("button", { name: "2025" })).toHaveClass("bg-gray-100");
    fireEvent.click(screen.getByRole("button", { name: "2025" }));
    await waitFor(() => {
      expect(mocks.getAnalyticsSummary).toHaveBeenLastCalledWith({ from_date: "2025-01-01", to_date: "2025-12-31" });
    });
    expect(screen.getByRole("button", { name: "2025" })).toHaveClass("bg-blue-600");
  });
});

describe("AnalisiContent quick filter chips per type", () => {
  test("shows only the chips of the selected type and applies each period with its granularity", async () => {
    mocks.getAnalyticsAvailablePeriods.mockResolvedValue({
      years: [2024, 2025],
      quarters: [{ year: 2025, quarter: 1, label: "Q1 2025", from_date: "2025-01-01", to_date: "2025-03-31" }],
      months: [{ year: 2025, month: 4, label: "Aprile 2025", from_date: "2025-04-01", to_date: "2025-04-30" }],
    });
    renderPage();
    const monthChip = await screen.findByRole("button", { name: "Aprile 2025" });
    expect(screen.getByRole("button", { name: "Mese" })).toHaveClass("bg-gray-800");
    expect(screen.getByRole("button", { name: "Anno" })).toHaveClass("text-gray-500");
    expect(screen.queryByRole("button", { name: "Q1 2025" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "2024" })).not.toBeInTheDocument();
    expect(monthChip.parentElement?.children).toHaveLength(1);

    fireEvent.click(monthChip);
    await waitFor(() => {
      expect(mocks.getAnalyticsFuel).toHaveBeenLastCalledWith({ from_date: "2025-04-01", to_date: "2025-04-30", granularity: "day" });
    });

    fireEvent.click(screen.getByRole("button", { name: "Anno" }));
    expect(screen.queryByRole("button", { name: "Aprile 2025" })).not.toBeInTheDocument();
    const yearChips = screen.getByRole("button", { name: "2024" }).parentElement?.children;
    expect(Array.from(yearChips ?? []).map((chip) => chip.textContent)).toEqual(["2024", "2025"]);
    expect(screen.getByRole("button", { name: "2024" })).toHaveClass("bg-gray-100");

    fireEvent.click(screen.getByRole("button", { name: "2024" }));
    await waitFor(() => {
      expect(mocks.getAnalyticsFuel).toHaveBeenLastCalledWith({ from_date: "2024-01-01", to_date: "2024-12-31", granularity: "month" });
    });
    expect(screen.getByRole("button", { name: "2024" })).toHaveClass("bg-blue-600");
    expect(screen.getByRole("button", { name: "2025" })).toHaveClass("bg-gray-100");

    fireEvent.click(screen.getByRole("button", { name: "Mese" }));
    expect(screen.getByRole("button", { name: "Aprile 2025" })).toHaveClass("bg-gray-100");
  });
});

describe("Panels loading errors", () => {
  test.each([
    ["Carburante", "getAnalyticsFuel"],
    ["Chilometri", "getAnalyticsKm"],
    ["Ore lavoro", "getAnalyticsWorkHours"],
    ["Anomalie", "getAnalyticsAnomalies"],
  ] as const)("%s shows the error message or the generic fallback", async (tab, api) => {
    mocks[api].mockRejectedValueOnce(new Error(`errore ${tab}`)).mockResolvedValueOnce(undefined);
    const view = renderPage();
    await openTab(new RegExp(`^${tab}`));
    expect(await screen.findByText(`errore ${tab}`)).toBeInTheDocument();
    view.unmount();
    renderPage();
    await openTab(new RegExp(`^${tab}`));
    expect(await screen.findByText("Errore caricamento")).toBeInTheDocument();
  });
});

describe("CarburantePanel", () => {
  const vehicles = [
    vehicle("v1", { total_km: 100, avg_consumption_l_per_100km: 9, consumption_judgement: "OK", top_stations: [{ station_name: "Q8 Arborea", refuel_count: 2, total_liters: 40, total_cost: 70 }], avg_price_per_liter: 1.75, avg_refuel_cost: 35, avg_liters_per_refuel: 20 }),
    vehicle("v2", { total_liters: 50, total_km: 300, avg_consumption_l_per_100km: 12, consumption_judgement: "Alto", refuel_count: 4 }),
    vehicle("v3", { total_liters: 30, total_cost: 90, consumption_judgement: "Critico", top_stations: [] }),
    vehicle("v4", { total_liters: 5 }),
    vehicle("v5", { total_liters: 4 }),
    vehicle("v6", { total_liters: 3 }),
    vehicle("v7", { label: "Ape Piaggio", total_liters: 2 }),
  ];
  const operators = [
    vehicle("unknown", { total_liters: 80, related: [{ id: "r1", label: "Fiat Doblo", refuel_count: 1, total_liters: 10, total_cost: 15, avg_price_per_liter: 1.5, avg_liters_per_refuel: 10 }, { id: "r2", label: "Fiat Uno", refuel_count: 1, total_liters: 5, total_cost: 8 }] }),
    vehicle("o2", { label: "Mario Rossi", total_km: 50, avg_consumption_l_per_100km: 7, total_cost: 99, refuel_count: 9 }),
    vehicle("o3", { total_liters: 1 }), vehicle("o4", { total_liters: 1 }), vehicle("o5", { total_liters: 1 }),
    vehicle("o6", { total_liters: 1 }), vehicle("o7", { label: "Zeta Bianchi", total_liters: 1 }),
  ];

  test("renders storni, charts, explorers and the unresolved transactions modal", async () => {
    mocks.getAnalyticsFuel.mockResolvedValue({
      ...emptyFuel,
      time_series: [{ period: "2026-01", value: 5 }],
      cost_series: [{ period: "2026-01", value: 9 }],
      top_vehicles: vehicles, top_operators: operators,
      storno_count: 2, storno_liters: 12.5, storno_cost: 30,
    });
    mocks.getUnresolvedTransactions.mockResolvedValue({
      items: [
        { id: "u1", targa: null, fueled_at_iso: null, liters: null, reason_detail: "Tessera sconosciuta" },
        { id: "u2", targa: "AB123CD", fueled_at_iso: "2026-03-04T10:00:00Z", liters: 33, reason_detail: "Targa assente" },
      ],
      total: 12, page: 1, page_size: 10,
    });
    renderPage();

    expect(await screen.findByText("Litri stornati")).toBeInTheDocument();
    expect(screen.getByText("12,5 L")).toBeInTheDocument();
    expect(screen.getByText("tooltip:7 L/Litri")).toBeInTheDocument();
    expect(screen.getByText("tooltip:€ 7/Costo")).toBeInTheDocument();
    expect(screen.getByText(/I mezzi con «—» km/)).toBeInTheDocument();
    expect(screen.getByText(/Gli operatori con «—» km/)).toBeInTheDocument();

    // Vehicle explorer: top 6, show all, sort, search, expand.
    expect(screen.queryByText("Ape Piaggio")).not.toBeInTheDocument();
    const [showVehicles, showOperators] = screen.getAllByRole("button", { name: "Mostra tutti (7)" });
    fireEvent.click(showVehicles);
    expect(screen.getByText("Ape Piaggio")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mostra meno" }));
    const [vehicleSort, operatorSort] = screen.getAllByRole("combobox").slice(-2);
    for (const value of ["km_desc", "consumption_desc", "cost_desc", "refuels_desc", "name_asc", "liters_desc"]) {
      fireEvent.change(vehicleSort, { target: { value } });
      fireEvent.change(operatorSort, { target: { value } });
    }
    fireEvent.change(vehicleSort, { target: { value: "name_asc" } });
    fireEvent.change(screen.getByPlaceholderText("Cerca targa o mezzo"), { target: { value: " mezzo v " } });
    expect(screen.getAllByText("6 risultati")[0]).toBeInTheDocument();
    fireEvent.click(screen.getByText("Mezzo v1"));
    expect(screen.getByText("Q8 Arborea")).toBeInTheDocument();
    expect(screen.getByText("1 stazioni")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Mezzo v3"));
    expect(screen.getByText("Nessuna stazione associata nel periodo.")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Mezzo v1"));
    expect(screen.queryByText("Q8 Arborea")).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Cerca targa o mezzo"), { target: { value: "zzz" } });
    expect(screen.getByText("Nessun veicolo trovato con il filtro corrente.")).toBeInTheDocument();

    // Operator explorer.
    fireEvent.click(showOperators);
    expect(screen.getByText("Zeta Bianchi")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Mario Rossi"));
    expect(screen.getByText("Nessun mezzo associabile nel periodo.")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Non identificato"));
    expect(screen.getByText("Fiat Doblo")).toBeInTheDocument();
    expect(screen.getByText("2 mezzi")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Cerca operatore"), { target: { value: "nessuno" } });
    expect(screen.getByText("Nessun operatore trovato con il filtro corrente.")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Cerca operatore"), { target: { value: "" } });

    const resolve = screen.getByRole("button", { name: "risolvi anomalie" });
    fireEvent.keyDown(resolve, { key: "a" });
    expect(mocks.getUnresolvedTransactions).not.toHaveBeenCalled();
    fireEvent.keyDown(resolve, { key: "Enter" });
    expect(await screen.findByText("Tessera sconosciuta")).toBeInTheDocument();
    expect(screen.getByText("12 in attesa")).toBeInTheDocument();
    expect(screen.getByText(/Mostrate le prime 10 di 12\./)).toBeInTheDocument();
    expect(screen.getByText("AB123CD")).toBeInTheDocument();
    expect(screen.getByText("33 L")).toBeInTheDocument();
    expect(mocks.getUnresolvedTransactions).toHaveBeenCalledWith({ status_filter: "pending", page: 1, page_size: 10 });
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(screen.queryByText("Tessera sconosciuta")).not.toBeInTheDocument();

    fireEvent.keyDown(resolve, { key: " " });
    expect(await screen.findByText("Tessera sconosciuta")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Vai alla coda di revisione →" }));
    expect(screen.queryByText("Tessera sconosciuta")).not.toBeInTheDocument();

    fireEvent.click(resolve);
    expect(await screen.findByText("Tessera sconosciuta")).toBeInTheDocument();
    const closeIcon = screen.getAllByRole("button").find((b) => b.querySelector("svg path[fill-rule='evenodd']"));
    fireEvent.click(closeIcon as HTMLElement);
    expect(screen.queryByText("Tessera sconosciuta")).not.toBeInTheDocument();
  });

  test.each([
    ["absent", {}],
    ["zero", { storno_count: 0, storno_liters: 3, storno_cost: 4 }],
  ])("renders KPIs, the PAIROFF note and empty charts, hiding storni when the count is %s", async (_case, storni) => {
    mocks.getAnalyticsFuel.mockResolvedValue({
      ...emptyFuel, total_liters: 12345.5, total_cost: 10000, avg_liters_per_refuel: 42.5, ...storni,
    });
    renderPage();
    expect(await screen.findByText("Litri netti")).toBeInTheDocument();
    const kpi = (label: string) => (screen.getByText(label).parentElement as HTMLElement).textContent;
    expect(kpi("Litri netti")).toContain("12.345,5 L");
    expect(kpi("Costo netto")).toContain("€ 10.000,00");
    expect(kpi("Media per rifornimento")).toContain("42.5 L");
    expect(screen.getByText("Rifornimenti − storni")).toBeInTheDocument();
    expect(screen.getByText("Nota — Rettifiche PAIROFF Q8 rimosse il 27/04/2026")).toBeInTheDocument();
    expect(screen.getByText(/Eliminati 518 fuel log/)).toHaveTextContent(
      "Eliminati 518 fuel log (259 coppie negativo/positivo, periodo feb 2025 – gen 2026) prodotti dal sistema Q8 come rettifiche di prezzo inter-trimestre (N. Fatt. = PAIROFF). Ogni coppia aveva effetto netto zero su litri e costi — i totali non sono variati. L'import è stato aggiornato: i PAIROFF vengono ora ignorati automaticamente.",
    );
    for (const [value, label] of [["518", "righe rimosse"], ["259", "coppie PAIROFF"], ["0,00 L", "delta netto"]]) {
      expect((screen.getByText(label).parentElement as HTMLElement).textContent).toBe(`${value}${label}`);
    }
    expect(screen.getByText("0,00 L")).toHaveClass("text-[#1D4E35]");
    expect(screen.getAllByText("Nessun dato nel periodo")).toHaveLength(2);
    expect(screen.queryByText("Storni")).not.toBeInTheDocument();
    expect(screen.queryByText("Litri stornati")).not.toBeInTheDocument();
  });

  test("renders the storni cards with their captions and raw count", async () => {
    mocks.getAnalyticsFuel.mockResolvedValue({ ...emptyFuel, storno_count: 3, storno_liters: 15000.25, storno_cost: 25000.5 });
    renderPage();
    expect(await screen.findByText("Storni")).toBeInTheDocument();
    const card = (label: string) => (screen.getByText(label).parentElement as HTMLElement).textContent;
    expect(card("Storni")).toBe("Storni3transazioni di rettifica");
    expect(card("Litri stornati")).toBe("Litri stornati15.000,25 Lvolume rettificato");
    expect(card("Costo stornato")).toBe("Costo stornato€ 25.000,50importo rettificato");
  });

  test("defaults storni amounts, hides km notes and handles an empty/failed unresolved list", async () => {
    mocks.getAnalyticsFuel.mockResolvedValue({
      ...emptyFuel,
      top_vehicles: [vehicle("v1", { total_km: 1 })],
      top_operators: [vehicle("unknown", { total_km: 1 })],
      storno_count: 1,
    });
    mocks.getUnresolvedTransactions.mockRejectedValueOnce(new Error("down"));
    renderPage();
    expect(await screen.findByText("Litri stornati")).toBeInTheDocument();
    const stornoCost = screen.getByText("Costo stornato").parentElement as HTMLElement;
    expect(within(stornoCost).getByText("€ 0,00")).toBeInTheDocument();
    const stornoLiters = screen.getByText("Litri stornati").parentElement as HTMLElement;
    expect(within(stornoLiters).getByText("0 L")).toBeInTheDocument();
    expect(screen.queryByText(/I mezzi con «—» km/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Gli operatori con «—» km/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mostra tutti/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "risolvi anomalie" }));
    expect(await screen.findByText("Nessuna transazione in attesa.")).toBeInTheDocument();
    expect(screen.queryByText(/in attesa$/)).not.toBeInTheDocument();
  });
});

describe("UnresolvedTransactionsModal table", () => {
  test("renders headers and formats plate, date, liters and reason per row", async () => {
    mocks.getAnalyticsFuel.mockResolvedValue({ ...emptyFuel, top_operators: [vehicle("unknown", { total_km: 1 })] });
    mocks.getUnresolvedTransactions.mockResolvedValue({
      items: [
        { id: "u1", targa: null, fueled_at_iso: null, liters: null, reason_detail: "Tessera sconosciuta" },
        { id: "u2", targa: "AB123CD", fueled_at_iso: "2026-03-04T10:00:00Z", liters: 33, reason_detail: "Targa assente" },
        { id: "u3", targa: "ZZ999ZZ", fueled_at_iso: "2026-11-20T12:00:00Z", liters: 0, reason_detail: "Litri nulli" },
      ],
      total: 3, page: 1, page_size: 10,
    });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "risolvi anomalie" }));
    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("columnheader").map((th) => th.textContent)).toEqual(["Targa", "Data", "Litri", "Motivo"]);
    const cells = within(table).getAllByRole("row").slice(1).map((tr) => within(tr).getAllByRole("cell").map((td) => td.textContent));
    expect(cells).toEqual([
      ["—", "—", "—", "Tessera sconosciuta"],
      ["AB123CD", "04/03/2026", "33 L", "Targa assente"],
      ["ZZ999ZZ", "20/11/2026", "—", "Litri nulli"],
    ]);
    expect(screen.getByText("3 in attesa")).toBeInTheDocument();
    expect(screen.queryByText(/Mostrate le prime 10/)).not.toBeInTheDocument();
  });
});

describe("KmPanel and OrePanel", () => {
  test.each([
    ["Chilometri", "getAnalyticsKm"],
    ["Ore lavoro", "getAnalyticsWorkHours"],
  ] as const)("%s loads once per filter change with the selected period", async (tab, api) => {
    renderPage();
    await openTab(new RegExp(`^${tab}`));
    const [fromInput, toInput] = screen.getAllByDisplayValue(/\d{4}-\d{2}-\d{2}/);
    await waitFor(() => expect(mocks[api]).toHaveBeenCalledTimes(1));
    expect(mocks[api]).toHaveBeenLastCalledWith({
      from_date: (fromInput as HTMLInputElement).value,
      to_date: (toInput as HTMLInputElement).value,
      granularity: "month",
    });

    fireEvent.change(fromInput, { target: { value: "2026-01-01" } });
    await waitFor(() => expect(mocks[api]).toHaveBeenCalledTimes(2));
    fireEvent.change(toInput, { target: { value: "2026-02-01" } });
    await waitFor(() => expect(mocks[api]).toHaveBeenCalledTimes(3));
    fireEvent.change(screen.getByDisplayValue("Mensile"), { target: { value: "week" } });
    await waitFor(() => expect(mocks[api]).toHaveBeenCalledTimes(4));
    expect(mocks[api]).toHaveBeenLastCalledWith({ from_date: "2026-01-01", to_date: "2026-02-01", granularity: "week" });
    expect(screen.queryByText("Errore caricamento")).not.toBeInTheDocument();
  });

  test("renders km extremes, durations, charts and tables", async () => {
    const session = { session_id: "s", vehicle_label: "Fiat Panda", started_at: "", ended_at: "", km: 12 };
    mocks.getAnalyticsKm.mockResolvedValue({
      ...emptyKm,
      time_series: [{ period: "2026-01", value: 4 }],
      top_vehicles: [
        { id: "k1", label: null, total_km: 10, session_count: null, avg_km_per_session: null },
        { id: "k2", label: "Iveco", total_km: 20, session_count: 2, avg_km_per_session: 10 },
      ],
      longest_session: { ...session, operator_label: null, duration_minutes: 135 },
      shortest_session: { ...session, operator_label: "Anna", duration_minutes: 45 },
    });
    renderPage();
    await openTab(/^Chilometri/);
    expect(await screen.findByText("2 h 15 min")).toBeInTheDocument();
    expect(screen.getByText("45 min")).toBeInTheDocument();
    expect(screen.getByText("tooltip:7 km/Km")).toBeInTheDocument();
    expect(screen.getByText("Iveco")).toBeInTheDocument();
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(3);
    expect(screen.getByText("Nessun dato disponibile")).toBeInTheDocument();
  });

  test("renders whole-hour duration", async () => {
    const session = { session_id: "s", vehicle_label: "Fiat Panda", started_at: "", ended_at: "", km: 12, operator_label: "A" };
    mocks.getAnalyticsKm.mockResolvedValue({
      ...emptyKm,
      shortest_session: { ...session, operator_label: null, duration_minutes: 120 },
      top_operators: [
        { id: "p1", label: "Anna", total_km: 15000, session_count: 3, avg_km_per_session: 500 },
        { id: "p2", label: "Bruno", total_km: 2, session_count: 1, avg_km_per_session: null },
      ],
    });
    renderPage();
    await openTab(/^Chilometri/);
    expect(await screen.findByText("2 h")).toBeInTheDocument();
    expect(screen.getAllByText("Nessun dato nel periodo")).toHaveLength(1);
    expect(screen.getAllByText("Nessun dato disponibile")).toHaveLength(2);
    expect(screen.getByText("15.000 km")).toBeInTheDocument();
    expect(screen.getByText("500 km")).toBeInTheDocument();
  });

  test("renders an empty km panel", async () => {
    renderPage();
    await openTab(/^Chilometri/);
    expect(await screen.findByText("Chilometri percorsi per periodo")).toBeInTheDocument();
    expect(screen.getAllByText("Nessun dato disponibile")).toHaveLength(4);
  });

  test("renders work hours charts, categories and teams", async () => {
    mocks.getAnalyticsWorkHours.mockResolvedValue({
      ...emptyHours,
      time_series: [{ period: "2026-01", value: 3 }],
      top_operators: [{ operator_id: "o", operator_name: "Luca", total_hours: 5, activity_count: 2 }],
      by_team: [{ team_id: "t", team_name: "Squadra Nord", total_hours: 7, operator_count: 3 }],
      by_category: [{ category: "Scavo", total_hours: 4, activity_count: 1 }],
    });
    renderPage();
    await openTab(/^Ore lavoro/);
    expect(await screen.findByText("pie:Scavo 25%| 0%")).toBeInTheDocument();
    expect(screen.getAllByText("tooltip:7 h/Ore")).toHaveLength(2);
    expect(screen.getByText("Squadra Nord")).toBeInTheDocument();
    expect(screen.getByText("Luca")).toBeInTheDocument();
  });

  test("renders empty work hours sections", async () => {
    renderPage();
    await openTab(/^Ore lavoro/);
    expect(await screen.findByText("Nessun dato team disponibile")).toBeInTheDocument();
    expect(screen.getByText("Nessun dato nel periodo")).toBeInTheDocument();
  });
});

describe("AnomaliePanel", () => {
  const allTypes = [
    anomaly("a1", "orphan_session", { hours_open: 5, wc_id: 77, operator_name: "Gino", operator_id: "op-1" }, { severity: "high", entity_label: "Panda" }),
    anomaly("a2", "orphan_session", {}, { severity: "medium" }),
    anomaly("a3", "orphan_session", { operator_id: "" }),
    anomaly("a4", "orphan_session", { operator_id: 5, operator_name: 7 }),
    anomaly("a5", "driver_mismatch", { actual_driver: "Pino", operator_id: "op-9" }, { severity: "strana" }),
    anomaly("a6", "driver_mismatch", {}),
    anomaly("a7", "excessive_fuel", { liters: 120.25, cost: 200, station: "Eni" }),
    anomaly("a8", "excessive_fuel", {}),
    anomaly("a9", "unmatched_refuel", { operator: "Ugo", wc_id: 9 }),
    anomaly("a10", "unmatched_refuel", {}),
    anomaly("a11", "hours_discrepancy", { declared_min: 90, calculated_min: 60, diff_min: 30 }),
    anomaly("a12", "hours_discrepancy", {}),
    anomaly("a13", "inactive_vehicle", { vehicle_code: "V-1", liters: 3 }),
    anomaly("a14", "inactive_vehicle", {}),
    anomaly("a15", "inactive_operator", { vehicle: "Fiat", liters: 4 }),
    anomaly("a16", "inactive_operator", {}),
    anomaly("a17", "orphan_fuel_card", { operator: "Rita", reasons: ["scaduta", "persa"] }),
    anomaly("a18", "orphan_fuel_card", { reasons: [] }),
    anomaly("a19", "orphan_fuel_card", { reasons: "x" }),
    anomaly("a20", "tipo_ignoto", { operator_id: "op-3" }),
  ];

  function itemCard(description: string): HTMLElement {
    return screen.getByText(description).closest("div.rounded-xl") as HTMLElement;
  }

  test("renders summary, chips and operator button only for orphan sessions with an operator id", async () => {
    mocks.getAnalyticsAnomalies.mockResolvedValue({
      items: allTypes, total: allTypes.length,
      by_type: { orphan_session: 4, tipo_ignoto: 1 },
      by_severity: { high: 1, medium: 1, low: 17, strana: 1 },
    });
    renderPage();
    await openTab(/^Anomalie/);
    expect(await screen.findByText("Descrizione a1")).toBeInTheDocument();
    expect(screen.getByText("tipo_ignoto")).toBeInTheDocument();

    const a1 = itemCard("Descrizione a1");
    expect(within(a1).getByText("Alta")).toBeInTheDocument();
    expect(within(a1).getByText(/Sessione non chiusa · Panda · /)).toBeInTheDocument();
    expect(within(a1).getByText("5h")).toBeInTheDocument();
    expect(within(a1).getByRole("link")).toHaveAttribute("href", "https://login.bonificaoristanese.it/vehicles/taken-charge/edit/77");
    expect(within(a1).getByRole("button", { name: "Visualizza operatore" })).toBeInTheDocument();
    expect(a1.querySelector("svg")?.getAttribute("class")).toContain("text-rose-500");

    const a2 = itemCard("Descrizione a2");
    expect(a2.querySelector("svg")?.getAttribute("class")).toContain("text-amber-500");
    expect(a2.querySelector(".mt-2")).toBeNull();
    expect(itemCard("Descrizione a3").querySelector(".mt-2")).toBeNull();
    const a4 = itemCard("Descrizione a4");
    expect(within(a4).getByText("Ultimo operatore")).toBeInTheDocument();
    expect(within(a4).queryByRole("button")).toBeNull();

    const a5 = itemCard("Descrizione a5");
    expect(within(a5).getByText("strana")).toBeInTheDocument();
    expect(within(a5).getByText("Pino")).toBeInTheDocument();
    expect(within(a5).queryByRole("button")).toBeNull();
    expect(a5.querySelector("svg")?.getAttribute("class")).toContain("text-sky-500");
    expect(itemCard("Descrizione a20").querySelector(".mt-2")).toBeNull();

    expect(within(itemCard("Descrizione a7")).getByText("120,3 L")).toBeInTheDocument();
    expect(within(itemCard("Descrizione a7")).getByText("€ 200,00")).toBeInTheDocument();
    expect(within(itemCard("Descrizione a9")).getByText("Ugo")).toBeInTheDocument();
    expect(within(itemCard("Descrizione a11")).getByText("1.5h")).toBeInTheDocument();
    expect(within(itemCard("Descrizione a11")).getByText("30 min")).toBeInTheDocument();
    expect(within(itemCard("Descrizione a13")).getByText("V-1")).toBeInTheDocument();
    expect(within(itemCard("Descrizione a15")).getByText("Fiat")).toBeInTheDocument();
    expect(within(itemCard("Descrizione a17")).getByText("scaduta, persa")).toBeInTheDocument();
    for (const id of ["a6", "a8", "a10", "a12", "a14", "a16", "a18", "a19"]) {
      expect(itemCard(`Descrizione ${id}`).querySelector(".mt-2")).toBeNull();
    }

    fireEvent.click(screen.getByRole("button", { name: "Guidatore non autorizzato" }));
    await waitFor(() => {
      expect(mocks.getAnalyticsAnomalies).toHaveBeenLastCalledWith(expect.objectContaining({ type: "driver_mismatch" }));
    });
    fireEvent.click(await screen.findByRole("button", { name: "Tutte" }));
    await waitFor(() => {
      expect(mocks.getAnalyticsAnomalies).toHaveBeenLastCalledWith(expect.not.objectContaining({ type: expect.anything() }));
    });
  });

  test("shows the button for an orphan session with only the operator id", async () => {
    mocks.getAnalyticsAnomalies.mockResolvedValue({
      items: [anomaly("b1", "orphan_session", { operator_id: "op-2" })], total: 1, by_type: {}, by_severity: { low: 1 },
    });
    mocks.getOperatorDetail.mockRejectedValueOnce("boom");
    renderPage();
    await openTab(/^Anomalie/);
    fireEvent.click(await screen.findByRole("button", { name: "Visualizza operatore" }));
    expect(await screen.findByText("Errore nel caricamento operatore")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Operatore" })).toBeInTheDocument();
    expect(mocks.getOperatorDetail).toHaveBeenCalledWith("op-2");
    fireEvent.keyDown(window, { key: "Tab" });
    expect(screen.getByText("Errore nel caricamento operatore")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByText("Errore nel caricamento operatore")).not.toBeInTheDocument();
  });

  test("renders the empty list state", async () => {
    renderPage();
    await openTab(/^Anomalie/);
    expect(await screen.findByText("Nessuna anomalia nel periodo")).toBeInTheDocument();
    expect(screen.getByText("Nessuna anomalia rilevata")).toBeInTheDocument();
    expect(screen.getByText("Nessuna anomalia")).toBeInTheDocument();
  });
});

describe("OperatorQuickModal", () => {
  async function openModal() {
    mocks.getAnalyticsAnomalies.mockResolvedValue({
      items: [anomaly("m1", "orphan_session", { operator_id: "op-1", operator_name: "Gino" })],
      total: 1, by_type: {}, by_severity: {},
    });
    renderPage();
    await openTab(/^Anomalie/);
    fireEvent.click(await screen.findByRole("button", { name: "Visualizza operatore" }));
  }

  test("renders profile fallbacks, fuel cards and empty fuel logs", async () => {
    mocks.getOperatorDetail.mockResolvedValue(operatorDetail());
    await openModal();
    expect(await screen.findByText("Disabilitato")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Gino" })).toBeInTheDocument();
    expect(screen.getByText("PAN-1")).toBeInTheDocument();
    expect(screen.getByText("TESS-2")).toBeInTheDocument();
    expect(screen.getByText("12,5 km")).toBeInTheDocument();
    expect(screen.getByText("Iveco Daily")).toBeInTheDocument();
    expect(screen.getByText("Nessun rifornimento disponibile per questo operatore.")).toBeInTheDocument();
    expect(screen.getByText("0 record")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(screen.queryByText("Disabilitato")).not.toBeInTheDocument();
  });

  test("renders enabled profile and latest fuel log formatting", async () => {
    mocks.getOperatorDetail.mockResolvedValue(operatorDetail({
      operator: { id: "op-1", role: "11", email: "a@b.it", username: "gino", enabled: true },
      stats: { total_liters: "x", total_fuel_cost: "", total_km_travelled: null, most_used_vehicle: null },
      current_fuel_cards: [],
      recent_fuel_logs: [{ id: "f", vehicle_label: "Panda", fueled_at: "non-data", liters: null, total_cost: "61.2", odometer_km: "12.5", station_name: null }],
    }));
    await openModal();
    expect(await screen.findByText("Abilitato")).toBeInTheDocument();
    expect(screen.getByText("Nessuna fuel card assegnata.")).toBeInTheDocument();
    expect(screen.getByText("12,5 km")).toBeInTheDocument();
    expect(screen.getByText("Panda")).toBeInTheDocument();
    expect(screen.getByText("1 record")).toBeInTheDocument();
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(5);
  });

  test.each([
    [{ fueled_at: "2026-07-01T07:15:00Z", odometer_km: "abc", liters: "35", total_cost: "abc" }, "0 km"],
    [{ fueled_at: null, odometer_km: "100", liters: "35.4", total_cost: null }, "100 km"],
  ])("formats fuel log %#", async (log, km) => {
    mocks.getOperatorDetail.mockResolvedValue(operatorDetail({
      recent_fuel_logs: [{ id: "f", vehicle_label: "Panda", station_name: "Eni", ...log }],
    }));
    await openModal();
    expect(await screen.findByText(km)).toBeInTheDocument();
    expect(screen.getByText("Panda · Eni")).toBeInTheDocument();
  });

  test("keeps profile rows, summary tiles and fuel tiles in order", async () => {
    mocks.getOperatorDetail.mockResolvedValue(operatorDetail({
      recent_fuel_logs: [
        { id: "f1", vehicle_label: "Panda", fueled_at: null, liters: "35", total_cost: null, odometer_km: null, station_name: "Eni" },
        { id: "f2", vehicle_label: "Doblo", fueled_at: null, liters: "1", total_cost: null, odometer_km: null, station_name: null },
      ],
    }));
    await openModal();
    const profile = (await screen.findByText("Profilo")).parentElement as HTMLElement;
    expect(Array.from(profile.querySelectorAll("div.space-y-2 > p"), (row) => row.textContent)).toEqual([
      "Ruolo: —", "Email: —", "Username: —", "Stato: Disabilitato",
    ]);
    const summary = screen.getByText("Sintesi").parentElement as HTMLElement;
    expect(Array.from(summary.querySelectorAll("div.grid > div"), (tile) => tile.textContent)).toEqual([
      "Km12,5 km", "Litri—", "Costo—", "Mezzo più usatoIveco Daily",
    ]);
    const fuel = screen.getByText("Ultimo rifornimento").closest(".p-4") as HTMLElement;
    expect(Array.from(fuel.querySelectorAll("div.grid > div"), (tile) => tile.textContent)).toEqual([
      "Data—", "Litri35 L", "Costo—", "Km carburante0 km", "ContestoPanda · Eni",
    ]);
    expect(within(fuel).getByText("2 record")).toBeInTheDocument();
  });

  test("shows an Error message from the detail request", async () => {
    mocks.getOperatorDetail.mockRejectedValue(new Error("rete giu"));
    await openModal();
    expect(await screen.findByText("rete giu")).toBeInTheDocument();
  });
});
