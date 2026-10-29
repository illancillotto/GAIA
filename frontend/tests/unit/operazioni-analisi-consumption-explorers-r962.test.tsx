import { fireEvent, render, screen, within } from "@testing-library/react";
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
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));

vi.mock("recharts", () => {
  function Wrapper({ children }: { children?: ReactNode }) {
    return <div>{children}</div>;
  }
  return {
    ResponsiveContainer: Wrapper,
    BarChart: Wrapper,
    Bar: Wrapper,
    LineChart: Wrapper,
    Line: Wrapper,
    PieChart: Wrapper,
    Pie: Wrapper,
    XAxis: Wrapper,
    YAxis: Wrapper,
    CartesianGrid: Wrapper,
    Tooltip: Wrapper,
    Legend: Wrapper,
  };
});

vi.mock("@/components/operazioni/operazioni-module-page", () => ({
  OperazioniModulePage: ({ children }: { children: () => ReactNode }) => <div>{children()}</div>,
}));

vi.mock("@/features/operazioni/api/client", () => mocks);

function item(id: string, label: string, extra: Record<string, unknown> = {}) {
  return { id, label, total_liters: 10, total_cost: 20, refuel_count: 1, ...extra };
}

// Values chosen so that every sort key yields a distinct order; at most one row
// per key lacks the optional value (sorted last as -Infinity).
const vehicles = [
  item("a", "Zulu", {
    total_liters: 30, total_km: 200, total_cost: 50, refuel_count: 3, avg_consumption_l_per_100km: 9,
    consumption_judgement: "OK", avg_price_per_liter: 1.75, avg_refuel_cost: 16.5, avg_liters_per_refuel: 10,
    top_stations: [
      { station_name: "Q8 Arborea", refuel_count: 2, total_liters: 40.5, total_cost: 70 },
      { station_name: "Eni Oristano", refuel_count: 1, total_liters: 12, total_cost: 21.25 },
    ],
  }),
  item("b", "Echo", { total_liters: 10, total_cost: 90, refuel_count: 5, avg_consumption_l_per_100km: 12, consumption_judgement: "Alto" }),
  item("c", "Alfa", { total_liters: 20, total_km: 100, total_cost: 20, refuel_count: 1, consumption_judgement: "Critico", top_stations: [] }),
];

const operators = [
  item("o1", "Rossi", {
    total_liters: 30, total_km: 200, total_cost: 50, refuel_count: 3, avg_consumption_l_per_100km: 9,
    avg_price_per_liter: 1.6, avg_refuel_cost: 12,
    related: [
      { id: "r1", label: "Fiat Doblo", refuel_count: 2, total_liters: 15, total_cost: 24, avg_price_per_liter: 1.6, avg_liters_per_refuel: 7.5 },
      { id: "r2", label: "Fiat Uno", refuel_count: 1, total_liters: 5, total_cost: 8 },
    ],
  }),
  item("unknown", "Sconosciuto", { total_liters: 10, total_cost: 90, refuel_count: 5, avg_consumption_l_per_100km: 12 }),
  item("o3", "Bianchi", { total_liters: 20, total_km: 100, total_cost: 20, refuel_count: 1, related: [] }),
];

function explorerRoot(placeholder: string): HTMLElement {
  return screen.getByPlaceholderText(placeholder).closest("div.space-y-3") as HTMLElement;
}

function rowCards(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>("div.space-y-2 > div.overflow-hidden"));
}

function rowLabels(root: HTMLElement): string[] {
  return rowCards(root).map((card) => {
    const label = card.querySelector("p.truncate");
    return label ? (label.textContent as string) : (card.querySelector("span.italic")?.textContent as string);
  });
}

function sortSelect(root: HTMLElement): HTMLSelectElement {
  return within(root).getByRole("combobox") as HTMLSelectElement;
}

function chipTexts(card: HTMLElement): { text: string; title: string | null }[] {
  return Array.from(card.querySelectorAll("div.mt-1\\.5 > span")).map((chip) => ({
    text: chip.textContent as string,
    title: chip.getAttribute("title"),
  }));
}

function tileTexts(card: HTMLElement): { label: string; help: string | null; value: string; className: string }[] {
  return Array.from(card.querySelectorAll("div.grid > div")).map((tile) => ({
    label: tile.querySelector("p")?.textContent as string,
    help: tile.querySelector("span[title]")?.getAttribute("title") ?? null,
    value: tile.querySelectorAll("p")[1].textContent as string,
    className: tile.className,
  }));
}

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.getAnalyticsAvailablePeriods.mockResolvedValue({ years: [], quarters: [], months: [] });
  mocks.getAnalyticsSummary.mockResolvedValue({
    period_label: "Periodo test", total_km: 0, total_liters: 0, total_fuel_cost: 0,
    total_work_hours: 0, active_sessions: 0, anomaly_count: 0, avg_consumption_l_per_100km: null,
  });
  mocks.getAnalyticsFuel.mockResolvedValue({
    time_series: [], cost_series: [], top_vehicles: vehicles, top_operators: operators,
    total_liters: 0, total_cost: 0, avg_liters_per_refuel: 0,
  });
  mocks.getUnresolvedTransactions.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 10 });
});

