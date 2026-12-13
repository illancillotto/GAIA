import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { MeterReadingsTable } from "@/components/catasto/meter-readings-table";

type DrawerProps = {
  reading: { punto_consegna: string } | null;
  onClose: () => void;
  onUpdated: (reading: unknown) => void;
};

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  catastoGetMeterReading: vi.fn(),
  catastoListDistretti: vi.fn(),
  catastoListMeterReadingImports: vi.fn(),
  catastoListMeterReadings: vi.fn(),
  drawerProps: [] as unknown[],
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
  MeterReadingDetailDrawer: (props: DrawerProps) => {
    mocks.drawerProps.push(props);
    return props.reading ? <div data-testid="drawer">Dettaglio {props.reading.punto_consegna}</div> : null;
  },
}));

const CURRENT_YEAR = new Date().getFullYear();

function lastDrawerProps(): DrawerProps {
  return mocks.drawerProps[mocks.drawerProps.length - 1] as DrawerProps;
}

function buildReading(overrides: Record<string, unknown> = {}) {
  return {
    id: "reading-1",
    anno: 2026,
    punto_consegna: "CNT-001",
    matricola: "A1234",
    sigillo: null,
    record_type: "CONT_NO_TES",
    record_kind: "meter_reading",
    operational_state: "active",
    tipologia_idrante: null,
    lettura_iniziale: "200",
    lettura_finale: "258",
    consumo_mc: "58",
    consumo_effettivo_mc: "58",
    data_lettura: "2026-06-22",
    operatore_lettura: "Mario Rossi",
    intervento_da_eseguire: null,
    dui: null,
    codice_fiscale: null,
    codice_fiscale_normalizzato: null,
    subject_display_name: null,
    validation_status: "valid",
    validation_messages: [],
    source: "excel",
    ...overrides,
  };
}

function buildResponse(overrides: Record<string, unknown> = {}) {
  return {
    record_tab_counts: { meter: 1, other: 0 },
    operational_counts: { all: 1, unlinked: 0, activities: 0, dismissed: 0, lowBattery: 0 },
    validation_counts: { all: 1, valid: 1, warning: 0, error: 0 },
    items: [buildReading()],
    total: 1,
    page: 1,
    page_size: 100,
    ...overrides,
  };
}

function metricValue(label: string): string | null | undefined {
  return screen.getByText(label, { selector: ".metric-card > p" }).nextElementSibling?.textContent;
}

function lastListParams(): Record<string, unknown> {
  const calls = mocks.catastoListMeterReadings.mock.calls;
  return calls[calls.length - 1][1] as Record<string, unknown>;
}

async function renderReady(props: { subjectId?: string } = {}) {
  render(<MeterReadingsTable {...props} />);
  await waitFor(() => expect(screen.queryByText("Caricamento in corso…")).not.toBeInTheDocument());
}

function useListResponse(response: unknown) {
  mocks.catastoListMeterReadings.mockImplementation(async (_token: string, params: { pageSize?: number }) =>
    params.pageSize === 1 ? buildResponse({ total: 1 }) : response,
  );
}

