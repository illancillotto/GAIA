import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import CatastoColturePage from "@/components/catasto/statistiche/colture-view";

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

vi.mock("@/components/catasto/catasto-page", () => ({
  CatastoPage: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/components/catasto/anagrafica/ParticellaDetailDialog", () => ({
  ParticellaDetailDialog: ({
    open,
    match,
    onClose,
  }: {
    open: boolean;
    match: { particella_id: string; num_distretto: string | null; presente_in_catasto_consorzio: boolean } | null;
    onClose: () => void;
  }) =>
    open ? (
      <div data-testid="particella-dialog">
        <span>{`match:${match?.particella_id}:${match?.num_distretto}:${String(match?.presente_in_catasto_consorzio)}`}</span>
        <button type="button" onClick={onClose}>
          Chiudi dettaglio
        </button>
      </div>
    ) : null,
}));

vi.mock("recharts", () => {
  function Wrapper({ children }: { children?: React.ReactNode }) {
    return <div>{children}</div>;
  }
  return {
    ResponsiveContainer: Wrapper,
    BarChart: Wrapper,
    CartesianGrid: () => <div />,
    XAxis: () => <div />,
    YAxis: () => <div />,
    Tooltip: ({ formatter }: { formatter?: (value: unknown, name: string) => [string, string] }) => (
      <div data-testid="chart-tooltip">
        {formatter ? [...formatter(45.5, "importo"), ...formatter(12.5, "consumo")].join(" | ") : null}
      </div>
    ),
    Bar: Wrapper,
    Cell: () => <div />,
  };
});

describe("Catasto colture page", () => {
  beforeEach(() => {
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.catastoGetColtureOverview.mockReset();
    mocks.catastoListParticelle.mockReset();
  });

  test("renders crop analytics and reloads particelle when crop changes", async () => {
    mocks.catastoGetColtureOverview.mockResolvedValue({
      anno_riferimento: 2026,
      available_years: [2026, 2025],
      available_groups: ["Erbai, Medica, Mais, Sorgo"],
      available_distretti: ["01 · Sinis Nord Est"],
      available_indici: ["Alta pressione"],
      available_comuni: ["Arborea"],
      total_colture: 2,
      total_role_particelle: 5,
      total_meter_readings: 3,
      total_superficie_irrigata_ha: "4.1",
      total_importo_totale: "1200",
      total_consumo_reale_mc: "950",
      items: [
        {
          coltura: "Mais",
          gruppo_coltura: "Erbai, Medica, Mais, Sorgo",
          quality_badge: "misto",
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
          years: [{ anno: 2026, key: "2026", label: "2026", role_particelle_count: 3, meter_readings_count: 2, meter_points_count: 1, superficie_irrigata_ha: "1.2", importo_totale: "450", consumo_reale_mc: "320", euro_per_ha: "375", euro_per_mc: "1.4", mc_per_ha: "266.7" }],
        },
        {
          coltura: "Erba medica",
          gruppo_coltura: "Erbai, Medica, Mais, Sorgo",
          quality_badge: "stimato",
          role_particelle_count: 2,
          meter_readings_count: 0,
          meter_points_count: 0,
          distretti_count: 1,
          indici_count: 1,
          comuni_count: 1,
          superficie_irrigata_ha: "0.8",
          importo_totale: "220",
          consumo_reale_mc: "0",
          euro_per_ha: "275",
          euro_per_mc: null,
          mc_per_ha: null,
          distretti: [],
          indici: [],
          comuni: [],
          years: [{ anno: 2026, key: "2026", label: "2026", role_particelle_count: 2, meter_readings_count: 0, meter_points_count: 0, superficie_irrigata_ha: "0.8", importo_totale: "220", consumo_reale_mc: "0", euro_per_ha: "275", euro_per_mc: null, mc_per_ha: null }],
        },
      ],
    });
    mocks.catastoListParticelle
      .mockResolvedValueOnce([
        {
          id: "particella-1",
          comune_id: null,
          national_code: null,
          cod_comune_capacitas: 165,
          codice_catastale: "A357",
          nome_comune: "Arborea",
          sezione_catastale: null,
          foglio: "5",
          particella: "120",
          subalterno: null,
          cfm: null,
          superficie_mq: "12000",
          superficie_grafica_mq: null,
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
        },
      ])
      .mockResolvedValueOnce([]);

    render(<CatastoColturePage />);

    expect(await screen.findByText("Ruolo, consumi e rapporto costo/consumo")).toBeInTheDocument();
    await waitFor(() => {
      expect(mocks.catastoListParticelle).toHaveBeenCalledWith("token", {
        coltura: "Mais",
        anno: 2026,
        soloARuolo: true,
        limit: 200,
      });
    });

    fireEvent.click(screen.getByRole("button", { name: /Erba medica/i }));

    await waitFor(() => {
      expect(mocks.catastoListParticelle).toHaveBeenLastCalledWith("token", {
        coltura: "Erba medica",
        anno: 2026,
        soloARuolo: true,
        limit: 200,
      });
    });
    expect(screen.getByText("Drill-down catastale per coltura selezionata")).toBeInTheDocument();
  });
});

