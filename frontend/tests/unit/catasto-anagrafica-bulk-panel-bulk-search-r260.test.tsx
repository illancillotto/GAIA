import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { AnagraficaBulkPanel } from "@/components/catasto/anagrafica/AnagraficaBulkPanel";

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  catastoCreateElaborazioneMassivaScopeExportJob: vi.fn(),
  catastoDeleteElaborazioniMassiveJobs: vi.fn(),
  catastoDownloadElaborazioneMassivaDistrettoExportJob: vi.fn(),
  catastoDownloadElaborazioneMassivaJobExport: vi.fn(),
  catastoGetElaborazioneMassivaDistrettoExportJob: vi.fn(),
  catastoGetElaborazioneMassivaJob: vi.fn(),
  catastoListElaborazioneMassivaDistrettoExportJobs: vi.fn(),
  catastoListDistretti: vi.fn(),
  catastoListComuniExport: vi.fn(),
  catastoDownloadComuneExport: vi.fn(),
  catastoListElaborazioniMassiveJobs: vi.fn(),
  catastoUploadElaborazioneMassivaJob: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getStoredAccessToken: mocks.getStoredAccessToken }));
vi.mock("@/lib/api/catasto-distretto-export-jobs", () => ({
  catastoCreateElaborazioneMassivaScopeExportJob: mocks.catastoCreateElaborazioneMassivaScopeExportJob,
  catastoDownloadElaborazioneMassivaDistrettoExportJob: mocks.catastoDownloadElaborazioneMassivaDistrettoExportJob,
  catastoGetElaborazioneMassivaDistrettoExportJob: mocks.catastoGetElaborazioneMassivaDistrettoExportJob,
  catastoListElaborazioneMassivaDistrettoExportJobs: mocks.catastoListElaborazioneMassivaDistrettoExportJobs,
}));
vi.mock("@/lib/api/catasto", () => ({
  catastoDeleteElaborazioniMassiveJobs: mocks.catastoDeleteElaborazioniMassiveJobs,
  catastoDownloadElaborazioneMassivaJobExport: mocks.catastoDownloadElaborazioneMassivaJobExport,
  catastoGetElaborazioneMassivaJob: mocks.catastoGetElaborazioneMassivaJob,
  catastoListDistretti: mocks.catastoListDistretti,
  catastoListComuniExport: mocks.catastoListComuniExport,
  catastoDownloadComuneExport: mocks.catastoDownloadComuneExport,
  catastoListElaborazioniMassiveJobs: mocks.catastoListElaborazioniMassiveJobs,
  catastoUploadElaborazioneMassivaJob: mocks.catastoUploadElaborazioneMassivaJob,
}));
vi.mock("@/components/table/data-table", () => ({
  DataTable: () => <div data-testid="bulk-results" />,
}));

function bulkJob(overrides: Record<string, unknown> = {}) {
  return {
    id: "bulk-1",
    created_at: "2026-07-16T10:00:00Z",
    started_at: "2026-07-16T10:00:01Z",
    completed_at: "2026-07-16T10:00:02Z",
    source_filename: "input.csv",
    kind: "CF_PIVA_PARTICELLE",
    status: "completed",
    skipped_rows: 0,
    total_rows: 1,
    processed_rows: 1,
    current_label: null,
    error_message: null,
    summary: { total: 1, found: 1, notFound: 0, multiple: 0, invalid: 0, error: 0 },
    results: [],
    ...overrides,
  };
}

function csvFile(contents: string): File {
  const file = new File([contents], "input.csv", { type: "text/csv" });
  Object.defineProperty(file, "text", { value: async () => contents });
  return file;
}

async function startBulkSearch(): Promise<void> {
  fireEvent.change(document.getElementById("catasto-bulk-file") as HTMLInputElement, {
    target: { files: [csvFile("codice_fiscale\nRSSMRA80A01H501U")] },
  });
  await screen.findByText(/pronto per upload backend/);
  fireEvent.click(screen.getByRole("button", { name: /Elabora righe file/i }));
}

function currentRowLabel(): string | null {
  return screen.getByText(/Riga corrente:/).querySelector("span")?.textContent ?? null;
}