describe("MeterReadingsTable characterization R218", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.drawerProps.length = 0;
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.catastoListMeterReadingImports.mockResolvedValue([{ id: "import-1", anno: 2024 }]);
    mocks.catastoListDistretti.mockResolvedValue([{ id: "dist-1", num_distretto: "08", nome_distretto: "Nord" }]);
    mocks.catastoGetMeterReading.mockResolvedValue(buildReading({ punto_consegna: "DETAIL-1" }));
    useListResponse(buildResponse());
  });

  test("does nothing without an access token", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    render(<MeterReadingsTable />);

    await waitFor(() => expect(mocks.getStoredAccessToken).toHaveBeenCalled());
    expect(mocks.catastoListMeterReadingImports).not.toHaveBeenCalled();
    expect(mocks.catastoListMeterReadings).not.toHaveBeenCalled();
    expect(metricValue("Letture in vista")).toBe("…");
    expect(metricValue("Con warning")).toBe("…");
    expect(screen.getByText(`Pagina 1 di 1 · 0 server`)).toBeInTheDocument();
    expect(screen.getByText("Caricamento in corso…")).toBeInTheDocument();
  });

  test("selects the current year when it has readings and prepends it to imported years", async () => {
    await renderReady();

    const yearSelect = screen.getByLabelText("Anno") as HTMLSelectElement;
    expect(yearSelect.value).toBe(String(CURRENT_YEAR));
    expect(within(yearSelect).getAllByRole("option").map((option) => option.textContent)).toEqual([
      String(CURRENT_YEAR),
      "2024",
    ]);
    expect(mocks.catastoListMeterReadings).toHaveBeenCalledWith("token", { anno: CURRENT_YEAR, pageSize: 1 });
    expect(screen.getByRole("option", { name: "08 · Nord" })).toBeInTheDocument();
    expect(lastListParams()).toEqual({
      anno: CURRENT_YEAR,
      distrettoId: undefined,
      puntoConsegna: undefined,
      matricola: undefined,
      codiceFiscale: undefined,
      subjectId: undefined,
      hasWarnings: false,
      interventoDaEseguire: false,
      source: undefined,
      recordTab: "meter",
      operationalFilter: "all",
      validationFilter: "all",
      page: 1,
      pageSize: 100,
    });
  });

  test("falls back to the latest imported year when the current year is empty", async () => {
    mocks.catastoListMeterReadingImports.mockResolvedValue([
      { id: "a", anno: 2023 },
      { id: "b", anno: 2025 },
      { id: "c", anno: 2023 },
    ]);
    mocks.catastoListMeterReadings.mockImplementation(async (_token: string, params: { pageSize?: number }) =>
      params.pageSize === 1 ? buildResponse({ total: 0 }) : buildResponse(),
    );
    await renderReady();

    const yearSelect = screen.getByLabelText("Anno") as HTMLSelectElement;
    expect(yearSelect.value).toBe("2025");
    expect(within(yearSelect).getAllByRole("option").map((option) => option.textContent)).toEqual(["2025", "2023"]);
    expect(lastListParams().anno).toBe(2025);
  });

  test("falls back to the current year when nothing was imported", async () => {
    mocks.catastoListMeterReadingImports.mockResolvedValue([]);
    mocks.catastoListMeterReadings.mockImplementation(async (_token: string, params: { pageSize?: number }) =>
      params.pageSize === 1 ? buildResponse({ total: 0 }) : buildResponse(),
    );
    await renderReady();

    const yearSelect = screen.getByLabelText("Anno") as HTMLSelectElement;
    expect(within(yearSelect).getAllByRole("option").map((option) => option.textContent)).toEqual([String(CURRENT_YEAR)]);
  });

  test("reports initialization errors and falls back to the current year", async () => {
    mocks.getStoredAccessToken.mockReturnValueOnce("token").mockReturnValue(null);
    mocks.catastoListMeterReadingImports.mockRejectedValue(new Error("Import non disponibili"));
    render(<MeterReadingsTable />);

    expect(await screen.findByText("Import non disponibili")).toBeInTheDocument();
    const yearSelect = screen.getByLabelText("Anno") as HTMLSelectElement;
    expect(yearSelect.value).toBe(String(CURRENT_YEAR));
    expect(within(yearSelect).getAllByRole("option").map((option) => option.textContent)).toEqual([String(CURRENT_YEAR)]);
  });

  test("reports non-Error initialization failures with the default message", async () => {
    mocks.getStoredAccessToken.mockReturnValueOnce("token").mockReturnValue(null);
    mocks.catastoListDistretti.mockRejectedValue("boom");
    render(<MeterReadingsTable />);

    expect(await screen.findByText("Inizializzazione filtri fallita")).toBeInTheDocument();
  });

  test("reports reading load errors", async () => {
    mocks.catastoListMeterReadings.mockImplementation(async (_token: string, params: { pageSize?: number }) => {
      if (params.pageSize === 1) return buildResponse();
      throw new Error("Letture KO");
    });
    render(<MeterReadingsTable />);
    expect(await screen.findByText("Letture KO")).toBeInTheDocument();
    expect(screen.getByText("Errore caricamento")).toBeInTheDocument();
  });

  test("reports non-Error reading load failures with the default message", async () => {
    mocks.catastoListMeterReadings.mockImplementation(async (_token: string, params: { pageSize?: number }) => {
      if (params.pageSize === 1) return buildResponse();
      throw "nope";
    });
    render(<MeterReadingsTable />);
    expect(await screen.findByText("Caricamento letture fallito")).toBeInTheDocument();
  });

  test("skips the reading load when the token disappears after initialization", async () => {
    mocks.getStoredAccessToken.mockReturnValueOnce("token").mockReturnValue(null);
    render(<MeterReadingsTable />);

    await waitFor(() => expect((screen.getByLabelText("Anno") as HTMLSelectElement).value).toBe(String(CURRENT_YEAR)));
    expect(mocks.catastoListMeterReadings).toHaveBeenCalledTimes(1);
  });

  test("renders formatted rows sorted with meter readings first", async () => {
    useListResponse(
      buildResponse({
        items: [
          buildReading({
            id: "r-dismissed",
            punto_consegna: "B-2",
            record_kind: "dismissed_point",
            record_type: "DISMESSO",
            operational_state: "dismissed_point",
            validation_status: "error",
            source: "manual",
            sigillo: "S1",
            tipologia_idrante: "Idrante X",
            dui: "D1",
            codice_fiscale: "CF-RAW",
            subject_display_name: "Mario Bianchi",
            intervento_da_eseguire: "Sostituire",
            validation_messages: [
              { level: "warning", message: "w1" },
              { level: "error", message: "e1" },
              { level: "warning", message: "w2" },
            ],
          }),
          buildReading({
            id: "r-meter-b",
            punto_consegna: "A-1",
            record_type: " cont_tesser ",
            operational_state: "inactive",
            validation_status: "warning",
            consumo_effettivo_mc: null,
            consumo_mc: "12345",
            lettura_iniziale: null,
            lettura_finale: "abc",
            data_lettura: null,
            operatore_lettura: null,
            matricola: null,
            codice_fiscale: "CF-RAW-2",
            codice_fiscale_normalizzato: "CFNORM",
          }),
          buildReading({ id: "r-activity", punto_consegna: "C-3", record_kind: "operator_activity", record_type: "UNKNOWN", operational_state: "activity" }),
          buildReading({ id: "r-meter-a", punto_consegna: "A-0", record_type: null, tipologia_idrante: "Tip fallback" }),
          buildReading({ id: "r-null", punto_consegna: "D-4", record_kind: null, record_type: null, operational_state: null, source: "mobile" }),
          buildReading({ id: "r-chiusura", punto_consegna: "E-1", record_kind: "operator_activity", record_type: "CHIUSURA_IDRANTE" }),
          buildReading({ id: "r-predisp", punto_consegna: "E-2", record_kind: "operator_activity", record_type: "PREDISPOSIZIONE" }),
          buildReading({ id: "r-diram", punto_consegna: "E-3", record_kind: "operator_activity", record_type: "DIRAMATORE" }),
          buildReading({ id: "r-idro", punto_consegna: "E-4", record_kind: "operator_activity", record_type: "IDROVALVOLA" }),
          buildReading({ id: "r-sara", punto_consegna: "E-5", record_kind: "operator_activity", record_type: "SARACINESCA" }),
          buildReading({ id: "r-cont", punto_consegna: "A-2", record_type: "CONT_NO_TES" }),
        ],
      }),
    );
    await renderReady();

    const rows = screen.getAllByRole("row").slice(1);
    expect(rows.map((row) => row.querySelector("p")?.textContent)).toEqual([
      "A-0",
      "A-1",
      "A-2",
      "B-2",
      "C-3",
      "D-4",
      "E-1",
      "E-2",
      "E-3",
      "E-4",
      "E-5",
    ]);

    const [meterA, meterB, meterC, dismissed, activity, nullRow, chiusura, predisp, diram, idro, sara] = rows;
    expect(within(meterA).getByText("Tip fallback", { selector: "span" })).toBeInTheDocument();
    expect(within(meterA).getByText("Tip fallback", { selector: "p" })).toBeInTheDocument();
    expect(within(meterA).getByText("Contatore")).toBeInTheDocument();
    expect(within(meterA).getByText("Lettura")).toBeInTheDocument();
    expect(within(meterA).getByText("Attivo")).toBeInTheDocument();
    expect(within(meterA).getByText("Valida")).toBeInTheDocument();
    expect(within(meterA).getByText("Non collegato")).toBeInTheDocument();
    expect(within(meterA).getByText("CF assente")).toBeInTheDocument();
    expect(within(meterA).getByText("Origine: Import Excel")).toBeInTheDocument();
    expect(within(meterA).getByText("200 → 258")).toBeInTheDocument();

    expect(within(meterB).getByText("Contatore tessera")).toBeInTheDocument();
    expect(within(meterB).getByText("Inutilizzato")).toBeInTheDocument();
    expect(within(meterB).getByText("Warning")).toBeInTheDocument();
    expect(within(meterB).getByText("12.345")).toBeInTheDocument();
    expect(within(meterB).getByText("— → abc")).toBeInTheDocument();
    expect(within(meterB).getByText("Data non disponibile")).toBeInTheDocument();
    expect(within(meterB).getByText("Operatore non indicato")).toBeInTheDocument();
    expect(within(meterB).getByText("Matr. —")).toBeInTheDocument();
    expect(within(meterB).getByText("CFNORM")).toBeInTheDocument();

    expect(within(meterC).getByText("Lettura contatore")).toBeInTheDocument();

    expect(within(dismissed).getByText("Censimento")).toBeInTheDocument();
    expect(within(dismissed).getByText("Punto dismesso")).toBeInTheDocument();
    expect(within(dismissed).getAllByText("Dismesso")).toHaveLength(2);
    expect(within(dismissed).getByText("Errore")).toBeInTheDocument();
    expect(within(dismissed).getByText("2 warning")).toBeInTheDocument();
    expect(within(dismissed).getByText("Sigillo S1")).toBeInTheDocument();
    expect(within(dismissed).getByText("Idrante X")).toBeInTheDocument();
    expect(within(dismissed).getByText("DUI D1")).toBeInTheDocument();
    expect(within(dismissed).getByText("CF-RAW")).toBeInTheDocument();
    expect(within(dismissed).getByText("Mario Bianchi")).toBeInTheDocument();
    expect(within(dismissed).getByText("Intervento: Sostituire")).toBeInTheDocument();
    expect(within(dismissed).getByText("Origine: manual")).toBeInTheDocument();
    expect(within(dismissed).getByText("Non applicabile")).toBeInTheDocument();
    expect(within(dismissed).getByText("Riga non riferita a lettura contatore")).toBeInTheDocument();

    expect(within(activity).getByText("UNKNOWN")).toBeInTheDocument();
    expect(within(activity).getAllByText("Attività")).toHaveLength(2);

    expect(within(nullRow).getAllByText("—")).toHaveLength(3);
    expect(within(nullRow).getByText("GaTe Mobile")).toBeInTheDocument();
    expect(within(nullRow).getByText("Origine: GaTe Mobile")).toBeInTheDocument();

    expect(within(chiusura).getByText("Chiusura idrante")).toBeInTheDocument();
    expect(within(predisp).getByText("Predisposizione")).toBeInTheDocument();
    expect(within(diram).getByText("Diramatore")).toBeInTheDocument();
    expect(within(idro).getByText("Idrovalvola")).toBeInTheDocument();
    expect(within(sara).getByText("Saracinesca")).toBeInTheDocument();
  });

  test("shows the empty state", async () => {
    useListResponse(buildResponse({ items: [], total: 0 }));
    await renderReady();
    expect(screen.getByText("Nessuna lettura trovata con i filtri correnti.")).toBeInTheDocument();
  });

  test("sends every filter to the API and resets them", async () => {
    mocks.catastoListMeterReadingImports.mockResolvedValue([{ id: "a", anno: CURRENT_YEAR - 1 }]);
    await renderReady();
    expect(screen.queryByRole("button", { name: "Pulisci filtri" })).not.toBeInTheDocument();
    expect(screen.queryByText("Filtri attivi")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Anno"), { target: { value: String(CURRENT_YEAR - 1) } });
    fireEvent.change(screen.getByLabelText("Distretto"), { target: { value: "dist-1" } });
    fireEvent.change(screen.getByLabelText("Punto consegna"), { target: { value: "PC-9" } });
    fireEvent.change(screen.getByLabelText("Matricola"), { target: { value: "M-9" } });
    fireEvent.change(screen.getByLabelText("Codice fiscale / soggetto"), { target: { value: "RSSMRA" } });
    fireEvent.click(screen.getByRole("button", { name: /Con warning/ }));
    fireEvent.click(screen.getByRole("button", { name: "Errori · 0" }));
    fireEvent.click(screen.getByRole("button", { name: "Batterie basse · 0" }));

    await waitFor(() =>
      expect(lastListParams()).toEqual({
        anno: CURRENT_YEAR - 1,
        distrettoId: "dist-1",
        puntoConsegna: "PC-9",
        matricola: "M-9",
        codiceFiscale: "RSSMRA",
        subjectId: undefined,
        hasWarnings: true,
        interventoDaEseguire: false,
        source: undefined,
        recordTab: "meter",
        operationalFilter: "lowBattery",
        validationFilter: "error",
        page: 1,
        pageSize: 100,
      }),
    );
    expect(screen.getByText("Filtri attivi")).toBeInTheDocument();
    expect(screen.getByText("Errori", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByText("Con warning", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByText("Da verificare", { selector: "p.mt-1.text-xs.text-slate-500" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Interventi aperti/ }));
    await waitFor(() => expect(lastListParams()).toMatchObject({ hasWarnings: false, interventoDaEseguire: true, source: undefined }));
    fireEvent.click(screen.getByRole("button", { name: /Solo Excel/ }));
    await waitFor(() => expect(lastListParams()).toMatchObject({ interventoDaEseguire: false, source: "excel" }));

    fireEvent.click(screen.getByRole("button", { name: "Pulisci filtri" }));
    await waitFor(() =>
      expect(lastListParams()).toMatchObject({
        anno: CURRENT_YEAR - 1,
        distrettoId: undefined,
        puntoConsegna: undefined,
        matricola: undefined,
        codiceFiscale: undefined,
        source: undefined,
        recordTab: "meter",
        operationalFilter: "all",
        validationFilter: "all",
      }),
    );
    expect(screen.queryByRole("button", { name: "Pulisci filtri" })).not.toBeInTheDocument();
  });

  test("treats whitespace-only text filters and the other tab as active filters", async () => {
    await renderReady();
    fireEvent.change(screen.getByLabelText("Punto consegna"), { target: { value: "  " } });
    expect(screen.queryByRole("button", { name: "Pulisci filtri" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Punto consegna"), { target: { value: "" } });

    fireEvent.click(screen.getByRole("button", { name: /Attivita e censimenti/ }));
    expect(await screen.findByRole("button", { name: "Pulisci filtri" })).toBeInTheDocument();
  });

  test("shows meter tab metrics with linked subjects and low batteries", async () => {
    useListResponse(
      buildResponse({
        total: 10,
        operational_counts: { all: 10, unlinked: 3, activities: 4, dismissed: 5, lowBattery: 2 },
        validation_counts: { all: 10, valid: 6, warning: 3, error: 1 },
      }),
    );
    await renderReady();

    expect(metricValue("Letture in vista")).toBe("10");
    expect(metricValue("Con warning")).toBe("3");
    expect(metricValue("Soggetti collegati")).toBe("7");
    expect(screen.getByText("Link anagrafico presente")).toBeInTheDocument();
    expect(metricValue("Letture / Batterie basse")).toBe("10 / 2");
    expect(screen.getByText("Volume operativo pagina corrente")).toBeInTheDocument();
    expect(screen.getByText("Registro letture contatori")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Tutte · 10" })).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Non collegati · 3" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Batterie basse · 2" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Attività operatore/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Warning · 3" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Non collegati · 3" }));
    await waitFor(() => expect(lastListParams().operationalFilter).toBe("unlinked"));
    await waitFor(() => expect(metricValue("Soggetti collegati")).toBe("7"));
    expect(metricValue("Letture / Batterie basse")).toBe("10 / 2");
  });

  test("clamps linked subjects at zero", async () => {
    useListResponse(
      buildResponse({ total: 2, operational_counts: { all: 2, unlinked: 5, activities: 0, dismissed: 0, lowBattery: 0 } }),
    );
    await renderReady();
    expect(metricValue("Soggetti collegati")).toBe("0");
  });

  test("shows other tab metrics for each operational filter", async () => {
    useListResponse(
      buildResponse({
        total: 10,
        record_tab_counts: { meter: 12, other: 10 },
        operational_counts: { all: 10, unlinked: 3, activities: 4, dismissed: 5, lowBattery: 2 },
      }),
    );
    await renderReady();
    expect(screen.getByText("12 righe in pagina")).toBeInTheDocument();
    expect(screen.getByText("10 righe in pagina")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Attivita e censimenti/ }));
    await waitFor(() => expect(lastListParams().recordTab).toBe("other"));
    await waitFor(() => expect(metricValue("Non collegati")).toBe("3"));
    expect(metricValue("Righe operative")).toBe("10");
    expect(metricValue("Attivita / Dismessi")).toBe("4 / 5");
    expect(screen.getByText("Da classificare o agganciare")).toBeInTheDocument();
    expect(screen.getByText("Ripartizione pagina corrente")).toBeInTheDocument();
    expect(screen.getByText("Registro attivita e censimenti")).toBeInTheDocument();
    expect(screen.getByText("Contesto operativo")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Batterie basse/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Non collegati · 3" }));
    await waitFor(() => expect(metricValue("Non collegati")).toBe("10"));
    expect(metricValue("Attivita / Dismessi")).toBe("4 / 5");

    fireEvent.click(screen.getByRole("button", { name: "Attività operatore · 4" }));
    await waitFor(() => expect(metricValue("Attivita / Dismessi")).toBe("10 / 5"));
    expect(metricValue("Non collegati")).toBe("3");

    fireEvent.click(screen.getByRole("button", { name: "Punti dismessi · 5" }));
    await waitFor(() => expect(metricValue("Attivita / Dismessi")).toBe("4 / 10"));

    fireEvent.click(screen.getByRole("button", { name: /Letture contatore/ }));
    await waitFor(() => expect(lastListParams()).toMatchObject({ recordTab: "meter", operationalFilter: "all" }));
  });

  test("falls back to totals and zeroes when the server omits counters", async () => {
    useListResponse(
      buildResponse({ total: 4, record_tab_counts: undefined, operational_counts: undefined, validation_counts: undefined }),
    );
    await renderReady();
    expect(screen.getAllByText("0 righe in pagina")).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Tutte · 4" })).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Non collegati · 0" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Valide · 0" })).toBeInTheDocument();
    expect(metricValue("Soggetti collegati")).toBe("4");
    expect(metricValue("Con warning")).toBe("0");
  });

  test("falls back per counter when the server omits single keys", async () => {
    useListResponse(buildResponse({ total: 4, record_tab_counts: {}, operational_counts: {}, validation_counts: {} }));
    await renderReady();
    expect(screen.getAllByRole("button", { name: "Tutte · 4" })).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Errori · 0" })).toBeInTheDocument();
  });

  test("paginates forward and backward", async () => {
    useListResponse(buildResponse({ total: 250, page: 1, page_size: 100 }));
    await renderReady();
    expect(screen.getByText("Pagina 1 di 3 · 250 righe totali")).toBeInTheDocument();
    expect(screen.getByText("Pagina 1 di 3 · 250 server")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Precedente" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Successiva" }));
    await waitFor(() => expect(lastListParams().page).toBe(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "Precedente" })).not.toBeDisabled());
    fireEvent.click(screen.getByRole("button", { name: "Precedente" }));
    await waitFor(() => expect(lastListParams().page).toBe(1));
  });

  test("guards against a zero page size", async () => {
    useListResponse(buildResponse({ total: 2, page: 1, page_size: 0 }));
    await renderReady();
    expect(screen.getByText("Pagina 1 di 2 · 2 righe totali")).toBeInTheDocument();
  });

  test("renders the subject view without console, tabs and pagination", async () => {
    useListResponse(buildResponse({ total: 3 }));
    await renderReady({ subjectId: "subject-1" });

    expect(lastListParams()).toMatchObject({ subjectId: "subject-1", pageSize: 200 });
    expect(screen.queryByText("Console operativa letture")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Letture contatore/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Successiva" })).not.toBeInTheDocument();
    expect(metricValue("Righe soggetto")).toBe("3");
    expect(screen.getByText("Filtro sul soggetto corrente")).toBeInTheDocument();
    expect(screen.getByText("Letture collegate al soggetto")).toBeInTheDocument();
  });

  test("opens, updates and closes the detail drawer", async () => {
    await renderReady();
    fireEvent.click(screen.getByText("CNT-001"));
    expect(await screen.findByTestId("drawer")).toHaveTextContent("Dettaglio DETAIL-1");
    expect(mocks.catastoGetMeterReading).toHaveBeenCalledWith("token", "reading-1");

    const callsBefore = mocks.catastoListMeterReadings.mock.calls.length;
    lastDrawerProps().onUpdated(buildReading({ punto_consegna: "UPDATED-1" }));
    expect(await screen.findByText("Dettaglio UPDATED-1")).toBeInTheDocument();
    await waitFor(() => expect(mocks.catastoListMeterReadings.mock.calls.length).toBe(callsBefore + 1));
    expect(lastListParams()).toMatchObject({ anno: CURRENT_YEAR, page: 1, pageSize: 100, recordTab: "meter" });

    lastDrawerProps().onClose();
    await waitFor(() => expect(screen.queryByTestId("drawer")).not.toBeInTheDocument());
  });

  test("refreshes the subject view with the subject page size", async () => {
    await renderReady({ subjectId: "subject-9" });
    const callsBefore = mocks.catastoListMeterReadings.mock.calls.length;
    lastDrawerProps().onUpdated(buildReading({ punto_consegna: "SUBJECT-UPDATED" }));
    await waitFor(() => expect(mocks.catastoListMeterReadings.mock.calls.length).toBe(callsBefore + 1));
    expect(lastListParams()).toMatchObject({ subjectId: "subject-9", pageSize: 200 });
  });

  test("keeps the quick filter summary in sync with the selected quick filter", async () => {
    await renderReady();
    const summary = screen.getByText("Filtro rapido attivo").parentElement as HTMLElement;
    expect(within(summary).getByText("Tutte")).toBeInTheDocument();
    expect(within(summary).getByText("Registro completo")).toBeInTheDocument();
    expect(screen.queryByText("Solo mobile", { selector: "span" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Solo mobile/ }));
    await waitFor(() => expect(lastListParams().source).toBe("mobile"));
    expect(within(summary).getByText("Solo mobile")).toBeInTheDocument();
    expect(within(summary).getByText("Arrivate da GaTe Mobile")).toBeInTheDocument();
    expect(screen.getByText("Solo mobile", { selector: "span" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Tutte\s*Registro completo$/ }));
    await waitFor(() => expect(within(summary).getByText("Tutte")).toBeInTheDocument());
    expect(screen.queryByText("Solo mobile", { selector: "span" })).not.toBeInTheDocument();
  });

  test("skips refresh without year or token", async () => {
    mocks.catastoListMeterReadingImports.mockReturnValue(new Promise(() => undefined));
    render(<MeterReadingsTable />);
    const initialProps = lastDrawerProps();
    initialProps.onUpdated(buildReading({ punto_consegna: "EARLY" }));
    expect(await screen.findByText("Dettaglio EARLY")).toBeInTheDocument();
    expect(mocks.catastoListMeterReadings).toHaveBeenCalledTimes(1);
  });

  test("skips refresh and detail when the token is gone", async () => {
    await renderReady();
    const calls = mocks.catastoListMeterReadings.mock.calls.length;
    mocks.getStoredAccessToken.mockReturnValue(null);
    lastDrawerProps().onUpdated(buildReading({ punto_consegna: "NO-TOKEN" }));
    expect(await screen.findByText("Dettaglio NO-TOKEN")).toBeInTheDocument();
    fireEvent.click(screen.getByText("CNT-001"));
    expect(mocks.catastoListMeterReadings).toHaveBeenCalledTimes(calls);
    expect(mocks.catastoGetMeterReading).not.toHaveBeenCalled();
  });

  test("reports detail errors", async () => {
    mocks.catastoGetMeterReading.mockRejectedValueOnce(new Error("Dettaglio KO")).mockRejectedValueOnce("x");
    await renderReady();
    fireEvent.click(screen.getByText("CNT-001"));
    expect(await screen.findByText("Dettaglio KO")).toBeInTheDocument();
    fireEvent.click(screen.getByText("CNT-001"));
    expect(await screen.findByText("Dettaglio lettura non disponibile")).toBeInTheDocument();
  });
});