function breakdown(label: string, euroPerMc: string | null, superficie: string | null = "2.5") {
  return {
    key: label.toLowerCase(),
    label,
    role_particelle_count: 4,
    meter_readings_count: 1,
    meter_points_count: 1,
    superficie_irrigata_ha: superficie,
    importo_totale: "300",
    consumo_reale_mc: "150",
    euro_per_ha: null,
    euro_per_mc: euroPerMc,
    mc_per_ha: null,
  };
}

function colturaItem(overrides: Record<string, unknown> = {}) {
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
    distretti: [breakdown("Distretto 01", "2", null)],
    indici: [breakdown("Indice alta", null)],
    comuni: [breakdown("Comune Arborea", "1.1")],
    years: [
      { anno: 2026, key: "2026", label: "2026", importo_totale: "450", consumo_reale_mc: "320" },
      { anno: 2025, key: "2025", label: "2025", importo_totale: null, consumo_reale_mc: null },
    ],
    ...overrides,
  };
}

function overviewPayload(overrides: Record<string, unknown> = {}) {
  return {
    anno_riferimento: 2026,
    available_years: [2026, 2025],
    available_groups: ["Seminativi", "Orticole"],
    available_distretti: [],
    available_indici: [],
    available_comuni: [],
    total_colture: 3,
    total_role_particelle: 7,
    total_meter_readings: 2,
    total_superficie_irrigata_ha: "4",
    total_importo_totale: "900",
    total_consumo_reale_mc: null,
    items: [
      colturaItem(),
      colturaItem({
        coltura: "Carciofo",
        gruppo_coltura: "Orticole",
        quality_badge: "sconosciuto",
        importo_totale: null,
        consumo_reale_mc: null,
        superficie_irrigata_ha: null,
        euro_per_mc: null,
        mc_per_ha: null,
        years: [],
      }),
      colturaItem({ coltura: "Pascolo", gruppo_coltura: null, quality_badge: "stimato" }),
    ],
    ...overrides,
  };
}

function particellaRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "particella-9",
    comune_id: "comune-1",
    cod_comune_capacitas: 165,
    codice_catastale: "A357",
    nome_comune: null,
    foglio: "7",
    particella: "42",
    subalterno: "3",
    num_distretto: "08",
    nome_distretto: "Canaletta",
    superficie_mq: "1000",
    superficie_grafica_mq: "990",
    utenza_cf: null,
    utenza_denominazione: null,
    indice_label: null,
    indice_irriguo_coltura: null,
    indice_irriguo_gruppo_coltura: null,
    ...overrides,
  };
}

