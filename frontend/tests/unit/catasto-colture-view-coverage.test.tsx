import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import CatastoColturePage from "@/components/catasto/statistiche/colture-view";
import type { CatAnagraficaMatch, CatColturaBreakdownItem, CatColturaOverview, CatColturaSummary, CatParticella } from "@/types/catasto";

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  catastoGetColtureOverview: vi.fn(),
  catastoListParticelle: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/api/catasto", () => ({
  catastoGetColtureOverview: mocks.catastoGetColtureOverview,
  catastoListParticelle: mocks.catastoListParticelle,
}));

vi.mock("@/components/catasto/anagrafica/ParticellaDetailDialog", () => ({
  ParticellaDetailDialog: ({ open, match, onClose }: { open: boolean; match: CatAnagraficaMatch | null; onClose: () => void }) =>
    open && match ? (
      <div data-testid="particella-dialog">
        <span>{`dialog ${match.particella_id} ${match.comune ?? "?"} Fg.${match.foglio} Part.${match.particella}`}</span>
        <span>{`distretto ${match.num_distretto ?? "-"} catasto-consorzio ${String(match.presente_in_catasto_consorzio)}`}</span>
        <button type="button" onClick={onClose}>
          Chiudi dialog
        </button>
      </div>
    ) : null,
}));

type TooltipFormatter = (value: unknown, name: string) => [string, string];

vi.mock("recharts", () => {
  function Wrapper({ children }: { children?: React.ReactNode }) {
    return <div>{children}</div>;
  }
  function Tooltip({ formatter }: { formatter: TooltipFormatter }) {
    const importo = formatter(12345.5, "importo");
    const consumo = formatter(87.25, "consumo");
    return (
      <div data-testid="chart-tooltip">
        <span>{importo.join(" | ")}</span>
        <span>{consumo.join(" | ")}</span>
      </div>
    );
  }
  return {
    ResponsiveContainer: Wrapper,
    BarChart: ({ children, data }: { children?: React.ReactNode; data: Array<Record<string, unknown>> }) => (
      <div data-testid="bar-chart" data-chart={JSON.stringify(data)}>
        {children}
      </div>
    ),
    CartesianGrid: () => <div />,
    XAxis: () => <div />,
    YAxis: () => <div />,
    Tooltip,
    Bar: Wrapper,
    Cell: () => <div />,
  };
});

function breakdown(overrides: Partial<CatColturaBreakdownItem> = {}): CatColturaBreakdownItem {
  return {
    key: "d01",
    label: "Distretto 01",
    role_particelle_count: 4,
    meter_readings_count: 2,
    meter_points_count: 1,
    superficie_irrigata_ha: "1.5",
    importo_totale: "300",
    consumo_reale_mc: "120",
    euro_per_ha: "200",
    euro_per_mc: "2.5",
    mc_per_ha: "80",
    ...overrides,
  } as CatColturaBreakdownItem;
}

function coltura(overrides: Partial<CatColturaSummary> = {}): CatColturaSummary {
  return {
    coltura: "Mais",
    gruppo_coltura: "Seminativi",
    quality_badge: "reale",
    role_particelle_count: 3,
    meter_readings_count: 2,
    meter_points_count: 1,
    distretti_count: 1,
    indici_count: 1,
    comuni_count: 1,
    superficie_irrigata_ha: "1.2",
    importo_totale: "450",
    consumo_reale_mc: "320",
    euro_per_ha: "375",
    euro_per_mc: "1.4",
    mc_per_ha: "266.7",
    distretti: [],
    indici: [],
    comuni: [],
    years: [],
    ...overrides,
  } as CatColturaSummary;
}

function overview(items: CatColturaSummary[], overrides: Partial<CatColturaOverview> = {}): CatColturaOverview {
  return {
    anno_riferimento: 2026,
    available_years: [2026, 2025],
    available_groups: ["Seminativi", "Ortive"],
    available_distretti: [],
    available_indici: [],
    available_comuni: [],
    total_colture: items.length,
    total_role_particelle: 7,
    total_meter_readings: 3,
    total_superficie_irrigata_ha: "4.1",
    total_importo_totale: "1200",
    total_consumo_reale_mc: "950",
    items,
    ...overrides,
  } as CatColturaOverview;
}

