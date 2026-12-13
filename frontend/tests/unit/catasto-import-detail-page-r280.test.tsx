import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { CatAnomalia, CatDistrettiExcelAnalysisItem, CatImportBatch } from "@/types/catasto";

const mocks = vi.hoisted(() => ({
  routeId: "batch-1",
  getStoredAccessToken: vi.fn(),
  catastoGetImportStatus: vi.fn(),
  catastoGetImportReport: vi.fn(),
  catastoGetDistrettiExcelAnalysis: vi.fn(),
  catastoExportDistrettiExcelBatch: vi.fn(),
  catastoCreateDistrettiExcelGisLayer: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: mocks.routeId }),
}));
vi.mock("next/link", () => ({
  default: ({ children, href, className }: { children: ReactNode; href: string; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.getStoredAccessToken }));
vi.mock("@/lib/api/catasto", () => ({
  catastoCreateDistrettiExcelGisLayer: mocks.catastoCreateDistrettiExcelGisLayer,
  catastoExportDistrettiExcelBatch: mocks.catastoExportDistrettiExcelBatch,
  catastoGetDistrettiExcelAnalysis: mocks.catastoGetDistrettiExcelAnalysis,
  catastoGetImportReport: mocks.catastoGetImportReport,
  catastoGetImportStatus: mocks.catastoGetImportStatus,
}));
vi.mock("@/components/catasto/catasto-page", () => ({
  CatastoPage: ({ children, title }: { children: ReactNode; title: string }) => (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));
vi.mock("@/components/ui/alert-banner", () => ({
  AlertBanner: ({ children, title }: { children: ReactNode; title: string }) => (
    <div role="alert">
      <strong>{title}</strong>
      {children}
    </div>
  ),
}));
vi.mock("@/components/ui/metric-card", () => ({
  MetricCard: ({ label, value }: { label: string; value: ReactNode }) => (
    <div data-testid={`metric-${label}`}>
      {label}:{value}
    </div>
  ),
}));
vi.mock("@/components/ui/empty-state", () => ({
  EmptyState: ({ title, description }: { title: string; description: string }) => (
    <div data-testid="empty-state">
      {title}|{description}
    </div>
  ),
}));
vi.mock("@/components/catasto/ImportStatusBadge", () => ({
  ImportStatusBadge: ({ status }: { status: string }) => <span data-testid="import-status">Stato {status}</span>,
}));
vi.mock("@/components/catasto/AnomaliaStatusBadge", () => ({
  AnomaliaStatusBadge: ({ severita }: { severita: string }) => <span>Severità {severita}</span>,
}));

import CatastoImportDetailPage from "@/app/catasto/import/[id]/page";

function makeBatch(overrides: Partial<CatImportBatch> = {}): CatImportBatch {
  return {
    id: "batch-1",
    filename: "ruolo.xlsx",
    tipo: "capacitas",
    anno_campagna: 2025,
    hash_file: null,
    righe_totali: 10,
    righe_importate: 8,
    righe_anomalie: 2,
    status: "completed",
    report_json: null,
    errore: null,
    created_at: "2026-01-02T10:00:00Z",
    completed_at: null,
    created_by: null,
    ...overrides,
  };
}

function makeAnomalia(overrides: Partial<CatAnomalia> = {}): CatAnomalia {
  return {
    id: "an-1",
    particella_id: null,
    utenza_id: null,
    anno_campagna: 2025,
    tipo: "VAL-01",
    severita: "error",
    descrizione: "Descrizione anomalia",
    dati_json: null,
    status: "aperta" as CatAnomalia["status"],
    note_operatore: null,
    assigned_to: null,
    segnalazione_id: null,
    created_at: "2026-01-02T10:00:00Z",
    updated_at: "2026-01-02T10:00:00Z",
    ...overrides,
  };
}

function makeAnalysisItem(esito: string, rowNumber: number, overrides: Partial<CatDistrettiExcelAnalysisItem> = {}): CatDistrettiExcelAnalysisItem {
  return {
    row_number: rowNumber,
    comune_input: "Comune input",
    sezione_input: "A",
    foglio_input: "1",
    particella_input: "2",
    sub_input: null,
    comune_resolved: null,
    sezione_resolved: null,
    num_distretto: "08",
    nome_distretto: null,
    esito,
    message: "",
    particella_ids: [],
    current_num_distretti: [],
    current_nome_distretti: [],
    ...overrides,
  };
}

const distrettiReport = {
  anno_campagna: 2026,
  righe_totali: 120,
  righe_importate: 100,
  righe_con_anomalie: 20,
  distretti_rilevati: [8, 11],
  comuni_rilevati: ["Arborea", "", 3],
  righe_senza_match_particella: 5,
  righe_scartate_comune_non_risolto: 4,
  righe_scartate_campi_mancanti: 0,
  righe_duplicate_conflitto: "7",
};

describe("CatastoImportDetailPage (R280 characterization)", () => {
  beforeEach(() => {
    mocks.routeId = "batch-1";
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.catastoGetImportReport.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 50 });
    mocks.catastoGetDistrettiExcelAnalysis.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 50, counters: {}, summary: {} });
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  test("does not load anything without a stored token", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    render(<CatastoImportDetailPage />);

    expect(screen.getByText("Caricamento…")).toBeInTheDocument();
    expect(screen.getByTestId("metric-Creato")).toHaveTextContent("Creato:—");
    expect(screen.getByTestId("metric-Importate")).toHaveTextContent("Importate:—");
    expect(screen.getByText(/Sintesi non disponibile/)).toBeInTheDocument();
    expect(screen.getByText(/Nessun contatore disponibile/)).toBeInTheDocument();
    expect(screen.getByText("Caricamento lista anomalie…")).toBeInTheDocument();
    expect(screen.queryByTestId("import-status")).not.toBeInTheDocument();
    await act(async () => {});
    expect(mocks.catastoGetImportStatus).not.toHaveBeenCalled();
  });

  test("shows the batch load error for Error and non-Error rejections", async () => {
    mocks.catastoGetImportStatus.mockRejectedValueOnce(new Error("Batch rotto"));
    const { unmount } = render(<CatastoImportDetailPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Errore caricamentoBatch rotto");
    unmount();

    mocks.catastoGetImportStatus.mockRejectedValueOnce("boom");
    render(<CatastoImportDetailPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Errore caricamento batch");
  });

  test("renders a generic batch report with sorted anomaly counters, filter and pagination", async () => {
    mocks.catastoGetImportStatus.mockResolvedValue(
      makeBatch({
        created_at: "not-a-date",
        completed_at: "2026-01-03T11:30:00Z",
        report_json: {
          anno_campagna: 0,
          righe_totali: "x",
          righe_importate: 4,
          righe_con_anomalie: Number.NaN,
          distretti_rilevati: ["08", "11"],
          comuni_rilevati: "nope",
          anomalie: {
            "VAL-LOW": { count: 1 },
            "VAL-HIGH": { count: 9 },
            "VAL-NOCOUNT": { other: 3 },
            "VAL-NULL": null,
          },
        },
      }),
    );
    mocks.catastoGetImportReport.mockResolvedValue({
      items: [makeAnomalia(), makeAnomalia({ id: "an-2", descrizione: null, anno_campagna: null, tipo: "VAL-02" })],
      total: 2,
      page: 1,
      page_size: 50,
    });

    render(<CatastoImportDetailPage />);

    expect(await screen.findByText("Descrizione anomalia")).toBeInTheDocument();
    expect(screen.getByText("ruolo.xlsx")).toBeInTheDocument();
    expect(screen.getByTestId("metric-Creato")).toHaveTextContent("Creato:not-a-date");
    expect(screen.getByTestId("metric-Completato")).not.toHaveTextContent("—");
    expect(screen.getByTestId("metric-Anno campagna")).toHaveTextContent("Anno campagna:—");
    expect(screen.getByTestId("metric-Righe totali")).toHaveTextContent("Righe totali:0");
    expect(screen.getByTestId("metric-Righe importate")).toHaveTextContent("Righe importate:4");
    expect(screen.getByTestId("metric-Con anomalie")).toHaveTextContent("Con anomalie:0");
    expect(screen.getByText("08, 11")).toBeInTheDocument();
    expect(screen.getAllByTestId("import-status")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Esporta Excel" })).not.toBeInTheDocument();

    const counterLabels = screen
      .getAllByRole("button")
      .map((button) => button.textContent)
      .filter((text) => text?.startsWith("VAL-"));
    expect(counterLabels).toEqual(["VAL-HIGHVAL-HIGH9", "VAL-LOWVAL-LOW1", "VAL-NOCOUNTVAL-NOCOUNT0", "VAL-NULLVAL-NULL0"]);

    expect(screen.getAllByText("Severità error")).toHaveLength(2);
    expect(screen.getByText("VAL-02")).toBeInTheDocument();
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(2);
    expect(mocks.catastoGetImportReport).toHaveBeenLastCalledWith("token", "batch-1", { tipo: undefined, page: 1, pageSize: 50 });
    expect(mocks.catastoGetDistrettiExcelAnalysis).not.toHaveBeenCalled();

    const prev = screen.getByRole("button", { name: "Prev" });
    expect(prev).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(mocks.catastoGetImportReport).toHaveBeenLastCalledWith("token", "batch-1", { tipo: undefined, page: 2, pageSize: 50 }));
    expect(screen.getByRole("button", { name: "Prev" })).not.toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Prev" }));
    await waitFor(() => expect(mocks.catastoGetImportReport).toHaveBeenLastCalledWith("token", "batch-1", { tipo: undefined, page: 1, pageSize: 50 }));

    fireEvent.click(screen.getByRole("button", { name: /VAL-HIGH/ }));
    await waitFor(() => expect(mocks.catastoGetImportReport).toHaveBeenLastCalledWith("token", "batch-1", { tipo: "VAL-HIGH", page: 1, pageSize: 50 }));
    expect(screen.getByRole("button", { name: /VAL-HIGH/ }).className).toContain("border-[#1D4E35]");
    expect(screen.getByText("Filtro tipo:", { exact: false })).toHaveTextContent("Filtro tipo: VAL-HIGH");
  });

  test("shows an empty generic report, the empty-filter label and report errors", async () => {
    mocks.catastoGetImportStatus.mockResolvedValue(makeBatch({ report_json: { righe_totali: 3 } }));
    mocks.catastoGetImportReport.mockResolvedValueOnce({ items: [], total: 0, page: 1, page_size: 50 });

    const { unmount } = render(<CatastoImportDetailPage />);
    expect(await screen.findByText(/Non ci sono anomalie per i filtri correnti/)).toBeInTheDocument();
    expect(screen.getByText(/Nessun contatore disponibile/)).toBeInTheDocument();
    expect(screen.getByText("Filtro tipo:", { exact: false }).querySelector("span")).toHaveTextContent(/^$/);
    expect(screen.getAllByText("—", { selector: "p" })).toHaveLength(2);
    unmount();

    mocks.catastoGetImportReport.mockRejectedValueOnce(new Error("Report rotto"));
    const second = render(<CatastoImportDetailPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Report rotto");
    second.unmount();

    mocks.catastoGetImportReport.mockRejectedValueOnce(42);
    render(<CatastoImportDetailPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Errore caricamento report batch");
  });

  test("skips the report when the token disappears after loading the batch", async () => {
    mocks.getStoredAccessToken.mockReturnValueOnce("token").mockReturnValue(null);
    mocks.catastoGetImportStatus.mockResolvedValue(makeBatch());

    render(<CatastoImportDetailPage />);
    expect(await screen.findByText("ruolo.xlsx")).toBeInTheDocument();
    expect(mocks.catastoGetImportReport).not.toHaveBeenCalled();
  });

  test("handles reports without an anomalie object", async () => {
    mocks.catastoGetImportStatus.mockResolvedValue(makeBatch({ report_json: { anomalie: "none" } }));
    render(<CatastoImportDetailPage />);
    expect(await screen.findByText(/Non ci sono anomalie per i filtri correnti/)).toBeInTheDocument();
    expect(screen.getByText(/Nessun contatore disponibile/)).toBeInTheDocument();
  });

  test("renders distretti_excel analysis with counters, outcome labels, filter and pagination", async () => {
    mocks.catastoGetImportStatus.mockResolvedValue(makeBatch({ tipo: "distretti_excel", filename: "distretti.XLSX", report_json: distrettiReport }));
    const items = [
      makeAnalysisItem("ALREADY_ALIGNED", 1, { comune_resolved: "Arborea", sezione_resolved: "B" }),
      makeAnalysisItem("MATCHED", 2),
      makeAnalysisItem("NOT_FOUND", 3, { comune_input: null, sezione_input: null, foglio_input: null, particella_input: null }),
      makeAnalysisItem("COMUNE_NOT_FOUND", 4),
      makeAnalysisItem("INVALID_ROW", 5),
      makeAnalysisItem("DUPLICATE_CONFLICT", 6),
      makeAnalysisItem("WEIRD", 7),
    ];
    mocks.catastoGetDistrettiExcelAnalysis.mockResolvedValue({ items, total: 120, page: 1, page_size: 50, counters: {}, summary: {} });

    render(<CatastoImportDetailPage />);

    expect(await screen.findByText("Gia allineata")).toBeInTheDocument();
    expect(screen.getByText("Da aggiornare")).toBeInTheDocument();
    expect(screen.getAllByText("Particella non trovata").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("WEIRD")).toHaveLength(2);
    expect(screen.getByText("Arborea", { selector: "td" })).toBeInTheDocument();
    expect(screen.getByText("B")).toBeInTheDocument();
    expect(screen.getByText("120 record")).toBeInTheDocument();
    expect(screen.getByText("8, 11")).toBeInTheDocument();
    expect(screen.getByText("Arborea", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText(/non vengono creati record/)).toHaveTextContent("Filtro tipo: tutti");
    expect(mocks.catastoGetDistrettiExcelAnalysis).toHaveBeenLastCalledWith("token", "batch-1", { tipo: undefined, page: 1, pageSize: 50 });
    expect(mocks.catastoGetImportReport).not.toHaveBeenCalled();

    const counterButtons = screen
      .getAllByRole("button")
      .map((button) => button.textContent)
      .filter((text) => text?.includes("Duplicati") || text?.includes("Comune non risolto") || text?.includes("Particella non trovata"));
    expect(counterButtons).toEqual([
      expect.stringContaining("Particella non trovata"),
      expect.stringContaining("Comune non risolto"),
    ]);
    expect(screen.queryByRole("button", { name: /Duplicati in conflitto/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Campi obbligatori mancanti/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(mocks.catastoGetDistrettiExcelAnalysis).toHaveBeenLastCalledWith("token", "batch-1", { tipo: undefined, page: 2, pageSize: 50 }));
    await screen.findByText("120 record");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(mocks.catastoGetDistrettiExcelAnalysis).toHaveBeenLastCalledWith("token", "batch-1", { tipo: undefined, page: 3, pageSize: 50 }));
    await screen.findByText("120 record");
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Prev" }));
    await waitFor(() => expect(mocks.catastoGetDistrettiExcelAnalysis).toHaveBeenLastCalledWith("token", "batch-1", { tipo: undefined, page: 2, pageSize: 50 }));

    fireEvent.click(screen.getByRole("button", { name: /Comune non risolto/ }));
    await waitFor(() =>
      expect(mocks.catastoGetDistrettiExcelAnalysis).toHaveBeenLastCalledWith("token", "batch-1", { tipo: "COMUNE_NOT_FOUND", page: 1, pageSize: 50 }),
    );
    await screen.findByText("120 record");
    expect(screen.getAllByText("Comune non risolto").length).toBeGreaterThanOrEqual(items.length);
    expect(screen.getByText(/non vengono creati record/)).toHaveTextContent("Filtro tipo: Comune non risolto");
  });

  test("shows the distretti loading and empty states and analysis errors", async () => {
    mocks.catastoGetImportStatus.mockResolvedValue(makeBatch({ tipo: "distretti_excel", report_json: { righe_senza_match_particella: 0 } }));
    let resolveAnalysis: (value: unknown) => void = () => undefined;
    mocks.catastoGetDistrettiExcelAnalysis.mockReturnValueOnce(new Promise((resolve) => (resolveAnalysis = resolve)));

    const { unmount } = render(<CatastoImportDetailPage />);
    expect(await screen.findByText("Aggiornamento anomalie…")).toBeInTheDocument();
    expect(screen.getByText("Aggiornamento…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    await act(async () => resolveAnalysis({ items: [], total: 0, page: 1, page_size: 50, counters: {}, summary: {} }));
    expect(screen.getByText(/Non ci sono record per i filtri correnti/)).toBeInTheDocument();
    expect(screen.getByText("0 record")).toBeInTheDocument();
    unmount();

    mocks.catastoGetDistrettiExcelAnalysis.mockRejectedValueOnce(new Error("Analisi rotta"));
    const second = render(<CatastoImportDetailPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Analisi rotta");
    second.unmount();

    mocks.catastoGetDistrettiExcelAnalysis.mockRejectedValueOnce(null);
    render(<CatastoImportDetailPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Errore caricamento analisi distretti Excel");
  });

  test("skips the distretti analysis when the token disappears after loading the batch", async () => {
    mocks.getStoredAccessToken.mockReturnValueOnce("token").mockReturnValue(null);
    mocks.catastoGetImportStatus.mockResolvedValue(makeBatch({ tipo: "distretti_excel" }));

    render(<CatastoImportDetailPage />);
    expect(await screen.findByRole("button", { name: "Esporta Excel" })).toBeInTheDocument();
    expect(mocks.catastoGetDistrettiExcelAnalysis).not.toHaveBeenCalled();
  });

  test("exports the distretti batch to Excel and reports export failures", async () => {
    mocks.catastoGetImportStatus.mockResolvedValue(makeBatch({ tipo: "distretti_excel", filename: "distretti.XLSX" }));
    const blob = new Blob(["x"]);
    let resolveExport: (value: Blob) => void = () => undefined;
    mocks.catastoExportDistrettiExcelBatch.mockReturnValueOnce(new Promise<Blob>((resolve) => (resolveExport = resolve)));
    const createObjectURL = vi.fn(() => "blob:url");
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    render(<CatastoImportDetailPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Esporta Excel" }));
    expect(screen.getByRole("button", { name: "Export…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Apri nel GIS" })).toBeDisabled();
    await act(async () => resolveExport(blob));

    expect(mocks.catastoExportDistrettiExcelBatch).toHaveBeenCalledWith("token", "batch-1", "all");
    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    const anchor = clickSpy.mock.contexts[0] as HTMLAnchorElement;
    expect(anchor.download).toBe("distretti_all.xlsx");
    expect(anchor.href).toBe("blob:url");
    expect(revokeObjectURL).not.toHaveBeenCalled();
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:url"), { timeout: 2500 });
    expect(screen.getByRole("button", { name: "Esporta Excel" })).not.toBeDisabled();

    mocks.catastoExportDistrettiExcelBatch.mockRejectedValueOnce(new Error("Export rotto"));
    fireEvent.click(screen.getByRole("button", { name: "Esporta Excel" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Export rotto");

    mocks.catastoExportDistrettiExcelBatch.mockRejectedValueOnce("no");
    fireEvent.click(screen.getByRole("button", { name: "Esporta Excel" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Export Excel fallito"));
    expect(screen.getByRole("button", { name: "Esporta Excel" })).not.toBeDisabled();
  });

  test("falls back to the distretti filename when the batch filename is missing", async () => {
    mocks.catastoGetImportStatus.mockResolvedValue(makeBatch({ tipo: "distretti_excel", filename: null as unknown as string }));
    mocks.catastoExportDistrettiExcelBatch.mockResolvedValueOnce(new Blob(["x"]));
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:url") });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    render(<CatastoImportDetailPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Esporta Excel" }));
    await waitFor(() => expect(clickSpy).toHaveBeenCalledTimes(1));
    expect((clickSpy.mock.contexts[0] as HTMLAnchorElement).download).toBe("distretti_all.xlsx");
  });

  test("requires a session for export and GIS actions", async () => {
    mocks.getStoredAccessToken.mockReturnValueOnce("token").mockReturnValueOnce("token").mockReturnValue(null);
    mocks.catastoGetImportStatus.mockResolvedValue(makeBatch({ tipo: "distretti_excel" }));

    render(<CatastoImportDetailPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Esporta Excel" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Sessione non disponibile. Accedi di nuovo.");
    expect(mocks.catastoExportDistrettiExcelBatch).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Apri nel GIS" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Sessione non disponibile. Accedi di nuovo.");
    expect(mocks.catastoCreateDistrettiExcelGisLayer).not.toHaveBeenCalled();
  });

  test("opens the batch in the GIS and reports GIS failures", async () => {
    mocks.catastoGetImportStatus.mockResolvedValue(makeBatch({ tipo: "distretti_excel" }));
    const originalLocation = window.location;
    const fakeLocation = { href: "http://localhost/catasto/import/batch-1" };
    Object.defineProperty(window, "location", { configurable: true, value: fakeLocation });

    try {
      let resolveGis: (value: { id: string }) => void = () => undefined;
      mocks.catastoCreateDistrettiExcelGisLayer.mockReturnValueOnce(new Promise((resolve) => (resolveGis = resolve)));
      render(<CatastoImportDetailPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Apri nel GIS" }));
      expect(screen.getByRole("button", { name: "Creazione layer…" })).toBeDisabled();
      await act(async () => resolveGis({ id: "sel 1" }));
      expect(mocks.catastoCreateDistrettiExcelGisLayer).toHaveBeenCalledWith("token", "batch-1");
      expect(fakeLocation.href).toBe("/catasto/gis?selection=sel%201");
      expect(screen.getByRole("button", { name: "Creazione layer…" })).toBeDisabled();
    } finally {
      Object.defineProperty(window, "location", { configurable: true, value: originalLocation });
    }
  });

  test("re-enables actions after GIS failures", async () => {
    mocks.catastoGetImportStatus.mockResolvedValue(makeBatch({ tipo: "distretti_excel" }));
    mocks.catastoCreateDistrettiExcelGisLayer.mockRejectedValueOnce(new Error("GIS rotto")).mockRejectedValueOnce(undefined);

    render(<CatastoImportDetailPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Apri nel GIS" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("GIS rotto");
    expect(screen.getByRole("button", { name: "Apri nel GIS" })).not.toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Apri nel GIS" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Creazione layer GIS fallita"));
  });

  test("resets filter state when the batch id changes", async () => {
    mocks.catastoGetImportStatus.mockResolvedValue(
      makeBatch({ report_json: { anomalie: { "VAL-A": { count: 2 } } } }),
    );
    mocks.catastoGetImportStatus.mockRejectedValueOnce(new Error("Primo errore"));

    const { rerender } = render(<CatastoImportDetailPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Primo errore");

    mocks.routeId = "batch-2";
    rerender(<CatastoImportDetailPage />);
    await waitFor(() => expect(mocks.catastoGetImportStatus).toHaveBeenLastCalledWith("token", "batch-2"));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    fireEvent.click(await screen.findByRole("button", { name: /VAL-A/ }));
    await waitFor(() => expect(mocks.catastoGetImportReport).toHaveBeenLastCalledWith("token", "batch-2", { tipo: "VAL-A", page: 1, pageSize: 50 }));

    mocks.routeId = "batch-3";
    rerender(<CatastoImportDetailPage />);
    await waitFor(() => expect(mocks.catastoGetImportReport).toHaveBeenLastCalledWith("token", "batch-3", { tipo: undefined, page: 1, pageSize: 50 }));
  });
});