describe("Catasto colture page characterization", () => {
  beforeEach(() => {
    mocks.getStoredAccessToken.mockReset();
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.catastoGetColtureOverview.mockReset();
    mocks.catastoListParticelle.mockReset();
  });

  test("does not call the API without a stored token and shows empty placeholders", () => {
    mocks.getStoredAccessToken.mockReturnValue(null);

    render(<CatastoColturePage />);

    expect(mocks.catastoGetColtureOverview).not.toHaveBeenCalled();
    expect(mocks.catastoListParticelle).not.toHaveBeenCalled();
    expect(screen.getByText("Seleziona una coltura")).toBeInTheDocument();
    expect(screen.getByText("Caricamento particelle...")).toBeInTheDocument();
    expect(screen.getByText("Caricamento workspace colture...")).toBeInTheDocument();
    expect(screen.getByText("Seleziona una coltura per vedere il breakdown per distretto.")).toBeInTheDocument();
    expect(screen.getByText("Seleziona una coltura per vedere il breakdown per indice.")).toBeInTheDocument();
    expect(screen.getByText("Seleziona una coltura per vedere il breakdown per comune.")).toBeInTheDocument();
    expect(screen.getAllByText("Nessun dettaglio")).toHaveLength(3);
    const headings = screen.getAllByText(/^Incrocio /).map((node) => node.textContent);
    expect(headings).toEqual(["Incrocio distretto", "Incrocio indice", "Incrocio comune"]);
  });

  test("renders breakdowns, tooltips, filters, year changes and the particella dialog", async () => {
    mocks.catastoGetColtureOverview.mockImplementation(async (_token: string, anno?: number) =>
      anno === undefined || anno === 2026 ? overviewPayload() : overviewPayload({ anno_riferimento: anno === 2025 ? 2025 : null }),
    );
    mocks.catastoListParticelle.mockResolvedValue([particellaRow(), particellaRow({ id: "particella-10", nome_comune: "Arborea", subalterno: null, num_distretto: null, indice_label: "Alta", indice_irriguo_coltura: "Mais", indice_irriguo_gruppo_coltura: "Seminativi", utenza_cf: "CF1", utenza_denominazione: "Ditta Uno" })]);

    render(<CatastoColturePage />);

    expect(await screen.findByText("2 righe mostrate (max 200)")).toBeInTheDocument();
    expect(mocks.catastoGetColtureOverview).toHaveBeenCalledWith("token", undefined);
    expect(mocks.catastoListParticelle).toHaveBeenCalledWith("token", { coltura: "Mais", anno: 2026, soloARuolo: true, limit: 200 });

    // breakdown tables, in order distretto / indice / comune
    expect(screen.getByText("Distretto 01")).toBeInTheDocument();
    expect(screen.getByText("Indice alta")).toBeInTheDocument();
    expect(screen.getByText("Comune Arborea")).toBeInTheDocument();
    expect(screen.getByText("0,0 ha")).toBeInTheDocument();
    const headings = screen.getAllByText(/^Incrocio /).map((node) => node.textContent);
    expect(headings).toEqual(["Incrocio distretto", "Incrocio indice", "Incrocio comune"]);
    expect(screen.queryByText("Nessun dettaglio")).not.toBeInTheDocument();

    // tooltips
    const tooltips = screen.getAllByTestId("chart-tooltip").map((node) => node.textContent?.replace(/\s/g, " "));
    expect(tooltips).toEqual([
      "45,50 € | Importo ruolo | 12,5 mc | Consumo reale",
      "45,50 € | Importo | 12,5 mc | Consumo",
    ]);

    // particelle rows with fallbacks
    expect(screen.getByText("165")).toBeInTheDocument();
    expect(screen.getByText("Distretto 08 · —")).toBeInTheDocument();
    expect(screen.getByText("Distretto — · Alta")).toBeInTheDocument();
    expect(screen.getByText("Fg.7 Part.42 Sub.3")).toBeInTheDocument();
    expect(screen.getByText("Fg.7 Part.42")).toBeInTheDocument();
    expect(screen.getByText("Ditta Uno")).toBeInTheDocument();
    expect(screen.getByText("Gruppo non dedotto", { selector: "p.text-xs.text-slate-500" })).toBeInTheDocument();

    // unknown quality badge falls back to stimato style
    expect(screen.getByText("sconosciuto").className).toContain("border-[#b45309]");
    expect(screen.getByRole("button", { name: /Mais/ }).className).toContain("bg-[#1d4e35] p-4");

    // dialog open / close, num_distretto passed through unchanged
    fireEvent.click(screen.getByText("Fg.7 Part.42 Sub.3"));
    expect(screen.getByText("match:particella-9:08:false")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Chiudi dettaglio" }));
    expect(screen.queryByTestId("particella-dialog")).not.toBeInTheDocument();

    // select a crop with null metrics
    fireEvent.click(screen.getByRole("button", { name: /Carciofo/ }));
    await waitFor(() => expect(mocks.catastoListParticelle).toHaveBeenLastCalledWith("token", { coltura: "Carciofo", anno: 2026, soloARuolo: true, limit: 200 }));
    expect(screen.getByRole("heading", { name: "Carciofo" })).toBeInTheDocument();

    // filters
    fireEvent.change(screen.getByDisplayValue("Tutti i gruppi"), { target: { value: "Orticole" } });
    expect(screen.queryByRole("button", { name: /Mais/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByDisplayValue("Orticole"), { target: { value: "" } });
    fireEvent.change(screen.getByDisplayValue("Tutte"), { target: { value: "stimato" } });
    expect(screen.getByRole("button", { name: /Pascolo/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Carciofo/ })).not.toBeInTheDocument();
    await waitFor(() => expect(mocks.catastoListParticelle).toHaveBeenLastCalledWith("token", { coltura: "Pascolo", anno: 2026, soloARuolo: true, limit: 200 }));
    fireEvent.change(screen.getByDisplayValue("Stimato"), { target: { value: "" } });
    const searchBox = screen.getByPlaceholderText("Es. mais, medica, ortive");
    fireEvent.change(searchBox, { target: { value: "ORTIC" } });
    expect(screen.getByRole("button", { name: /Carciofo/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pascolo/ })).not.toBeInTheDocument();
    fireEvent.change(searchBox, { target: { value: "nessuna-coltura" } });
    expect(await screen.findByRole("heading", { name: "Seleziona una coltura" })).toBeInTheDocument();
    expect(screen.getAllByText("Nessun dettaglio")).toHaveLength(3);
    fireEvent.change(searchBox, { target: { value: "" } });

    // year change: 2025 reload, then reset to empty -> undefined anno -> null anno_riferimento
    fireEvent.change(screen.getByDisplayValue("2026"), { target: { value: "2025" } });
    await waitFor(() => expect(mocks.catastoGetColtureOverview).toHaveBeenLastCalledWith("token", 2025));
    await waitFor(() => expect(mocks.catastoListParticelle).toHaveBeenLastCalledWith("token", expect.objectContaining({ anno: 2025 })));
  });

  test("handles a null reference year without loading particelle", async () => {
    mocks.catastoGetColtureOverview.mockResolvedValue(overviewPayload({ anno_riferimento: null, available_years: [] }));

    render(<CatastoColturePage />);

    await waitFor(() => expect(mocks.catastoGetColtureOverview).toHaveBeenCalledWith("token", undefined));
    expect(await screen.findByRole("button", { name: /Mais/ })).toBeInTheDocument();
    expect(mocks.catastoListParticelle).not.toHaveBeenCalled();
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });

  test("resets the selected crop when the year select is cleared", async () => {
    mocks.catastoGetColtureOverview.mockImplementation(async (_token: string, anno?: number) =>
      anno === 2025 ? overviewPayload({ anno_riferimento: 2025, items: [colturaItem({ coltura: "Pascolo" })] }) : overviewPayload(),
    );
    mocks.catastoListParticelle.mockResolvedValue([]);

    render(<CatastoColturePage />);

    expect(await screen.findByText("Nessuna particella trovata")).toBeInTheDocument();
    fireEvent.change(screen.getByDisplayValue("2026"), { target: { value: "2025" } });
    await waitFor(() => expect(mocks.catastoListParticelle).toHaveBeenLastCalledWith("token", { coltura: "Pascolo", anno: 2025, soloARuolo: true, limit: 200 }));
    expect(screen.queryByRole("button", { name: /Mais/ })).not.toBeInTheDocument();

    const yearSelect = screen.getByDisplayValue("2025") as HTMLSelectElement;
    fireEvent.change(yearSelect, { target: { value: "" } });
    await waitFor(() => expect(mocks.catastoGetColtureOverview).toHaveBeenLastCalledWith("token", undefined));
  });

  test("handles an overview with no crops", async () => {
    mocks.catastoGetColtureOverview.mockResolvedValue(overviewPayload({ items: [] }));

    render(<CatastoColturePage />);

    await waitFor(() => expect(mocks.catastoGetColtureOverview).toHaveBeenCalled());
    expect(await screen.findByText("Seleziona una coltura")).toBeInTheDocument();
    expect(mocks.catastoListParticelle).not.toHaveBeenCalled();
  });

  test.each([
    [new Error("Overview giu"), "Overview giu"],
    ["boom", "Errore caricamento colture"],
  ])("shows overview load errors (%s)", async (failure, message) => {
    mocks.catastoGetColtureOverview.mockRejectedValue(failure);

    render(<CatastoColturePage />);

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByText("Errore caricamento")).toBeInTheDocument();
  });

  test.each([
    [new Error("Particelle giu"), "Particelle giu"],
    [{ code: 500 }, "Errore caricamento particelle"],
  ])("shows particelle load errors (%s)", async (failure, message) => {
    mocks.catastoGetColtureOverview.mockResolvedValue(overviewPayload());
    mocks.catastoListParticelle.mockRejectedValue(failure);

    render(<CatastoColturePage />);

    expect(await screen.findByText(message)).toBeInTheDocument();
  });
});