function particella(overrides: Partial<CatParticella> = {}): CatParticella {
  return {
    id: "particella-1",
    comune_id: "comune-1",
    national_code: null,
    cod_comune_capacitas: 165,
    codice_catastale: "A357",
    nome_comune: "Arborea",
    sezione_catastale: null,
    foglio: "5",
    particella: "120",
    subalterno: "3",
    cfm: null,
    superficie_mq: "12000",
    superficie_grafica_mq: "11950",
    num_distretto: "01",
    nome_distretto: "Sinis Nord Est",
    source_type: "shapefile",
    capacitas_last_sync_at: null,
    capacitas_last_sync_status: null,
    capacitas_last_sync_error: null,
    capacitas_last_sync_job_id: null,
    valid_from: "2026-01-01",
    valid_to: null,
    is_current: true,
    suppressed: false,
    created_at: "2026-06-29T08:00:00Z",
    updated_at: "2026-06-29T08:00:00Z",
    ha_anagrafica: true,
    utenza_cf: "RSSMRA80A01H501U",
    utenza_denominazione: "Mario Rossi",
    indice_key: "alta_pressione",
    indice_label: "Alta pressione",
    indice_hectares_reference: "1800",
    indice_irriguo_coltura: "Mais",
    indice_irriguo_gruppo_coltura: "Seminativi",
    indice_irriguo_anno_riferimento: 2026,
    swapped_capacitas: null,
    ...overrides,
  } as CatParticella;
}

function cardFor(name: string): HTMLElement {
  return screen.getByRole("button", { name: new RegExp(`^${name}`) });
}

function selects() {
  const [anno, gruppo, qualita] = screen.getAllByRole("combobox") as HTMLSelectElement[];
  return { anno, gruppo, qualita };
}

function chartData(index: number): Array<Record<string, unknown>> {
  return JSON.parse(screen.getAllByTestId("bar-chart")[index].getAttribute("data-chart") ?? "[]");
}