describe("AnagraficaBulkPanel runBulkSearch (R260 characterization)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.catastoListElaborazioniMassiveJobs.mockResolvedValue({ items: [] });
    mocks.catastoListElaborazioneMassivaDistrettoExportJobs.mockResolvedValue({ items: [] });
    mocks.catastoListDistretti.mockResolvedValue([]);
    mocks.catastoListComuniExport.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("an Error rejection shows its message in both the progress label and the alert", async () => {
    mocks.catastoUploadElaborazioneMassivaJob.mockRejectedValue(new Error("upload exploded"));
    render(<AnagraficaBulkPanel />);
    await startBulkSearch();

    expect(await screen.findByText("Elaborazione interrotta")).toBeInTheDocument();
    expect(currentRowLabel()).toBe("upload exploded");
    expect(screen.getAllByText("upload exploded")).toHaveLength(2);
    expect(screen.getByRole("button", { name: /Elabora righe file/i })).toBeEnabled();
    expect(mocks.catastoGetElaborazioneMassivaJob).not.toHaveBeenCalled();
  });

  test("a non-Error rejection uses the fallback message in both places", async () => {
    mocks.catastoUploadElaborazioneMassivaJob.mockRejectedValue({ reason: "opaque" });
    render(<AnagraficaBulkPanel />);
    await startBulkSearch();

    expect(await screen.findByText("Elaborazione interrotta")).toBeInTheDocument();
    expect(currentRowLabel()).toBe("Errore elaborazione massiva");
    expect(screen.getAllByText("Errore elaborazione massiva")).toHaveLength(2);
  });

  test("an already completed upload is not polled and closes with the completed label", async () => {
    mocks.catastoUploadElaborazioneMassivaJob.mockResolvedValue(bulkJob());
    render(<AnagraficaBulkPanel />);
    await startBulkSearch();

    expect(await screen.findByText("Elaborazione completata", { selector: "p" })).toBeInTheDocument();
    expect(currentRowLabel()).toBe("Elaborazione completata.");
    expect(screen.queryByText("Errore")).not.toBeInTheDocument();
    expect(mocks.catastoGetElaborazioneMassivaJob).not.toHaveBeenCalled();
  });

  test("an already failed upload is not polled and surfaces its error message", async () => {
    mocks.catastoUploadElaborazioneMassivaJob.mockResolvedValue(
      bulkJob({ status: "failed", error_message: "job crashed", current_label: "Riga 3" }),
    );
    render(<AnagraficaBulkPanel />);
    await startBulkSearch();

    expect(await screen.findByText("Elaborazione interrotta")).toBeInTheDocument();
    expect(currentRowLabel()).toBe("job crashed");
    expect(screen.getAllByText("job crashed")).toHaveLength(2);
    expect(mocks.catastoGetElaborazioneMassivaJob).not.toHaveBeenCalled();
  });

  test("polling stops at the first failed status and reports the job error", async () => {
    mocks.catastoUploadElaborazioneMassivaJob.mockResolvedValue(
      bulkJob({ status: "pending", processed_rows: 0, total_rows: 4, current_label: null }),
    );
    mocks.catastoGetElaborazioneMassivaJob.mockResolvedValue(
      bulkJob({ status: "failed", processed_rows: 2, total_rows: 4, error_message: "polling crashed" }),
    );
    render(<AnagraficaBulkPanel />);
    await startBulkSearch();

    expect(await screen.findByText("Elaborazione in corso")).toBeInTheDocument();
    expect(currentRowLabel()).toBe("Elaborazione in coda...");
    expect(await screen.findByText("Elaborazione interrotta", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(currentRowLabel()).toBe("polling crashed");
    expect(screen.getByText("2 di 4 righe")).toBeInTheDocument();
    expect(screen.getAllByText("polling crashed")).toHaveLength(2);
    expect(mocks.catastoGetElaborazioneMassivaJob).toHaveBeenCalledTimes(1);
    expect(mocks.catastoGetElaborazioneMassivaJob).toHaveBeenCalledWith("token", "bulk-1");
  });

  test("polling stops at the first completed status", async () => {
    mocks.catastoUploadElaborazioneMassivaJob.mockResolvedValue(bulkJob({ status: "processing", current_label: "Riga 1" }));
    mocks.catastoGetElaborazioneMassivaJob.mockResolvedValue(bulkJob({ status: "completed", current_label: "Fatto" }));
    render(<AnagraficaBulkPanel />);
    await startBulkSearch();

    expect(await screen.findByText("Elaborazione in corso")).toBeInTheDocument();
    expect(currentRowLabel()).toBe("Riga 1");
    expect(await screen.findByText("Elaborazione completata", { selector: "p" }, { timeout: 4000 })).toBeInTheDocument();
    expect(currentRowLabel()).toBe("Fatto");
    await waitFor(() => expect(screen.getByRole("button", { name: /Elabora righe file/i })).toBeEnabled());
    expect(mocks.catastoGetElaborazioneMassivaJob).toHaveBeenCalledTimes(1);
  });
});