describe("VehicleConsumptionExplorer and OperatorConsumptionExplorer (R962)", () => {
  test.each([
    ["liters_desc", ["Zulu", "Alfa", "Echo"], ["Rossi", "Bianchi", "Non identificato"]],
    ["km_desc", ["Zulu", "Alfa", "Echo"], ["Rossi", "Bianchi", "Non identificato"]],
    ["consumption_desc", ["Echo", "Zulu", "Alfa"], ["Non identificato", "Rossi", "Bianchi"]],
    ["cost_desc", ["Echo", "Zulu", "Alfa"], ["Non identificato", "Rossi", "Bianchi"]],
    ["refuels_desc", ["Echo", "Zulu", "Alfa"], ["Non identificato", "Rossi", "Bianchi"]],
    ["name_asc", ["Alfa", "Echo", "Zulu"], ["Bianchi", "Rossi", "Sconosciuto"]],
  ])("sorts by %s", async (sortBy, vehicleOrder, operatorOrder) => {
    render(<AnalisiPage />);
    await screen.findByPlaceholderText("Cerca targa o mezzo");
    const vehicleRoot = explorerRoot("Cerca targa o mezzo");
    const operatorRoot = explorerRoot("Cerca operatore");
    fireEvent.change(sortSelect(vehicleRoot), { target: { value: sortBy } });
    fireEvent.change(sortSelect(operatorRoot), { target: { value: sortBy } });
    expect(rowLabels(vehicleRoot)).toEqual(vehicleOrder);
    const expectedOperators = operatorOrder.map((label) => (label === "Sconosciuto" ? "Non identificato" : label));
    expect(rowLabels(operatorRoot)).toEqual(expectedOperators);
    expect(Array.from(rowCards(vehicleRoot)).map((card) => card.querySelector("span.rounded-full")?.textContent)).toEqual(["1", "2", "3"]);
  });

  test("renders toolbar copy, sort options and result counts", async () => {
    render(<AnalisiPage />);
    await screen.findByPlaceholderText("Cerca targa o mezzo");
    const vehicleRoot = explorerRoot("Cerca targa o mezzo");
    const operatorRoot = explorerRoot("Cerca operatore");

    expect(within(vehicleRoot).getByText("Ogni riga mostra il riepilogo consumo; espandi per vedere le stazioni più usate.")).toBeInTheDocument();
    expect(within(operatorRoot).getByText("Righe espandibili con il riepilogo consumo e il dettaglio mezzi usati per ciascun operatore.")).toBeInTheDocument();
    expect(within(vehicleRoot).getByText("Cerca veicolo")).toHaveClass("sr-only");
    expect(within(operatorRoot).getByText("Cerca operatore")).toHaveClass("sr-only");
    expect(Array.from(sortSelect(vehicleRoot).options).map((o) => [o.value, o.textContent])).toEqual([
      ["liters_desc", "Litri ↓"],
      ["km_desc", "Km ↓"],
      ["consumption_desc", "L/100km ↓"],
      ["cost_desc", "Costo ↓"],
      ["refuels_desc", "Rifornimenti ↓"],
      ["name_asc", "Nome A-Z"],
    ]);
    expect(within(vehicleRoot).getByText("3 risultati")).toBeInTheDocument();
    expect(within(vehicleRoot).queryByRole("button", { name: /Mostra/ })).not.toBeInTheDocument();
    expect(within(vehicleRoot).getAllByTitle(/L\/100km indica i litri consumati/)).toHaveLength(1);
    expect(within(operatorRoot).getAllByTitle(/Relazioni uso mostra i mezzi associati/)).toHaveLength(1);

    fireEvent.change(screen.getByPlaceholderText("Cerca targa o mezzo"), { target: { value: "  ALF " } });
    expect(rowLabels(vehicleRoot)).toEqual(["Alfa"]);
    expect(within(vehicleRoot).getByText("1 risultati")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Cerca operatore"), { target: { value: "sconosciuto" } });
    expect(rowLabels(operatorRoot)).toEqual(["Non identificato"]);
  });

  test("renders vehicle summary chips, tiles and station detail", async () => {
    render(<AnalisiPage />);
    await screen.findByPlaceholderText("Cerca targa o mezzo");
    const vehicleRoot = explorerRoot("Cerca targa o mezzo");
    const [zulu, alfa, echo] = rowCards(vehicleRoot);

    expect(zulu.querySelector("span.rounded-full.bg-\\[\\#edf5f0\\]")?.textContent).toBe("1");
    expect(within(zulu).getByText("OK")).toHaveClass("border-emerald-200");
    expect(within(alfa).getByText("Critico")).toHaveClass("border-rose-200");
    expect(within(echo).getByText("Alto")).toHaveClass("border-amber-200");
    expect(chipTexts(zulu)).toEqual([
      { text: "30 L", title: "Litri totali riforniti dal mezzo nel periodo selezionato." },
      { text: "200,0 km", title: "Chilometri percorsi dal mezzo nel periodo, stimati dalle sessioni chiuse." },
      { text: "L/100km 9,00", title: "Consumo medio espresso in litri ogni 100 chilometri." },
      { text: "€ 50,00", title: null },
      { text: "3 riforn.", title: "Numero totale di rifornimenti registrati per il mezzo nel periodo." },
    ]);
    expect(chipTexts(echo).slice(1, 3).map((chip) => chip.text)).toEqual(["—", "L/100km 12,00"]);
    expect(chipTexts(alfa)[2].text).toBe("L/100km —");
    expect(tileTexts(zulu)).toEqual([
      { label: "€/L ?", help: "Costo medio per litro calcolato sui rifornimenti del mezzo nel periodo.", value: "€ 1,750", className: "rounded-lg border border-[#eef2ec] bg-white px-2 py-1" },
      { label: "€ medio ?", help: "Costo medio di ciascun rifornimento del mezzo nel periodo.", value: "€ 16,50", className: "rounded-lg border border-[#eef2ec] bg-white px-2 py-1" },
      { label: "L medi ?", help: "Litri medi caricati per ogni rifornimento del mezzo nel periodo.", value: "10 L", className: "col-span-2 rounded-lg border border-[#eef2ec] bg-white px-2 py-1 sm:col-span-1" },
    ]);
    expect(tileTexts(echo).map((tile) => tile.value)).toEqual(["—", "—", "—"]);

    fireEvent.click(within(zulu).getByRole("button"));
    expect(within(zulu).getByText("Stazioni di servizio più usate")).toBeInTheDocument();
    expect(within(zulu).getByTitle("Mostra i distributori più frequenti per il mezzo selezionato, ordinati per utilizzo nel periodo.")).toBeInTheDocument();
    expect(within(zulu).getByText("2 stazioni")).toBeInTheDocument();
    const stationTable = within(zulu).getByRole("table");
    expect(within(stationTable).getAllByRole("columnheader").map((th) => th.textContent)).toEqual(["Stazione", "Litri", "Costo", "Riforn."]);
    expect(within(stationTable).getAllByRole("row").slice(1).map((tr) => Array.from(tr.children).map((td) => td.textContent))).toEqual([
      ["Q8 Arborea", "40,5 L", "€ 70,00", "2"],
      ["Eni Oristano", "12 L", "€ 21,25", "1"],
    ]);

    fireEvent.click(within(echo).getByRole("button"));
    expect(within(echo).getByText("0 stazioni")).toBeInTheDocument();
    expect(within(echo).getByText("Nessuna stazione associata nel periodo.")).toBeInTheDocument();
    fireEvent.click(within(zulu).getByRole("button"));
    expect(within(zulu).queryByText("Stazioni di servizio più usate")).not.toBeInTheDocument();
    expect(within(echo).getByText("0 stazioni")).toBeInTheDocument();
  });

  test("renders operator summary chips, tiles, unknown row and vehicle detail", async () => {
    render(<AnalisiPage />);
    await screen.findByPlaceholderText("Cerca operatore");
    const operatorRoot = explorerRoot("Cerca operatore");
    const [rossi, bianchi, unknown] = rowCards(operatorRoot);

    expect(rossi.querySelector("span.rounded-full.bg-\\[\\#eef2ff\\]")?.textContent).toBe("1");
    expect(within(rossi).getByText("—", { selector: "span.border.font-medium" })).toHaveClass("border-gray-200", "text-gray-500");
    expect(chipTexts(rossi)).toEqual([
      { text: "30 L", title: "Litri totali attribuiti all'operatore nel periodo selezionato." },
      { text: "200,0 km", title: "Chilometri associati all'operatore nel periodo, stimati dalle sessioni chiuse." },
      { text: "L/100km 9,00", title: "Consumo medio espresso in litri ogni 100 chilometri per l'operatore." },
      { text: "€ 50,00", title: null },
      { text: "3 riforn.", title: "Numero totale di rifornimenti attribuiti all'operatore nel periodo." },
    ]);
    expect(tileTexts(rossi)).toEqual([
      { label: "€/L ?", help: "Costo medio per litro dei rifornimenti attribuiti all'operatore.", value: "€ 1,600", className: "rounded-lg border border-[#eef2ec] bg-white px-2 py-1" },
      { label: "€ medio ?", help: "Costo medio per rifornimento attribuito all'operatore nel periodo.", value: "€ 12,00", className: "rounded-lg border border-[#eef2ec] bg-white px-2 py-1" },
      { label: "Mezzi ?", help: "Numero di mezzi associati all'operatore nel dettaglio espandibile.", value: "2", className: "col-span-2 rounded-lg border border-[#eef2ec] bg-white px-2 py-1 sm:col-span-1" },
    ]);
    expect(tileTexts(unknown).map((tile) => tile.value)).toEqual(["—", "—", "0"]);
    expect(within(unknown).queryByText("Sconosciuto")).not.toBeInTheDocument();
    expect(within(unknown).getByRole("button", { name: "risolvi anomalie" })).toHaveAttribute("tabindex", "0");

    fireEvent.click(within(rossi).getAllByRole("button")[0]);
    expect(within(rossi).getByText("Relazioni uso (operatore → mezzi)")).toBeInTheDocument();
    expect(within(rossi).getByTitle("Dettaglio dei mezzi usati dall'operatore con consumi, prezzo medio e frequenza rifornimenti nel periodo.")).toBeInTheDocument();
    expect(within(rossi).getByText("2 mezzi")).toBeInTheDocument();
    const relatedTable = within(rossi).getByRole("table");
    expect(within(relatedTable).getAllByRole("columnheader").map((th) => th.textContent)).toEqual(["Mezzo", "Litri", "Costo", "€/L", "L medi", "Riforn."]);
    expect(within(relatedTable).getAllByRole("row").slice(1).map((tr) => Array.from(tr.children).map((td) => td.textContent))).toEqual([
      ["Fiat Doblo", "15 L", "€ 24,00", "€ 1,600", "7,5 L", "2"],
      ["Fiat Uno", "5 L", "€ 8,00", "—", "—", "1"],
    ]);

    fireEvent.click(within(bianchi).getByRole("button"));
    expect(within(bianchi).getByText("0 mezzi")).toBeInTheDocument();
    expect(within(bianchi).getByText("Nessun mezzo associabile nel periodo.")).toBeInTheDocument();

    fireEvent.click(within(unknown).getByRole("button", { name: "risolvi anomalie" }));
    expect(within(unknown).queryByText("Relazioni uso (operatore → mezzi)")).not.toBeInTheDocument();
    fireEvent.click(within(unknown).getByText("Non identificato"));
    expect(within(unknown).getByText("0 mezzi")).toBeInTheDocument();
  });

  test("shows the empty states and the show-all toggle per explorer", async () => {
    const many = Array.from({ length: 7 }, (_, index) => item(`m${index}`, `Mezzo ${index}`, { total_liters: 70 - index }));
    mocks.getAnalyticsFuel.mockResolvedValue({
      time_series: [], cost_series: [], top_vehicles: many, top_operators: [],
      total_liters: 0, total_cost: 0, avg_liters_per_refuel: 0,
    });
    render(<AnalisiPage />);
    await screen.findByPlaceholderText("Cerca targa o mezzo");
    expect(screen.queryByPlaceholderText("Cerca operatore")).not.toBeInTheDocument();
    expect(screen.getByText("Nessun dato disponibile")).toHaveClass("py-4", "text-center");

    const vehicleRoot = explorerRoot("Cerca targa o mezzo");
    expect(rowLabels(vehicleRoot)).toHaveLength(6);
    expect(within(vehicleRoot).getByText("7 risultati")).toBeInTheDocument();
    fireEvent.click(within(vehicleRoot).getByRole("button", { name: "Mostra tutti (7)" }));
    expect(rowLabels(vehicleRoot)).toHaveLength(7);
    fireEvent.click(within(vehicleRoot).getByRole("button", { name: "Mostra meno" }));
    fireEvent.change(screen.getByPlaceholderText("Cerca targa o mezzo"), { target: { value: "mezzo" } });
    expect(rowLabels(vehicleRoot)).toHaveLength(7);
    fireEvent.change(screen.getByPlaceholderText("Cerca targa o mezzo"), { target: { value: "nulla" } });
    expect(rowLabels(vehicleRoot)).toEqual([]);
    expect(within(vehicleRoot).getByText("Nessun veicolo trovato con il filtro corrente.")).toHaveClass("border-dashed");
    expect(within(vehicleRoot).getByText("0 risultati")).toBeInTheDocument();
  });
});