describe("CatastoColturePage (statistiche colture view)", () => {
  beforeEach(() => {
    mocks.getStoredAccessToken.mockReset();
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.catastoGetColtureOverview.mockReset();
    mocks.catastoListParticelle.mockReset();
  });

  test("without a stored token it never calls the API and shows empty fallbacks", () => {
    mocks.getStoredAccessToken.mockReturnValue(null);

    render(<CatastoColturePage />);

    expect(mocks.catastoGetColtureOverview).not.toHaveBeenCalled();
    expect(mocks.catastoListParticelle).not.toHaveBeenCalled();
    expect(screen.getByText("Seleziona una coltura")).toBeInTheDocument();
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Nessun dettaglio")).toHaveLength(3);
    expect(screen.getByText("Caricamento particelle...")).toBeInTheDocument();
    expect(screen.getByText("Caricamento workspace colture...")).toBeInTheDocument();
    expect(selects().anno.options).toHaveLength(0);
    expect(selects().gruppo.options).toHaveLength(1);
    expect(chartData(0)).toEqual([]);
    expect(chartData(1)).toEqual([]);
  });

  test("renders overview metrics, crop cards with formatting fallbacks, breakdowns and chart tooltips", async () => {
    mocks.catastoGetColtureOverview.mockResolvedValue(
      overview(
        [
          coltura({
            coltura: "Mais",
            quality_badge: "misto",
            distretti: [breakdown({ label: "Distretto 01" }), breakdown({ key: "d02", label: "Distretto 02", euro_per_mc: null, superficie_irrigata_ha: null as unknown as string, consumo_reale_mc: null })],
            indici: [breakdown({ key: "i1", label: "Alta pressione" })],
            comuni: [breakdown({ key: "c1", label: "Arborea" })],
            years: [
              { anno: 2026, key: "2026", label: "2026", role_particelle_count: 3, meter_readings_count: 2, meter_points_count: 1, superficie_irrigata_ha: "1.2", importo_totale: "450", consumo_reale_mc: "320", euro_per_ha: "375", euro_per_mc: "1.4", mc_per_ha: "266.7" },
              { anno: 2025, key: "2025", label: "2025", role_particelle_count: 2, meter_readings_count: 1, meter_points_count: 1, superficie_irrigata_ha: "1.0", importo_totale: null, consumo_reale_mc: null, euro_per_ha: null, euro_per_mc: null, mc_per_ha: null },
            ] as CatColturaSummary["years"],
          }),
          coltura({
            coltura: "Pomodoro",
            gruppo_coltura: null,
            quality_badge: "sconosciuto" as CatColturaSummary["quality_badge"],
            importo_totale: null as unknown as string,
            consumo_reale_mc: null,
            superficie_irrigata_ha: null as unknown as string,
            euro_per_mc: null,
            mc_per_ha: null,
          }),
        ],
        { total_consumo_reale_mc: null as unknown as string, total_importo_totale: null as unknown as string },
      ),
    );
    mocks.catastoListParticelle.mockResolvedValue([]);

    render(<CatastoColturePage />);

    expect(await screen.findByRole("heading", { name: "Mais" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("Nessuna particella trovata")).toBeInTheDocument());
    expect(screen.getByText("0 righe mostrate (max 200)")).toBeInTheDocument();
    expect(mocks.catastoGetColtureOverview).toHaveBeenCalledWith("token", undefined);
    expect(mocks.catastoGetColtureOverview).toHaveBeenCalledWith("token", 2026);

    // Overview metric fallbacks: total consumo null -> "—", importo null -> 0 €.
    expect(screen.getByText("2026", { selector: "p,span,div" })).toBeInTheDocument();
    expect(screen.getAllByText(/0,00\s€/).length).toBeGreaterThan(0);

    // Crop card for Pomodoro: null group, unknown badge, null numeric fields.
    const pomodoro = cardFor("Pomodoro");
    expect(within(pomodoro).getByText("Gruppo non dedotto")).toBeInTheDocument();
    expect(within(pomodoro).getByText("sconosciuto").className).toContain("text-[#b45309]");
    expect(within(pomodoro).getAllByText("—")).toHaveLength(3);
    expect(pomodoro.className).toContain("bg-white");

    // Mais card is selected and uses the misto badge style.
    const mais = cardFor("Mais");
    expect(mais.className).toContain("bg-[#1d4e35]");
    expect(within(mais).getByText("misto").className).toContain("text-white");
    expect(within(mais).getByText("320,0 mc")).toBeInTheDocument();
    expect(within(mais).getByText("1,2 ha")).toBeInTheDocument();

    // Detail metrics for Mais.
    expect(screen.getByText("266,70")).toBeInTheDocument();

    // Breakdown tables with euro_per_mc fallback.
    const distretto02 = screen.getByText("Distretto 02").closest("tr") as HTMLElement;
    expect(within(distretto02).getByText("0,0 ha")).toBeInTheDocument();
    expect(within(distretto02).getByText("0,0 mc")).toBeInTheDocument();
    expect(within(distretto02).getByText("—")).toBeInTheDocument();
    expect(screen.getAllByText("1,5 ha")).toHaveLength(3);
    expect(screen.getAllByText(/2,50\s€/).length).toBeGreaterThanOrEqual(3);
    expect(screen.getByText("Alta pressione")).toBeInTheDocument();
    expect(screen.getByText("Arborea")).toBeInTheDocument();

    // Chart data: overview chart with null fallback to 0, year series reversed.
    expect(chartData(0)).toEqual([
      { coltura: "Mais", importo: 450, consumo: 320 },
      { coltura: "Pomodoro", importo: 0, consumo: 0 },
    ]);
    expect(chartData(1)).toEqual([
      { anno: "2025", importo: 0, consumo: 0 },
      { anno: "2026", importo: 450, consumo: 320 },
    ]);

    // Tooltip formatters for both charts.
    const tooltips = screen.getAllByTestId("chart-tooltip");
    expect(tooltips[0]).toHaveTextContent(/^12\.345,50\s€ \| Importo ruolo87,3 mc \| Consumo reale$/);
    expect(tooltips[1]).toHaveTextContent(/^12\.345,50\s€ \| Importo87,3 mc \| Consumo$/);

    // Selecting Pomodoro shows its detail fallbacks.
    fireEvent.click(pomodoro);
    expect(await screen.findByRole("heading", { name: "Pomodoro" })).toBeInTheDocument();
    await waitFor(() =>
      expect(mocks.catastoListParticelle).toHaveBeenLastCalledWith("token", { coltura: "Pomodoro", anno: 2026, soloARuolo: true, limit: 200 }),
    );
    expect(chartData(1)).toEqual([]);
  });

  test("filters by group, quality and search, and falls back to empty selection", async () => {
    mocks.catastoGetColtureOverview.mockResolvedValue(
      overview([
        coltura({ coltura: "Mais", gruppo_coltura: "Seminativi", quality_badge: "reale" }),
        coltura({ coltura: "Pomodoro", gruppo_coltura: "Ortive", quality_badge: "stimato" }),
        coltura({ coltura: "Carciofo", gruppo_coltura: null, quality_badge: "misto" }),
      ]),
    );
    mocks.catastoListParticelle.mockResolvedValue([]);

    render(<CatastoColturePage />);
    expect(await screen.findByRole("heading", { name: "Mais" })).toBeInTheDocument();

    // Group filter switches selection to the first visible crop.
    fireEvent.change(selects().gruppo, { target: { value: "Ortive" } });
    expect(screen.queryByRole("button", { name: /^Mais/ })).not.toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Pomodoro" })).toBeInTheDocument();
    await waitFor(() =>
      expect(mocks.catastoListParticelle).toHaveBeenLastCalledWith("token", { coltura: "Pomodoro", anno: 2026, soloARuolo: true, limit: 200 }),
    );

    // Quality filter that excludes every visible crop -> no selection.
    fireEvent.change(selects().qualita, { target: { value: "reale" } });
    expect(await screen.findByRole("heading", { name: "Seleziona una coltura" })).toBeInTheDocument();
    expect(screen.getAllByText("Nessun dettaglio")).toHaveLength(3);
    expect(chartData(0)).toEqual([]);

    // Reset group; quality "misto" keeps only Carciofo.
    fireEvent.change(selects().gruppo, { target: { value: "" } });
    fireEvent.change(selects().qualita, { target: { value: "misto" } });
    expect(await screen.findByRole("heading", { name: "Carciofo" })).toBeInTheDocument();

    // Search matches on group text (case-insensitive) and on crop name.
    fireEvent.change(selects().qualita, { target: { value: "" } });
    const searchInput = screen.getByPlaceholderText("Es. mais, medica, ortive");
    fireEvent.change(searchInput, { target: { value: "ORTIVE" } });
    expect(screen.getAllByRole("button", { name: /^(Mais|Pomodoro|Carciofo)/ }).map((b) => b.textContent?.split(/(Seminativi|Ortive|Gruppo)/)[0])).toEqual([
      "Pomodoro",
    ]);
    fireEvent.change(searchInput, { target: { value: "carc" } });
    expect(await screen.findByRole("heading", { name: "Carciofo" })).toBeInTheDocument();
    fireEvent.change(searchInput, { target: { value: "zzz" } });
    expect(await screen.findByRole("heading", { name: "Seleziona una coltura" })).toBeInTheDocument();
  });

  test("changing year reloads overview, keeping the current crop when present or falling back otherwise", async () => {
    mocks.catastoGetColtureOverview
      .mockResolvedValueOnce(overview([coltura({ coltura: "Mais" }), coltura({ coltura: "Pomodoro" })]))
      .mockResolvedValueOnce(overview([coltura({ coltura: "Mais" }), coltura({ coltura: "Pomodoro" })]))
      .mockResolvedValueOnce(overview([coltura({ coltura: "Mais" }), coltura({ coltura: "Pomodoro" })], { anno_riferimento: 2025, available_years: [2026, 2025, 2024] }))
      .mockResolvedValueOnce(overview([coltura({ coltura: "Grano" })], { anno_riferimento: 2024, available_years: [2026, 2025, 2024] }))
      .mockResolvedValueOnce(overview([], { anno_riferimento: null as unknown as number, available_years: [] }));
    mocks.catastoListParticelle.mockResolvedValue([]);

    render(<CatastoColturePage />);
    expect(await screen.findByRole("heading", { name: "Mais" })).toBeInTheDocument();
    await waitFor(() => expect(mocks.catastoGetColtureOverview).toHaveBeenCalledTimes(2));

    fireEvent.click(cardFor("Pomodoro"));
    expect(await screen.findByRole("heading", { name: "Pomodoro" })).toBeInTheDocument();

    // Year 2025: Pomodoro still present, selection preserved.
    fireEvent.change(selects().anno, { target: { value: "2025" } });
    await waitFor(() => expect(mocks.catastoGetColtureOverview).toHaveBeenLastCalledWith("token", 2025));
    await waitFor(() =>
      expect(mocks.catastoListParticelle).toHaveBeenLastCalledWith("token", { coltura: "Pomodoro", anno: 2025, soloARuolo: true, limit: 200 }),
    );
    expect(screen.getByRole("heading", { name: "Pomodoro" })).toBeInTheDocument();

    // Year 2024: Pomodoro missing, selection falls back to the first crop.
    fireEvent.change(selects().anno, { target: { value: "2024" } });
    await waitFor(() => expect(mocks.catastoGetColtureOverview).toHaveBeenLastCalledWith("token", 2024));
    expect(await screen.findByRole("heading", { name: "Grano" })).toBeInTheDocument();

    // Clearing the year (no matching option) reloads without a year; null reference year and no items.
    fireEvent.change(selects().anno, { target: { value: "" } });
    await waitFor(() => expect(mocks.catastoGetColtureOverview).toHaveBeenLastCalledWith("token", undefined));
    expect(await screen.findByRole("heading", { name: "Seleziona una coltura" })).toBeInTheDocument();
    expect(selects().anno.options).toHaveLength(0);
  });

  test("shows overview errors from Error instances and generic fallback", async () => {
    mocks.catastoGetColtureOverview.mockRejectedValueOnce(new Error("Overview offline"));

    const { unmount } = render(<CatastoColturePage />);
    expect(await screen.findByText("Overview offline")).toBeInTheDocument();
    expect(screen.getByText("Errore caricamento")).toBeInTheDocument();
    expect(mocks.catastoListParticelle).not.toHaveBeenCalled();
    unmount();

    mocks.catastoGetColtureOverview.mockRejectedValueOnce("boom");
    render(<CatastoColturePage />);
    expect(await screen.findByText("Errore caricamento colture")).toBeInTheDocument();
  });

  test("shows particelle errors from Error instances and generic fallback", async () => {
    mocks.catastoGetColtureOverview.mockResolvedValue(overview([coltura({ coltura: "Mais" }), coltura({ coltura: "Pomodoro" })]));
    mocks.catastoListParticelle.mockRejectedValueOnce(new Error("Particelle offline"));
    mocks.catastoListParticelle.mockRejectedValue("nope");

    render(<CatastoColturePage />);
    expect(await screen.findByText("Particelle offline")).toBeInTheDocument();

    fireEvent.click(cardFor("Pomodoro"));
    expect(await screen.findByText("Errore caricamento particelle")).toBeInTheDocument();
  });

  test("lists particelle with column fallbacks and opens/closes the detail dialog", async () => {
    mocks.catastoGetColtureOverview.mockResolvedValue(overview([coltura({ coltura: "Mais" })]));
    mocks.catastoListParticelle.mockResolvedValue([
      particella(),
      particella({
        id: "particella-2",
        nome_comune: null,
        cod_comune_capacitas: 999,
        num_distretto: null,
        indice_label: null,
        subalterno: null,
        foglio: "7",
        particella: "44",
        indice_irriguo_coltura: null,
        indice_irriguo_gruppo_coltura: null,
        utenza_cf: null,
        utenza_denominazione: null,
      }),
    ]);

    render(<CatastoColturePage />);

    expect(await screen.findByText("2 righe mostrate (max 200)")).toBeInTheDocument();
    expect(screen.getByText("Fg.5 Part.120 Sub.3")).toBeInTheDocument();
    expect(screen.getByText("Distretto 01 · Alta pressione")).toBeInTheDocument();
    expect(screen.getByText("RSSMRA80A01H501U")).toBeInTheDocument();
    expect(screen.getByText("Mario Rossi")).toBeInTheDocument();

    const secondRowRef = screen.getByText("Fg.7 Part.44");
    expect(secondRowRef.textContent).toBe("Fg.7 Part.44");
    const secondRow = secondRowRef.closest("tr") as HTMLElement;
    expect(within(secondRow).getByText("999")).toBeInTheDocument();
    expect(within(secondRow).getByText("Distretto — · —")).toBeInTheDocument();
    expect(within(secondRow).getByText("Gruppo non dedotto")).toBeInTheDocument();
    expect(within(secondRow).getAllByText("—")).toHaveLength(3);

    expect(screen.queryByTestId("particella-dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Fg.5 Part.120 Sub.3"));
    const dialog = await screen.findByTestId("particella-dialog");
    expect(dialog).toHaveTextContent("dialog particella-1 Arborea Fg.5 Part.120");
    expect(dialog).toHaveTextContent("distretto 01 catasto-consorzio false");

    fireEvent.click(within(dialog).getByRole("button", { name: "Chiudi dialog" }));
    await waitFor(() => expect(screen.queryByTestId("particella-dialog")).not.toBeInTheDocument());
  });
});
